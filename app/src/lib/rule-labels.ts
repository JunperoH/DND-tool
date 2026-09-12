export interface RuleLabel { id: string; name_en: string; name_zh: string | null }

/** Display only: the saved identifier and custom text never change. */
export function ruleLabel(id: string, labels: readonly RuleLabel[], language: string): string {
  if(id === 'shadow-darkvision-120') return language.startsWith('zh') ? '黑暗视觉 120 尺（黑暗之眼）' : 'Darkvision 120 ft (Eyes of the Dark)';
  const rule = labels.find((entry) => entry.id === id);
  if (rule) return (language.startsWith('zh') ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || id;
  return id.replace(/[-_]/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}
