// Vite build of the frontend with the React plugin (docs/architecture/stack.yaml).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
});
