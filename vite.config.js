import { defineConfig } from "vite";
import { resolve } from "node:path";

// Base path is "/" for local dev and Netlify.
// For GitHub Pages under https://<user>.github.io/<repo>/, set VITE_BASE="/<repo>/" in CI.
export default defineConfig({
  base: process.env.VITE_BASE || "/",
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        details: resolve(import.meta.dirname, "details.html"),
      },
    },
  },
});
