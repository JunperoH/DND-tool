import { Search } from 'lucide-react'

export function CharacterFilters({ label, query, onQuery, options, selected, onSelect }: {
  label: string; query: string; onQuery: (query: string) => void
  options: Array<{ id: string; label: string; count: number }>
  selected: string; onSelect: (id: string) => void
}) {
  return <div className="mb-5 space-y-3">
    <label className="v3-search">
      <Search size={17} aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={label} value={query} onChange={event => onQuery(event.target.value)} />
    </label>
    <div className="v3-chips" role="group" aria-label={label}>
      {options.filter(option => option.id === selected || option.count > 0).map(option => <button type="button" key={option.id} aria-pressed={selected === option.id} onClick={() => onSelect(option.id)}>
        {option.label} <small>{option.count}</small>
      </button>)}
    </div>
  </div>
}
