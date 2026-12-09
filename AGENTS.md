# AGENTS.md

Herdr mods and a layout: Claude Code account switching, plan usage and session
resume, plus general tweaks (folder names on terminal tabs, an Editors list). New
features go in their own mod under `mods/`. Everything is plain JavaScript
run by Herdr's mod runtime (`gpui-kit` views, the `herdr` module); there is no build
step and no npm dependencies.

## Read first

- **Herdr's own agent guide:** `AGENTS.md` in the Herdr app home
  (`~/.config/herdr-app/`, or `%USERPROFILE%\.config\herdr-app` when Herdr runs on
  Windows/WSL). It documents the mod API, layouts, `herdr-app check`, `herdr-app shot`
  and the `herdr.d.ts` / `gpui-kit.d.ts` types. Don't guess APIs; look them up there.
- **[RECIPE.md](RECIPE.md):** the full spec of what the person sees and how it
  behaves. Keep it in sync when behavior or UI changes.
- **[README.md](README.md):** user-facing; keep it short (features list first).

## Layout

```
layouts/main-claude.json     Herdr's `main` layout + the chip, + button and footer
mods/claude-account/         the account mod; one mod, several views picked by props().view
  main.js                    dispatches: (none) dialog · menu · run · resume · login
  dialog.js menu.js usage.js runner.js resume.js login.js   the views
  lib.js                     re-exports for the views
  core/logic.js              pure decisions, no `herdr` imports (unit-tested)
  core/sessions.js           finding/restarting/resuming Claude sessions (I/O)
  core/accounts.js           saving and switching logins (I/O)
mods/tab-plus/               clone of Herdr 0.1.18's tab bar
  claude-chip.js             the account chip (reads the files itself)
  keep-claude.js             session snapshot every 30s and resume after core restart
  core/logic.js, core/sessions.js   COPIES of claude-account's, see below
mods/footer-claude/          one-row sidebar footer (Add machine + Settings)
mods/editors/                sidebar list of panes running an editor (nvim, vim, hx…)
  core/logic.js              pure: which panes, their labels, the block's height
test/                        node --test suites
sync.sh / sync.ps1           copy between this repo and the Herdr app home
```

## Rules

- **Mods can't import each other's files.** `tab-plus/core/{logic,sessions}.js`
  must be byte-identical to `claude-account/core/`. Edit the `claude-account` ones,
  then `cp mods/claude-account/core/{logic,sessions}.js mods/tab-plus/core/`.
  `test/copies.test.mjs` enforces this, and that `tab-plus/neovim.svg` is
  `editors/icons/neovim.svg`.
- Put decisions in `core/logic.js` (pure, testable with node) and keep I/O in
  `sessions.js` / `accounts.js`.
- No outside interpreters or tools: the same code must run on Windows, Linux and
  Herdr's WSL mode (where `exec` and `home()` are in the distro).
- Writes to Claude Code's files touch only the login keys (`claudeAiOauth` in
  `~/.claude/.credentials.json`, `oauthAccount` in `~/.claude.json`), keep
  formatting, and back off if Claude Code wrote the file meanwhile.
- Tokens only ever go to `api.anthropic.com`. The usage cache in shared state holds
  percents and reset times, never tokens.
- Shared state keys are prefixed `claude-account.` (e.g. `.restart`, `.keep`,
  `.usage`, `.usage.shown`, `.current`).
- Don't commit files Herdr writes itself: `gpui-kit.d.ts`, `jsconfig.json`, `*.error`.

## Workflow

1. Edit in the repo and install with `sh sync.sh --install` (or
   `.\sync.ps1 -Install`), or edit in the Herdr app home and pull back with
   `sh sync.sh`. Neither direction deletes files.
2. `herdr-app check <app-home>/mods/<name>` for every mod you touched. Herdr
   hot-reloads mods; also try it in the app.
3. `node --test` (or `npm test`) must pass.
4. For UI changes, look at the result with `herdr-app shot <file.png>`. Under WSL
   call the Windows binary (`herdr-app.exe`) and write to a Windows path.

## Screenshot

`preview.png` (used by README.md and RECIPE.md) shows the chip's menu and Usage
panel. Never commit real account names or emails in it: use placeholder accounts
(e.g. `work` / `personal`, `you@company.com` / `you@gmail.com`).
