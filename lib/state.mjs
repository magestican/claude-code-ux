// --state <file>: a Playwright storage state, so screens that need a signed-in or returning visitor can be audited.
import fs from "node:fs";

export function stateOptions(file) {
  if (!file) return (o) => o;
  if (!fs.existsSync(file)) throw new Error(`--state ${file}: not found`);
  let s;
  try {
    s = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    s = null;
  }
  if (!s || !Array.isArray(s.origins)) throw new Error(`--state ${file}: not a Playwright storage state ({ cookies, origins })`);
  return (o) => ({ ...o, storageState: file });
}
