import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // The LAN preview can serve frontend files only, even in a larger Git worktree.
    fs: { allow: [fileURLToPath(new URL('.', import.meta.url))] },
    // During development, forward /api/* to the FastAPI backend so the
    // browser only talks to the Vite server (no CORS setup needed).
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
