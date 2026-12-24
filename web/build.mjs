import { build } from "vite";
import { cpSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
await build({
  root: "web",
  base: "./",
  configFile: false,
  build: { outDir: "../dist/studio", emptyOutDir: true, assetsDir: "studio" },
});
const assets = readdirSync("dist/studio/studio").map((x) => "./studio/" + x);
cpSync("dist/studio", "docs", { recursive: true });
writeFileSync(
  "docs/sw.js",
  "const assets=" +
    JSON.stringify(assets) +
    ";\n" +
    readFileSync("web/worker.js", "utf8"),
);
