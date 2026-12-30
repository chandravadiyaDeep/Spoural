import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// GitHub Pages project sites are served under /Spoural/.
// Vite uses the same base path for local builds and production assets.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: "/Spoural/",
});
