// Claude account switching through aisw, and resuming the running Claude Code
// sessions afterwards. Finding and restarting Claudes is scripts/claudes.nu
// (nushell), so the same code runs on Windows and Linux.

import { exec, home, appHome, readTextFile, terminals, setShared } from "herdr";

export const NAME_RE = /^[A-Za-z0-9_-]{1,32}$/;

// Forward slashes work on Windows too.
const aiswDir = () => `${home()}/.aisw`;

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Runs aisw with JSON output. Resolves { ok, json, message }. */
export async function aisw(args, timeout = 60000) {
  const r = await exec("aisw", [...args, "--non-interactive", "--no-color", "--json"], { timeout });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  const ok = r.code === 0 && (json?.ok ?? true);
  const message = json?.error?.message ?? (r.stderr.trim() || r.stdout.trim() || `aisw exited ${r.code}`);
  return { ok, json, message };
}

/** The account Claude Code is logged in as now (~/.claude.json). */
export async function liveAccount() {
  return (await readJson(`${home()}/.claude.json`))?.oauthAccount ?? null;
}

/** aisw's Claude profiles with the email each one belongs to. */
export async function loadProfiles() {
  const r = await aisw(["list", "claude"]);
  if (!r.json?.claude) throw new Error(r.message);
  const { active, profiles } = r.json.claude;
  const out = [];
  for (const p of profiles) {
    const acct = await readJson(`${aiswDir()}/profiles/claude/${p.name}/oauth-account.json`);
    out.push({
      name: p.name,
      label: p.label ?? null,
      auth: p.auth,
      email: acct?.emailAddress ?? null,
      org: acct?.organizationName ?? null,
      active: p.name === active,
    });
  }
  return { active, profiles: out };
}

const sameEmail = (a, b) => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/** The profile the live login belongs to, if one is saved. */
export function profileOfLive(profiles, live) {
  return profiles.find((p) => sameEmail(p.email, live?.emailAddress)) ?? null;
}

/** Runs scripts/claudes.nu (nushell, Windows and Linux alike) and parses its JSON. */
async function claudesNu(args, timeout = 30000) {
  // What the window already knows about terminals saves the script a `hc get` each.
  const known = terminals()
    .filter((t) => t.state === "live" && !String(t.address).includes("/") && t.pid)
    .map(({ address, pid, argv, cwd, labels }) => ({ address, pid, argv, cwd, labels }));
  const script = `${appHome()}/mods/claude-account/scripts/claudes.nu`;
  const r = await exec("nu", ["--no-config-file", script, ...args, "--terminals", JSON.stringify(known)], { timeout });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch {}
  if (r.code !== 0 || json === null || json.error) throw new Error(json?.error ?? (r.stderr.trim() || `claudes.nu exited ${r.code}`));
  return json;
}

/** Interactive Claude Code sessions running in this computer's herdr terminals:
 *  [{ terminal, pid, session, cwd, title, shell, space, flags }]. */
export async function findClaudes() {
  return claudesNu(["list"]);
}

/** Saves the live login back into its profile first: OAuth refresh tokens rotate,
 *  so the copy aisw took earlier may no longer work. */
export async function syncLive(profiles) {
  const live = await liveAccount();
  const p = profileOfLive(profiles, live);
  if (!p) return null;
  const r = await aisw(["add", "claude", p.name, "--from-live", "--yes"]);
  if (!r.ok) throw new Error(`Couldn't update ${p.name}'s credentials: ${r.message}`);
  return p.name;
}

export async function switchTo(name) {
  const r = await aisw(["use", "claude", name, "--state-mode", "shared"]);
  if (!r.ok) throw new Error(`aisw use failed: ${r.message}`);
  return r.json;
}

/** Which running Claudes a mode restarts: "this" (the one in `origin`), "all", "none". */
export function pickTargets(claudes, mode, origin) {
  if (mode === "all") return claudes;
  if (mode === "this") return claudes.filter((c) => c.terminal === origin);
  return [];
}

/** The whole switch: save the live login, aisw use, resume the chosen Claudes.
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
