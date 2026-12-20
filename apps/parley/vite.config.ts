import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relatif : fonctionne sur GitHub Pages (/english-games/) comme en local
export default defineConfig({
  base: './',
  plugins: [react()],
})
