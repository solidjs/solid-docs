import { defineConfig } from "vite";
import solid from "solid-optimizer/vite";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";

import { createSolidBase } from "@kobalte/solidbase/config";
import { solidMdx } from "./plugins/solid-mdx/index.ts";
import tutorialAliases from "./src/tutorials/aliases.json" with { type: "json" };
import { osmium } from "solidbase-osmium";
import {
	createFilesystemSidebar,
	type SidebarItemWithMeta,
} from "@kobalte/solidbase/config/sidebar";

const solidBase = createSolidBase(osmium);
// The tutorial REPL ships Panda output that imports `styled-system/*`.
const replRoot = dirname(
	createRequire(import.meta.url).resolve("solid-repl/package.json")
);
const siteUrl =
	process.env.SITE_URL ??
	process.env.DEPLOY_PRIME_URL ??
	"https://docs.solidjs.com";
const isProductionSite =
	new URL(siteUrl).hostname.toLowerCase() === "docs.solidjs.com";

// Reference groups are named by import specifier, which the filesystem
// sidebar would otherwise title-case (e.g. "Solid Js").
const REFERENCE_PACKAGE_TITLES: Record<string, string> = {
	"Solid Js": "solid-js",
	"Solid Web": "@solidjs/web",
	"Solid Router": "@solidjs/router",
	"Solid Meta": "@solidjs/meta",
	"Vite Plugin Solid": "@solidjs/vite-plugin",
	"Filesystem Routing": "filesystem-routing",
};

function transformSidebarItem(item: SidebarItemWithMeta): SidebarItemWithMeta {
	if (!("items" in item)) return item;
	const packageTitle = REFERENCE_PACKAGE_TITLES[item.title];
	if (packageTitle && item.filePath?.includes("/reference/")) {
		return { ...item, title: packageTitle };
	}
	if (item.title === "Advanced") {
		return { ...item, collapsed: true };
	}
	// One page per diagnostic code; the group's index is the way in.
	if (item.title === "Diagnostics" && item.filePath?.includes("/reference/")) {
		return { ...item, collapsed: true };
	}
	if (item.title === "Jsx Properties") {
		return { ...item, title: "JSX properties" };
	}
	return item;
}

export default defineConfig({
	resolve: {
		alias: { "styled-system": resolve(replRoot, "dist/styled-system") },
		dedupe: ["solid-js", "@solidjs/web", "@kobalte/solidbase"],
	},
	optimizeDeps: { exclude: ["solid-repl"] },
	worker: { format: "es", rolldownOptions: { output: { minify: false } } },
	plugins: [
		tailwindcss(),
		solidMdx(
			solidBase.plugin({
				title: "SolidJS Documentation",
				description:
					"Documentation for Solid 2.0, including reactivity, web rendering, routing, metadata, and Vite integration.",
				siteUrl,
				// TODO: point back at main when this branch becomes main
				editPath: "https://github.com/solidjs/solid-docs/edit/v2-rebuild/:path",
				themeConfig: {
					sidebar: createFilesystemSidebar("./src/routes/", {
						transform: transformSidebarItem,
					}),
					discord: "https://discord.com/invite/solidjs",
					github: "https://github.com/solidjs",
					reportPagePath:
						"https://github.com/solidjs/solid-docs/issues/new?assignees=ladybluenotes&labels=improve+documentation%2Cpending+review&projects=&template=CONTENT.yml&title=[Content]:&subject=:path&page=:url",
					missingPagePath:
						"https://github.com/solidjs/solid-docs/issues/new?title=[Search]+Missing+results+for+query+%22:path",
				},
				markdown: {
					expressiveCode: {
						themes: ["min-light", "material-theme-ocean"],
						themeCssSelector: (theme) => `[data-theme="${theme.type}"]`,
						frames: {
							// A leading `// src/App.tsx` comment becomes the frame title;
							// `title="..."` on the fence also works.
							extractFileNameFromCode: true,
							showCopyToClipboardButton: true,
						},
						styleOverrides: {
							twoSlash: {
								cursorColor: "var(--twoslash-cursor)",
							},
						},
					},
					toc: {
						minDepth: 2,
					},
					packageManagers: {
						presets: {
							npm: {
								install: "npm i :content",
								"install-dev": "npm i :content -D",
								"install-global": "npm i :content -g",
								"install-local": "npm i",
								remove: "npm remove :content",
								update: "npm update :content",
								run: "npm run :content",
								exec: "npx :content",
								create: "npm init :content",
							},
							pnpm: {
								install: "pnpm i :content",
								"install-dev": "pnpm i :content -D",
								"install-global": "pnpm i :content -g",
								"install-local": "pnpm i",
								remove: "pnpm remove :content",
								update: "pnpm update :content",
								run: "pnpm :content",
								exec: "pnpx :content",
								create: "pnpm create :content",
							},
							yarn: {
								install: "yarn add :content",
								"install-dev": "yarn add :content -D",
								"install-global": "yarn add :content -g",
								"install-local": "yarn i",
								remove: "yarn remove :content",
								update: "yarn upgrade :content",
								run: "yarn :content",
								exec: "yarn dlx :content",
								create: "yarn create :content",
							},
							bun: {
								install: "bun i :content",
								"install-dev": "bun i :content -d",
								"install-global": "bun i :content -g",
								"install-local": "bun i",
								remove: "bun remove :content",
								update: "bun update :content",
								run: "bun run :content",
								exec: "bunx :content",
								create: "bun create :content",
							},
							deno: {
								install: "deno add npm::content",
								"install-dev": "deno add npm::content -D",
								"install-global": "deno add npm::content -g",
								"install-local": "deno i",
								remove: "deno remove npm::content",
								update: "deno update npm::content",
								run: "deno run :content",
								exec: "dpx :content",
								create: "deno init --npm :content",
							},
						},
					},
				},
				llms: true,
				sitemap: true,
				// Every host serves llms.txt, llms-full.txt, and each page's `.md`
				// form to any client. The canonical host is indexed; a preview or
				// release-candidate host is kept out of search results by the
				// `X-Robots-Tag: noindex` header below, not by a crawl block, so
				// that AI fetchers and link previews still reach the content.
				robots: {
					rules: isProductionSite
						? [
								{
									userAgent: "*",
									allow: ["/"],
									disallow: ["/i18n-status/"],
								},
							]
						: [{ userAgent: "*", allow: ["/"] }],
				},
			}),
			{ components: "solidbase-osmium/mdx-components" }
		),

		// @solidjs/vite-plugin start mode (SSR + prerender) replaces SolidStart + Nitro.
		// solid-optimizer wraps the plugin. It is off: with its defaults, page JS and
		// hydration time do not change. Use `optimizer: { report: true }` to try it.
		solid({ ...solidBase.startConfig(), optimizer: false }),
		{
			// solidjs.com tutorial lesson ids redirect to their lessons here.
			name: "solid-docs:tutorial-redirects",
			apply: "build",
			writeBundle(options) {
				if (this.environment.name !== "client") return;
				writeFileSync(
					`${options.dir}/_redirects`,
					Object.entries(tutorialAliases)
						.map(([from, to]) => `/tutorial/${from} /tutorial/${to} 301\n`)
						.join("")
				);
			},
		},
		{
			// A preview or release-candidate host is kept out of search results
			// with `X-Robots-Tag: noindex`, not a crawl block, so AI fetchers and
			// link previews still reach the content.
			name: "solid-docs:noindex-headers",
			apply: "build",
			writeBundle(options) {
				if (isProductionSite || this.environment.name !== "client") return;
				writeFileSync(
					`${options.dir}/_headers`,
					"/*\n  X-Robots-Tag: noindex\n"
				);
			},
		},
	],
});
