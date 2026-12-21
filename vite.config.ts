import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Dùng đường dẫn tương đối để hoạt động tốt trên cả GitHub Pages (/ManageTab/) lẫn localhost
  base: './',
  plugins: [react(), tailwindcss()],
});
