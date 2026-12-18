import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// base './' : GitHub Pages의 저장소 주소(/lab-attendance/) 아래에서도 동작합니다.
export default defineConfig({
  base: './',
  plugins: [react()]
});
