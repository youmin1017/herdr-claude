// Pure logic for finding and resuming Claude Code sessions: no `herdr` imports, so
// `node --test` can run it (test/logic.test.mjs). sessions.js does the I/O.
//
// tab-plus keeps a copy of this folder's logic.js and sessions.js (mods can't
// import each other's files); test/copies.test.mjs checks they're the same.

export const NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;

export const SHELLS = new Set(["nu", "pwsh", "powershell", "bash", "zsh", "fish", "cmd", "sh", "dash", "ksh", "elvish", "xonsh"]);
// Flags kept when Claude starts again. Path-valued flags are left out: on Linux
// `ps` drops the quotes, so a path with spaces can't be told apart from two words.
const BOOL_FLAGS = new Set([
  "--dangerously-skip-permissions", "--allow-dangerously-skip-permissions", "--verbose",
  "--ide", "--chrome", "--no-chrome", "--strict-mcp-config",
]);
const VALUE_FLAGS = new Set(["--model", "--permission-mode", "--effort", "--agent", "--fallback-model"]);
const SAFE = /^[\w.:@+-]+$/;

export const sameEmail = (a, b) => Boolean(a && b && String(a).toLowerCase() === String(b).toLowerCase());

/** A path's last part without .exe, lowercased: "C:\\x\\pwsh.exe" -> "pwsh", "-zsh" -> "zsh". */
export function stem(p) {
  const base = String(p ?? "").split(/[\\/]/).pop() ?? "";
  return base.replace(/^-/, "").replace(/\.exe$/i, "").toLowerCase();
}

/** Splits a command line. Windows follows CommandLineToArgvW's quoting; elsewhere
 *  `ps` has already dropped quotes, so whitespace is all there is. */
export function tokenize(cmd, windows) {
  const s = String(cmd ?? "");
  if (!windows) return s.split(/\s+/).filter(Boolean);
  const out = [];
  let cur = "", has = false, quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\") {
      let n = 0;
      while (s[i] === "\\") { n++; i++; }
      if (s[i] === '"') {
        cur += "\\".repeat(n >> 1);
        if (n & 1) cur += '"'; else quoted = !quoted;
        has = true;
      } else {
        cur += "\\".repeat(n);
        i--;
        has = true;
      }
    } else if (ch === '"') {
      if (quoted && s[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted;
      has = true;
    } else if (!quoted && /\s/.test(ch)) {
      if (has) { out.push(cur); cur = ""; has = false; }
    } else {
      cur += ch;
      has = true;
    }
  }
  if (has) out.push(cur);
  return out;
}

/** The flags of a Claude command line worth keeping on restart. */
export function keptFlags(tokens) {
  const tok = tokens.slice(1);
  const keep = [];
  for (let i = 0; i < tok.length; i++) {
    const a = tok[i];
    const eq = a.indexOf("=");
    if (BOOL_FLAGS.has(a)) keep.push(a);
    else if (eq > 0 && VALUE_FLAGS.has(a.slice(0, eq))) { if (SAFE.test(a.slice(eq + 1))) keep.push(a); }
    else if (VALUE_FLAGS.has(a) && i + 1 < tok.length) { const v = tok[++i]; if (SAFE.test(v)) keep.push(a, v); }
  }
  return keep;
}

/** `ps -eo pid=,ppid=,args=` -> [{pid, ppid, name, cmd}]. */
export function parsePs(stdout) {
  const out = [];
  for (const line of String(stdout ?? "").split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!m) continue;
    const cmd = m[3].trim();
    out.push({ pid: Number(m[1]), ppid: Number(m[2]), name: stem(cmd.split(/\s+/)[0]), cmd });
  }
  return out;
}

/** PowerShell's Win32_Process list as JSON (one object or an array) -> [{pid, ppid, name, cmd}]. */
export function parseWinProcs(stdout) {
  const text = String(stdout ?? "").trim();
  if (!text) return [];
  const raw = JSON.parse(text);
  return (Array.isArray(raw) ? raw : [raw]).map((p) => ({
    pid: Number(p.ProcessId), ppid: Number(p.ParentProcessId), name: stem(p.Name), cmd: p.CommandLine ?? "",
  }));
}

export const isClaude = (p) => p?.name === "claude";

/** The herdr terminal a process runs under: its parent chain (up to 10 steps) reaches the terminal's pid. */
export function terminalOf(procs, pid, terms) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const byTermPid = new Map(terms.map((t) => [t.pid, t]));
  let cur = byPid.get(pid)?.ppid;
  for (let i = 0; i < 10 && cur != null; i++) {
    if (byTermPid.has(cur)) return byTermPid.get(cur);
    cur = byPid.get(cur)?.ppid;
  }
  return null;
}

/** One running Claude: its process, its ~/.claude/sessions/<pid>.json and its terminal. */
export function claudeRecord(proc, session, term, windows) {
  if (!session || session.kind !== "interactive" || !session.sessionId || !term) return null;
  return {
    terminal: term.address,
    pid: proc.pid,
    session: session.sessionId,
    cwd: session.cwd ?? term.cwd ?? null,
    title: session.name ?? null,
    shell: stem(term.argv?.[0]),
    space: term.labels?.["herdr.space"] ?? null,
    flags: keptFlags(tokenize(proc.cmd, windows)),
  };
}

export function sameDir(a, b) {
  const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return norm(a) === norm(b);
}

/** A folder for a tab label: its last part, "~" at home, null without one. */
export function folderLabel(cwd, home) {
  if (!cwd) return null;
  if (home && sameDir(cwd, home)) return "~";
  const parts = String(cwd).replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.at(-1) ?? String(cwd);
}

/** `claude <kept flags> --resume <session>`. */
export const resumeArgv = (c) => ["claude", ...(c.flags ?? []), "--resume", c.session];

/** Whether to type the resume into the terminal's shell (else open a tab): it's a
 *  shell, in the session's folder, without a Claude running in it. */
export function typeIntoShell(c, t, running) {
  if (!t) return false;
  const shell = SHELLS.has(stem(t.argv?.[0]));
  const busy = running.some((r) => r.terminal === c.terminal);
  return shell && !busy && sameDir(t.cwd, c.cwd);
}

/** What to do with the last snapshot now. herdr-core gives a lost kept terminal back as a
 *  shell at the same address without running its program again; a later core start than
 *  the snapshot's means its Claudes died with it.
 *  - A lost session waits for its terminal (`pending`, up to 2 minutes after the core starts).
 *  - With `ask`, ready ones go to `asking` instead of `resume`, and stay there until settled.
 *  - One running again, or whose terminal is gone, is dropped.
 *  Returns {resume, pending, asking, snapshot}. */
export function planKeep({ old, running, live, core, now, ask }) {
  const restarted = old != null && Math.abs((old.core ?? core) - core) > 10000;
  const asked = old?.ask ?? [];
  const askedIds = new Set(asked.map((c) => c.session));
  const earlier = [...(old?.pending ?? []), ...asked, ...(restarted ? old?.sessions ?? [] : [])];
  const runningIds = new Set(running.map((c) => c.session));
  const liveSet = new Set(live);
  const seen = new Set();
  const resume = [], pending = [], asking = [];
  for (const c of earlier) {
    if (runningIds.has(c.session) || seen.has(c.terminal)) continue;
    seen.add(c.terminal);
    // One already waiting on the person may have lost its terminal by now: a tab then.
    if (!liveSet.has(c.terminal) && !askedIds.has(c.session)) {
      if (now - core < 120000) pending.push(c);
      continue;
    }
    (ask ? asking : resume).push(c);
  }
  return { resume, pending, asking, snapshot: { core, at: now, sessions: running, pending, ask: asking } };
}

/** Settles what `planKeep` asked about: the asked sessions in `chosen` that aren't
 *  running again (to resume), and the snapshot with `ask` emptied (the rest forgotten). */
export function settle(old, chosen, running) {
  const ids = new Set(chosen);
  const runningIds = new Set(running.map((c) => c.session));
  const picked = (old?.ask ?? []).filter((c) => ids.has(c.session) && !runningIds.has(c.session));
  return { picked, snapshot: { ...(old ?? {}), ask: [] } };
}

/** JSON as the file had it: compact if it was on one line, else indented by 2. */
export function formatLike(before, value) {
  const compact = typeof before === "string" && before.trim() !== "" && !before.includes("\n");
  return compact ? JSON.stringify(value) : JSON.stringify(value, null, 2);
}
