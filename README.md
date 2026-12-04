# herdr-claude

Claude Code in [Herdr](https://herdr.dev): switch accounts, see plan usage, and get your
sessions back after a reboot.

Switch the Claude Code account from the Herdr tab bar and keep
working in the same conversations. A chip at the top right shows the account Claude
Code is logged in as; click it and pick another account. Running Claude Code
re-reads its credentials file, so every running Claude uses the new account from its
next request, with no restart. Restarting with `claude --resume <session>` is there
when you want it. The chip and menu also show each account's plan usage, and Claude
sessions come back by themselves after a reboot.

![Claude account switcher](preview.png)

Accounts are saved in `~/.ai-accounts/claude` by a small nushell script
(`mods/claude-account/scripts/accounts.nu`). Switching swaps only the login in
Claude Code's files, so every account shares one `~/.claude` and its conversation
history.

## Requirements

- Herdr app with herdr-core (`hc`)
- [Claude Code](https://claude.com/claude-code) (`claude auth login`, for adding accounts)
- [nushell](https://www.nushell.sh) 0.114+ as `nu` on PATH

Works on Windows and Linux.

## Install

```sh
git clone https://github.com/youmin1017/herdr-claude
cd herdr-claude
nu sync.nu --install
herdr-app do layout.switch --name main-claude
```

This adds the layout `main-claude` (Herdr's `main` with the account chip in the tab
bar, + right after the tabs, and a one-row sidebar footer: Add machine with a
Settings icon) and the mods `claude-account`, `tabs-claude` and `footer-claude`.
Your own layout is untouched: `ctrl-shift-l` switches back, and deleting the files
removes it.

Then add your accounts: chip > **Manage accounts…**
- **Save current login** stores the account Claude Code is logged in as now.
- **Log in new account** opens a tab running `claude auth login` (browser login) in a
  throwaway config folder, so your current login stays as it is, then saves the new
  account.

## Use

Click the chip, then an account. **After switching** chooses whether Claude
sessions restart too:

| Option | What happens |
|---|---|
| No restart (default) | Every running Claude uses the new account on its next request |
| Restart this | The Claude in the focused terminal is also stopped and resumed |
| Restart all | Every Claude running in Herdr's terminals is stopped and resumed |

Restarting is only needed for what Claude Code loads once at start, such as
claude.ai connectors.

Before switching it saves the current login back into its profile, since
OAuth refresh tokens rotate and an old copy may no longer work.

The palette also has **Claude: Switch account** for the full dialog.

## Usage

- The chip shows the logged-in account's 5-hour usage.
- The menu shows `5h` (the 5-hour session limit) and `wk` (the weekly, 7-day limit)
  next to every account.
- The Usage panel opens with the menu, on its left: each account's limits as bars
  and their reset times. The × or **Hide usage** turns it off, **Show usage** brings
  it back, and the choice is remembered.

Usage is cached in Herdr's shared state (percents and reset times only, no tokens),
shared by the chip, menu and panel: each account is fetched at most every 5 minutes,
a manual refresh at most every 30 seconds, and a rate limit (HTTP 429) keeps the
last numbers, marked stale, and waits 10 minutes.

It's the same data as Claude Code's `/usage`, from Anthropic's OAuth usage endpoint.
The logged-in account uses `~/.claude/.credentials.json`; the others use the
saved copy in `~/.ai-accounts/claude`, so an account whose stored token has expired shows "Token expired"
until you switch to it once. Tokens are sent only to `api.anthropic.com`.
70% and up shows in the `working` color, 90% and up in `blocked`.

## Sessions after a reboot

herdr-core keeps terminals, but when it restarts (reboot, logout, a crash) it gives
each one back as a shell in its last folder, without running its program again, so
Claude is gone. While `main-claude` is open, the tab bar snapshots every 30 seconds
which Claude session runs in which terminal (`~/.ai-accounts/herdr-claude-sessions.json`).
When the core has started again since the snapshot, it types
`claude <flags> --resume <session>` into each recovered shell (or opens a tab in its
space when the terminal isn't a shell in that folder) and shows a toast.

A Claude you exit yourself drops out of the next snapshot, so it isn't brought back.
Turn it off or on with **Resume sessions after reboot** in the chip's menu.

## Command line

The work is done by nushell scripts you can run yourself:

```sh
nu mods/claude-account/scripts/accounts.nu list                # saved accounts
nu mods/claude-account/scripts/accounts.nu save claude work    # save the current login as "work"
nu mods/claude-account/scripts/accounts.nu use claude work     # switch to "work"
nu mods/claude-account/scripts/accounts.nu remove claude work  # forget "work"
nu mods/claude-account/scripts/accounts.nu login claude work   # log in another account as "work"
nu mods/claude-account/scripts/claudes.nu list                 # Claude sessions in herdr terminals
nu mods/claude-account/scripts/claudes.nu restart t29          # stop the Claude in t29 and resume it
nu mods/claude-account/scripts/claudes.nu keep --dry-run       # what a core restart would resume now
```

`accounts.nu` takes a provider so other CLIs can be added later; `claude` is the
only one so far.

Saved accounts hold OAuth tokens in plain files (as Claude Code's own
`~/.claude/.credentials.json` does on Windows and Linux); on Linux they're
written owner-only.

## Caveats

- Credentials live in one shared file, so all Claude sessions switch together;
  one account per terminal isn't possible this way.
- Restarting interrupts a Claude in the middle of a turn.
- Only flags without paths survive a restart (`--model`, `--permission-mode`,
  `--effort`, `--agent`, `--dangerously-skip-permissions`, ...). Process listings
  drop quotes, so path flags such as `--add-dir` are left out.
- Only Claude sessions on the machine running the Herdr app are found; remote
  machines added with `hc machine` aren't handled yet.
- Sessions are snapshotted every 30 seconds and only while `main-claude` is the
  layout, so one started just before a crash, or in another layout, isn't resumed.
- Usage comes from an endpoint Claude Code uses but Anthropic doesn't document; it
  may change.
- `tabs-claude` and `main-claude` are clones of Herdr's own tab bar and layout (from
  0.1.18), so they don't get Herdr's updates to those.

## Developing

Edit the mods in `~/.config/herdr-app/mods/`, check them with
`herdr-app check ~/.config/herdr-app/mods/<name>`, then copy them back here with
`nu sync.nu`.

## License

Apache-2.0. `tabs-claude`, `footer-claude`, the layout and `refresh.svg` are derived
from Herdr's shipped files; see [NOTICE](NOTICE).
