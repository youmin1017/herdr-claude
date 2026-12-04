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
- "Manage accounts…" (and the palette's "Claude: Switch account") opens a 560x520
  modal dialog: the logged-in account, the profile list with an "Active" pill, the
  three resume options as radio rows with details (terminal, space / tab, session
  id prefix), a warning in `blocked` about Claude sessions that won't restart, a
  name input with "Save current login" and "Log in new account", progress lines,
  and Cancel / "Switch to <name>".

## How it behaves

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
- Profiles are kept by `scripts/accounts.nu` in `~/.ai-accounts`, by provider:
  `accounts.json` (`{ <provider>: { <name>: { email, org } } }`, which the mods read
  directly), `claude/<name>/credentials.json` (`{ claudeAiOauth }`) and
  `claude/<name>/account.json` (`oauthAccount`). Files are written to a temp name
  and renamed over, mode 600 on Linux. One email per profile, one profile per email,
  per provider. `claude` is the only provider; another is a set of `<provider>-*`
  functions (capture, apply, login) added to the script's `match` blocks.
- A switch, in the run window:
  1. `~/.ai-accounts/accounts.json` for the profiles.
  2. Only when restarting, `nu claudes.nu list` finds Claude sessions: each `~/.claude/sessions/<pid>.json`
     with `kind: "interactive"` whose process is alive and named `claude*`; its
     parent chain (`ps -l`) reaches a herdr terminal's pid.
  3. The profile matching the live email is refreshed with
     `nu accounts.nu save claude <name>` (refresh tokens rotate).
  4. `nu accounts.nu use claude <name>`: sets `claudeAiOauth` in `~/.claude/.credentials.json`
     and `oauthAccount` in `~/.claude.json`, keeping every other key of both.
  5. When restarting, for each chosen session, `nu claudes.nu restart <terminal>`: `hc keys <t> ctrl+c`
     twice, up to three rounds, polling the pid every 500ms; then
     `hc send <t> "claude <kept flags> --resume <session>"` when the terminal runs a
     shell, else `herdr-app do tab.new` with that argv in the same space and folder.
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
- "Log in new account" opens a tab running `nu accounts.nu login claude <name>`: `claude auth
  login` with `CLAUDE_CONFIG_DIR` set to a fresh temp folder, so the current login is
  untouched; what it writes is saved as `<name>`, then the folder is deleted. "Save
  current login" runs `nu accounts.nu save claude <name>`. Names: `[A-Za-z0-9_-]{1,32}`.
- Keys: Up/Down move, Enter switches, Esc closes (not while the dialog is busy).

## Built from

- `layouts/main-claude.json`: `layout.clone main` (0.1.18), with the `tabs` block's mod
  set to `tabs-claude` and the `sidebar-footer` block set to `footer-claude`, 44px.
- `mods/tabs-claude`: `mod.clone tabs`, plus `claude-chip.js` (`loadClaudeAccount`,
  `claudeChip`), a 15s `cx.timer.every` poll in `init`, and
  `.child(claudeChip(t, this.claude))` before the window buttons. As in 0.1.20, + follows
  the tabs: the scroller sits in a `flex_initial` div (`overflow_x_scrollbar` fills its
  parent, so it uses `overflow_x_scroll` and an absolute `Scrollbar.horizontal`), then +,
  then a `flex_1` spacer.
- `mods/tabs-claude/keep-claude.js`: `keepClaudes()`, run from `init` and every 30s
  (`cx.timer.every`), `exec`s `claudes.nu keep --terminals <json>` and `notify`s what it
  resumed. `keep` reads the core's start (`hc server status --json`: now - `uptime_ms`);
  a snapshot whose `core` differs by more than 10s is from an earlier core, so its
  sessions not running now are resumed (`hc send` into a recovered shell in the same
  folder, else `tab.new`). Terminals are checked with `hc ls`, not the window's list,
  which can be empty right after a start; a lost terminal not back yet stays `pending`
  for 2 minutes after the core starts. The menu's "Resume sessions after reboot" row
  flips shared `claude-account.keep` (absent = on).
- `mods/footer-claude`: workspace-chrome's footer as one row, "+ Add machine"
  (`mod.open machine-add`) and a Settings icon button (`app.settings`, accent dot when
  `updates().app.ready`); on the rail, both icons side by side, 20px each. The chip's
  `on_mouse_down` keeps its box (`position - local_position`, `bounds` size) for the
  popup's `at`.
- `mods/claude-account`: `main.js` picks a view from `props().view`: `dialog.js`
  (default), `menu.js` (`"menu"`, opened with `openOverlay({kind: "popup"})`),
  `runner.js` (`"run"`, `openOverlay({kind: "window", key: "claude-account-run"})`).
  `usage.js` fetches usage and draws the badges, the bars and `usagePanel`, which the
  menu puts on its left. The chip opens the menu with `frame: "none", width: 648`.
  `lib.js` wraps the nushell scripts; `performSwitch` does the whole switch.
  `mod.json` adds the palette entry.
- `mods/claude-account/scripts/accounts.nu`: `list [provider]`, then `save`, `use`,
  `remove`, `login`, each `<provider> <name>`. JSON out (except the interactive `login`),
  `{"error"}` and exit 1 on failure. `CLAUDE_ACCOUNTS_HOME` replaces the home
  directory, for testing on copies.
- `mods/claude-account/scripts/claudes.nu`: `list` and `restart <terminal>`, JSON out,
  `{"error"}` and exit 1 on failure. The mod passes `--terminals '<json>'` from
  `terminals()` to skip one `hc get` per terminal.
- `herdr` functions: `exec`, `terminals`, `focused`, `agents`, `openOverlay`,
  `closeOverlay`, `notify`, `run`, `shared`, `setShared`, `readTextFile`, `home`,
  `appHome`, `checking`.
- Programs: `nu`, `hc`, `herdr-app`, `claude`.

## Watch out

- Mods can't import files from another mod's folder, so the chip reads the account
  files itself instead of importing `claude-account/lib.js`.
- A popup's tasks are cancelled when it closes; the switch runs in a `window`
  overlay so it survives the menu closing.
- `hc send` from inside a herdr terminal wraps the text as `<hc from="tN">…</hc>`;
  `claudes.nu` hides `HC_TERMINAL_ID` and `HC_SCOPE` before sending.
- `hc ls --json` has no pids; `hc get` per terminal does, but costs about 160ms each.
- nushell: `mut x = null` infers type nothing; declare `mut x: any = null`.
- `~/.claude.json` is large and Claude Code writes it too: change only
  `oauthAccount` and keep the rest as read (a nushell round trip of a 170 KB copy
  came back byte-for-byte the same size and equal after parsing).
- On Windows Herdr starts agents inside `pwsh -NoExit -Command`, whatever
  herdr-core's `shell` says; terminals' first argv is then pwsh, which counts as a shell.
- Flags with path values are dropped on restart: `ps` loses quoting.
- Only this machine's Claude sessions are found.
- The usage endpoint is undocumented and rate limited (it answered 429 after a few
  dozen requests while testing); `percent` is 0 to 100. Cache it.
- A popup's size is fixed when it opens, so the chip always asks for room for both
  cards; with the panel off, the menu is right-aligned in it.
- `fetch` in mods takes `headers`; width strings like `"42%"` work for the bars.

## Done when

- `herdr-app check` passes for `claude-account`, `tabs-claude` and `footer-claude`.
- The chip shows the current saved profile name next to the window buttons.
- The chip shows a percent and the Usage panel beside the menu shows a bar per limit for each
  account with a valid token, matching Claude Code's `/usage`.
- `nu claudes.nu list` lists every Claude running in a herdr terminal with the
  right session id.
- `nu claudes.nu restart <t>` on a Claude started with `--model haiku` brings back
  the same conversation in the same terminal, on a new pid, still with
  `--model haiku`.
- Picking another account in the chip's menu with "No restart" changes
  `~/.claude.json`'s email, the chip shows the new name, and a running Claude's next
  prompt is answered on the new account.
