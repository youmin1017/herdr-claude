// Claude account switching, and resuming the running Claude Code sessions afterwards.
// The work is in core/: accounts.js saves and switches logins (profiles in
// ~/.ai-accounts/claude), sessions.js finds and restarts Claudes, logic.js holds
// the decisions (tested with node). No outside interpreter: Windows, Linux and
// Herdr's WSL mode run the same code.

import { home, setShared } from "herdr";
import { NAME_RE, sameEmail } from "./core/logic.js";
import { readJsonText, findClaudes, restartIn, decide } from "./core/sessions.js";
import { profiles, saveLive as saveLiveProfile, useProfile } from "./core/accounts.js";

export { NAME_RE, findClaudes };

/** The account Claude Code is logged in as now (~/.claude.json). */
export async function liveAccount() {
  return (await readJsonText(`${home()}/.claude.json`)).value?.oauthAccount ?? null;
}

/** Saved profiles with the email each one belongs to: { profiles: [{ name, email, org }] }. */
export async function loadProfiles() {
  return { profiles: await profiles() };
}

/** Saves the live login as `name`. */
export async function saveLive(name) {
  return saveLiveProfile(name);
}

/** The profile the live login belongs to, if one is saved. */
export function profileOfLive(profiles, live) {
  return profiles.find((p) => sameEmail(p.email, live?.emailAddress)) ?? null;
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
  try { return await useProfile(name); } catch (e) { throw new Error(`Switch failed: ${e.message}`); }
}

/** Which running Claudes a mode restarts: "this" (the one in `origin`), "all", "none". */
export function pickTargets(claudes, mode, origin) {
  if (mode === "all") return claudes;
  if (mode === "this") return claudes.filter((c) => c.terminal === origin);
  return [];
}

/** The whole switch: save the live login, switch, resume the chosen Claudes.
 *  `cx` is the spawned task's context (for cx.sleep). Resolves with how many
 *  sessions were resumed. */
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

/** After herdr-core restarted, with "After a reboot" on Ask: resumes the asked
 *  sessions in `ids` and forgets the others. Resolves with [{terminal, how} | {terminal, error}]. */
export async function decideResume(ids) {
  setShared("claude-account.resume.deciding", Date.now());
  try {
    return await decide(ids);
  } finally {
    setShared("claude-account.resume.deciding", null);
  }
}

/** What happens after herdr-core restarts: "ask" (default), "auto" (Auto-resume) or "off".
 *  tabs-claude's keep-claude.js reads the same shared key. */
export const KEEP_KEY = "claude-account.keep";
export function keepMode(v) {
  if (v === false || v === "off") return "off";
  if (v === true || v === "auto") return "auto";
  return "ask";
}

/** Ends Claude in its terminal and starts it again on the same session
 *  (Ctrl+C, wait for it to exit, then `claude <kept flags> --resume <session>`). */
export async function restart(c, cx, log) {
  log(`${c.terminal}: stopping Claude to resume ${c.session.slice(0, 8)}…`);
  const r = await restartIn(c.terminal, (ms) => cx.sleep(ms));
  log(`${c.terminal}: ${r.argv.join(" ")}${r.how === "tab" ? " (new tab)" : ""}`);
}
