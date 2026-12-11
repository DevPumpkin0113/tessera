import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 다른 Tauri 프로젝트(기본 포트 1420)와 동시에 개발 서버를 띄울 수 있게 포트를 따로 쓴다.
const DEV_PORT = 1430;

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: "127.0.0.1",
    port: DEV_PORT,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
