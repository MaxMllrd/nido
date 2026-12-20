import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Parley est servi sous /anglais/ dans le site « Mes ateliers » (diay-ten.vercel.app/anglais/)
export default defineConfig({
  base: '/anglais/',
  plugins: [react()],
})
