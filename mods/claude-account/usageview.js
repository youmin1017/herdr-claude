// The Usage window (kind: "window"): every account's plan limits with bars and reset
// times, refreshed every minute while open.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, checking } from "herdr";
import { liveAccount, loadProfiles, profileOfLive } from "./lib.js";
import { usageFor, usageBars } from "./usage.js";

export class UsageView {
  init(_props, cx) {
    this.profiles = [];
    this.live = null;
    this.usage = {};
    this.loading = true;
    this.error = null;
    if (checking()) { this.loading = false; return; }
    this.load(cx);
    cx.timer.every(60000, (cx) => this.load(cx));
  }

  load(cx) {
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const [{ profiles }, live] = await Promise.all([loadProfiles(), liveAccount()]);
        this.profiles = profiles;
        this.live = live;
        this.usage = await usageFor(profiles, live);
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  render() {
    const t = theme();
    const current = profileOfLive(this.profiles, this.live);
    const stop = (_e, cx) => cx.stop_propagation();

    const card = (p) =>
      v_flex().p(10).gap(8).rounded(8).bg(t.surface).border_1().border_color(p === current ? t.accent : t.border)
        .child(h_flex().gap(8).items_center()
          .child(v_flex().flex_1().min_w(0)
            .child(div().text_size(13).font_medium().text_color(t.foreground).truncate().child(p.name))
            .child(div().text_size(11).text_color(t.muted).truncate().child(p.email ?? "")))
          .when(p === current, (el) => el.child(
            h_flex().px(8).h(20).items_center().rounded(10).bg(t.raised).text_size(11).text_color(t.done).child("Active"))))
        .child(usageBars(t, this.usage[p.name]));

    return v_flex().w_full().p(14).gap(10).bg(t.popover).text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .child(div().flex_1().text_size(14).font_semibold().child("Claude usage"))
        .child(h_flex().id("usage-reload").cursor_pointer().on_mouse_down("left", stop)
          .on_click((_e, cx) => { if (!this.loading) this.load(cx); })
          .child(svg("mods/claude-account/refresh.svg").size(13).text_color(t.dim).when(this.loading, (el) => el.spin(900))))
        .child(div().id("usage-close").px(4).text_size(11.5).text_color(t.dim).cursor_pointer()
          .on_mouse_down("left", stop).on_click(() => closeOverlay(props()?.overlay)).child("Close")))
      .when(Boolean(this.error), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(this.error)))
      .when(!this.profiles.length && !this.loading && !this.error, (el) =>
        el.child(div().text_size(12).text_color(t.muted).child("No accounts yet. Add one with Manage accounts.")))
      .children(this.profiles.map(card))
      .child(div().text_size(10.5).text_color(t.dim).child("From Anthropic's usage API, as in Claude Code's /usage. Refreshes every minute."));
  }
}

/** Opens (or brings back) the Usage window. */
export function usageWindowSpec() {
  return { mod: "claude-account", kind: "window", key: "claude-account-usage", width: 420, props: { view: "usage" } };
}
