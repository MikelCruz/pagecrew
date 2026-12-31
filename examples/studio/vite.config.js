import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// pagecrew is not listed here: the tests add the plugin themselves.
export default defineConfig({
  plugins: [react()],
});
