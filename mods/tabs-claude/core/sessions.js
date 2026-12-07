// Claude Code sessions in this computer's herdr terminals: finding them, restarting
// them on the same session, and bringing them back after herdr-core restarts.
// Windows, Linux and Herdr's WSL mode (where exec, home() and the terminals are
// in the distro). The decisions are in logic.js; this file does the I/O.
//
// A terminal is matched to its session through ~/.claude/sessions/<pid>.json
// (written by Claude Code): that pid's parent chain reaches the terminal's process.
//
// tabs-claude keeps a copy of this file; test/copies.test.mjs checks it's the same.

import { exec, hc, home, readTextFile, writeTextFile, terminals, run, setShared } from "herdr";
import {
  parsePs, parseWinProcs, isClaude, terminalOf, claudeRecord, typeIntoShell,
  resumeArgv, planKeep, settle, formatLike, SHELLS,
} from "./logic.js";

export const isWindows = () => !home().startsWith("/");
const join = (...parts) => parts.join("/");
const message = (e) => String(e?.message ?? e);

/** Reads a JSON file: {text, value}; value is null when the file is absent or broken. */
export async function readJsonText(path) {
  const text = await readTextFile(path).catch(() => null);
  let value = null;
  try { value = text ? JSON.parse(text) : null; } catch {}
  return { text, value };
}

/** Writes JSON over `before` (the text read earlier, null for a new file), formatted
 *  like it. Rejects if the file changed meanwhile. The swap is atomic. */
export async function writeJsonText(path, value, before) {
  await writeTextFile(path, formatLike(before, value), before ?? null);
}

async function hcJson(args) {
  const r = await hc([...args, "--json"]);
  if (r.code !== 0) throw new Error(`hc ${args.join(" ")}: ${(r.stderr || r.stdout).trim()}`);
  return JSON.parse(r.stdout);
}

/** Every process: [{pid, ppid, name, cmd}]. */
async function processes() {
  if (isWindows()) {
    const r = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "[Console]::OutputEncoding = [Text.Encoding]::UTF8; " +
      "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress"]);
    if (r.code !== 0) throw new Error(`Listing processes failed: ${r.stderr.trim()}`);
    return parseWinProcs(r.stdout);
  }
  const r = await exec("ps", ["-eo", "pid=,ppid=,args="]);
  if (r.code !== 0) throw new Error(`ps failed: ${r.stderr.trim()}`);
  return parsePs(r.stdout);
}

async function alive(pid) {
  if (isWindows()) {
    const r = await exec("tasklist.exe", ["/FI", `PID eq ${pid}`, "/NH", "/FO", "CSV"]);
    return r.stdout.includes(`"${pid}"`);
  }
  return (await exec("ps", ["-p", String(pid)])).code === 0;
}

/** This computer's live herdr terminals with their pids. The window's list can be
 *  empty right after it opens; then they're asked of the core. */
async function herdrTerminals() {
  const known = terminals()
    .filter((t) => t.state === "live" && !String(t.address).includes("/") && t.pid)
    .map(({ address, pid, argv, cwd, labels }) => ({ address, pid, argv, cwd, labels }));
  if (known.length) return known;
  const ls = await hcJson(["ls"]);
  const got = await Promise.all(ls.terminals.filter((t) => t.state === "live")
    .map((t) => hcJson(["get", t.address]).catch(() => null)));
  return got.filter((t) => t?.pid != null);
}

/** Straight from the core: the window's list can lag right after a restart. */
async function liveAddresses() {
  return (await hcJson(["ls"])).terminals.filter((t) => t.state === "live").map((t) => t.address);
}

/** Interactive Claude Code sessions running in herdr terminals:
 *  [{terminal, pid, session, cwd, title, shell, space, flags}]. */
export async function findClaudes() {
  const procs = await processes();
  const claudes = procs.filter(isClaude);
  if (!claudes.length) return [];
  const terms = await herdrTerminals();
  const win = isWindows();
  const found = await Promise.all(claudes.map(async (p) => {
    const term = terminalOf(procs, p.pid, terms);
    if (!term) return null;
    const { value } = await readJsonText(join(home(), ".claude", "sessions", `${p.pid}.json`));
    return claudeRecord(p, value, term, win);
  }));
  return found.filter(Boolean);
}

/** Starts `claude <kept flags> --resume <session>`: typed into the terminal's shell,
 *  or else in a new tab of its space, in the session's folder. */
async function startResumed(c, inShell) {
  const argv = resumeArgv(c);
  if (inShell) {
    const r = await hc(["send", c.terminal, argv.join(" ")]);
    if (r.code !== 0) throw new Error(`${c.terminal}: hc send failed: ${(r.stderr || r.stdout).trim()}`);
    return { terminal: c.terminal, session: c.session, argv, how: "send" };
  }
  if (!c.space) throw new Error(`${c.terminal}: no space to open a tab in`);
  run("tab.new", { space: c.space, folder: c.cwd, argv, focus: false });
  return { terminal: c.terminal, session: c.session, argv, how: "tab" };
}

/** Ends the Claude in `terminal` (Ctrl+C until its process is gone) and starts it again
 *  on the same session. `sleep` is the view's cx.sleep. */
export async function restartIn(terminal, sleep) {
  const c = (await findClaudes()).find((x) => x.terminal === terminal);
  if (!c) throw new Error(`No running Claude in ${terminal}`);
  // Ctrl+C clears a draft, interrupts a turn, then a second one exits.
  let gone = false;
  for (let round = 0; round < 3 && !gone; round++) {
    await hc(["keys", terminal, "ctrl+c"]);
    await sleep(200);
    await hc(["keys", terminal, "ctrl+c"]);
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      if (!(await alive(c.pid))) { gone = true; break; }
    }
  }
  if (!gone) throw new Error(`Claude in ${terminal} did not exit, pid ${c.pid}`);
  // Claude as the terminal's own program closed its pane on exit: a new tab then.
  const inShell = SHELLS.has(c.shell);
  if (inShell) await sleep(500); // let the shell draw its prompt
  return startResumed(c, inShell);
}

async function resumeLost(c, running, live) {
  try {
    const t = live.includes(c.terminal) ? await hcJson(["get", c.terminal]) : null;
    return await startResumed(c, typeIntoShell(c, t, running));
  } catch (e) {
    return { terminal: c.terminal, session: c.session, error: message(e) };
  }
}

const snapshotPath = () => join(home(), ".ai-accounts", "herdr-claude-sessions.json");

/** Shared "claude-account.saved": what the last snapshot holds, for the menu's hint.
 *  `home` tells Windows' snapshot from WSL's (Herdr's shared state is the app's). */
export const SAVED_KEY = "claude-account.saved";

/** Snapshots which session runs in which terminal and, when herdr-core has started
 *  since the last snapshot, resumes the Claudes it lost (see planKeep). With `ask`
 *  they're returned under `ask` instead, for the person to choose (then `decide`).
 *  Resolves with {resumed, ask, running, pending}. */
export async function keep({ ask = false } = {}) {
  const status = await hcJson(["server", "status"]);
  const now = Date.now();
  const core = now - status.uptime_ms;
  const { text, value: old } = await readJsonText(snapshotPath());
  const running = await findClaudes();
  const live = await liveAddresses();
  const plan = planKeep({ old, running, live, core, now, ask });
  const resumed = [];
  for (const c of plan.resume) resumed.push(await resumeLost(c, running, live));
  // Another window or `decide` wrote it meanwhile: the next run catches up.
  const saved = await writeJsonText(snapshotPath(), plan.snapshot, text).then(() => true, () => false);
  if (saved) setShared(SAVED_KEY, { home: home(), at: now, sessions: running.map((c) => c.title ?? c.session.slice(0, 8)) });
  return { resumed, ask: plan.asking, running: running.length, pending: plan.pending.length };
}

/** Settles the sessions `keep({ask: true})` is waiting on: resumes those in `ids`
 *  (session ids) and forgets the rest. Resolves with [{terminal, how} | {terminal, error}]. */
export async function decide(ids) {
  const { text, value: old } = await readJsonText(snapshotPath());
  if (!old) return [];
  const running = await findClaudes();
  const live = await liveAddresses();
  const { picked, snapshot } = settle(old, ids, running);
  // Written first, so a keep running meanwhile doesn't resume them a second time.
  await writeJsonText(snapshotPath(), snapshot, text);
  const resumed = [];
  for (const c of picked) resumed.push(await resumeLost(c, running, live));
  return resumed;
}
