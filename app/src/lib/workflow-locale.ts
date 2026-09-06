import { useTranslation } from 'react-i18next';

export const WORKFLOW_COPY: Record<string, string> = {
  '规则设定': 'Rules', '种族': 'Race', '职业': 'Class', '背景': 'Background', '属性': 'Abilities', '技能': 'Skills', '特性': 'Features', '专长': 'Feats', '法术': 'Spells', '装备': 'Equipment', '确认': 'Review',
  '力量': 'Strength', '敏捷': 'Dexterity', '体质': 'Constitution', '智力': 'Intelligence', '感知': 'Wisdom', '魅力': 'Charisma', '钝击': 'Bludgeoning', '穿刺': 'Piercing', '挥砍': 'Slashing',
  '无效的角色编号': 'Invalid character ID.', '无法读取角色数据': 'Could not load this character. Check your connection and try again.', '正在载入角色...': 'Loading character…', '返回角色列表': 'Back to characters',
  '请为六项属性填写有效数值': 'Enter valid scores for all six abilities.', '请用完全部 27 点购点额度': 'Allocate all 27 point-buy points.', '不足27点': 'Allocate all 27 point-buy points.',
  '正在校验种族属性加值…': 'Checking racial ability bonuses…', '正在检查本步骤的必选项…': 'Checking required selections…',
  '有未保存的更改，确定要离开吗？': 'You have unsaved changes. Leave this page?', '角色创建工作流': 'Character creation', '创建角色': 'Create character', '第': 'Step', '步 ·': '·', '建卡进度': 'Progress', '跳转到已解锁步骤': 'Jump to an unlocked step', '角色创建步骤': 'Character creation steps', '请先完成当前步骤': 'Complete the current step first.',
  '种族属性加值加载失败': 'Could not load racial ability bonuses.', '未命名角色': 'Unnamed character', '请输入角色名称': 'Enter a character name.', '规则摘要仍在加载，请稍后再保存': 'The rules summary is loading. Wait before saving.',
  '规则摘要加载失败：': 'Could not load the rules summary. ', '创建步骤已发生变化，请返回并按顺序确认所有必选项后再保存': 'Your build has changed. Revisit the steps and complete all required choices before saving.',
  '种族、职业、背景或总等级无效，请返回对应步骤修正': 'Check your race, class, background and total level in the relevant steps.', '专长数据仍在加载，请稍后再保存': 'Feats are loading. Wait before saving.',
  '角色已在另一页面更新。请重新载入编辑页面，再应用本次修改。': 'This character changed in another page. Reload the editor, then apply your changes.', '保存角色失败，请检查连接后重试。': 'Could not save the character. Check your connection and retry.',
  '角色名称': 'Character name', '输入角色名称': 'Enter character name', '玩家名称': 'Player name', '输入玩家名称': 'Enter player name', '未选择': 'Not selected', '未选择职业': 'No class selected', '总等级:': 'Total level:', '属性值': 'Ability scores',
  '自动战斗数据': 'Combat calculations', '正在根据属性、熟练项和装备计算…': 'Calculating abilities, proficiencies and equipment…', '护甲等级 AC': 'Armor Class', '先攻': 'Initiative', '熟练加值': 'Proficiency bonus', '速度': 'Speed', '已装备': 'Equipped', '命中 d20': 'Attack d20', '· 伤害': '· Damage', '拥有熟练': 'Proficient', '未熟练': 'Not proficient',
  '当前装备中没有可计算的武器。': 'No weapons in the current inventory.', '完成规则选择后会在这里显示自动计算结果。': 'Complete your rules selections to see calculated values.', '技能熟练': 'Skill proficiencies', '未选择技能': 'No skills selected', '语言': 'Languages', '无语言记录': 'No languages recorded', '工具熟练': 'Tool proficiencies', '无工具熟练': 'No tool proficiencies', '伙伴': 'Companions', '未选择专长': 'No feats selected',
  '已选择': 'Selected', '个法术': 'spells', '无法术': 'No spells', '件装备': 'inventory entries', '(共': '(total', '件)': 'items)', '无装备': 'No equipment', '货币': 'Currency', '金:': 'Gold:', '银:': 'Silver:', '铜:': 'Copper:', '重新加载': 'Reload', '上一步': 'Previous', '下一步': 'Next', '重新开始': 'Start over', '保存中...': 'Saving…', '保存角色': 'Save character',
  '页面渲染出错': 'This page could not be displayed.', '请重试；如果问题持续，请刷新页面。': 'Try again. If the problem continues, refresh the page.', '重试': 'Retry',
};

export function workflowText(message: string, language: string): string {
  if (language.startsWith('zh')) return message;
  if (WORKFLOW_COPY[message]) return WORKFLOW_COPY[message];
  if (message.startsWith('规则摘要加载失败：')) return WORKFLOW_COPY['规则摘要加载失败：'];
  if (message.startsWith('角色规则计算失败：')) return 'Could not calculate this build. Review your choices and retry.';
  return message;
}

export function useWorkflowLocale() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const isZh = language.startsWith('zh');
  return {
    language, isZh, tx: (message: string) => workflowText(message, language),
    ruleName: (rule: { name_en?: string | null; name_zh?: string | null } | undefined | null) =>
      rule ? (isZh ? rule.name_zh || rule.name_en : rule.name_en || rule.name_zh) || '' : '',
  };
}
