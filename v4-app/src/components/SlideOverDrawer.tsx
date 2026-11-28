import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

interface SlideOverDrawerProps {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  headerExtra?: ReactNode
  closeLabel: string
  onClose: () => void
  children: ReactNode
  testId?: string
}

/**
 * Adaptive Combat Workspace Pane:
 * - Wide desktop (>= 1200px): docks cleanly into the middle column between the Action List
 *   and Tactical Dock (v3-style simultaneous visibility, no backdrop blocking left/right columns).
 * - Tablet (768px - 1199px): centered floating sheet with subtle backdrop.
 * - Mobile (< 768px): bottom sheet with handle bar and safe-area padding.
 */
export function SlideOverDrawer({
  open,
  title,
  subtitle,
  headerExtra,
  closeLabel,
  onClose,
  children,
  testId,
}: SlideOverDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    panelRef.current?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <div className="v4-workspace-backdrop" aria-hidden="true" onClick={onClose} />
      <section
        ref={panelRef}
        tabIndex={-1}
        aria-label={typeof title === 'string' ? title : closeLabel}
        data-testid={testId}
        className="v4-center-pane"
      >
        <div className="v4-sheet-handle" aria-hidden="true" />
        <div className="v4-center-pane-header">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-sm font-bold text-foreground sm:text-base">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <button
            type="button"
            className="v4-btn v4-btn--ghost v4-btn--icon !min-h-8 !min-w-8"
            aria-label={closeLabel}
            onClick={onClose}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {headerExtra && (
          <div className="border-b border-border bg-card px-3.5 py-2">
            {headerExtra}
          </div>
        )}
        <div className="v4-center-pane-body">{children}</div>
      </section>
    </>
  )
}
