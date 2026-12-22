import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Servie à la racine de sa propre adresse, jamais sous celle de Nido (voir README, « Pourquoi une adresse à part »).
export default defineConfig({
  base: '/',
  plugins: [react()],
})
