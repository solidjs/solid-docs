import { readFile } from "node:fs/promises";
import type { Root } from "hast";
import type { Root as MdastRoot } from "mdast";
import { Parser } from "acorn";
import acornJsx from "acorn-jsx";
import remarkRehype from "remark-rehype";
import { directive } from "talata/directive";
import { frontmatter } from "talata/frontmatter";
import { mdx } from "talata/mdx";
import { talata } from "talata/unified";
import { unified, type PluggableList } from "unified";
import { VFile } from "vfile";
import { parseSync, type Plugin, type PluginOption } from "vite";
import { remarkRestoreText } from "./restore-text.ts";
import { serializeModule } from "./serialize.ts";
import { remarkUnravel } from "./unravel.ts";

export interface SolidMdxOptions {
	/**
	 * Module whose exports render Markdown elements (`p`, `h2`, ...) and the JSX
	 * tags a document uses without importing them.
	 */
	components: string;
}

/** The options SolidBase's MDX plugin exposes for other plugins. */
interface MdxPlugin extends Plugin {
	mdxOptions: { remarkPlugins: PluggableList; rehypePlugins: PluggableList };
}

const MDX_NODES = [
	"mdxFlowExpression",
	"mdxJsxFlowElement",
	"mdxJsxTextElement",
	"mdxTextExpression",
	"mdxjsEsm",
] as const;

/**
 * Replaces SolidBase's MDX compiler. The remark and rehype plugins stay the
 * same. Only the last step differs: `@mdx-js/mdx` makes every element a
 * component that is looked up at runtime, while this writes native JSX elements
 * that Solid's compiler turns into templates.
 */
export async function solidMdx(
	solidBasePlugins: PluginOption,
	options: SolidMdxOptions
): Promise<PluginOption[]> {
	const plugins = await flattenPlugins(solidBasePlugins);
	const index = plugins.findIndex(
		(plugin) => plugin.name === "vite-plugin-mdx"
	);
	if (index === -1) {
		throw new Error("solid-mdx: SolidBase's `vite-plugin-mdx` was not found");
	}
	plugins[index] = createMdxPlugin(plugins[index] as MdxPlugin, options);
	return plugins;
}

async function flattenPlugins(option: PluginOption): Promise<Plugin[]> {
	const resolved = await option;
	if (!resolved) return [];
	if (!Array.isArray(resolved)) return [resolved];
	const plugins: Plugin[] = [];
	for (const item of resolved) plugins.push(...(await flattenPlugins(item)));
	return plugins;
}

function createMdxPlugin(
	{ mdxOptions }: MdxPlugin,
	{ components }: SolidMdxOptions
): Plugin {
	let isBuild = false;
	let processor: ReturnType<typeof createProcessor> | undefined;
	// The client and server builds compile the same documents.
	const compiled = new Map<string, Promise<string>>();

	return {
		name: "solid-docs:mdx",
		enforce: "pre",
		sharedDuringBuild: true,
		configResolved(config) {
			isBuild = config.command === "build";
		},
		async transform(source, id) {
			const [path] = id.split("?");
			if (!/\.mdx?$/.test(path)) return;

			const resolved = await this.resolve(components, id);
			if (!resolved) this.error(`solid-mdx: cannot resolve "${components}"`);

			// SolidBase adds a remark plugin in `buildStart`, so the processor is
			// created with the first document.
			processor ??= createProcessor(mdxOptions);
			const current = processor;
			async function compile() {
				const file = new VFile({ value: source, path });
				const tree = await current.run(current.parse(file) as MdastRoot, file);
				return serializeModule(tree as Root, file, {
					componentsModule: components,
					componentNames: await readExportNames(resolved!.id),
				});
			}

			let code = isBuild ? compiled.get(path) : undefined;
			if (!code) {
				code = compile();
				if (isBuild) compiled.set(path, code);
			}
			return { code: await code, map: { mappings: "" } };
		},
	};
}

function createProcessor(options: MdxPlugin["mdxOptions"]) {
	// SolidBase also registers `remark-gfm`, `remark-frontmatter` and
	// `remark-directive`. They only configure `remark-parse`, so talata has to
	// parse those syntaxes itself.
	return unified()
		.use(talata, {
			gfm: true,
			extensions: [
				frontmatter(),
				directive(),
				mdx({ acorn: Parser.extend(acornJsx()) }),
			],
		})
		.use(remarkRestoreText)
		.use(remarkUnravel)
		.use(options.remarkPlugins)
		.use(remarkRehype, {
			allowDangerousHtml: true,
			passThrough: [...MDX_NODES],
		})
		.use(options.rehypePlugins)
		.freeze();
}

async function readExportNames(path: string): Promise<Set<string>> {
	const { module } = parseSync(path, await readFile(path, "utf8"));
	const names = new Set<string>();
	for (const { entries } of module.staticExports) {
		for (const { exportName, isType } of entries) {
			if (exportName.name && !isType) names.add(exportName.name);
		}
	}
	return names;
}
