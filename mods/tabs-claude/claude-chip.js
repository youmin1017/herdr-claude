// The Claude account button at the tab bar's top right. It shows the account
// Claude Code is logged in as (the aisw profile name when one matches) and its
// 5-hour usage, and opens the claude-account mod's menu. Mods can't import each
// other, so this reads the files itself: ~/.claude.json, ~/.claude/.credentials.json
// and ~/.aisw. The token only goes to api.anthropic.com.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, readTextFile, openOverlay, focused, shared } from "herdr";

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

const USAGE_EVERY = 5 * 60 * 1000;

/** The live account's 5-hour usage in percent, or null. */
async function sessionUsage() {
  const token = (await readJson(`${home()}/.claude/.credentials.json`))?.claudeAiOauth?.accessToken;
  if (!token) return null;
  const r = await fetch("https://api.anthropic.com/api/oauth/usage", {
    headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
  });
  if (!r.ok) return null;
  const j = await r.json();
  const session = (j?.limits ?? []).find((l) => l.kind === "session");
  const p = session?.percent ?? j?.five_hour?.utilization;
  return typeof p === "number" ? p : null;
}

/** { name, email, at, usage, usageAt }: the live login, its aisw profile name if any,
 *  and its 5-hour usage (fetched at most every 5 minutes, or when the account changes). */
export async function loadClaudeAccount(prev) {
  // Forward slashes work on Windows too.
  const email = (await readJson(`${home()}/.claude.json`))?.oauthAccount?.emailAddress ?? null;
  const cfg = await readJson(`${home()}/.aisw/config.json`);
  let name = null;
  for (const n of Object.keys(cfg?.profiles?.claude ?? {})) {
    const acct = await readJson(`${home()}/.aisw/profiles/claude/${n}/oauth-account.json`);
    if (email && acct?.emailAddress?.toLowerCase() === email.toLowerCase()) { name = n; break; }
  }
  const fresh = prev && prev.email === email && Date.now() - (prev.usageAt ?? 0) < USAGE_EVERY;
  const usage = fresh ? prev.usage : await sessionUsage().catch(() => null);
  return { name, email, at: Date.now(), usage, usageAt: fresh ? prev.usageAt : Date.now() };
}

export function claudeChip(t, polled) {
  // A switch just made (shared by the claude-account mod) wins until the next poll.
  const recent = shared("claude-account.current");
  const s = recent && (!polled || recent.at > polled.at) ? recent : polled;
  const text = s?.name ?? s?.email?.split("@")[0] ?? "Claude";
  // Usage belongs to the polled account; hide it while a just-switched one shows.
  const usage = s === polled ? polled?.usage : null;
  const usageColor = usage >= 90 ? t.blocked : usage >= 70 ? t.working : t.dim;
  return h_flex().id("claude-account-chip").h(26).max_w(220).px(8).gap(6).flex_none().items_center().rounded(6)
    .text_size(12).bg(t.chrome).text_color(t.muted)
    .hover((st) => st.bg(t.hover).text_color(t.foreground))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => openOverlay({
      mod: "claude-account",
      kind: "popup",
      width: 300,
      props: { view: "menu", origin: focused()?.terminal ?? null },
    }))
    .child(image("icons/claude.svg").size(14).flex_none())
    .child(div().min_w(0).truncate().child(text))
    .when(typeof usage === "number", (el) => el.child(div().flex_none().text_size(11).text_color(usageColor).child(`${Math.round(usage)}%`)))
    .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim));
}
