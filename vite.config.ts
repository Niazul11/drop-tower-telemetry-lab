import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    // Almost all of this is Three.js, which every visitor needs at once.
    chunkSizeWarningLimit: 900,
  },
});
