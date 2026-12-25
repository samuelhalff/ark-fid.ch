import type { Element, Root } from "hast";

function elements(node: Root | Element, tag: string) {
  return node.children.flatMap((child) => child.type === "element" && child.tagName === tag ? [child] : []);
}

/** GFM emits a single header row. Keep it for assistive technology and
 * copy its plain-text labels to the mobile cards without repeating links. */
export function deadlineTable() {
  return (tree: Root) => {
    for (const table of elements(tree, "table")) {
      const head = elements(table, "thead")[0];
      const body = elements(table, "tbody")[0];
      const row = head && elements(head, "tr")[0];
      if (!row || !body) continue;
      const headers = elements(row, "th");
      const labels = headers.map((cell) => cell.children.map((n) => n.type === "text" ? n.value : "").join("").trim());
      if (labels.length !== 3 || labels.some((label) => !label)) continue;
      table.properties.className = ["deadline-table"];
      // Mobile block layout can otherwise remove the native table roles.
      table.properties.role = "table";
      head.properties.role = body.properties.role = "rowgroup";
      row.properties.role = "row";
      for (const header of headers) {
        header.properties.role = "columnheader";
        header.properties.scope = "col";
      }
      for (const step of elements(body, "tr")) {
        step.properties.role = "row";
        elements(step, "td").forEach((cell, index) => {
          cell.properties.role = "cell";
          cell.properties.dataLabel = labels[index];
        });
      }
    }
  };
}
