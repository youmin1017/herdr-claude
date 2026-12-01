// The Claude account button at the tab bar's top right. It shows the account
// Claude Code is logged in as (the aisw profile name when one matches) and its
// 5-hour usage, and opens the claude-account mod's menu. Mods can't import each
// other, so this reads the files itself: ~/.claude.json, ~/.claude/.credentials.json
// and ~/.aisw. The token only goes to api.anthropic.com.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, readTextFile, openOverlay, focused, shared, setShared } from "herdr";

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

// Shared with the claude-account mod: { [email]: { limits, at, error?, stale?, retryAt? } }.
const CACHE_KEY = "claude-account.usage";
const TTL = 5 * 60 * 1000;
const LABELS = { session: "5-hour", weekly_all: "Weekly", weekly_opus: "Weekly Opus", weekly_sonnet: "Weekly Sonnet" };

/** The live account's cached usage, fetched (and cached for the other views) when it's
 *  older than 5 minutes. */
async function liveUsage(email) {
  const key = email.toLowerCase();
  const old = (shared(CACHE_KEY) ?? {})[key];
  const now = Date.now();
  if (old?.retryAt > now || (old?.at && now - old.at < TTL)) return old;
  const token = (await readJson(`${home()}/.claude/.credentials.json`))?.claudeAiOauth?.accessToken;
  if (!token) return old;
  const r = await fetch("https://api.anthropic.com/api/oauth/usage", {
    headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
  });
  let entry;
  if (r.ok) {
    const j = await r.json();
    const limits = Array.isArray(j?.limits) && j.limits.length
      ? j.limits.map((l) => ({ label: LABELS[l.kind] ?? l.kind, percent: Number(l.percent ?? 0), resets: l.resets_at ?? null }))
      : [["five_hour", "5-hour"], ["seven_day", "Weekly"]].filter(([k]) => j?.[k])
        .map(([k, label]) => ({ label, percent: Number(j[k].utilization ?? 0), resets: j[k].resets_at ?? null }));
    entry = { limits, at: now };
  } else if (r.status === 429) {
    entry = { ...(old ?? { limits: [], error: "Rate limited by the usage API" }), stale: Boolean(old?.limits?.length), retryAt: now + 10 * 60 * 1000, at: old?.at ?? now };
  } else {
    entry = { limits: old?.limits ?? [], at: now, error: `HTTP ${r.status}` };
  }
  setShared(CACHE_KEY, { ...(shared(CACHE_KEY) ?? {}), [key]: entry });
  return entry;
}

/** { name, email, at }: the live login and its aisw profile name, if any. Also keeps
 *  its usage cache fresh. */
export async function loadClaudeAccount() {
  // Forward slashes work on Windows too.
  const email = (await readJson(`${home()}/.claude.json`))?.oauthAccount?.emailAddress ?? null;
  const cfg = await readJson(`${home()}/.aisw/config.json`);
  let name = null;
  for (const n of Object.keys(cfg?.profiles?.claude ?? {})) {
    const acct = await readJson(`${home()}/.aisw/profiles/claude/${n}/oauth-account.json`);
    if (email && acct?.emailAddress?.toLowerCase() === email.toLowerCase()) { name = n; break; }
  }
  if (email) await liveUsage(email).catch(() => null);
  return { name, email, at: Date.now() };
}

// Popup width: the menu (300) and the Usage panel on its left (340), 8 apart.
const POPUP_W = 648;
let chipBounds = null;

/** Where the popup goes: under the chip, its right edge on the chip's, like a popover
 *  anchored bottom right (the window clamps it). Falls back to the pointer. */
function popupAt() {
  const b = chipBounds;
  return b ? { x: Math.max(0, b.x + b.width - POPUP_W), y: b.y + b.height + 4 } : "pointer";
}

export function claudeChip(t, polled) {
  // A switch just made (shared by the claude-account mod) wins until the next poll.
  const recent = shared("claude-account.current");
  const s = recent && (!polled || recent.at > polled.at) ? recent : polled;
  const text = s?.name ?? s?.email?.split("@")[0] ?? "Claude";
  const session = s?.email ? (shared(CACHE_KEY) ?? {})[s.email.toLowerCase()]?.limits?.find((l) => l.label === "5-hour") : null;
  const usage = session?.percent;
  const usageColor = usage >= 90 ? t.blocked : usage >= 70 ? t.working : t.dim;
  return h_flex().id("claude-account-chip").h(26).max_w(220).px(8).gap(6).flex_none().items_center().rounded(6)
    .text_size(12).bg(t.chrome).text_color(t.muted)
    .hover((st) => st.bg(t.hover).text_color(t.foreground))
    .on_mouse_down("left", (e, cx) => {
      // The chip's box in window coordinates: the press position minus where in the chip it landed.
      if (e.bounds && e.local_position) {
        chipBounds = { x: e.position.x - e.local_position.x, y: e.position.y - e.local_position.y, width: e.bounds.width, height: e.bounds.height };
      }
      cx.stop_propagation();
    })
    .on_click(() => openOverlay({
      mod: "claude-account",
      kind: "popup",
      frame: "none",
      width: POPUP_W,
      at: popupAt(),
      props: { view: "menu", origin: focused()?.terminal ?? null },
    }))
    .child(image("icons/claude.svg").size(14).flex_none())
    .child(div().min_w(0).truncate().child(text))
    .when(typeof usage === "number", (el) => el.child(div().flex_none().text_size(11).text_color(usageColor).child(`${Math.round(usage)}%`)))
    .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim));
}
