import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    // host: true 同时监听 IPv4 / IPv6 与局域网网卡，
    // 避免出现「localhost 能开、127.0.0.1 打不开」这类地址坑；
    // 也方便用平板/另一台电脑打开编辑器核对。
    host: true,
    port: 5178,
    strictPort: true,
    open: false
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 2000
  }
})
