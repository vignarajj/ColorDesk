// Test-only access to the repository's own files, for checks that compare what the docs and the
// Rust side claim with what the front end really does.
import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "../..");

export function readRepoFile(path) {
  return readFileSync(join(ROOT, path), "utf8");
}

/** Front-end source files (not tests, not test support), as paths relative to the repository. */
export function listFrontendSources() {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name !== "test-support") walk(full);
      } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
        out.push(relative(ROOT, full));
      }
    }
  };
  walk(join(ROOT, "src"));
  return out;
}

export function repoFileExists(path) {
  return existsSync(join(ROOT, path));
}

export function isExecutable(path) {
  try {
    accessSync(join(ROOT, path), constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
