const fs = require("node:fs");
const path = require("node:path");
const { defineConfig } = require("vite");

const root = __dirname;
const staticFiles = ["manifest.webmanifest", "sw.js", "icon.svg", "icon-192.png", "icon-512.png"];

module.exports = defineConfig({
  base: "./",
  publicDir: "public",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2020"
  },
  plugins: [{
    name: "copy-sitework-pwa-assets",
    closeBundle() {
      const output = path.join(root, "dist");
      for (const file of staticFiles) {
        const source = path.join(root, file);
        if (!fs.existsSync(source)) throw new Error("Required Sitework asset is missing: " + file);
        fs.copyFileSync(source, path.join(output, file));
      }
    }
  }]
});
