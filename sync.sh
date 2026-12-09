#!/bin/sh
# Copies the layout and mods between this repo and a Herdr app home.
#
#   sh sync.sh            # Herdr -> repo (after editing the mods in place)
#   sh sync.sh --install  # repo -> Herdr (install on a new machine)
#
# The Herdr home is $HERDR_APP_HOME, else ~/.config/herdr-app. Under WSL it's the
# Windows one (%USERPROFILE%\.config\herdr-app through /mnt/...), since the Herdr app
# and its mods live on Windows even in its WSL mode.
# Uses rsync when it's there, else cp. Files Herdr writes itself (gpui-kit.d.ts,
# jsconfig.json, *.error) are skipped. Nothing is deleted on the other side.
# On Windows without a POSIX shell, use sync.ps1.

set -eu

ITEMS="layouts/main-claude.json mods/claude-account mods/tab-plus mods/footer-claude mods/editors"

repo=$(cd "$(dirname "$0")" && pwd)

app_home() {
  if [ -n "${HERDR_APP_HOME:-}" ]; then echo "$HERDR_APP_HOME"; return; fi
  if grep -qi microsoft /proc/sys/kernel/osrelease 2>/dev/null && command -v cmd.exe >/dev/null 2>&1; then
    win=$(cd /mnt/c 2>/dev/null; cmd.exe /d /c "echo %USERPROFILE%" 2>/dev/null | tr -d '\r')
    if [ -n "$win" ]; then echo "$(wslpath -u "$win")/.config/herdr-app"; return; fi
  fi
  echo "$HOME/.config/herdr-app"
}

app=$(app_home)
case "${1:-}" in
  --install) from=$repo; to=$app ;;
  "") from=$app; to=$repo ;;
  *) echo "usage: sh sync.sh [--install]" >&2; exit 2 ;;
esac

skip() {
  case "$(basename "$1")" in gpui-kit.d.ts|jsconfig.json|*.error) return 0 ;; esac
  return 1
}

if command -v rsync >/dev/null 2>&1; then how=rsync; else how=cp; fi

for item in $ITEMS; do
  src="$from/$item"
  dst="$to/$item"
  [ -e "$src" ] || { echo "Missing $src" >&2; exit 1; }
  if [ "$how" = rsync ]; then
    # -rt, not -a: owners and modes don't carry over to a Windows drive anyway.
    if [ -d "$src" ]; then
      mkdir -p "$dst"
      rsync -rt --exclude=gpui-kit.d.ts --exclude=jsconfig.json --exclude='*.error' "$src/" "$dst/"
    else
      mkdir -p "$(dirname "$dst")"
      rsync -t "$src" "$dst"
    fi
  elif [ -d "$src" ]; then
    (cd "$src" && find . -type f) | while IFS= read -r f; do
      skip "$f" && continue
      mkdir -p "$(dirname "$dst/$f")"
      cp -p "$src/$f" "$dst/$f"
    done
  else
    mkdir -p "$(dirname "$dst")"
    cp -p "$src" "$dst"
  fi
done

echo "Copied with $how from $from to $to"
if [ -n "${1:-}" ]; then echo "Now run: herdr-app do layout.switch --name main-claude"; fi
