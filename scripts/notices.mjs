// Collect declared licenses and bundled notices from the actual dependency trees.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const read = path => readFileSync(path, "utf8");
const output = ["ColorDesk Manager", read("LICENSE")];
const upstream = JSON.parse(read("scripts/upstream-notices.json"));
const seen = new Set();
const missing = [];
const bindings = [];
const mpl = [];
const covered = new Set([
  "fxhash@0.2.1", "selectors@0.26.0", "selectors@0.41.0",
]);
function collect(dir, name, version, license, file, repo) {
  const id = name + "@" + version;
  if (seen.has(id)) return;
  seen.add(id);
  const files = new Set(readdirSync(dir, { withFileTypes: true })
    .filter(f => f.isFile() && /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(f.name))
    .map(f => f.name));
  if (file) files.add(file);
  const nested = join(dir, "LICENSES");
  if (existsSync(nested)) {
    for (const entry of readdirSync(nested, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".txt")) files.add(join("LICENSES", entry.name));
    }
  }
  output.push("\n" + id + " — " + (license || "see license file"));
  if (!files.size && Object.hasOwn(upstream, id)) {
    output.push(upstream[id].source, upstream[id].notice);
  } else if (!files.size && repo === "https://github.com/madsmtm/objc2" &&
      /^(objc2(-[a-z0-9-]+)?|block2|dispatch2)$/.test(name) &&
      ["0.3.2", "0.6.5", "0.6.2", "0.3.1", "4.1.0", "0.1.1"].includes(version)) {
    bindings.push(id);
    output.push("See shared Objective-C bindings notice below.");
  } else if (!files.size && !covered.has(id)) {
    missing.push(id);
  }
  for (const f of [...files].sort()) output.push(read(join(dir, f)).trim());
}

function visit(dir) {
  const pkg = JSON.parse(read(join(dir, "package.json")));
  if (seen.has(pkg.name + "@" + pkg.version)) return;
  if (dir !== process.cwd()) collect(dir, pkg.name, pkg.version, pkg.license);
  for (const dep of Object.keys(pkg.dependencies ?? {}).sort()) {
    let base = dir;
    while (!existsSync(join(base, "node_modules", dep, "package.json"))) {
      if (base === dirname(base)) throw new Error("Missing dependency " + dep);
      base = dirname(base);
    }
    visit(realpathSync(join(base, "node_modules", dep)));
  }
}
visit(process.cwd());
const metadata = JSON.parse(execFileSync("cargo", [
  "metadata", "--locked", "--format-version", "1",
  "--filter-platform", "aarch64-apple-darwin",
  "--filter-platform", "x86_64-apple-darwin",
], {
  cwd: resolve("src-tauri"), encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
}));
for (const pkg of metadata.packages) {
  if (!pkg.source) continue;
  const dir = dirname(pkg.manifest_path);
  collect(dir, pkg.name, pkg.version, pkg.license, pkg.license_file, pkg.repository);
  output.push("Source: https://crates.io/crates/" + pkg.name + "/" + pkg.version);
  if (pkg.license === "MPL-2.0") mpl.push(pkg.name + "@" + pkg.version +
    " https://crates.io/api/v1/crates/" + pkg.name + "/" + pkg.version + "/download");
  if (pkg.name === "libsqlite3-sys") output.push("SQLite public domain dedication: https://sqlite.org/copyright.html");
  if (pkg.name === "fxhash") output.push(read(join(dir, "lib.rs")).split("\n\n")[0]);
  if (pkg.name === "selectors") output.push(read(join(dir, "lib.rs")).split("*/")[0] + "*/");
  if (pkg.repository === "https://github.com/madsmtm/objc2" && pkg.authors.length) {
    output.push("Project authors: " + pkg.authors.map(a => a.split(" <")[0]).join(", "));
  }
}
if (mpl.length) output.push("Unmodified MPL-2.0 source archives", ...mpl.sort());
if (bindings.length) {
  const family = upstream["objc2-family"];
  output.push("Objective-C bindings (objc2, block2, dispatch2 and framework crates)", family.source, family.notice, ...bindings.sort());
}
if (missing.length) {
  throw new Error("Missing third-party notices: " + missing.join(", "));
}
writeFileSync("src-tauri/NOTICES.txt", output.join("\n\n") + "\n");
