import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertCircle, CheckCircle2, Info, Sparkles, X } from 'lucide-react'

export type ToastTone = 'info' | 'success' | 'warning' | 'danger' | 'arcane'

export interface ToastOptions {
  title: string
  detail?: string
  tone?: ToastTone
  durationMs?: number
  actionLabel?: string
  onAction?: () => void
}

interface ToastItem extends ToastOptions {
  id: string
  tone: ToastTone
}

interface ToastContextValue {
  pushToast: (options: ToastOptions) => string
  dismissToast: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timers = useRef<Map<string, number>>(new Map())

  const dismissToast = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer) {
      window.clearTimeout(timer)
      timers.current.delete(id)
    }
    setToasts(prev => prev.filter(item => item.id !== id))
  }, [])

  const pushToast = useCallback((options: ToastOptions) => {
    const id = crypto.randomUUID()
    const item: ToastItem = { ...options, id, tone: options.tone ?? 'info' }
    setToasts(prev => [...prev.slice(-3), item])
    const duration = options.durationMs ?? 3800
    if (duration > 0) {
      const timer = window.setTimeout(() => dismissToast(id), duration)
      timers.current.set(id, timer)
    }
    return id
  }, [dismissToast])

  useEffect(() => {
    const map = timers.current
    return () => {
      for (const timer of map.values()) window.clearTimeout(timer)
      map.clear()
    }
  }, [])

  const iconFor = (tone: ToastTone) => {
    switch (tone) {
      case 'success': return <CheckCircle2 size={16} aria-hidden="true" />
      case 'danger':
      case 'warning': return <AlertCircle size={16} aria-hidden="true" />
      case 'arcane': return <Sparkles size={16} aria-hidden="true" />
      default: return <Info size={16} aria-hidden="true" />
    }
  }

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div className="v4-toast-stack" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map(toast => (
          <div key={toast.id} className="v4-toast" data-tone={toast.tone} role="status">
            <span className="v4-toast-icon">{iconFor(toast.tone)}</span>
            <div className="v4-toast-copy">
              <strong>{toast.title}</strong>
              {toast.detail && <p>{toast.detail}</p>}
            </div>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                className="v4-toast-action"
                onClick={() => {
                  toast.onAction?.()
                  dismissToast(toast.id)
                }}
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              className="v4-toast-close"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(toast.id)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
