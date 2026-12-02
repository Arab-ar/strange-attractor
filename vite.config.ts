import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Никаких CSS-фреймворков: весь HUD на собственном CSS, чтобы ничего не отваливалось.
// На Pages сайт живёт в подпапке репозитория, локально — привычный '/'.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === 'production' ? '/attractor-observatory/' : '/',
  server: { host: true, port: 5173 },
  build: { target: 'es2020' },
}));