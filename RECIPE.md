# Claude account switcher

Herdr's default window with a Claude account chip at the right end of the tab bar,
just left of the window buttons. It names the account Claude Code is logged in as;
clicking it lists the saved accounts, and picking one switches Claude Code to it.
Running Claude sessions pick up the new account on their next request; restarting
them with `--resume` is optional. Plan usage shows on the chip, in the menu and in a
Usage panel beside the menu.

![Claude account switcher](preview.png)

## What you see

- The whole window is Herdr's `main` layout (spaces and agents sidebar, tab bar,
  panes as cards, status bar).
- Sidebar, under Agents: an Editors list, chrome background, 1px border on top. A
  41px heading "Editors" (11.5px, medium, dim) with the count after it (11px, dim)
  when there are any. One 30px row per pane running an editor (8px side padding,
  8px radius, 9px gap): the program's icon (16px; Neovim, Emacs and nano use
  devicon v2.18.0's full-color `<name>-original.svg` (nano: `nano-plain.svg`, as the
  original's wordmark is unreadable at 16px), shipped in `mods/editors/icons/`; the
  others keep Herdr's one-color glyph, drawn in the program's `tile` color when that
  has 3:1 contrast with `chrome`, else in `foreground`), the file it has open (else
  its folder, `~` at home), then `· <folder>` in dim (`· <space>` when the row shows the
  folder), the machine for a remote one (10px, dim), and a 7px dim dot when Vim's
  title says the buffer has unsaved changes (tooltip "Unsaved changes"). Focused
  pane: selected background; hover: hover background; tooltip: the full folder.
  On the rail, 26px rows with only the icon (15px) and a tooltip.
- Tab bar, right end, before minimize/maximize/close: a 26px-high chip, 8px side
  padding, 6px radius, chrome background, muted 12px text: the Claude icon
  (`icons/claude.svg`, 14px), the saved profile name (else the email's local part,
  else "Claude"), the account's 5-hour usage as `13%` (11px; dim, `working` from 70%,
  `blocked` from 90%), truncated at 220px, and a 12px chevron-down in dim. Hover: hover
  background, foreground text.
- Clicking it opens a frameless 648px popup like a popover anchored bottom right: its
  top 4px under the chip, its right edge on the chip's (clamped into the window),
  its content right-aligned: the Usage panel (340px) and, 8px to its right, the menu
  (300px), tops aligned. Each is its own card: popover background, 1px border, 8px
  radius, large shadow. The menu:
  - "Claude account" (11px, dim) over the logged-in email (11.5px, muted).
  - One 40px row per saved profile: a 14px check in `done` on the current account,
    the name (12.8px, medium) over the email (11px, muted), and on the right
    `5h 8%  wk 94%` (10.5px, colored like the chip; "…" while loading, "usage n/a"
    on error, "rate limited" while backing off). The keyboard row is `selected`, hover is `hover`.
  - "After switching" and a three-part segmented control: No restart (default),
    Restart this, Restart all; one line of explanation under it.
  - "After a reboot" and Ask (default) / Auto-resume / Off, the same kind of
    control, with one line of explanation. Unless Off, a 22px row under it: a check
    (`done`, or dim before the first snapshot), "Saved N Claude sessions · 12s ago"
    (10.5px, muted, truncated; tooltip: their titles; "Sessions not saved yet" before
    one), and a small bordered "Save now" button (spinner and "Saving…" while it runs;
    an error replaces the text in `blocked`). The menu redraws every 5s so the age
    stays current.
  - "Show usage" / "Hide usage" with a clock icon, and "Manage accounts…" with a
    settings icon.
- The Usage panel is drawn unless shared `"claude-account.usage.shown"` is `false`
  (× and "Hide usage" set it, "Show usage" clears it, without closing the menu):
  "Claude usage" with refresh and × icons; one card per account (surface, 8px radius, accent border on
  the active one, "Active" pill) with a row per limit: label, "resets in 4h 25m",
  the percent, and a 5px bar under it (accent, `working` from 70%, `blocked` from
  90%), and "stale" in `working` when the numbers are old; a footnote "Updated 3m ago ·
  cached 5 min".
- Picking an account opens a 440x190 window: a spinner (`working`) and
  "Switching Claude to "<name>"", the last five progress lines, and a note that
  running Claude sessions are stopped with Ctrl+C and resumed. On success a check
  in `done`, a toast, and the window closes after 1.2s; on failure an `x` in
  `blocked`, the error in `blocked`, and a Close button.
- The resume dialog (after herdr-core restarted, on Ask; modal, 520x420): "Resume
  Claude sessions?", a line on why, one row per stopped session (a checkbox, its title
  over space · folder, the terminal on the right), "Always resume without asking
  (Auto-resume)", Skip and "Resume N". Enter resumes, Esc closes for now.
- "Log in new account" opens a 440x150 window: a spinner, "Logging in "<name>"", a
  line saying to finish in the new tab, and Cancel; a check and "Saved." when done.
- "Manage accounts…" (and the palette's "Claude: Switch account") opens a 560x520
  modal dialog: the logged-in account, the profile list with an "Active" pill, the
  three resume options as radio rows with details (terminal, space / tab, session
  id prefix), a warning in `blocked` about Claude sessions that won't restart, a
  name input with "Save current login" and "Log in new account", progress lines,
  and Cancel / "Switch to <name>".

## How it behaves

- Editors are panes whose `program.key` is `nvim`, `vim`, `vi`, `hx`, `helix`,
  `emacs`, `nano`, `micro`, `kak` or `kakoune`, in space, tab, pane order. The file
  comes from the terminal's title: Vim/Neovim's `set title` (`main.js + (~/src) -
  NVIM`; `+` is unsaved) or the shell's command line (`nvim main.js`, the last
  non-flag argument). A title that is the terminal's address (`t13`), a path,
  `user@host`, or the program's name names no file. A pane someone renamed shows its
  name. Clicking a row runs `pane.focus {pane}`.
- The `editors` block sizes itself to its rows (`layout.resize {id: "editors", px}`):
  41 + 30 per row + 8, at most 6 rows before it scrolls; the heading alone (41px)
  when there are none; on the rail 26 per row + 8, or 0.

- The chip reads `~/.claude.json` (`oauthAccount.emailAddress`) and matches it
  against the `claude` emails in `~/.ai-accounts/accounts.json` every 15 seconds.
  Right after a switch it shows shared `"claude-account.current"` until the next
  poll.
- The restart choice is shared `"claude-account.restart"`: `none` (default),
  `this`, `all`.
- Running Claude Code re-reads `~/.claude/.credentials.json` when it changes, so
  rewriting it alone switches every running session. Tested: with a private
  `CLAUDE_CONFIG_DIR`, an invalid token written under a running Claude gave
  "Login expired" on the next prompt, and another account's valid token then made
  the same process answer again.
- Profiles are kept by `core/accounts.js` in `~/.ai-accounts`: `accounts.json`
  (`{ claude: { <name>: { email, org } } }`, which the mods read directly),
  `claude/<name>/credentials.json` (`{ claudeAiOauth }`) and `claude/<name>/account.json`
  (`oauthAccount`). Every write is `writeTextFile(path, text, <text read just before>)`:
  atomic, and refused if the file changed meanwhile, then redone on fresh text (up to
  3 tries). Secret files are chmod 600 and `~/.ai-accounts` 700 on Linux when created.
  JSON keeps the file's style: one line stays compact, else 2-space indent (Claude
  Code's `~/.claude.json` round-trips byte for byte). One email per profile, one
  profile per email.
- A switch, in the run window:
  1. `~/.ai-accounts/accounts.json` for the profiles.
  2. Only when restarting, `findClaudes()` (`core/sessions.js`): every process
     (`ps -eo pid=,ppid=,args=` on Linux, PowerShell's `Get-CimInstance
     Win32_Process` on Windows), those named `claude` (from argv[0], so NixOS's
     `.claude-wrapped` counts), each one's `~/.claude/sessions/<pid>.json` with
     `kind: "interactive"`, and a parent chain reaching a herdr terminal's pid.
  3. The profile matching the live email is refreshed with `saveLive` (refresh
     tokens rotate).
  4. `useProfile`: sets `claudeAiOauth` in `~/.claude/.credentials.json` and
     `oauthAccount` in `~/.claude.json`, keeping every other key of both.
  5. When restarting, for each chosen session, `restartIn(terminal)`: `hc keys <t>
     ctrl+c` twice, up to three rounds, checking the pid every 500ms (`ps -p` /
     `tasklist`); then `hc send <t> "claude <kept flags> --resume <session>"` when the
     terminal runs a shell, else `run("tab.new")` with that argv in the same space and
     folder.
- Usage: `GET https://api.anthropic.com/api/oauth/usage` with `Authorization: Bearer
  <access token>` and `anthropic-beta: oauth-2025-04-20`. Its `limits` list
  (`kind` session / weekly_all / weekly_opus / weekly_sonnet, `percent`,
  `resets_at`) is used, else `five_hour` / `seven_day` `utilization`. The logged-in
  account's token comes from `~/.claude/.credentials.json`, the others' from
  `~/.ai-accounts/claude/<name>/credentials.json`; expired tokens are reported,
  never refreshed. All views share the cache in shared `"claude-account.usage"`
  (`{ [email]: { limits, at, error?, stale?, retryAt? } }`): an entry is refetched
  when older than 5 minutes (30 seconds on a manual refresh); HTTP 429 keeps the old
  limits with `stale` and sets `retryAt` 10 minutes ahead.
- "Log in new account" opens the `login` window (440x150, key
  `claude-account-login`) and a tab running `claude auth login` with
  `CLAUDE_CONFIG_DIR` set to `~/.ai-accounts/.login-<name>-<time>` (`env ...` on
  Linux, `powershell.exe -Command "$env:CLAUDE_CONFIG_DIR = '...'; claude auth
  login"` on Windows), so the current login is untouched. The window checks the
  folder every 2s for `.credentials.json` with a token and `.claude.json` (or
  `.config.json`) with `oauthAccount`, saves them as `<name>`, deletes the folder
  (`rm -rf` / `rmdir /s /q`) and closes; Cancel deletes it too; it gives up after 10
  minutes. "Save current login" runs `saveLive`. Names: `[A-Za-z0-9_-]{1,32}`.
- Keys: Up/Down move, Enter switches, Esc closes (not while the dialog is busy).

## Built from

- `layouts/main-claude.json`: `layout.clone main` (0.1.18), with the `tabs` block's mod
  set to `tab-plus` and the `sidebar-footer` block set to `footer-claude`, 44px, and
  an `editors` block (`mod: editors`, 41px) after `agents` in `sidebar-lists`.
- `mods/editors`: one view in `main.js`; `core/logic.js` (pure: `isEditor`,
  `parseTitle`, `editorRows`, `blockHeight`) is tested by `test/editors.test.mjs`.
  It reads `panes()`, `spaces()` and `home()`, and resizes only when it is the
  layout's `editors` block, only when the height changes, and not under `checking()`.
- `mods/tab-plus`: `mod.clone tabs`, plus `claude-chip.js` (`loadClaudeAccount`,
  `claudeChip`), a 15s `cx.timer.every` poll in `init`, and
  `.child(claudeChip(t, this.claude))` before the window buttons. As in 0.1.20, + follows
  the tabs: the scroller sits in a `flex_initial` div (`overflow_x_scrollbar` fills its
  parent, so it uses `overflow_x_scroll` and an absolute `Scrollbar.horizontal`), then +,
  then a `flex_1` spacer. A tab nobody renamed whose program isn't an agent (Neovim,
  a shell) is labeled with its pane's folder (`folderLabel(cwd, home())`: the last
  part, `~` at home) instead of the program name; the program icon stays. A Neovim
  tab's icon is devicon's color logo (`mods/tab-plus/neovim.svg`, a copy of
  `mods/editors/icons/neovim.svg`) instead of the table's muted glyph.
- `mods/tab-plus/keep-claude.js`: `keepClaudes()`, run from `init` and every 30s
  (`cx.timer.every`), calls `keep()` from its copy of `core/sessions.js` and `notify`s
  what it resumed. `keep` reads the core's start (`hc server status --json`: now -
  `uptime_ms`); `planKeep` (`core/logic.js`) treats a snapshot whose `core` differs by
  more than 10s as from an earlier core, so its sessions not running now are resumed
  (`hc send` into a recovered shell in the same folder, else `tab.new`). Terminals are
  checked with `hc ls`, not the window's list, which can be empty right after a start;
  a lost terminal not back yet stays `pending` for 2 minutes after the core starts.
  The menu's "After a reboot" segmented control sets shared `claude-account.keep`:
  `ask` (absent), `auto` (Auto-resume; `true` too), `off` (`false` too). With `ask`,
  `keep({ask: true})` starts nothing: the lost sessions go to the snapshot's `ask`
  list and come back each run until settled, and the tab bar opens claude-account's
  `resume` dialog (modal, 520x420) once per Herdr start for a given set. The dialog
  calls `decide(ids)`, which empties `ask` first and then resumes those (Skip sends
  `[]`), with shared `claude-account.resume.deciding` set meanwhile so the 30s
  snapshot waits. An asked session whose terminal is gone opens in a new tab.
  Each snapshot written sets shared `claude-account.saved` (`{ home, at, sessions:
  [title] }`); the menu shows it only when `home` is this `home()`, since Windows and
  WSL mode share the app's shared state. "Save now" runs the same `keep()` (with `ask`
  unless Auto-resume).
- `mods/footer-claude`: workspace-chrome's footer as one row, "+ Add machine"
  (`mod.open machine-add`) and a Settings icon button (`app.settings`, accent dot when
  `updates().app.ready`); on the rail, both icons side by side, 20px each. The chip's
  `on_mouse_down` keeps its box (`position - local_position`, `bounds` size) for the
  popup's `at`.
- `mods/claude-account`: `main.js` picks a view from `props().view`: `dialog.js`
  (default), `menu.js` (`"menu"`, opened with `openOverlay({kind: "popup"})`),
  `runner.js` (`"run"`, `openOverlay({kind: "window", key: "claude-account-run"})`),
  `login.js` (`"login"`) and `resume.js` (`"resume"`). `usage.js` fetches usage and
  draws the badges, the bars and `usagePanel`, which the menu puts on its left. The
  chip opens the menu with `frame: "none", width: 648`. `lib.js` is what the views
  call; `performSwitch` does the whole switch. `mod.json` adds the palette entry.
- `mods/claude-account/core/`: `logic.js` (pure: parsing process lists and command
  lines, kept flags, `planKeep`, `settle`, JSON style; no `herdr` import, so
  `node --test` runs it), `sessions.js` (`findClaudes`, `restartIn`, `keep`,
  `decide`) and `accounts.js` (`profiles`, `saveLive`, `useProfile`,
  `removeProfile`, the login steps). `tab-plus/core/` holds copies of `logic.js`
  and `sessions.js`; `test/copies.test.mjs` fails when they differ.
- `herdr` functions: `exec`, `hc`, `terminals`, `focused`, `agents`, `openOverlay`,
  `closeOverlay`, `notify`, `run`, `shared`, `setShared`, `readTextFile`,
  `writeTextFile`, `home`, `spaces`, `checking`.
- Programs: `hc`, `claude`; `ps` and `chmod`/`rm` on Linux, `powershell.exe`,
  `tasklist.exe` and `cmd.exe` on Windows.

## Watch out

- The program table has no "editor" kind (only `agent` and `shell`), so the editor
  keys are listed in `mods/editors/core/logic.js`. An editor missing from Herdr's
  table shows as `program`; it needs a `programs.json` entry under one of those keys.
- A terminal whose program never set a title is titled with its address (`t13`).

- Mods can't import files from another mod's folder, so the chip reads the account
  files itself, and tab-plus carries copies of `core/logic.js` and
  `core/sessions.js`.
- Mods have no `setTimeout`: anything that waits takes the view's `cx.sleep`.
- `run()` returns nothing, so a `tab.new` that fails isn't seen by the caller (Herdr
  shows a toast).
- A popup's or dialog's tasks are cancelled when it closes; the switch and the login
  run in `window` overlays so they survive.
- `hc send` from inside a herdr terminal wraps the text as `<hc from="tN">…</hc>`;
  the mods run `hc` from the app, which isn't a herdr terminal.
- `hc ls --json` has no pids; `hc get` per terminal does, but costs about 160ms each.
  `terminals()` has them already; `hc get` is the fallback when it's still empty.
- `~/.claude.json` is large (about 200 KB) and Claude Code writes it too: change only
  `oauthAccount`, keep the rest as read, and write against the text just read.
  `readTextFile` stops at 1 MiB; past that, the write is refused rather than lost.
- `writeTextFile` creates missing folders, makes new files 644 (hence the chmod), and
  keeps an existing file's mode when it replaces it. With `null` it refuses to
  overwrite an existing file.
- On Windows Herdr starts agents inside `pwsh -NoExit -Command`, whatever
  herdr-core's `shell` says; terminals' first argv is then pwsh, which counts as a shell.
- Flags with path values are dropped on restart: Linux `ps` loses quoting (Windows
  command lines keep it, but the same flags are kept on both).
- A Claude waiting on its folder-trust prompt has no `~/.claude/sessions/<pid>.json`
  yet, so it isn't found until that's answered.
- Only this machine's Claude sessions are found.
- In Herdr's WSL mode `exec`, `hc`, `home()`, the files and the terminals are all in
  the distro; only `appHome()` stays on Windows, and nothing here needs it.
- The usage endpoint is undocumented and rate limited (it answered 429 after a few
  dozen requests while testing); `percent` is 0 to 100. Cache it.
- A popup's size is fixed when it opens, so the chip always asks for room for both
  cards; with the panel off, the menu is right-aligned in it.
- `fetch` in mods takes `headers`; width strings like `"42%"` work for the bars.

## Done when

- `herdr-app check` passes for `claude-account`, `tab-plus`, `footer-claude` and
  `editors`, and `node --test` passes.
- Opening `nvim -c "set title" README.md` in a new tab adds a "README.md · <folder>"
  row under Editors within a second; clicking it focuses that pane.
- The chip shows the current saved profile name next to the window buttons.
- The chip shows a percent and the Usage panel beside the menu shows a bar per limit for each
  account with a valid token, matching Claude Code's `/usage`.
- `~/.ai-accounts/herdr-claude-sessions.json` lists every Claude running in a herdr
  terminal with the right session id within 30 seconds.
- Restarting a Claude started with `--model haiku` brings back the same conversation
  in the same terminal, on a new pid, still with `--model haiku`.
- Picking another account in the chip's menu with "No restart" changes
  `~/.claude.json`'s email, the chip shows the new name, and a running Claude's next
  prompt is answered on the new account.
