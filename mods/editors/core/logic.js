// Pure decisions for the Editors list: no `herdr` imports, unit-tested with node.

/** Program-table keys (programs.json) that count as editors. An editor missing from
 *  Herdr's table shows as "program"; give it an entry there with one of these keys. */
export const EDITORS = new Set(["nvim", "vim", "vi", "hx", "helix", "emacs", "nano", "micro", "kak", "kakoune"]);

export const isEditor = (program) => EDITORS.has(program?.key);

export function sameDir(a, b) {
  const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
  return norm(a) === norm(b);
}

/** A folder for a label: its last part, "~" at home, null without one. */
export function folderLabel(cwd, home) {
  if (!cwd) return null;
  if (home && sameDir(cwd, home)) return "~";
  const parts = String(cwd).replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.at(-1) ?? String(cwd);
}

// Drops the trailing " (folder)" of a Vim title; the folder may hold parentheses itself.
function dropFolder(s) {
  if (!s.endsWith(")")) return s;
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === ")") depth++;
    else if (s[i] === "(" && --depth === 0) return /\s/.test(s[i - 1] ?? "") ? s.slice(0, i).trimEnd() : s;
  }
  return s;
}

const base = (p) => String(p).replace(/\\/g, "/").replace(/\/+$/, "").split("/").filter(Boolean).at(-1) ?? null;

/** The file an editor's terminal title names, and whether it has unsaved changes.
 *  Reads Vim/Neovim's `set title` ("main.js + (~/src) - NVIM") and a shell's
 *  command-line title ("nvim main.js"). Anything else (the shell's folder,
 *  "user@host: ~", the program's own name) names no file. */
export function parseTitle(title, program) {
  const none = { file: null, modified: false };
  let s = String(title ?? "").trim();
  if (!s) return none;
  const words = new Set([program?.key, program?.name].filter(Boolean).map((w) => w.toLowerCase()));

  const vim = s.match(/^(.*?)\s+-\s+g?n?vim$/i);
  if (vim) {
    s = dropFolder(vim[1]);
    const flags = s.match(/\s+([+=-]+)$/);
    const modified = Boolean(flags?.[1].includes("+"));
    if (flags) s = s.slice(0, flags.index);
    s = s.trim();
    if (!s || /^\[.*\]$/.test(s)) return { file: null, modified };
    return { file: base(s) ?? s, modified };
  }

  // "nvim -O a.js b.js": the last argument that isn't a flag.
  const [cmd, ...args] = s.split(/\s+/);
  if (args.length && words.has(base(cmd)?.toLowerCase())) {
    const last = args.filter((a) => !a.startsWith("-") && !a.startsWith("+")).at(-1);
    if (!last || last === "." || last === "..") return none;
    return { file: base(last), modified: false };
  }

  if (words.has(s.toLowerCase())) return none;
  if (/^[~/]|^[A-Za-z]:[\\/]/.test(s) || /\S@\S/.test(s)) return none;
  return { file: s, modified: false };
}

/** The list's rows, in space, tab, pane order: every terminal pane running an editor.
 *  Each reads "file · folder", or "folder · space" when the title names no file. */
export function editorRows(panes, spaces, home) {
  const tabs = new Map();
  for (const sp of spaces ?? []) for (const tab of sp.tabs ?? []) tabs.set(tab.id, { space: sp, tab });
  const order = new Map([...tabs.keys()].map((id, i) => [id, i]));
  const rows = (panes ?? [])
    .filter((p) => p.terminal && isEditor(p.program))
    .map((p, i) => {
      const where = tabs.get(p.tab);
      // A terminal whose program set no title is titled with its address ("t13").
      const untitled = p.title === p.terminal || p.title === p.terminal.split("/").at(-1);
      const { file, modified } = parseTitle(untitled ? "" : p.title, p.program);
      const folder = folderLabel(p.cwd, home);
      const name = p.name || file || folder || p.program.name;
      const detail = p.name || file ? folder : (where?.space.name ?? null);
      return {
        pane: p.pane,
        terminal: p.terminal,
        program: p.program,
        name,
        detail: detail && detail !== name ? detail : null,
        modified,
        focused: Boolean(p.focused),
        cwd: p.cwd ?? null,
        // A terminal on another machine (`vps/t7`) says which.
        machine: p.terminal.includes("/") ? p.terminal.split("/")[0] : null,
        at: [order.get(p.tab) ?? Infinity, i],
      };
    });
  rows.sort((a, b) => a.at[0] - b.at[0] || a.at[1] - b.at[1]);
  return rows.map(({ at, ...r }) => r);
}

/** Full-color logos this mod ships, from devicon v2.18.0 (`<name>-original.svg`;
 *  nano's `nano-plain.svg`, the original being a wordmark unreadable at 16px),
 *  by program-table key. Paths in the app home. Others use the table's icon. */
const DEVICON = { nvim: "neovim", emacs: "emacs", nano: "nano" };
export const LOGOS = Object.fromEntries(Object.entries(DEVICON).map(([k, v]) => [k, `mods/editors/icons/${v}.svg`]));

/** How to draw a program's icon: `{ picture }` (a full-color image), `{ glyph, color }`
 *  (a one-color glyph in the brand color, see glyphColor), or null without one. */
export function iconOf(program, bg, fallback) {
  const logo = LOGOS[program?.key];
  if (logo) return { picture: logo };
  if (!program?.icon) return null;
  return program.tint ? { glyph: program.icon, color: glyphColor(program, bg, fallback) } : { picture: program.icon };
}

// "#rgb", "#rrggbb" or "#rrggbbaa" (alpha ignored) as [r, g, b] 0-255, else null.
function rgb(hex) {
  const m = String(hex ?? "").trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1].slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const ch = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

/** WCAG contrast ratio of two hex colors (1 to 21), or null if either isn't one. */
export function contrast(a, b) {
  const x = rgb(a), y = rgb(b);
  if (!x || !y) return null;
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
}

/** A one-color glyph's color: the program's brand color (its `tile`) when it stands
 *  out from the background (3:1, as for icons), else `fallback`. */
export function glyphColor(program, bg, fallback) {
  const c = program?.tile;
  return c && (contrast(c, bg) ?? 0) >= 3 ? c : fallback;
}

export const HEADER = 41;
export const ROW = 30;
export const RAIL_ROW = 26;
export const MAX_ROWS = 6;

/** The block's height for `n` rows: the heading alone when empty, at most MAX_ROWS
 *  rows before the list scrolls. On the rail there is no heading. */
export function blockHeight(n, rail = false) {
  const shown = Math.min(n, MAX_ROWS);
  if (rail) return shown ? shown * RAIL_ROW + 8 : 0;
  return HEADER + (shown ? shown * ROW + 8 : 0);
}
