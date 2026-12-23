import { toJs } from "estree-util-to-js";
import type { Program } from "estree";
import type { Element, Nodes, Root } from "hast";
import type {
	MdxJsxFlowElementHast,
	MdxJsxTextElementHast,
} from "mdast-util-mdx-jsx";
import { find, html, svg, type Schema } from "property-information";
import type { VFile } from "vfile";

export interface SerializeOptions {
	/** Module that exports the components Markdown elements and JSX tags map to. */
	componentsModule: string;
	/** Export names of `componentsModule`. */
	componentNames: ReadonlySet<string>;
}

interface Context extends SerializeOptions {
	file: VFile;
	/** Names the document imports or declares itself. */
	declared: Set<string>;
	/** Exports of the components module the document uses, by local name. */
	used: Map<string, string>;
}

type MdxElement = MdxJsxFlowElementHast | MdxJsxTextElementHast;

const BLOCK_ELEMENTS = new Set(
	(
		"address article aside blockquote dd details div dl dt figcaption figure " +
		"footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section " +
		"summary table tbody td tfoot th thead tr ul"
	).split(" ")
);

/** Turns a hast tree into a module whose JSX is ready for Solid's compiler. */
export function serializeModule(
	tree: Root,
	file: VFile,
	options: SerializeOptions
): string {
	const context: Context = {
		...options,
		file,
		declared: new Set(),
		used: new Map(),
	};
	let esm = "";
	for (const node of tree.children) {
		if (node.type !== "mdxjsEsm") continue;
		const program = node.data?.estree;
		if (program) collectDeclaredNames(program, context);
		// Nodes that plugins generate carry an estree and no source text.
		esm += `${node.value || (program ? toJs(program).value : "")}\n`;
	}

	const body = serializeChildren(tree, html, context);

	// JSX inside an expression is kept as source, so look its tags up by name.
	for (const name of context.componentNames) {
		if (!/^[A-Z]/.test(name) || context.declared.has(name)) continue;
		if (new RegExp(`<${name}[\\s/>.]`).test(body)) context.used.set(name, name);
	}

	let specifiers = "";
	for (const [local, exported] of context.used) {
		specifiers +=
			local === exported ? `${local}, ` : `${exported} as ${local}, `;
	}
	const imports = specifiers
		? `import { ${specifiers}} from ${JSON.stringify(context.componentsModule)};\n`
		: "";
	return `${imports}${esm}export default function MDXContent(props) {\nreturn <>${body}</>;\n}\n`;
}

function collectDeclaredNames(program: Program, context: Context) {
	for (const statement of program.body) {
		if (statement.type === "ExportDefaultDeclaration") {
			context.file.fail("`export default` is not supported in MDX documents");
		}
		if (statement.type === "ImportDeclaration") {
			for (const specifier of statement.specifiers) {
				context.declared.add(specifier.local.name);
			}
			continue;
		}
		const declaration =
			statement.type === "ExportNamedDeclaration"
				? statement.declaration
				: statement;
		if (declaration?.type === "VariableDeclaration") {
			for (const { id } of declaration.declarations) {
				if (id.type === "Identifier") context.declared.add(id.name);
			}
		} else if (
			declaration?.type === "FunctionDeclaration" ||
			declaration?.type === "ClassDeclaration"
		) {
			context.declared.add(declaration.id.name);
		}
	}
}

function serializeChildren(
	parent: Root | Element | MdxElement,
	schema: Schema,
	context: Context,
	preformatted = false
): string {
	let result = "";
	for (const [index, child] of parent.children.entries()) {
		if (
			!preformatted &&
			child.type === "text" &&
			isBlockGap(parent, index, child.value)
		) {
			continue;
		}
		result += serializeNode(child, schema, context, preformatted);
	}
	return result;
}

function serializeNode(
	node: Nodes,
	schema: Schema,
	context: Context,
	preformatted: boolean
): string {
	switch (node.type) {
		case "text":
			// A string expression keeps whitespace that JSX text would collapse, and
			// Solid's compiler puts it in the template like text.
			return `{${JSON.stringify(node.value)}}`;
		case "element":
			return serializeElement(node, schema, context, preformatted);
		case "mdxJsxFlowElement":
		case "mdxJsxTextElement":
			return serializeMdxElement(node, schema, context, preformatted);
		case "mdxFlowExpression":
		case "mdxTextExpression":
			return `{${node.value}}`;
		case "mdxjsEsm":
		case "comment":
		case "doctype":
			return "";
		default:
			return context.file.fail(
				`Cannot serialize a \`${node.type}\` node`,
				node
			);
	}
}

function serializeElement(
	node: Element,
	parentSchema: Schema,
	context: Context,
	preformatted: boolean
): string {
	const schema = node.tagName === "svg" ? svg : parentSchema;
	let tag = node.tagName;
	// A mapped element is imported, so nothing is looked up at runtime. Any other
	// element stays native and joins its parent's template.
	if (context.componentNames.has(tag)) {
		tag = `Mdx_${tag}`;
		context.used.set(tag, node.tagName);
	}
	let attributes = "";
	for (const [property, value] of Object.entries(node.properties)) {
		attributes += serializeProperty(property, value, schema);
	}
	const children = serializeChildren(
		node,
		node.tagName === "foreignObject" ? html : schema,
		context,
		preformatted || node.tagName === "pre"
	);
	return wrapTag(tag, attributes, children);
}

function serializeProperty(
	property: string,
	value: Element["properties"][string],
	schema: Schema
): string {
	if (value === null || value === undefined || value === false) return "";
	const { attribute, commaSeparated } = find(schema, property);
	if (value === true) return ` ${attribute}`;
	const text = Array.isArray(value)
		? value.join(commaSeparated ? ", " : " ")
		: String(value);
	return ` ${attribute}=${quoteAttribute(text)}`;
}

function serializeMdxElement(
	node: MdxElement,
	schema: Schema,
	context: Context,
	preformatted: boolean
): string {
	const children = serializeChildren(node, schema, context, preformatted);
	if (!node.name) return `<>${children}</>`;
	const root = node.name.split(".")[0];
	if (
		/^[A-Z]/.test(root) &&
		!context.declared.has(root) &&
		!context.componentNames.has(root)
	) {
		context.file.fail(
			`\`<${node.name}>\` is not imported and is not exported by ${context.componentsModule}`,
			node
		);
	}
	let attributes = "";
	for (const attribute of node.attributes) {
		if (attribute.type === "mdxJsxExpressionAttribute") {
			attributes += ` {${attribute.value}}`;
		} else if (attribute.value === null || attribute.value === undefined) {
			attributes += ` ${attribute.name}`;
		} else if (typeof attribute.value === "string") {
			attributes += ` ${attribute.name}=${quoteAttribute(attribute.value)}`;
		} else {
			attributes += ` ${attribute.name}={${attribute.value.value}}`;
		}
	}
	return wrapTag(node.name, attributes, children);
}

function wrapTag(tag: string, attributes: string, children: string): string {
	return children
		? `<${tag}${attributes}>${children}</${tag}>`
		: `<${tag}${attributes} />`;
}

// SolidBase rewrites `src="$$SolidBase_RelativeImport0"` to an import, so a
// plain value has to keep the quoted form.
function quoteAttribute(value: string): string {
	return /^[^"&\\\n\r]*$/.test(value)
		? `"${value}"`
		: `{${JSON.stringify(value)}}`;
}

/** Whether a text node is only the line break Markdown puts between blocks. */
function isBlockGap(
	parent: Root | Element | MdxElement,
	index: number,
	value: string
): boolean {
	if (!/^\s*\n\s*$/.test(value)) return false;
	const previous = parent.children[index - 1];
	const next = parent.children[index + 1];
	if (!previous || !next) return isBlock(parent);
	return isBlock(previous) || isBlock(next);
}

function isBlock(node: Nodes): boolean {
	if (node.type === "element") return BLOCK_ELEMENTS.has(node.tagName);
	return (
		node.type === "root" ||
		node.type === "mdxjsEsm" ||
		node.type === "mdxJsxFlowElement" ||
		node.type === "mdxFlowExpression"
	);
}
