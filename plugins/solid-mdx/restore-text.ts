import type { Root } from "mdast";
import type {} from "mdast-util-directive";
import { visit } from "unist-util-visit";
import type { VFile } from "vfile";

/**
 * Turns `:14` in "ends in 2:14" back into text. talata follows
 * `micromark-extension-directive` 4, where a directive name can start with a
 * digit. SolidBase's plugins are written for version 3, where it cannot.
 */
export function remarkRestoreText() {
	return (tree: Root, file: VFile) => {
		const source = String(file.value);
		visit(tree, "textDirective", (node, index, parent) => {
			if (!parent || index === undefined || /^[a-z]/i.test(node.name)) return;
			const start = node.position?.start.offset;
			const end = node.position?.end.offset;
			parent.children[index] = {
				type: "text",
				value: source.slice(start, end),
				position: node.position,
			};
		});
	};
}
