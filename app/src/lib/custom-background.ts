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
): { valid: boolean; message?: string } {
  const background = normalizeCustomBackground(value);
  if (!background.name) return { valid: false, message: '请填写自设背景名称' };
  if (background.skillProficiencies.length !== 2) {
    return { valid: false, message: '请选择两项不同的技能熟练' };
  }
  if (background.toolProficiencies.length + background.languages.length !== 2) {
    return { valid: false, message: '工具熟练与额外语言需合计选择两项' };
  }
  if (!background.featureBackgroundId) {
    return { valid: false, message: '请选择一个既有背景特性' };
  }
  if (!background.equipmentBackgroundId) {
    return { valid: false, message: '请选择一个既有背景装备包' };
  }
  return { valid: true };
}
