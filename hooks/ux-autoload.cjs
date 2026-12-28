#!/usr/bin/env node
// Puts the UX skill into the session once, when the prompt is about a website or UI, or when the session edits a UI file.
// State: one marker file per session in the OS temp dir. Any error prints nothing and exits 0.
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..").replace(/\\/g, "/");
const SKILL = path.join(__dirname, "..", "skills", "ux", "SKILL.md");

const PROMPT_UI = /\b(web ?sites?|web ?pages?|sites?|pages?|landing|home ?page|mobile|iphone|android|phones?|tablet|layout|header|footer|hero|banner|menus?|nav(igation|bar)?|buttons?|css|tailwind|ui|ux|responsive|screens?|scroll(ing)?|real ?estate|spacing|padding|margins?|fonts?|clutter(ed)?|looks? cheap|dark mode|light mode|tabs?|cards?|modal|dialog|popup|screenshot|breadcrumbs?|sidebar|dashboard|admin (ui|panel)|front ?end|component|style ?sheet|redesign|game ?(ui|ux|menus?|logos?|brand(ing)?|design|screens?)|hud|title ?screens?|pause ?(menu|screen)|key ?art|logos?)\b/i;

const UI_EXT = /\.(css|scss|sass|less|styl|html?|jsx|tsx|vue|svelte|astro|njk|hbs|handlebars|ejs|liquid|pug|mdx|erb|twig)$/i;
const UI_DIR = /(^|\/)(components?|layouts?|pages?|views?|ui|styles?|templates?|widgets?|partials|app|public\/js|src\/client|assets\/js)\//i;
const CODE_EXT = /\.(m?[jt]sx?|cjs)$/i;
const IGNORE = /(^|\/)(node_modules|dist|build|out|coverage|\.git|tests?|__tests__|e2e|docs|\.claude\/skills|\.claude\/hooks)\/|\.(test|spec)\.[mc]?[jt]sx?$|\.md$/i;

function isUiFile(file) {
  if (!file) return false;
  const f = String(file).replace(/\\/g, "/");
  if (IGNORE.test(f)) return false;
  if (UI_EXT.test(f)) return true;
  return CODE_EXT.test(f) && UI_DIR.test(f);
}

function body(text) {
  return String(text).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
}

// Pure decision, exported for the test. Returns { reason } or null.
function decide(payload) {
  const ev = payload.hook_event_name || (payload.prompt != null ? "UserPromptSubmit" : "PostToolUse");
  if (ev === "UserPromptSubmit") {
    return PROMPT_UI.test(String(payload.prompt || "")) ? { ev, reason: "the request is about a website or UI" } : null;
  }
  if (ev === "PostToolUse") {
    const input = payload.tool_input || {};
    const file = input.file_path || input.notebook_path;
    return isUiFile(file) ? { ev, reason: `this session edits a UI file (${path.basename(file)})` } : null;
  }
  return null;
}

function build(ev, reason, skillText) {
  return {
    hookSpecificOutput: {
      hookEventName: ev,
      additionalContext:
        `[ux-autoload] UX skill loaded because ${reason}. Follow it; measure with ux-audit before and after:\n\n` +
        body(skillText).replaceAll("${CLAUDE_PLUGIN_ROOT}", ROOT),
    },
  };
}

function markerPath(sessionId) {
  const d = path.join(os.tmpdir(), "ux-autoload");
  fs.mkdirSync(d, { recursive: true });
  return path.join(d, String(sessionId || "nosession").replace(/[^\w.-]/g, "_"));
}

function main() {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    try {
      const payload = JSON.parse(raw || "{}");
      const d = decide(payload);
      if (!d) return process.exit(0);
      const mark = markerPath(payload.session_id);
      if (fs.existsSync(mark)) return process.exit(0);
      const out = build(d.ev, d.reason, fs.readFileSync(SKILL, "utf8"));
      fs.writeFileSync(mark, new Date().toISOString());
      process.stdout.write(JSON.stringify(out));
    } catch {
      /* fail open */
    }
    process.exit(0);
  });
}

if (require.main === module) main();
module.exports = { decide, isUiFile, build, body, SKILL, PROMPT_UI };
