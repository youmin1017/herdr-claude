#!/usr/bin/env nu
# Claude Code sessions running in herdr terminals, and resuming them in place.
# Works on Windows and Linux (nushell 0.114+). Prints JSON; errors print
# {"error": "..."} and exit 1. The claude-account mod calls this; so can you:
#
#   nu claudes.nu list            # [{terminal, pid, session, cwd, flags, ...}]
#   nu claudes.nu restart t29     # Ctrl+C the Claude in t29, then `claude --resume <session>`
#   nu claudes.nu keep            # snapshot the running Claudes; after herdr-core
#                                 # restarted (reboot, logout, crash), resume them
#                                 # (--dry-run: only say what it would resume)
#
# A terminal is matched to its session through ~/.claude/sessions/<pid>.json
# (written by Claude Code): that pid's parent chain reaches the terminal's shell.
#
# `keep` exists because herdr-core gives a lost kept terminal back as a shell in
# its last folder, at the same address, without running its program again. The
# snapshot (~/.ai-accounts/herdr-claude-sessions.json) records which session ran
# in which terminal and when this core started. A later core start means those
# Claudes died with it; one you exit yourself just drops out of the next snapshot.

const SHELLS = [nu pwsh powershell bash zsh fish cmd sh dash ksh elvish xonsh]
# Flags kept when Claude starts again. Path-valued flags are left out: `ps`
# drops the quotes, so a path with spaces can't be told apart from two words.
const BOOL_FLAGS = [
  --dangerously-skip-permissions --allow-dangerously-skip-permissions --verbose
  --ide --chrome --no-chrome --strict-mcp-config
]
const VALUE_FLAGS = [--model --permission-mode --effort --agent --fallback-model]
const SAFE = '^[\w.:@+-]+$'

def kept-flags [cmd: string]: nothing -> list<string> {
  let tok = ($cmd | split row -r '\s+' | where $it != "" | skip 1)
  mut keep = []
  mut i = 0
  while $i < ($tok | length) {
    let a = ($tok | get $i)
    let kv = ($a | split row -n 2 "=")
    if $a in $BOOL_FLAGS {
      $keep = ($keep | append $a)
    } else if ($kv | length) == 2 and ($kv.0 in $VALUE_FLAGS) {
      if ($kv.1 =~ $SAFE) { $keep = ($keep | append $a) }
    } else if $a in $VALUE_FLAGS and ($i + 1) < ($tok | length) {
      $i += 1
      let v = ($tok | get $i)
      if ($v =~ $SAFE) { $keep = ($keep | append [$a $v]) }
    }
    $i += 1
  }
  $keep
}

# This machine's live herdr terminals with their pids. The mod passes what it
# already knows (--terminals '<json>') to skip one `hc get` per terminal.
def herdr-terminals [given?: string] {
  # An empty list is asked again: a window that just opened may not know its terminals yet.
  let known = (if $given == null or $given == "" { [] } else { $given | from json | where pid? != null })
  if ($known | is-not-empty) { return $known }
  hc ls --json | from json | get terminals | where state == "live" | get address
  | par-each {|a| hc get $a --json | from json }
  | where pid? != null
}

def find-claudes [given?: string] {
  let dir = ($nu.home-dir | path join .claude sessions)
  if not ($dir | path exists) { return [] }
  let files = (ls $dir | where name =~ '[\\/]\d+\.json$' | get name)
  if ($files | is-empty) { return [] }
  let procs = (ps -l | select pid ppid name command)
  let terms = (herdr-terminals $given)
  let tpids = ($terms | get pid)
  $files | each {|f|
    let s = (try { open $f } catch { null })
    if $s == null or ($s.kind? != "interactive") or ($s.sessionId? == null) { return null }
    let proc = ($procs | where pid == $s.pid | get -o 0)
    if $proc == null or not ($proc.name =~ '(?i)^claude') { return null } # stale file
    mut cur = $proc.ppid
    mut term: any = null
    for _ in 1..10 {
      if $cur in $tpids { $term = ($terms | where pid == $cur | first); break }
      let p = ($procs | where pid == $cur | get -o 0)
      if $p == null { break }
      $cur = $p.ppid
    }
    if $term == null { return null }
    {
      terminal: $term.address
      pid: $s.pid
      session: $s.sessionId
      cwd: ($s.cwd? | default $term.cwd)
      title: ($s.name? | default null)
      shell: ($term.argv | first | path parse | get stem)
      space: ($term.labels? | get -o "herdr.space")
      flags: (kept-flags $proc.command)
    }
  } | compact
}

def alive [pid: int]: nothing -> bool {
  ps | where pid == $pid | is-not-empty
}

def resume-in [terminal: string, given?: string] {
  let c = (find-claudes $given | where terminal == $terminal | get -o 0)
  if $c == null { error make {msg: $"No running Claude in ($terminal)"} }
  # Run inside a herdr terminal, hc tags what it sends as a note from that
  # terminal (<hc from="t7">…</hc>), which a shell would try to run. Send as nobody.
  hide-env -i HC_TERMINAL_ID HC_SCOPE
  # Ctrl+C clears a draft, interrupts a turn, then a second one exits.
  mut gone = false
  for _ in 1..3 {
    hc keys $terminal ctrl+c | complete | ignore
    sleep 200ms
    hc keys $terminal ctrl+c | complete | ignore
    for _ in 1..8 {
      sleep 500ms
      if not (alive $c.pid) { $gone = true; break }
    }
    if $gone { break }
  }
  if not $gone { error make {msg: $"Claude in ($terminal) did not exit, pid ($c.pid)"} }
  # Claude as the terminal's own program closed its pane on exit: a new tab then.
  let shell = ($c.shell | str replace -r '(?i)\.exe$' '') in $SHELLS
  if $shell { sleep 500ms } # let the shell draw its prompt
  start-resumed $c $shell
}

# Starts `claude <kept flags> --resume <session>`: typed into the terminal's
# shell, or else in a new tab of its space, in the session's folder.
def start-resumed [c, in_shell: bool] {
  hide-env -i HC_TERMINAL_ID HC_SCOPE
  let argv = (["claude"] | append $c.flags | append ["--resume" $c.session])
  if $in_shell {
    let r = (hc send $c.terminal ($argv | str join " ") | complete)
    if $r.exit_code != 0 { error make {msg: $"($c.terminal): hc send failed: ($r.stderr | str trim)"} }
    {terminal: $c.terminal, session: $c.session, argv: $argv, how: "send"}
  } else {
    if $c.space == null { error make {msg: $"($c.terminal): no space to open a tab in"} }
    let r = (herdr-app do tab.new --space $c.space --folder $c.cwd --argv ($argv | to json -r) --focus false | complete)
    if $r.exit_code != 0 { error make {msg: $"Opening a new tab failed: ($r.stdout | str trim)"} }
    {terminal: $c.terminal, session: $c.session, argv: $argv, how: "tab"}
  }
}

def snapshot-file [] { $nu.home-dir | path join .ai-accounts herdr-claude-sessions.json }

# When this machine's herdr-core started, in ms since the epoch.
def core-started []: nothing -> int {
  let r = (hc server status --json | complete)
  if $r.exit_code != 0 { error make {msg: "herdr-core is not reachable"} }
  ((date now | into int) // 1_000_000) - ($r.stdout | from json | get uptime_ms)
}

def same-dir [a?: string, b?: string]: nothing -> bool {
  let norm = {|p| $p | default "" | str replace -r '[\\/]+$' '' | str replace -a '\' '/' | str lowercase }
  (do $norm $a) == (do $norm $b)
}

# Resumes the Claudes the last core's terminals had, then snapshots the running ones.
# A lost session waits for its terminal to be back (up to 2 minutes after the core
# starts); one that's running again, or whose terminal is gone or finished, is dropped.
def keep-sessions [given?: string, dry: bool = false] {
  let core = (core-started)
  let now = ((date now | into int) // 1_000_000)
  let file = (snapshot-file)
  let old = (try { open $file } catch { null })
  let running = (find-claudes $given)
  # Straight from the core: the window's list can lag right after a restart.
  let live = (hc ls --json | from json | get terminals | where state == "live" | get address)
  # Allow for rounding: the same core reports the same start within a few seconds.
  let restarted = $old != null and ((($old.core? | default $core) - $core) | math abs) > 10000
  let earlier = ($old.pending? | default [] | append (if $restarted { $old.sessions? | default [] } else { [] }))
  let lost = ($earlier | where {|c| ($running | where session == $c.session | is-empty) } | uniq-by terminal)
  mut resumed = []
  mut pending = []
  for c in $lost {
    if $c.terminal not-in $live {
      if ($now - $core) < 120000 { $pending = ($pending | append $c) }
      continue
    }
    let t = (hc get $c.terminal --json | from json)
    let shell = ($t.argv | first | path parse | get stem | str lowercase) in $SHELLS
    # A recovered terminal is a shell in its last folder. Anywhere else, or with a
    # Claude already running there, a new tab.
    let busy = ($running | where terminal == $c.terminal | is-not-empty)
    let in_shell = $shell and not $busy and (same-dir $t.cwd? $c.cwd)
    if $dry { $resumed = ($resumed | append {terminal: $c.terminal, session: $c.session, how: (if $in_shell { "send" } else { "tab" }), dry: true}); continue }
    $resumed = ($resumed | append (try { start-resumed $c $in_shell } catch {|e| {terminal: $c.terminal, session: $c.session, error: $e.msg} }))
  }
  if $dry { return {resumed: $resumed, running: ($running | length), pending: ($pending | length)} }
  mkdir ($file | path dirname)
  {core: $core, at: $now, sessions: $running, pending: $pending} | to json | save -f $file
  {resumed: $resumed, running: ($running | length), pending: ($pending | length)}
}

def fail [e] {
  {error: $e.msg} | to json -r | print
  exit 1
}

def main [] { print "usage: nu claudes.nu list | restart <terminal> | keep" }
# --dry-run: say what would be resumed; start nothing, leave the snapshot as it is.
def "main keep" [--terminals: string, --dry-run] { try { keep-sessions $terminals $dry_run | to json -r | print } catch {|e| fail $e } }
def "main list" [--terminals: string] { try { find-claudes $terminals | to json -r | print } catch {|e| fail $e } }
def "main restart" [terminal: string, --terminals: string] { try { resume-in $terminal $terminals | to json -r | print } catch {|e| fail $e } }
