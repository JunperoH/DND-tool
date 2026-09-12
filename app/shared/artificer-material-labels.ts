// Exact current rule text: a changed or newly imported requirement falls back to its source text.
const labels: Record<string, string> = {
  '25 feet of rope, which the spell consumes': '25 尺绳索，施法时消耗',
  'a melee weapon worth at least 1 sp': '价值至少 1 sp 的近战武器',
  'an ornate stone and metal lockbox worth at least 400 gp': '价值至少 400 gp 的华丽石质与金属保险匣',
  'gold dust worth at least 25 gp, which the spell consumes': '价值至少 25 gp 的金粉，施法时消耗',
  'ruby dust worth 50 gp, which the spell consumes': '价值 50 gp 的红宝石粉末，施法时消耗',
  'incense and powdered diamond worth at least 200 gp, which the spell consumes': '价值至少 200 gp 的焚香与钻石粉末，施法时消耗',
  'diamond dust worth 100 gp, which the spell consumes': '价值 100 gp 的钻石粉末，施法时消耗',
  'a pearl worth at least 100 gp and an owl feather': '价值至少 100 gp 的珍珠和一根猫头鹰羽毛（不消耗）',
  'an exquisite chest, 3 feet by 2 feet by 2 feet, constructed from rare materials worth at least 5,000 gp, and a tiny replica made from the same materials worth at least 50 gp': '以价值至少 5,000 gp 的珍稀材料制成的精美箱子（3×2×2 尺），及以相同材料制成、价值至少 50 gp 的微型复制品（不消耗）',
  'a small bit of honeycomb and jade dust worth at least 10 gp, which the spell consumes': '少量蜂巢与价值至少 10 gp 的翡翠粉末，施法时消耗',
  'diamonds worth 300 gp, which the spell consumes': '价值 300 gp 的钻石，施法时消耗',
};
export const artificerMaterialLabel = (requirement: string) => labels[requirement.toLowerCase()] ?? requirement;
