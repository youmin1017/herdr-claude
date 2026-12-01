// Plan usage per account, from the OAuth usage endpoint Claude Code's /usage reads.
// Tokens are only sent to api.anthropic.com. A token is never refreshed here: an
// expired one shows as such until that account is used again.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { home, readTextFile } from "herdr";

const USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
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
  const limits = Array.isArray(j?.limits) && j.limits.length
    ? j.limits.map((l) => ({ label: LABELS[l.kind] ?? l.kind, percent: Number(l.percent ?? 0), resets: l.resets_at ?? null }))
    : FALLBACK.filter(([k]) => j?.[k]).map(([k, label]) => ({ label, percent: Number(j[k].utilization ?? 0), resets: j[k].resets_at ?? null }));
  return { limits, at: Date.now() };
}

/** Usage for one OAuth access token: { limits: [{ label, percent, resets }] }. */
export async function fetchUsage(token) {
  const r = await fetch(USAGE_URL, { headers: { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" } });
  if (!r.ok) throw new Error(r.status === 401 ? "Token rejected; switch to this account to refresh it" : `Usage request failed (HTTP ${r.status})`);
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

/** name -> { limits } | { error } for every profile. */
export async function usageFor(profiles, live) {
  const email = live?.emailAddress?.toLowerCase();
  const out = {};
  await Promise.all(profiles.map(async (p) => {
    try {
      out[p.name] = await fetchUsage(await tokenFor(p, Boolean(email && p.email?.toLowerCase() === email)));
    } catch (e) {
      out[p.name] = { error: String(e?.message ?? e) };
    }
  }));
  return out;
}

/** "in 4h 12m", "in 2d 5h". */
export function resetsIn(iso) {
  const ms = Date.parse(iso ?? "") - Date.now();
  if (!(ms > 0)) return "";
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return d ? `in ${d}d ${h}h` : h ? `in ${h}h ${m % 60}m` : `in ${m}m`;
}

export function percentColor(t, p) {
  return p >= 90 ? t.blocked : p >= 70 ? t.working : t.muted;
}

const short = (label) => (label === "5-hour" ? "5h" : label === "Weekly" ? "7d" : null);

/** Compact "5h 6% · 7d 94%" for list rows. */
export function usageBadge(t, u) {
  if (!u) return div().text_size(10.5).text_color(t.dim).child("…");
  if (u.error) return div().text_size(10.5).text_color(t.dim).child("usage n/a");
  return h_flex().gap(6).flex_none().text_size(10.5).children(
    u.limits.filter((l) => short(l.label)).map((l) =>
      div().text_color(percentColor(t, l.percent)).child(`${short(l.label)} ${Math.round(l.percent)}%`)));
}

/** One labelled bar per limit, with its reset time. */
export function usageBars(t, u) {
  if (!u) return div().text_size(11.5).text_color(t.dim).child("Loading…");
  if (u.error) return div().text_size(11.5).text_color(t.dim).child(u.error);
  if (!u.limits.length) return div().text_size(11.5).text_color(t.dim).child("No limits reported");
  return v_flex().gap(7).children(u.limits.map((l) => {
    const p = Math.max(0, Math.min(100, l.percent));
    return v_flex().gap(3)
      .child(h_flex().text_size(11.5).items_center()
        .child(div().flex_1().text_color(t.foreground).child(l.label))
        .child(div().text_color(t.dim).child(l.resets ? `resets ${resetsIn(l.resets)}` : ""))
        .child(div().w(42).flex_none().text_color(percentColor(t, l.percent)).child(`${Math.round(l.percent)}%`)
          .flex().justify_end()))
      .child(div().h(5).w_full().rounded(3).bg(t.raised)
        .child(div().h_full().rounded(3).w(`${p}%`).bg(p >= 90 ? t.blocked : p >= 70 ? t.working : t.accent)));
  }));
}
