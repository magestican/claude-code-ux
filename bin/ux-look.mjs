#!/usr/bin/env node
// ux-look: checks and seals the form that `ux-audit --shots <dir>` wrote (lib/look.cjs).
// Usage: node bin/ux-look.mjs <shots dir>
// Exit 0: every picture looked at and shipped. Exit 1: the form is not answered, or a picture got a no. A no counts as
// looked at, so the stop hook does not ask again.
import fs from "node:fs";
import path from "node:path";
import look from "../lib/look.cjs";

const dir = process.argv[2];
if (!dir) { console.error("usage: ux-look <shots dir>"); process.exit(2); }
const file = path.join(dir, look.FORM);
const r = look.check(dir);
if (r.problems.length) {
  console.log(`NOT LOOKED AT YET (${file}):`);
  for (const p of r.problems) console.log(`  ${p}`);
  process.exit(1);
}
const form = JSON.parse(fs.readFileSync(file, "utf8"));
form.sealed = new Date().toISOString();
fs.writeFileSync(file, JSON.stringify(form, null, 2) + "\n");
look.forget(process.env.CLAUDE_CODE_SESSION_ID, dir);
console.log(`looked at ${r.pages} page(s), sealed${r.refused.length ? `; ${r.refused.length} defect(s) you would not ship:` : ": ship"}`);
for (const d of r.refused) console.log(`  FIX ${d}`);
process.exit(r.refused.length ? 1 : 0);
