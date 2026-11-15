import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vite";

function copyRootStaticScript() {
  return {
    name: "copy-root-static-script",
    closeBundle() {
      const src = resolve(process.cwd(), "script.js");
      const dest = resolve(process.cwd(), "dist", "script.js");
      if (existsSync(src) && existsSync(resolve(process.cwd(), "dist"))) {
        copyFileSync(src, dest);
      }
    },
  };
}

export default defineConfig({
  plugins: [copyRootStaticScript()],
  server: {
    port: 3000,
    host: true,
  },
  preview: {
    port: 3000,
    host: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
