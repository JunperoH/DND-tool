import type { CustomBackgroundDefinition } from '@/engine/types';

export const CUSTOM_BACKGROUND_ID = 'custom';

export function createEmptyCustomBackground(): CustomBackgroundDefinition {
  return {
    name: '',
    skillProficiencies: [],
    toolProficiencies: [],
    languages: [],
    featureBackgroundId: '',
    equipmentBackgroundId: '',
  };
}

export function normalizeCustomBackground(
  value?: Partial<CustomBackgroundDefinition> | null,
): CustomBackgroundDefinition {
  return {
    name: value?.name?.trim() ?? '',
    skillProficiencies: [...new Set(value?.skillProficiencies ?? [])],
    toolProficiencies: [...new Set(value?.toolProficiencies ?? [])],
    languages: [...new Set(value?.languages ?? [])],
    featureBackgroundId: value?.featureBackgroundId ?? '',
    equipmentBackgroundId: value?.equipmentBackgroundId ?? '',
  };
}

export function validateCustomBackground(
  value: CustomBackgroundDefinition,
  isZh = true,
): { valid: boolean; message?: string } {
  const background = normalizeCustomBackground(value);
  if (!background.name) return { valid: false, message: isZh ? '请填写自设背景名称' : 'Enter a name for the custom background.' };
  if (background.skillProficiencies.length !== 2) {
    return { valid: false, message: isZh ? '请选择两项不同的技能熟练' : 'Choose two different skill proficiencies.' };
  }
  if (background.toolProficiencies.length + background.languages.length !== 2) {
    return { valid: false, message: isZh ? '工具熟练与额外语言需合计选择两项' : 'Choose two tool proficiencies or additional languages in total.' };
  }
  if (!background.featureBackgroundId) {
    return { valid: false, message: isZh ? '请选择一个既有背景特性' : 'Choose a feature from an existing background.' };
  }
  if (!background.equipmentBackgroundId) {
    return { valid: false, message: isZh ? '请选择一个既有背景装备包' : 'Choose an equipment package from an existing background.' };
  }
  return { valid: true };
}
