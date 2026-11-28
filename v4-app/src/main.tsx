import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/i18n'
import '@v4/styles/v4-theme.css'
import { ThemeProvider } from '@v4/context/ThemeContext'
import { ToastProvider } from '@v4/context/ToastContext'
import AppV4 from '@v4/AppV4'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ToastProvider>
        <AppV4 />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
)
