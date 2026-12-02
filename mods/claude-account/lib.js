// Claude account switching, and resuming the running Claude Code sessions
// afterwards. Both are nushell scripts, so the same code runs on Windows and
// Linux: scripts/accounts.nu saves and switches logins (profiles in
// ~/.ai-accounts/<provider>), scripts/claudes.nu finds and restarts Claudes.

import { exec, home, appHome, readTextFile, terminals, setShared } from "herdr";

export const NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;

// accounts.nu's provider key; profiles sit under ~/.ai-accounts/<PROVIDER>.
const PROVIDER = "claude";
const accountsDir = () => `${home()}/.ai-accounts`;

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

const script = (name) => `${appHome()}/mods/claude-account/scripts/${name}`;

/** Runs a script in scripts/ with nushell and parses its JSON; {error} throws. */
async function nu(name, args, timeout) {
  const r = await exec("nu", ["--no-config-file", script(name), ...args], { timeout });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0 || json === null || json.error) throw new Error(json?.error ?? (r.stderr.trim() || `${name} exited ${r.code}`));
  return json;
}

/** The account Claude Code is logged in as now (~/.claude.json). */
export async function liveAccount() {
  return (await readJson(`${home()}/.claude.json`))?.oauthAccount ?? null;
}

/** Saved profiles with the email each one belongs to: [{ name, email, org }].
 *  Read straight from the index accounts.nu keeps; no process needed. */
export async function loadProfiles() {
  const idx = (await readJson(`${accountsDir()}/accounts.json`))?.[PROVIDER] ?? {};
  const profiles = Object.entries(idx)
    .map(([name, i]) => ({ name, email: i?.email ?? null, org: i?.org ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { profiles };
}

/** Saves the live login as `name`. */
export async function saveLive(name) {
  return nu("accounts.nu", ["save", PROVIDER, name], 30000);
}

/** The command a terminal tab runs to log a new account in and save it as `name`. */
export function loginArgv(name) {
  return ["nu", "--no-config-file", script("accounts.nu"), "login", PROVIDER, name];
}

const sameEmail = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** The profile the live login belongs to, if one is saved. */
export function profileOfLive(profiles, live) {
  return profiles.find((p) => sameEmail(p.email, live?.emailAddress)) ?? null;
}

/** Runs scripts/claudes.nu with what the window already knows about terminals,
 *  which saves the script a `hc get` each. */
async function claudesNu(args, timeout = 30000) {
  const known = terminals()
    .filter((t) => t.state === "live" && !String(t.address).includes("/") && t.pid)
    .map(({ address, pid, argv, cwd, labels }) => ({ address, pid, argv, cwd, labels }));
  return nu("claudes.nu", [...args, "--terminals", JSON.stringify(known)], timeout);
}

/** Interactive Claude Code sessions running in this computer's herdr terminals:
 *  [{ terminal, pid, session, cwd, title, shell, space, flags }]. */
export async function findClaudes() {
  return claudesNu(["list"]);
}

/** Saves the live login back into its profile first: OAuth refresh tokens rotate,
 *  so the copy saved earlier may no longer work. */
export async function syncLive(profiles) {
  const live = await liveAccount();
  const p = profileOfLive(profiles, live);
  if (!p) return null;
  try { await saveLive(p.name); } catch (e) { throw new Error(`Couldn't update ${p.name}'s credentials: ${e.message}`); }
  return p.name;
}

export async function switchTo(name) {
  try { return await nu("accounts.nu", ["use", PROVIDER, name], 30000); } catch (e) { throw new Error(`Switch failed: ${e.message}`); }
}

/** Which running Claudes a mode restarts: "this" (the one in `origin`), "all", "none". */
export function pickTargets(claudes, mode, origin) {
  if (mode === "all") return claudes;
  if (mode === "this") return claudes.filter((c) => c.terminal === origin);
  return [];
}

/** The whole switch: save the live login, switch, resume the chosen Claudes.
 *  Resolves with how many sessions were resumed. */
export async function performSwitch({ profile, mode, origin }, cx, log) {
  const { profiles } = await loadProfiles();
  const chosen = profiles.find((p) => p.name === profile);
  if (!chosen) throw new Error(`No profile named "${profile}"`);
  let targets = [];
  if (mode === "this" || mode === "all") {
    log("Finding running Claude sessions…");
    targets = pickTargets(await findClaudes(), mode, origin);
  }
  log("Saving the current login's latest credentials…");
  const synced = await syncLive(profiles);
  if (synced) log(`Updated profile "${synced}"`);
  log(`Switching to "${profile}"…`);
  await switchTo(profile);
  // The tab bar's account chip shows this until its next poll.
  setShared("claude-account.current", { name: profile, email: chosen.email, at: Date.now() });
  for (const c of targets) await restart(c, cx, log);
  return targets.length;
}

/** Ends Claude in its terminal and starts it again on the same session
 *  (Ctrl+C, wait for it to exit, then `claude <kept flags> --resume <session>`). */
export async function restart(c, _cx, log) {
  log(`${c.terminal}: stopping Claude to resume ${c.session.slice(0, 8)}…`);
  const r = await claudesNu(["restart", c.terminal], 90000);
  log(`${c.terminal}: ${r.argv.join(" ")}${r.how === "tab" ? " (new tab)" : ""}`);
}
