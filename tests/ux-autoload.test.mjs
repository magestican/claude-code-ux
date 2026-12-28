import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const hook = require("../hooks/ux-autoload.cjs");
const HOOK = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1")), "..", "hooks", "ux-autoload.cjs");

test("a request about a page loads it", () => {
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "There is a lot of wasted space on mobile" }));
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "Redesign this website, it looks cheap" }));
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "fix the routing in both websites" }));
});

test("a request with nothing about a UI does not", () => {
  assert.equal(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "Write five songs for a winter party" }), null);
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "those look like website designs, not game screens" }));
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "make the Lanternfall title screen and the HUD" }));
  assert.ok(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "design a new logo for Lanternfall" }));
  assert.equal(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "make new music for the game" }), null);
  assert.equal(hook.decide({ hook_event_name: "UserPromptSubmit", prompt: "Which CPU is fastest for rendering" }), null);
});

test("UI files load it, other files do not", () => {
  const yes = [
    "D:/work/site/src/styles/site.css",
    "D:\\work\\site\\src\\components\\Header.astro",
    "/repo/apps/landing/src/components/ContactModal.tsx",
    "/repo/src/pages/index.html",
    "/repo/src/layouts/base.njk",
    "/repo/web-engine/ui/menu.js",
  ];
  const no = [
    "/repo/src/lib/sun.js",
    "/repo/docs/BACKLOG.md",
    "/repo/node_modules/x/style.css",
    "/repo/tests/layout.test.mjs",
    "/repo/src/components/Header.test.tsx",
    "/repo/scripts/deploy.ps1",
  ];
  for (const f of yes) assert.ok(hook.isUiFile(f), f);
  for (const f of no) assert.equal(hook.isUiFile(f), false, f);
  assert.ok(hook.decide({ hook_event_name: "PostToolUse", tool_input: { file_path: yes[0] } }));
});

test("the injected text is the skill body, without frontmatter", () => {
  const out = hook.build("UserPromptSubmit", "test", fs.readFileSync(hook.SKILL, "utf8"));
  const ctx = out.hookSpecificOutput.additionalContext;
  assert.match(ctx, /The first phone screen/);
  assert.doesNotMatch(ctx, /CLAUDE_PLUGIN_ROOT/);
  assert.doesNotMatch(ctx, /^---/m);
  assert.equal(out.hookSpecificOutput.hookEventName, "UserPromptSubmit");
});

test("end to end: once per session, then silent", () => {
  const sid = `ux-test-${process.pid}-${Date.now()}`;
  const run = () => spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: sid, prompt: "the menu overlaps on mobile" }),
    encoding: "utf8",
  });
  const first = run();
  assert.equal(first.status, 0);
  assert.match(JSON.parse(first.stdout).hookSpecificOutput.additionalContext, /ux-audit/);
  const second = run();
  assert.equal(second.stdout, "");
  fs.rmSync(path.join(os.tmpdir(), "ux-autoload", sid), { force: true });
});

test("fails open on garbage", () => {
  const r = spawnSync(process.execPath, [HOOK], { input: "{not json", encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, "");
});
