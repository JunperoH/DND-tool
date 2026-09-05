interface LocalizableFeature {
  name_en: string
  name_zh: string | null
  description_en: string | null
  description_zh: string | null
}

export function localizeFeature(
  feature: LocalizableFeature,
  locale: 'zh' | 'en' = 'zh',
): { name: string; description: string } {
  if (locale === 'en') {
    return {
      name: feature.name_en || feature.name_zh || '',
      description: feature.description_en || feature.description_zh || '',
    }
  }

  return {
    name: feature.name_zh || feature.name_en,
    description: feature.description_zh
      || feature.description_en
      || '',
  }
}
