export function matchesCharacterSearch(query: string, ...fields: Array<string | null | undefined>) {
  const searchable = fields.join(' ').toLowerCase()
  return query.trim().toLowerCase().split(/\s+/).every(term => searchable.includes(term))
}

export function featureSourceGroup(source: string | null) {
  if (source === 'subclass' || source?.startsWith('subclass:')) return 'subclass'
  if (source === 'class' || source?.startsWith('class:')) return 'class'
  if (source?.includes('background')) return 'background'
  if (source === 'feat' || source?.startsWith('feat:')) return 'feat'
  return 'other'
}
