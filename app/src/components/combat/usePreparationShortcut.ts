import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

export type PreparationShortcut = { spellId: string; sequence: number }

export function usePreparationShortcut(request: PreparationShortcut | undefined, eligible: boolean,
  setPicks: Dispatch<SetStateAction<string[]>>, setConfirmed: Dispatch<SetStateAction<boolean>>) {
  const details = useRef<HTMLDetailsElement>(null)
  const [seen, setSeen] = useState(request?.sequence)
  if (request && request.sequence !== seen) {
    setSeen(request.sequence)
    if (eligible) {
      const id = request.spellId
      setPicks(picks => picks.includes(id) ? picks.filter(pick => pick !== id) : [...picks, id])
      setConfirmed(false)
    }
  }
  useEffect(() => {
    if (!request || !details.current) return
    details.current.open = true
    details.current.querySelector('summary')?.focus({ preventScroll: true })
    details.current.scrollIntoView({ block: 'start' })
  }, [request])
  return details
}
