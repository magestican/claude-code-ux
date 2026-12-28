// Whole-app on purpose, one test: that ux-audit --shots calls the look at all cannot be seen lower down.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import look from "../lib/look.cjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ux-look-"));

test("ux-audit --shots writes the form, prints the ask and remembers it for the session", async () => {
  const srv = http.createServer((q, s) => { s.setHeader("content-type", "text/html"); s.end("<h1>Price today</h1><p>One number and why it moved.</p>"); });
  await new Promise((r) => srv.listen(0, r));
  const d = tmp();
  const state = tmp();
  let out = "";
  const p = spawn(process.execPath, ["bin/ux-audit.mjs", `http://localhost:${srv.address().port}/`, "--no-brand", "--shots", d], { env: { ...process.env, UX_LOOK_STATE: state, CLAUDE_CODE_SESSION_ID: "s" } });
  p.stdout.on("data", (c) => (out += c));
  await new Promise((r) => p.on("close", r));
  srv.close();
  assert.match(out, /LOOK: not looked at yet/);
  assert.equal(look.check(d).problems.length, 2);
  assert.equal(JSON.parse(fs.readFileSync(path.join(state, "s.json"), "utf8")).length, 1);
});
