import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, calls to /api and /uploads are sent to the Node server on port 5000.
// This means the React code can always use relative URLs like /api/auth/login.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:5000',
      '/uploads': 'http://localhost:5000',
    },
  },
});
