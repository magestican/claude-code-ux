import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stateOptions } from "../lib/state.mjs";

test("no --state leaves the context options as they are", () => {
  const o = { viewport: { width: 390, height: 664 } };
  assert.deepEqual(stateOptions(null)(o), o);
});

test("--state adds the storage state file to every context", () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ux-state-")), "s.json");
  fs.writeFileSync(f, JSON.stringify({ cookies: [], origins: [] }));
  const withState = stateOptions(f);
  assert.equal(withState({ isMobile: true }).storageState, f);
  assert.equal(withState({ isMobile: true }).isMobile, true);
});

test("a missing or broken state file is refused before any page loads", () => {
  assert.throws(() => stateOptions(path.join(os.tmpdir(), "no-such-ux-state.json")), /not found/);
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "ux-state-")), "bad.json");
  fs.writeFileSync(f, "{");
  assert.throws(() => stateOptions(f), /not a Playwright storage state/);
});
