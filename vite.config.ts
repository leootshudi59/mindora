/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // vendor code changes rarely: keep it in long-lived chunks, separate from the app
        codeSplitting: {
          groups: [
            // react-dom/server is only used (lazily) by the exporters: it must not join the startup chunk
            { name: 'react', test: (id: string) => /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id) && !/server/.test(id), priority: 20 },
            { name: 'data', test: /node_modules[\\/](dexie|zustand)[\\/]/, priority: 10 },
          ],
        },
      },
    },
  },
  test: {
    // Pure logic runs in Node; files that need a DOM opt in with `// @vitest-environment jsdom`.
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
