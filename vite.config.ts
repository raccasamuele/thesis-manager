import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/** Limite del file distribuito: Claude lo legge per intero prima di pubblicarlo (PLAN §8). */
const BUDGET_BYTES = 300 * 1024;
const OUT_DIR = "dist";
const OUT_NAME = "thesis-manager.html";

/**
 * Dopo la build: rinomina index.html, lo trasforma in un frammento senza doctype/html/head/body
 * (la pubblicazione aggiunge lo scheletro, come per lo spike) e controlla il budget.
 */
function artifactOutput(): Plugin {
  return {
    name: "thesis-manager-artifact-output",
    apply: "build",
    closeBundle() {
      const src = resolve(OUT_DIR, "index.html");
      const dst = resolve(OUT_DIR, OUT_NAME);
      if (!existsSync(src)) return;
      renameSync(src, dst);
      let html = readFileSync(dst, "utf8");
      html = html
        .replace(/<!doctype html>/i, "")
        .replace(/<html[^>]*>|<\/html>/gi, "")
        .replace(/<head>|<\/head>/gi, "")
        .replace(/<body[^>]*>|<\/body>/gi, "")
        .replace(/<meta charset="[^"]*"\s*\/?>/i, "")
        .replace(/<meta name="viewport"[^>]*>/i, "")
        .trim() + "\n";
      writeFileSync(dst, html);
      const size = Buffer.byteLength(html);
      const kb = (size / 1024).toFixed(1);
      if (size > BUDGET_BYTES) {
        throw new Error(`${OUT_NAME} pesa ${kb} KB: supera il budget di ${BUDGET_BYTES / 1024} KB.`);
      }
      console.log(`\n  ${OUT_NAME}: ${kb} KB su ${BUDGET_BYTES / 1024} KB di budget\n`);
    },
  };
}

export default defineConfig({
  base: "./",
  build: {
    outDir: OUT_DIR,
    target: "es2022",
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    reportCompressedSize: false,
  },
  plugins: [viteSingleFile({ removeViteModuleLoader: true }), artifactOutput()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
