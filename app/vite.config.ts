import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    proxy: {
      // Use IPv4 explicitly. On Windows, `localhost` can resolve to ::1 and
      // accidentally hit another IPv6-only development service on port 3001.
      '/api': process.env.VITE_API_TARGET || 'http://127.0.0.1:3001',
    },
    // Two things inside this root must never be watched, because chokidar
    // raises an unhandled EBUSY on files that another process holds open,
    // and that error kills the whole dev server:
    //   - ui-v2: Tailwind writes a locked temp file while processing its CSS
    //   - data:  Playwright and the API leave locked browser profiles / DBs
    watch: { ignored: ['**/ui-v2/**', '**/ui-v3/**', '**/data/**', '**/tests/**'] },
  },
})
