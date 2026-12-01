// The Usage panel: every account's plan limits with bars and reset times. It is a
// floating block pinned to the top right of the work area (layouts/main-claude.json,
// props { view: "usage" }), shown while shared "claude-account.usage.shown" is true;
// "Show usage" in the menu or dialog toggles it. Numbers come from the shared usage
// cache, so showing it costs no request when they're fresh.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, shared, setShared, checking } from "herdr";
import { liveAccount, loadProfiles, profileOfLive } from "./lib.js";
import { refreshUsage, cachedUsage, usageBars, ago } from "./usage.js";

export const SHOWN_KEY = "claude-account.usage.shown";
const PROFILES_EVERY = 60 * 1000;

export function toggleUsage() {
  setShared(SHOWN_KEY, !shared(SHOWN_KEY));
}

export class UsageView {
  init(_props, cx) {
    this.profiles = [];
    this.live = null;
    this.loadedAt = 0;
    this.loading = false;
    this.error = null;
    if (checking()) return;
    // Cheap while hidden: nothing runs. While shown, profiles reload every minute and
    // usage only when its cache is older than 5 minutes.
    cx.timer.every(5000, (cx) => { if (shared(SHOWN_KEY)) this.load(cx, false); });
    if (shared(SHOWN_KEY)) this.load(cx, false);
  }

  load(cx, force) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        if (force || !this.loadedAt || Date.now() - this.loadedAt > PROFILES_EVERY) {
          const [{ profiles }, live] = await Promise.all([loadProfiles(), liveAccount()]);
          this.profiles = profiles;
          this.live = live;
          this.loadedAt = Date.now();
        }
        await refreshUsage(this.profiles, this.live, { force });
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  render() {
    if (!shared(SHOWN_KEY)) return div();
    const t = theme();
    const current = profileOfLive(this.profiles, this.live);
    const stop = (_e, cx) => cx.stop_propagation();
    const oldest = Math.min(...this.profiles.map((p) => cachedUsage(p)?.at ?? Date.now()));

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

    return v_flex().id("usage-panel").w(340).p(10).gap(10).text_color(t.foreground)
      .on_mouse_down("left", stop)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(13.5).font_semibold().child("Claude usage"))
        .child(h_flex().id("usage-reload").cursor_pointer()
          .on_click((_e, cx) => this.load(cx, true))
          .child(svg("mods/claude-account/refresh.svg").size(13).text_color(t.dim).when(this.loading, (el) => el.spin(900))))
        .child(h_flex().id("usage-close").cursor_pointer().on_click(() => setShared(SHOWN_KEY, false))
          .child(svg("mods/workspace-chrome/x.svg").size(13).text_color(t.dim))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(this.error)))
      .when(!this.profiles.length && !this.loading && !this.error, (el) =>
        el.child(div().text_size(12).text_color(t.muted).child(this.loadedAt ? "No accounts yet. Add one with Manage accounts." : "Loading…")))
      .children(this.profiles.map(card))
      .child(div().text_size(10.5).text_color(t.dim).child(
        `Updated ${ago(oldest)} · cached 5 min · same data as Claude Code's /usage`));
  }
}
