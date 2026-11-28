import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const v4Root = path.resolve(__dirname)
const appRoot = path.resolve(__dirname, '../app')
const appEntry = path.resolve(appRoot, 'src/main.tsx')
const appRequire = createRequire(path.resolve(appRoot, 'package.json'))

async function loadFromApp(pkg) {
  const resolved = appRequire.resolve(pkg)
  return import(pathToFileURL(resolved).href)
}

export default async function createConfig() {
  const portableBuild = process.env.DND_PORTABLE_BUILD === '1'
  const [{ default: react }, { default: tailwindcss }] = await Promise.all([
    loadFromApp('@vitejs/plugin-react'),
    loadFromApp('@tailwindcss/vite'),
  ])

  const appNodeModulesFallback = {
    name: 'v4-app-node-modules-fallback',
    async resolveId(source, importer) {
      if (!importer || source.startsWith('.') || source.startsWith('/') || source.startsWith('\0') || source.startsWith('virtual:')) {
        return null
      }
      if (importer.replace(/\\/g, '/').startsWith(v4Root.replace(/\\/g, '/'))) {
        return this.resolve(source, appEntry, { skipSelf: true })
      }
      return null
    },
  }

  return {
    root: v4Root,
    publicDir: path.resolve(appRoot, 'public'),
    plugins: [appNodeModulesFallback, react(), tailwindcss(), ...(portableBuild ? [{
      name: 'portable-local-fonts',
      transformIndexHtml: (html) => html.replace(/\s*<link\b[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^\"]*"[^>]*>/g, ''),
    }] : [])],
    resolve: {
      alias: {
        '@v4': path.resolve(v4Root, 'src'),
        '@': path.resolve(appRoot, 'src'),
        '@shared': path.resolve(appRoot, 'shared'),
      },
      dedupe: ['react', 'react-dom', 'react-router-dom', 'react-i18next', 'i18next', 'zustand', 'lucide-react'],
    },
    server: {
      fs: {
        allow: [path.resolve(__dirname, '..')],
      },
      proxy: {
        '/api': process.env.VITE_API_TARGET || 'http://127.0.0.1:3001',
      },
      watch: {
        ignored: ['**/data/**', '**/tests/**'],
      },
    },
    preview: {
      proxy: {
        '/api': process.env.VITE_API_TARGET || 'http://127.0.0.1:3001',
      },
    },
    build: {
      outDir: path.resolve(v4Root, 'dist'),
      emptyOutDir: true,
      license: portableBuild,
    },
  }
}
