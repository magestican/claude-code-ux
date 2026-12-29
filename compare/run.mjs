// Builds the same three pages with plain Claude Code and with this plugin, several times each.
// Usage: node compare/run.mjs <empty output dir> [--runs 3] [--at-once 3] [--model claude-opus-5-6] [--effort high] [--only tool-raw-1]
// Uses your own Claude Code login and usage. Then: node compare/measure.mjs <the same dir>
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const plugin = path.dirname(here);
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const runs = +opt("--runs", 3), atOnce = +opt("--at-once", 3);
const model = opt("--model", "claude-opus-5-6"), effort = opt("--effort", "high"), only = opt("--only", null);
const out = args[0] && path.resolve(args[0]);
if (!out) { console.error("usage: node compare/run.mjs <empty output dir>"); process.exit(2); }

const queue = [];
for (let n = 1; n <= runs; n++) for (const task of fs.readdirSync(path.join(here, "tasks"))) for (const side of ["raw", "ux"]) queue.push({ task, side, n, name: `${task}-${side}-${n}` });

function one(job) {
  const dir = path.join(out, job.name), log = path.join(out, `${job.name}.jsonl`);
  if (fs.existsSync(log)) return Promise.resolve(console.log(`${job.name}: already run, kept`)); // a run is never thrown away for a better one
  fs.mkdirSync(dir, { recursive: true });
  const from = path.join(here, "tasks", job.task);
  for (const f of fs.readdirSync(from)) if (f !== "prompt.txt") fs.copyFileSync(path.join(from, f), path.join(dir, f));
  // no user settings, user CLAUDE.md, memory or MCP servers on either side; the plugin is the only difference
  const a = ["-p", "--model", model, "--effort", effort, "--setting-sources", "project", "--strict-mcp-config", "--no-session-persistence",
    "--permission-mode", "acceptEdits", "--allowedTools", "Bash,Read,Write,Edit,Glob,Grep,Skill", "--output-format", "stream-json", "--verbose"];
  if (job.side === "ux") a.push("--plugin-dir", plugin);
  const env = { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" };
  for (const k of Object.keys(env)) if (/^(CLAUDECODE|CLAUDE_CODE_SESSION_ID|CLAUDE_CODE_ENTRYPOINT)$/.test(k)) delete env[k];
  const started = Date.now();
  return new Promise((done) => {
    const p = spawn("claude", a, { cwd: dir, env, shell: process.platform === "win32" && !process.env.CLAUDE_EXE ? true : false });
    const w = fs.createWriteStream(`${log}.part`);
    p.stdout.pipe(w);
    p.stderr.on("data", (d) => process.stderr.write(`${job.name}: ${d}`));
    p.stdin.end(fs.readFileSync(path.join(from, "prompt.txt"), "utf8"));
    p.on("close", (code) => w.end(() => {
      fs.renameSync(`${log}.part`, log);
      console.log(`${job.name}: exit ${code}, ${Math.round((Date.now() - started) / 1000)} s, page ${fs.existsSync(path.join(dir, "index.html")) ? "made" : "MISSING"}`);
      done();
    }));
  });
}
fs.mkdirSync(out, { recursive: true });
const todo = queue.filter((j) => !only || j.name === only);
await Promise.all(Array.from({ length: atOnce }, async () => { for (let j = todo.shift(); j; j = todo.shift()) await one(j); }));
