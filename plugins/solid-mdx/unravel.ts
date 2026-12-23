import type { Root, RootContent } from "mdast";
import type {} from "mdast-util-mdx";
import { visit } from "unist-util-visit";

/**
 * Lifts JSX and expressions out of a paragraph that holds nothing else, so a
 * component on its own line is not wrapped in a `<p>`. MDX does the same.
 */
export function remarkUnravel() {
	return (tree: Root) => {
		visit(tree, "paragraph", (node, index, parent) => {
			if (!parent || index === undefined) return;
			const lifted: RootContent[] = [];
			for (const child of node.children) {
				if (child.type === "mdxJsxTextElement") {
					lifted.push({ ...child, type: "mdxJsxFlowElement" } as RootContent);
				} else if (child.type === "mdxTextExpression") {
					lifted.push({ ...child, type: "mdxFlowExpression" } as RootContent);
				} else if (child.type !== "text" || child.value.trim() !== "") {
					return;
				}
			}
			if (lifted.length === 0) return;
			parent.children.splice(index, 1, ...lifted);
			return index;
		});
	};
}
