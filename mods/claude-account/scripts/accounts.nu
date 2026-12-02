#!/usr/bin/env nu
# Saved logins of AI coding CLIs, switched by copying them into the CLI's own files.
# Works on Windows and Linux (nushell 0.114+). Prints JSON; errors print
# {"error": "..."} and exit 1. The claude-account mod calls this; so can you:
#
#   nu accounts.nu list [claude]          # {profiles: [{provider, name, email, org}]}
#   nu accounts.nu save claude work       # save the live login as "work"
#   nu accounts.nu use claude work        # make "work" the live login
#   nu accounts.nu remove claude work     # forget "work"
#   nu accounts.nu login claude work      # browser login saved as "work" (interactive)
#
# Providers: claude. Each one is a set of `<provider>-*` functions below
# (live paths, capture, apply, login) wired up in the `match` blocks.
#
# Profiles live in ~/.ai-accounts:
#   accounts.json                       {<provider>: {<name>: {email, org}}}, read by the mods
#   <provider>/<name>/credentials.json  the secret part (tokens)
#   <provider>/<name>/account.json      who it is

const NAME_RE = '^[A-Za-z0-9_-]{1,32}$'
const PROVIDERS = [claude]

# CLAUDE_ACCOUNTS_HOME stands in for the home directory, for testing on copies.
def home [] { $env.CLAUDE_ACCOUNTS_HOME? | default $nu.home-dir }
def store [] { home | path join .ai-accounts }
def index-path [] { store | path join accounts.json }

def check-name [name: string] {
  if not ($name =~ $NAME_RE) {
    error make {msg: $"Invalid name \"($name)\": use letters, digits, - and _ \(up to 32\)"}
  }
}

def check-provider [provider: string] {
  if not ($provider in $PROVIDERS) {
    error make {msg: $"Unknown provider \"($provider)\": one of ($PROVIDERS | str join ', ')"}
  }
}

# Writes JSON next to the target, then renames it over, so a reader never sees
# half a file. Owner-only on Linux, since these hold OAuth tokens.
def write-json [path: string, value: any] {
  mkdir ($path | path dirname)
  let tmp = $"($path).tmp-(random chars --length 6)"
  $value | to json | save -f $tmp
  if $nu.os-info.name != "windows" { ^chmod 600 $tmp }
  mv -f $tmp $path
}

def read-json [path: string] {
  if ($path | path exists) { open --raw $path | from json } else { null }
}

def read-index [] { read-json (index-path) | default {} }

def profiles [provider: string] {
  read-index | get -o $provider | default {} | transpose name info
  | each {|r| {provider: $provider, name: $r.name, email: ($r.info.email? | default null), org: ($r.info.org? | default null)} }
  | sort-by name
}

def same-email [a, b] {
  ($a != null) and ($b != null) and (($a | str lowercase) == ($b | str lowercase))
}

# ---- claude ---------------------------------------------------------------
# Live login: claudeAiOauth in ~/.claude/.credentials.json (other keys such as
# trustedDeviceToken stay) and oauthAccount in ~/.claude.json.

def claude-creds-path [base: string] { $base | path join .claude .credentials.json }
def claude-config-path [base: string] { $base | path join .claude.json }

# {secret, account, email, org} from a credentials file and a config file.
def claude-capture [creds_path: string, config_path: string] {
  let oauth = (read-json $creds_path | get -o claudeAiOauth)
  if $oauth == null or ($oauth.accessToken? == null) { error make {msg: $"No Claude login in ($creds_path)"} }
  let acct = (read-json $config_path | get -o oauthAccount)
  if $acct == null or ($acct.emailAddress? == null) { error make {msg: $"No Claude account in ($config_path)"} }
  {secret: {claudeAiOauth: $oauth}, account: $acct, email: $acct.emailAddress, org: ($acct.organizationName? | default null)}
}

def claude-capture-live [] { claude-capture (claude-creds-path (home)) (claude-config-path (home)) }

def claude-apply [secret: record, account: record] {
  let cp = (claude-creds-path (home))
  write-json $cp (read-json $cp | default {} | upsert claudeAiOauth $secret.claudeAiOauth)
  let gp = (claude-config-path (home))
  write-json $gp (read-json $gp | default {} | upsert oauthAccount $account)
}

# Runs Claude Code's login with its config in `dir`, then captures what it wrote.
def claude-login [dir: string, args: list<string>] {
  with-env {CLAUDE_CONFIG_DIR: $dir} { ^claude auth login ...$args }
  let cfg = ([.claude.json .config.json] | each {|f| $dir | path join $f } | where {|p| $p | path exists } | get -o 0)
  claude-capture ($dir | path join .credentials.json) ($cfg | default ($dir | path join .claude.json))
}

# ---- provider dispatch ------------------------------------------------------

def capture-live [provider: string] {
  match $provider { "claude" => (claude-capture-live) }
}

def apply [provider: string, secret: record, account: record] {
  match $provider { "claude" => (claude-apply $secret $account) }
}

def run-login [provider: string, dir: string, args: list<string>] {
  match $provider { "claude" => (claude-login $dir $args) }
}

# ---- commands ---------------------------------------------------------------

# Saves a captured login as `name`. Re-saving the same account under its name
# refreshes it (OAuth tokens rotate).
def save-captured [provider: string, name: string, c: record] {
  let all = (profiles $provider)
  let other = ($all | where {|p| $p.name != $name and (same-email $p.email $c.email) } | get -o 0)
  if $other != null { error make {msg: $"($c.email) is already saved as \"($other.name)\""} }
  let old = ($all | where name == $name | get -o 0)
  if $old != null and not (same-email $old.email $c.email) {
    error make {msg: $"\"($name)\" is ($old.email); remove it first to reuse the name"}
  }
  let dir = (store | path join $provider $name)
  write-json ($dir | path join credentials.json) $c.secret
  write-json ($dir | path join account.json) $c.account
  let idx = (read-index)
  let entries = ($idx | get -o $provider | default {} | upsert $name {email: $c.email, org: $c.org})
  write-json (index-path) ($idx | upsert $provider $entries)
  {provider: $provider, name: $name, email: $c.email}
}

def save-live [provider: string, name: string] {
  check-provider $provider
  check-name $name
  save-captured $provider $name (capture-live $provider)
}

def use-profile [provider: string, name: string] {
  check-provider $provider
  check-name $name
  let dir = (store | path join $provider $name)
  let secret = (read-json ($dir | path join credentials.json))
  let account = (read-json ($dir | path join account.json))
  if $secret == null or $account == null { error make {msg: $"No ($provider) profile named \"($name)\""} }
  apply $provider $secret $account
  {provider: $provider, name: $name, email: (profiles $provider | where name == $name | get -o 0.email)}
}

def remove-profile [provider: string, name: string] {
  check-provider $provider
  check-name $name
  let idx = (read-index)
  let entries = ($idx | get -o $provider | default {})
  if not ($name in ($entries | columns)) { error make {msg: $"No ($provider) profile named \"($name)\""} }
  write-json (index-path) ($idx | upsert $provider ($entries | reject $name))
  let dir = (store | path join $provider $name)
  if ($dir | path exists) { rm -r $dir }
  {provider: $provider, name: $name}
}

# Logs in with a throwaway config folder, so the current login is untouched,
# then saves what it wrote. Meant for a terminal tab.
def login [provider: string, name: string, args: list<string>] {
  check-provider $provider
  check-name $name
  let tmp = ($nu.temp-dir | path join $"ai-login-(random chars --length 8)")
  mkdir $tmp
  let result = (try { {ok: (save-captured $provider $name (run-login $provider $tmp $args))} } catch {|e| {error: $e.msg} })
  rm -r $tmp
  $result
}

def fail [e] {
  {error: $e.msg} | to json -r | print
  exit 1
}

def main [] {
  print "usage: nu accounts.nu list [provider] | save|use|remove|login <provider> <name>"
  print $"providers: ($PROVIDERS | str join ', ')"
}
def "main list" [provider?: string] {
  try {
    let ps = (if $provider == null { $PROVIDERS } else { check-provider $provider; [$provider] })
    {profiles: ($ps | each {|p| profiles $p } | flatten)} | to json -r | print
  } catch {|e| fail $e }
}
def "main save" [provider: string, name: string] { try { save-live $provider $name | to json -r | print } catch {|e| fail $e } }
def "main use" [provider: string, name: string] { try { use-profile $provider $name | to json -r | print } catch {|e| fail $e } }
def "main remove" [provider: string, name: string] { try { remove-profile $provider $name | to json -r | print } catch {|e| fail $e } }
# Extra flags go to the provider's login (claude: --console, --sso, --email <addr>).
def --wrapped "main login" [provider: string, name: string, ...args: string] {
  let r = (login $provider $name $args)
  print ""
  if $r.error? != null { print $"(ansi red)Login not saved: ($r.error)(ansi reset)" } else {
    print $"(ansi green)Saved ($r.ok.email) as \"($r.ok.name)\".(ansi reset) Pick it from the account chip."
  }
  input "Press Enter to close "
  if $r.error? != null { exit 1 }
}
