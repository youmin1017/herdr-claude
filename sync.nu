#!/usr/bin/env nu
# Copies the layout and mods between this repo and a Herdr app home.
#
#   nu sync.nu            # Herdr -> repo (after editing the mods in place)
#   nu sync.nu --install  # repo -> Herdr (install on a new machine)
#
# The Herdr home is $HERDR_APP_HOME, else ~/.config/herdr-app. Files Herdr writes
# itself (gpui-kit.d.ts, jsconfig.json, *.error) are skipped.

const ITEMS = [layouts/main-claude.json mods/claude-account mods/tabs-claude mods/footer-claude]
const SKIP = [gpui-kit.d.ts jsconfig.json]

def main [--install] {
  let app = ($env.HERDR_APP_HOME? | default ($nu.home-dir | path join .config herdr-app))
  let repo = $env.FILE_PWD
  let from = if $install { $repo } else { $app }
  let to = if $install { $app } else { $repo }
  mut n = 0
  for item in $ITEMS {
    let src = ($from | path join $item)
    if not ($src | path exists) { error make {msg: $"Missing ($src)"} }
    let files = if ($src | path type) == dir {
      glob ($src | path join "**" "*" | str replace -a '\' '/') --no-dir
    } else { [$src] }
    for f in $files {
      let name = ($f | path basename)
      if $name in $SKIP or ($name | str ends-with ".error") { continue }
      let dst = ($to | path join ($f | path relative-to $from))
      mkdir ($dst | path dirname)
      cp -f $f $dst
      $n += 1
    }
  }
  print $"Copied ($n) files from ($from) to ($to)"
  if $install {
    print "Now run: herdr-app do layout.switch --name main-claude"
  }
}
