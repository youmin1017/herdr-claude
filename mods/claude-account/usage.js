// Plan usage per account, from the OAuth usage endpoint Claude Code's /usage reads.
//
// Cached in shared "claude-account.usage" ({ [email]: { limits, at, error?, stale?,
// retryAt? } }, percents and reset times only, never tokens), so the tab bar chip,
// the menu and the Usage panel share one copy and an account is fetched at most
// every 5 minutes. A rate limit (429) keeps the old numbers, marked stale, and waits
// 10 minutes. Tokens only go to api.anthropic.com and are never refreshed here.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, readTextFile, shared, setShared } from "herdr";

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
export const CACHE_KEY = "claude-account.usage";
const TTL = 5 * 60 * 1000;
const FORCE_MIN = 30 * 1000; // a manual refresh still waits this long between fetches
const BACKOFF = 10 * 60 * 1000;
const LABELS = { session: "5-hour", weekly_all: "Weekly", weekly_opus: "Weekly Opus", weekly_sonnet: "Weekly Sonnet" };
// Older responses have no `limits` list, only these.
const FALLBACK = [["five_hour", "5-hour"], ["seven_day", "Weekly"], ["seven_day_opus", "Weekly Opus"], ["seven_day_sonnet", "Weekly Sonnet"]];

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function normalize(j) {
  return Array.isArray(j?.limits) && j.limits.length
    ? j.limits.map((l) => ({ label: LABELS[l.kind] ?? l.kind, percent: Number(l.percent ?? 0), resets: l.resets_at ?? null }))
    : FALLBACK.filter(([k]) => j?.[k]).map(([k, label]) => ({ label, percent: Number(j[k].utilization ?? 0), resets: j[k].resets_at ?? null }));
}

class HttpError extends Error {
  constructor(status) {
    super(status === 401 ? "Token rejected; switch to this account to refresh it"
      : status === 429 ? "Rate limited by the usage API" : `Usage request failed (HTTP ${status})`);
    this.status = status;
  }
}

async function fetchLimits(token) {
  const r = await fetch(USAGE_URL, { headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" } });
  if (!r.ok) throw new HttpError(r.status);
  return normalize(await r.json());
}

/** The access token for a profile: the live file for the logged-in account (Claude keeps
 *  it fresh), aisw's copy for the others. */
async function tokenFor(profile, isLive) {
  const path = isLive ? `${home()}/.claude/.credentials.json` : `${home()}/.aisw/profiles/claude/${profile.name}/.credentials.json`;
  const o = (await readJson(path))?.claudeAiOauth;
  if (!o?.accessToken) throw new Error(isLive ? "No credentials file" : "No stored token (keyring profiles aren't read)");
  if (o.expiresAt && o.expiresAt < Date.now()) throw new Error("Token expired; switch to this account to refresh it");
  return o.accessToken;
}

const keyOf = (p) => (p.email ?? p.name).toLowerCase();

/** The cached usage for a profile (or an email): { limits, at, error?, stale? } or undefined. */
export function cachedUsage(profileOrEmail) {
  const key = typeof profileOrEmail === "string" ? profileOrEmail.toLowerCase() : keyOf(profileOrEmail);
  return (shared(CACHE_KEY) ?? {})[key];
}

/** Brings every profile's cached usage up to date, fetching only what's older than
 *  5 minutes (30 seconds with `force`) and not backing off from a rate limit. */
export async function refreshUsage(profiles, live, { force = false } = {}) {
  const email = live?.emailAddress?.toLowerCase();
  const now = Date.now();
  const updates = {};
  await Promise.all(profiles.map(async (p) => {
    const key = keyOf(p);
    const old = (shared(CACHE_KEY) ?? {})[key];
    if (old?.retryAt && old.retryAt > now) return;
    if (old?.at && now - old.at < (force ? FORCE_MIN : TTL)) return;
    try {
      const limits = await fetchLimits(await tokenFor(p, Boolean(email && p.email?.toLowerCase() === email)));
      updates[key] = { limits, at: now };
    } catch (e) {
      const message = String(e?.message ?? e);
      updates[key] = e?.status === 429 && old?.limits
        ? { ...old, stale: true, retryAt: now + BACKOFF }
        : { limits: old?.limits ?? [], at: now, error: message, stale: Boolean(old?.limits?.length), ...(e?.status === 429 ? { retryAt: now + BACKOFF } : {}) };
    }
  }));
  if (Object.keys(updates).length) setShared(CACHE_KEY, { ...(shared(CACHE_KEY) ?? {}), ...updates });
}

/** "in 4h 12m", "in 2d 5h". */
export function resetsIn(iso) {
  const ms = Date.parse(iso ?? "") - Date.now();
  if (!(ms > 0)) return "";
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `in ${d}d ${h}h` : h ? `in ${h}h ${m % 60}m` : `in ${m}m`;
}

/** "just now", "3m ago". */
export function ago(at) {
  const m = Math.floor((Date.now() - (at ?? 0)) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

export function percentColor(t, p) {
  return p >= 90 ? t.blocked : p >= 70 ? t.working : t.muted;
}

// 5h: the 5-hour session limit; wk: the weekly (7-day) limit.
const short = (label) => (label === "5-hour" ? "5h" : label === "Weekly" ? "wk" : null);

const limited = (u) => Boolean(u?.retryAt && u.retryAt > Date.now());

/** Why there are no numbers: rate limited (with when it retries), or the error. */
function noNumbers(u) {
  if (limited(u)) return `Rate limited; retrying ${resetsIn(new Date(u.retryAt).toISOString())}`;
  return u.error ?? "No limits reported";
}

/** Compact "5h 6%  wk 94%" for list rows. */
export function usageBadge(t, u) {
  if (!u) return div().text_size(10.5).text_color(t.dim).child("…");
  if (!u.limits?.length) return div().text_size(10.5).text_color(t.dim).child(limited(u) ? "rate limited" : "usage n/a");
  return h_flex().gap(6).flex_none().text_size(10.5).children(
    u.limits.filter((l) => short(l.label)).map((l) =>
      div().text_color(percentColor(t, l.percent)).child(`${short(l.label)} ${Math.round(l.percent)}%`)));
}

/** One labelled bar per limit, with its reset time. */
export function usageBars(t, u) {
  if (!u) return div().text_size(11.5).text_color(t.dim).child("Loading…");
  if (!u.limits?.length) return div().text_size(11.5).text_color(t.dim).child(noNumbers(u));
  return v_flex().gap(7).children(u.limits.map((l) => {
    const p = Math.max(0, Math.min(100, l.percent));
    return v_flex().gap(3)
      .child(h_flex().text_size(11.5).items_center()
        .child(div().flex_1().text_color(t.foreground).child(l.label))
        .child(div().text_color(t.dim).child(l.resets ? `resets ${resetsIn(l.resets)}` : ""))
        .child(div().w(42).flex_none().flex().justify_end().text_color(percentColor(t, l.percent)).child(`${Math.round(l.percent)}%`)))
      .child(div().h(5).w_full().rounded(3).bg(t.raised)
        .child(div().h_full().rounded(3).w(`${p}%`).bg(p >= 90 ? t.blocked : p >= 70 ? t.working : t.accent)));
  }));
}

// Whether the account menu draws the Usage panel on its left. Shown unless turned off.
export const SHOWN_KEY = "claude-account.usage.shown";
export const usageShown = () => shared(SHOWN_KEY) !== false;

/** The Usage panel beside the account menu: a card per account with a bar per limit.
 *  { profiles, current, loading, onRefresh, onClose }. */
export function usagePanel(t, { profiles, current, loading, onRefresh, onClose }) {
  const oldest = Math.min(...profiles.map((p) => cachedUsage(p)?.at ?? Date.now()));
  const card = (p) => {
    const u = cachedUsage(p);
    return v_flex().p(10).gap(8).rounded(8).bg(t.surface).border_1().border_color(p === current ? t.accent : t.border)
      .child(h_flex().gap(8).items_center()
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(13).font_medium().text_color(t.foreground).truncate().child(p.name))
          .child(div().text_size(11).text_color(t.muted).truncate().child(p.email ?? "")))
        .when(Boolean(u?.stale), (el) => el.child(div().text_size(10.5).text_color(t.working).child("stale")))
        .when(p === current, (el) => el.child(
          h_flex().px(8).h(20).items_center().rounded(10).bg(t.raised).text_size(11).text_color(t.done).child("Active"))))
      .child(usageBars(t, u));
  };
  return v_flex().id("usage-panel").p(10).gap(10)
    .child(h_flex().gap(8).items_center()
      .child(div().flex_1().text_size(13.5).font_semibold().child("Claude usage"))
      .child(h_flex().id("usage-reload").cursor_pointer().on_click((_e, cx) => onRefresh(cx))
        .child(svg("mods/claude-account/refresh.svg").size(13).text_color(t.dim).when(loading, (el) => el.spin(900))))
      .child(h_flex().id("usage-close").cursor_pointer().on_click((_e, cx) => onClose(cx))
        .child(svg("mods/workspace-chrome/x.svg").size(13).text_color(t.dim))))
    .when(!profiles.length, (el) => el.child(div().text_size(12).text_color(t.muted).child(loading ? "Loading…" : "No accounts yet.")))
    .children(profiles.map(card))
    .when(profiles.length > 0, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`Updated ${ago(oldest)} · cached 5 min`)));
}
