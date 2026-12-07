// Saved Claude Code logins, switched by copying them into Claude Code's own files.
// Windows, Linux and Herdr's WSL mode (home() is the distro's home there).
//
// Profiles live in ~/.ai-accounts:
//   accounts.json                     {claude: {<name>: {email, org}}}, read by the mods
//   claude/<name>/credentials.json    the secret part ({claudeAiOauth})
//   claude/<name>/account.json        who it is (oauthAccount)
// The live login is claudeAiOauth in ~/.claude/.credentials.json (other keys such as
// trustedDeviceToken stay) and oauthAccount in ~/.claude.json (the rest stays as is).
//
// Writes go through writeTextFile against the text read just before, so one Claude
// Code makes meanwhile isn't lost: the write is refused and done again on fresh text.

import { exec, home, writeTextFile } from "herdr";
import { NAME_RE, sameEmail, formatLike } from "./logic.js";
import { isWindows, readJsonText } from "./sessions.js";

const PROVIDER = "claude";
const store = () => `${home()}/.ai-accounts`;
const indexPath = () => `${store()}/accounts.json`;
const profileDir = (name) => `${store()}/${PROVIDER}/${name}`;
const liveCreds = () => `${home()}/.claude/.credentials.json`;
const liveConfig = () => `${home()}/.claude.json`;

function checkName(name) {
  if (!NAME_RE.test(name ?? "")) throw new Error(`Invalid name "${name}": use letters, digits, - and _ (up to 32)`);
}

/** Changes a JSON file with `fn(old value) -> new value`, keeping its formatting.
 *  `secret`: owner-only on Linux and macOS, since these hold OAuth tokens. */
async function update(path, fn, { secret = false } = {}) {
  for (let i = 0; ; i++) {
    const { text, value } = await readJsonText(path);
    if (text && value === null) throw new Error(`${path} isn't valid JSON; leaving it alone`);
    try {
      await writeTextFile(path, formatLike(text, fn(value)), text ?? null);
    } catch (e) {
      if (i < 2) continue; // changed under us: read it again
      throw e;
    }
    if (secret && !text && !isWindows()) {
      await exec("chmod", ["600", path]);
      await exec("chmod", ["700", store()]);
    }
    return;
  }
}

async function removeDir(dir) {
  const r = isWindows()
    ? await exec("cmd.exe", ["/d", "/c", "rmdir", "/s", "/q", dir.replace(/\//g, "\\")])
    : await exec("rm", ["-rf", "--", dir]);
  if (r.code !== 0) throw new Error(`Couldn't remove ${dir}: ${(r.stderr || r.stdout).trim()}`);
}

/** Saved profiles: [{name, email, org}], by name. Read straight from the index. */
export async function profiles() {
  const idx = (await readJsonText(indexPath())).value?.[PROVIDER] ?? {};
  return Object.entries(idx)
    .map(([name, i]) => ({ name, email: i?.email ?? null, org: i?.org ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** {secret, account, email, org} from a credentials file and a config file. */
async function capture(credsPath, configPath) {
  const oauth = (await readJsonText(credsPath)).value?.claudeAiOauth;
  if (!oauth?.accessToken) throw new Error(`No Claude login in ${credsPath}`);
  const account = (await readJsonText(configPath)).value?.oauthAccount;
  if (!account?.emailAddress) throw new Error(`No Claude account in ${configPath}`);
  return { secret: { claudeAiOauth: oauth }, account, email: account.emailAddress, org: account.organizationName ?? null };
}

/** Saves a captured login as `name`. Re-saving the same account under its name
 *  refreshes it (OAuth tokens rotate). */
async function saveCaptured(name, c) {
  checkName(name);
  const all = await profiles();
  const other = all.find((p) => p.name !== name && sameEmail(p.email, c.email));
  if (other) throw new Error(`${c.email} is already saved as "${other.name}"`);
  const old = all.find((p) => p.name === name);
  if (old && !sameEmail(old.email, c.email)) throw new Error(`"${name}" is ${old.email}; remove it first to reuse the name`);
  await update(`${profileDir(name)}/credentials.json`, () => c.secret, { secret: true });
  await update(`${profileDir(name)}/account.json`, () => c.account, { secret: true });
  await update(indexPath(), (idx) => ({ ...(idx ?? {}), [PROVIDER]: { ...(idx?.[PROVIDER] ?? {}), [name]: { email: c.email, org: c.org } } }));
  return { name, email: c.email };
}

/** Saves the live login as `name`. */
export async function saveLive(name) {
  checkName(name);
  return saveCaptured(name, await capture(liveCreds(), liveConfig()));
}

/** Makes `name` the live login: only claudeAiOauth and oauthAccount change. */
export async function useProfile(name) {
  checkName(name);
  const secret = (await readJsonText(`${profileDir(name)}/credentials.json`)).value;
  const account = (await readJsonText(`${profileDir(name)}/account.json`)).value;
  if (!secret?.claudeAiOauth || !account) throw new Error(`No Claude profile named "${name}"`);
  await update(liveCreds(), (o) => ({ ...(o ?? {}), claudeAiOauth: secret.claudeAiOauth }), { secret: true });
  await update(liveConfig(), (o) => ({ ...(o ?? {}), oauthAccount: account }));
  return { name, email: account.emailAddress ?? null };
}

/** Forgets `name`. */
export async function removeProfile(name) {
  checkName(name);
  const all = await profiles();
  if (!all.some((p) => p.name === name)) throw new Error(`No Claude profile named "${name}"`);
  await update(indexPath(), (idx) => {
    const entries = { ...(idx?.[PROVIDER] ?? {}) };
    delete entries[name];
    return { ...(idx ?? {}), [PROVIDER]: entries };
  });
  await removeDir(profileDir(name));
  return { name };
}

// ---- logging in another account ---------------------------------------------
// `claude auth login` runs in a terminal tab with CLAUDE_CONFIG_DIR set to a fresh
// folder, so the current login stays as it is; captureLogin() then picks up what it
// wrote there, and the folder is deleted.

/** Where to log in and the tab's argv: {dir, argv}. */
export function loginPlan(name) {
  checkName(name);
  const dir = `${store()}/.login-${name}-${Date.now().toString(36)}`;
  const argv = isWindows()
    ? ["powershell.exe", "-NoProfile", "-Command", `$env:CLAUDE_CONFIG_DIR = '${dir.replace(/'/g, "''")}'; claude auth login`]
    : ["env", `CLAUDE_CONFIG_DIR=${dir}`, "claude", "auth", "login"];
  return { dir, argv };
}

/** Creates the login folder. */
export async function prepareLogin(dir) {
  await writeTextFile(`${dir}/.herdr-login`, "", null);
}

/** Saves the login made in `dir` as `name` once both files are there; null until then. */
export async function finishLogin(dir, name) {
  let c = null;
  for (const config of [".claude.json", ".config.json"]) {
    try { c = await capture(`${dir}/.credentials.json`, `${dir}/${config}`); break; } catch {}
  }
  if (!c) return null;
  return saveCaptured(name, c);
}

export async function cleanupLogin(dir) {
  if (dir.startsWith(`${store()}/.login-`)) await removeDir(dir);
}
