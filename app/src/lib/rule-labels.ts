export interface RuleLabel { id: string; name_en: string; name_zh: string | null }

/** Display only: the saved identifier and custom text never change. */
export function ruleLabel(id: string, labels: readonly RuleLabel[], language: string): string {
  const rule = labels.find((entry) => entry.id === id);
  if (rule) return (language.startsWith('zh') ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || id;
  return id.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
