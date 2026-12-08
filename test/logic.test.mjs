// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  stem, tokenize, keptFlags, parsePs, parseWinProcs, isClaude, terminalOf, claudeRecord,
  typeIntoShell, resumeArgv, planKeep, settle, formatLike, sameDir, folderLabel,
} from "../mods/claude-account/core/logic.js";

test("stem", () => {
  assert.equal(stem("C:\\Program Files\\PowerShell\\7\\pwsh.exe"), "pwsh");
  assert.equal(stem("/run/current-system/sw/bin/zsh"), "zsh");
  assert.equal(stem("-zsh"), "zsh");
  assert.equal(stem("claude.EXE"), "claude");
  assert.equal(stem(undefined), "");
});

test("tokenize: Windows quoting", () => {
  assert.deepEqual(tokenize('"C:\\Users\\me\\.local\\bin\\claude.exe" --resume 6711f78c', true),
    ["C:\\Users\\me\\.local\\bin\\claude.exe", "--resume", "6711f78c"]);
  assert.deepEqual(tokenize('"C:\\x\\claude.exe"  "--chrome-native-host"', true), ["C:\\x\\claude.exe", "--chrome-native-host"]);
  assert.deepEqual(tokenize('a "b c" d\\"e "f\\\\" ""', true), ["a", "b c", 'd"e', "f\\", ""]);
  assert.deepEqual(tokenize("claude  --model haiku", false), ["claude", "--model", "haiku"]);
});

test("keptFlags", () => {
  const t = tokenize('claude --model haiku --dangerously-skip-permissions --resume x --effort=high --agent "a b" --mcp-config c.json --verbose', true);
  assert.deepEqual(keptFlags(t), ["--model", "haiku", "--dangerously-skip-permissions", "--effort=high", "--verbose"]);
  assert.deepEqual(keptFlags(["claude"]), []);
  assert.deepEqual(keptFlags(["claude", "--model"]), []);
});

test("parsePs: names come from argv[0], so NixOS's .claude-wrapped is claude", () => {
  const ps = parsePs([
    "    422     421 -zsh",
    "  12682   10157 zsh -i",
    "  13035   12682 /etc/profiles/per-user/me/bin/claude --model haiku",
    "garbage",
    "",
  ].join("\n"));
  assert.deepEqual(ps.map((p) => [p.pid, p.ppid, p.name]), [[422, 421, "zsh"], [12682, 10157, "zsh"], [13035, 12682, "claude"]]);
  assert.equal(ps[2].cmd, "/etc/profiles/per-user/me/bin/claude --model haiku");
  assert.deepEqual(ps.filter(isClaude).map((p) => p.pid), [13035]);
});

test("parseWinProcs: one object or a list", () => {
  const one = parseWinProcs('{"ProcessId":5,"ParentProcessId":4,"Name":"claude.exe","CommandLine":"x"}');
  assert.deepEqual(one, [{ pid: 5, ppid: 4, name: "claude", cmd: "x" }]);
  const many = parseWinProcs('[{"ProcessId":1,"ParentProcessId":0,"Name":"System","CommandLine":null},{"ProcessId":2,"ParentProcessId":1,"Name":"pwsh.exe","CommandLine":"pwsh"}]\r\n');
  assert.deepEqual(many.map((p) => [p.pid, p.name, p.cmd]), [[1, "system", ""], [2, "pwsh", "pwsh"]]);
  assert.deepEqual(parseWinProcs(""), []);
});

const procs = [
  { pid: 100, ppid: 1, name: "herdr-core", cmd: "" },
  { pid: 200, ppid: 100, name: "zsh", cmd: "zsh -i" }, // terminal t2
  { pid: 300, ppid: 200, name: "node", cmd: "" },
  { pid: 400, ppid: 300, name: "claude", cmd: "claude --model opus" },
  { pid: 500, ppid: 1, name: "claude", cmd: "claude" }, // outside herdr
];
const terms = [{ address: "t2", pid: 200, argv: ["/bin/sh", "-c", "x"], cwd: "/home/u/p", labels: { "herdr.space": "sp1" } }];

test("terminalOf walks up the parent chain", () => {
  assert.equal(terminalOf(procs, 400, terms)?.address, "t2");
  assert.equal(terminalOf(procs, 500, terms), null);
});

test("claudeRecord", () => {
  const s = { kind: "interactive", sessionId: "abc", cwd: "/home/u/p", name: "fix-bug" };
  assert.deepEqual(claudeRecord(procs[3], s, terms[0], false), {
    terminal: "t2", pid: 400, session: "abc", cwd: "/home/u/p", title: "fix-bug", shell: "sh", space: "sp1", flags: ["--model", "opus"],
  });
  assert.equal(claudeRecord(procs[3], { ...s, kind: "sdk" }, terms[0], false), null);
  assert.equal(claudeRecord(procs[3], null, terms[0], false), null);
  assert.equal(claudeRecord(procs[3], s, null, false), null);
});

test("typeIntoShell and resumeArgv", () => {
  const c = { terminal: "t2", session: "abc", cwd: "C:\\p\\", flags: ["--model", "opus"] };
  assert.equal(typeIntoShell(c, { argv: ["C:\\x\\pwsh.exe"], cwd: "c:/P" }, []), true);
  assert.equal(typeIntoShell(c, { argv: ["claude"], cwd: "c:/P" }, []), false); // not a shell
  assert.equal(typeIntoShell(c, { argv: ["nu"], cwd: "c:/other" }, []), false); // elsewhere
  assert.equal(typeIntoShell(c, { argv: ["nu"], cwd: "c:/P" }, [{ terminal: "t2" }]), false); // busy
  assert.equal(typeIntoShell(c, null, []), false); // terminal gone
  assert.deepEqual(resumeArgv(c), ["claude", "--model", "opus", "--resume", "abc"]);
  assert.equal(sameDir("/a/b/", "/A/B"), true);
});

const A = { terminal: "t1", session: "a" }, B = { terminal: "t-gone", session: "b" }, C = { terminal: "t3", session: "c" };

test("planKeep: same core, nothing lost; snapshot updated", () => {
  const p = planKeep({ old: { core: 1000, sessions: [A] }, running: [A], live: ["t1"], core: 1000, now: 9e5, ask: false });
  assert.deepEqual([p.resume, p.pending, p.asking], [[], [], []]);
  assert.deepEqual(p.snapshot, { core: 1000, at: 9e5, sessions: [A], pending: [], ask: [] });
});

test("planKeep: core restarted -> resume the live ones, drop gone ones after 2 minutes", () => {
  const p = planKeep({ old: { core: 1000, sessions: [A, B] }, running: [], live: ["t1"], core: 500000, now: 900000, ask: false });
  assert.deepEqual(p.resume, [A]);
  assert.deepEqual(p.pending, []);
});

test("planKeep: terminal not back yet within 2 minutes -> pending, then resumed", () => {
  const p1 = planKeep({ old: { core: 1000, sessions: [A] }, running: [], live: [], core: 500000, now: 560000, ask: false });
  assert.deepEqual([p1.resume, p1.pending], [[], [A]]);
  const p2 = planKeep({ old: p1.snapshot, running: [], live: ["t1"], core: 500000, now: 590000, ask: false });
  assert.deepEqual(p2.resume, [A]);
});

test("planKeep: ask keeps asking until settled, even if the terminal goes", () => {
  const p1 = planKeep({ old: { core: 1000, sessions: [A, C] }, running: [], live: ["t1", "t3"], core: 500000, now: 900000, ask: true });
  assert.deepEqual([p1.resume, p1.asking], [[], [A, C]]);
  const p2 = planKeep({ old: p1.snapshot, running: [{ ...C, pid: 9 }], live: ["t3"], core: 500000, now: 930000, ask: true });
  assert.deepEqual(p2.asking, [A]); // C runs again; A's terminal is gone but it's still asked
  // Switched to Auto-resume meanwhile: the asked ones are resumed.
  const p3 = planKeep({ old: p2.snapshot, running: [], live: [], core: 500000, now: 960000, ask: false });
  assert.deepEqual(p3.resume, [A]);
});

test("settle resumes the chosen ones not running, forgets the rest", () => {
  const old = { core: 1, sessions: [], pending: [], ask: [A, C] };
  const s = settle(old, ["a", "c"], [{ ...C }]);
  assert.deepEqual(s.picked, [A]);
  assert.deepEqual(s.snapshot.ask, []);
  assert.deepEqual(settle(old, [], []).picked, []);
});

test("formatLike keeps compact or indented", () => {
  assert.equal(formatLike('{"a":1}', { a: 2 }), '{"a":2}');
  assert.equal(formatLike('{\n  "a": 1\n}', { a: 2 }), '{\n  "a": 2\n}');
  assert.equal(formatLike(null, { a: 2 }), '{\n  "a": 2\n}');
});

test("folderLabel", () => {
  assert.equal(folderLabel("/home/u/projects/app", "/home/u"), "app");
  assert.equal(folderLabel("/home/u/", "/home/u"), "~");
  assert.equal(folderLabel("C:\\Users\\u\\code\\x", "C:\\Users\\u"), "x");
  assert.equal(folderLabel("/", "/home/u"), "/");
  assert.equal(folderLabel(null, "/home/u"), null);
});
