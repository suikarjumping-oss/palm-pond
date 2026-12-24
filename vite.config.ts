import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
    // 沒有測試在看樣式；載入 CSS 只會讓 getByRole 慢一倍多，CPU 忙時超時。
    css: false,
  },
});
