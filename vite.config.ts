/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages serves this project site from https://<user>.github.io/flow-studio/,
// so every production build uses /flow-studio/ as its base. The dev server uses '/'.
// BASE_PATH overrides both (e.g. BASE_PATH=/ for a custom domain).
const PAGES_BASE = '/flow-studio/';

export default defineConfig(({ command }) => ({
  base: process.env.BASE_PATH || (command === 'build' ? PAGES_BASE : '/'),
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        // Keep third-party code in separate, long-cacheable chunks.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'xyflow', test: /node_modules[\\/]@xyflow[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));
