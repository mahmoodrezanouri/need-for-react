import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // مسیر نسبی تا بازی هم روی دامنه اصلی و هم زیرمسیر GitHub Pages کار کند
  base: './',
  plugins: [react()],
  server: { host: true, port: 5173 },
});
