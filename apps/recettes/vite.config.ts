import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Adresse de l'appli dans le site Nido (ex. diay-ten.vercel.app/recettes/).
export default defineConfig({
  base: '/recettes/',
  plugins: [react()],
  // En local, le kit commun et la connexion viennent du site en ligne.
  server: { proxy: { '/ateliers': { target: 'https://diay-ten.vercel.app', changeOrigin: true } } },
})
