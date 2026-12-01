# Herdr Claude account switcher

Switch the Claude Code account from the [Herdr](https://herdr.dev) tab bar and keep
working in the same conversations. A chip at the top right shows the account Claude
Code is logged in as; click it, pick another account, and the Claude sessions you
choose are stopped and started again with `claude --resume <session>` on the new
account.

![Claude account switcher](preview.png)

Accounts are stored and switched by [aisw](https://github.com/burakdede/aisw) in
its `shared` state mode, so every account shares one `~/.claude` and its
conversation history.

## Requirements

- Herdr app with herdr-core (`hc`)
- [Claude Code](https://claude.com/claude-code)
- [aisw](https://github.com/burakdede/aisw) 0.3+ (`cargo install aisw`)
- [nushell](https://www.nushell.sh) 0.114+ as `nu` on PATH

Works on Windows and Linux.

## Install

```sh
git clone https://github.com/youmin1017/herdr-claude-account
cd herdr-claude-account
nu sync.nu --install
herdr-app do layout.switch --name main-claude
```

This adds the layout `main-claude` (Herdr's `main` with the account chip in the tab
bar) and the mods `claude-account` and `tabs-claude`. Your own layout is untouched:
`ctrl-shift-l` switches back, and deleting the files removes it.

Then add your accounts: chip > **Manage accounts…**
- **Save current login** stores the account Claude Code is logged in as now.
- **Log in new account** opens a tab running `aisw add claude <name>` (browser login).

## Use

Click the chip, then an account. **After switching, resume** chooses which Claude
sessions restart on the new account:

| Option | What happens |
|---|---|
| This terminal | The Claude in the focused terminal is resumed |
| All | Every Claude running in Herdr's terminals is resumed |
| None | Only the account changes; Claude sessions started later use it |

Before switching it saves the current login back into its aisw profile, since
OAuth refresh tokens rotate and an old copy may no longer work.

The palette also has **Claude: Switch account** for the full dialog.

## Command line

The process work is a nushell script you can run yourself:

```sh
nu mods/claude-account/scripts/claudes.nu list          # Claude sessions in herdr terminals
nu mods/claude-account/scripts/claudes.nu restart t29   # stop the Claude in t29 and resume it
```

## Start Claude in nushell (Windows)

On Windows, Herdr starts agents from the + menu inside PowerShell. To get nushell
there instead, add this to `~/.config/herdr-app/programs.json`:

```json
{ "programs": { "claude": { "run": ["nu", "-e", "claude"] } } }
```

## Caveats

- Credentials live in one shared file. Claude sessions you don't restart keep the
  old account in memory and may write it back when they refresh their token, so
  **All** is the safest option.
- A Claude in the middle of a turn is interrupted.
- Only flags without paths survive a restart (`--model`, `--permission-mode`,
  `--effort`, `--agent`, `--dangerously-skip-permissions`, ...). Process listings
  drop quotes, so path flags such as `--add-dir` are left out.
- Only Claude sessions on the machine running the Herdr app are found; remote
  machines added with `hc machine` aren't handled yet.
- `tabs-claude` and `main-claude` are clones of Herdr's own tab bar and layout, so
  they don't get Herdr's updates to those.

## Developing

Edit the mods in `~/.config/herdr-app/mods/`, check them with
`herdr-app check ~/.config/herdr-app/mods/<name>`, then copy them back here with
`nu sync.nu`.

## License

Apache-2.0. `tabs-claude`, the layout and `refresh.svg` are derived from Herdr's
shipped files; see [NOTICE](NOTICE).
