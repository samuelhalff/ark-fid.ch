export type ArticleUiLabels = {
  relatedServices?: string;
  contactUs?: string;
  services?: Record<string, string>;
};

export function normalizeArticleUiLabels(content: string, labels?: ArticleUiLabels) {
  if (!labels) return content;
  let normalized = content
    .replace(
      /^### Related Services$/gim,
      `### ${labels.relatedServices || "Related services"}`,
    )
    .replace(
      /^## Related Services$/gim,
      `## ${labels.relatedServices || "Related services"}`,
    )
    .replace(
      /\[Contact Us\]\(\/contact\)/g,
      `[${labels.contactUs || "Contact us"}](/contact)`,
    );

  for (const [source, target] of Object.entries(labels.services || {})) {
    normalized = normalized.replace(
      new RegExp(`\\[${source.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "g"),
      `[${target}]`,
    );
  }

  return normalized;
}
