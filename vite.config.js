import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ['zbar-inlined', 'module', 'browser', 'development|production'] },
})
