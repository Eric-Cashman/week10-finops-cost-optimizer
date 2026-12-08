import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // Recharts makes the bundle about 670 kB; that is expected for this app.
    chunkSizeWarningLimit: 800,
  },
})
