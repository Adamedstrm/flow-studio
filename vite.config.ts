/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages serves project sites from /<repository>/. The deploy workflow
// sets BASE_PATH from the repository name; local dev uses '/'.
const base = process.env.BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/flow-studio/' : '/');

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
