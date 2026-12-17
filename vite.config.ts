import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages serves this project from /<repository>/. The deploy workflow
// passes the real path, so a fork or rename needs no code change.
const base = `/${(process.env.BASE_PATH ?? 'sprintlane').replace(/^\/+|\/+$/g, '')}/`.replace(
  '//',
  '/',
)

export default defineConfig(({ mode }) => ({
  base,
  plugins: [react()],
  build: { outDir: mode === 'e2e' ? 'dist-e2e' : 'dist', target: 'es2022' },
}))
