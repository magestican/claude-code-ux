#!/usr/bin/env node
// Stop hook: a session that took page screenshots with `ux-audit --shots` may not end its turn before it has opened
// them and answered the form (lib/look.cjs). Reads one small state file, never the transcript. Lets go after 2 blocks
// on the same pictures, so a session that cannot look does not loop. Fails open.
// Test: tests/look.test.mjs
"use strict";
const fs = require("fs");
const look = require("../lib/look.cjs");
const MAX_BLOCKS = 2;

function decide(session) {
  if (!session) return null;
  const open = look.pending(session);
  if (!open.length) return null;
  const f = `${look.stateFile(session)}.blocks`;
  const key = open.map((o) => `${o.entry.dir}|${o.entry.slug}|${o.entry.at}`).join("\n");
  let b = {};
  try { b = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* first block */ }
  const n = b.key === key ? b.n + 1 : 1;
  if (n > MAX_BLOCKS) return null;
  fs.writeFileSync(f, JSON.stringify({ key, n }));
  const dirs = [...new Set(open.map((o) => o.entry.dir.replace(/\\/g, "/")))];
  const lines = open.flatMap((o) => o.problems);
  const bin = require("path").join(__dirname, "..", "bin", "ux-look.mjs").replace(/\\/g, "/");
  return {
    decision: "block",
    reason:
      "[ux-look] You took page screenshots with ux-audit and did not answer for them. The audit measures space; it does " +
      "not see overlapping, cut, faint or missing things (it noticed 1 of 11 planted faults, eyes 11 of 11). Open each " +
      `picture, fill ${look.FORM}, then run: ${dirs.map((d) => `node "${bin}" "${d}"`).join(" ; ")}\n` +
      lines.slice(0, 12).join("\n") + (lines.length > 12 ? `\n... and ${lines.length - 12} more` : ""),
  };
}

if (require.main === module) {
  let raw = "";
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    try {
      const out = decide(JSON.parse(raw || "{}").session_id);
      if (out) process.stdout.write(JSON.stringify(out));
    } catch { /* fail open */ }
    process.exit(0);
  });
}
module.exports = { decide, MAX_BLOCKS };
