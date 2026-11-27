import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Use relative asset paths so the built dist/ works seamlessly on both
  // root domains (Cloudflare Pages / Vercel / Nginx) and repo subpaths (GitHub Pages).
  base: './',
  plugins: [tailwindcss()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
