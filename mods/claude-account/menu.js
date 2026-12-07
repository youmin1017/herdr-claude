// The popup under the tab bar's account chip: click an account to switch. The
// switch runs in the "run" window and this menu closes at once. The Usage panel sits
// on its left ("Hide usage" or its x turns it off). The chip opens the popup
// frameless and wide enough for both, so each card draws its own frame.
// Up/Down picks, Enter switches, Esc closes.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, openOverlay, theme, focused, run, shared, setShared, checking, home } from "herdr";
import { liveAccount, loadProfiles, profileOfLive, keepMode, KEEP_KEY } from "./lib.js";
import { keep as saveSessions, SAVED_KEY } from "./core/sessions.js";
import { refreshUsage, cachedUsage, usageBadge, usagePanel, usageShown, SHOWN_KEY } from "./usage.js";

const ICON = (n) => `mods/workspace-chrome/${n}.svg`;
// Running Claude Code re-reads its credentials file, so a switch needs no restart.
// Restarting is still offered for what Claude only loads at start (claude.ai connectors).
const MODES = [
  ["none", "No restart", "Running Claude sessions use the new account on their next request"],
  ["this", "Restart this", "Also restart and resume the Claude in the focused terminal"],
  ["all", "Restart all", "Also restart and resume every running Claude"],
];
// After herdr-core restarts (reboot, logout, crash): tabs-claude's keep-claude.js reads it.
const KEEP_MODES = [
  ["ask", "Ask", "Ask which Claude sessions to resume"],
  ["auto", "Auto-resume", "Resume every Claude session without asking"],
  ["off", "Off", "Don't resume Claude sessions"],
];

export class Menu {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.origin = props()?.origin ?? focused()?.terminal ?? null;
    this.profiles = [];
    this.live = null;
    this.at = 0;
    this.loading = true;
    this.refreshing = true;
    this.error = null;
    this.saving = false;
    this.saveError = null;
    if (checking()) { this.loading = false; return; }
    // "Saved … ago" stays current while the menu is open.
    cx.timer.every(5000, (cx) => cx.notify());
    cx.spawn(async (cx) => {
      try {
        const [{ profiles }, live] = await Promise.all([loadProfiles(), liveAccount()]);
        this.profiles = profiles;
        this.live = live;
        const current = profileOfLive(profiles, live);
        this.at = Math.max(0, profiles.findIndex((p) => p !== current));
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
      // Cached usage shows at once; only stale entries are fetched.
      await this.refresh(cx, false);
    });
  }

  async refresh(cx, force) {
    this.refreshing = true;
    cx.notify();
    await refreshUsage(this.profiles, this.live, { force }).catch(() => {});
    this.refreshing = false;
    cx.notify();
  }

  mode() {
    const m = shared("claude-account.restart");
    return MODES.some(([id]) => id === m) ? m : "none";
  }

  choose(p) {
    if (!p) return;
    closeOverlay(props()?.overlay);
    openOverlay({
      mod: "claude-account",
      kind: "window",
      key: "claude-account-run",
      width: 440,
      height: 190,
      props: { view: "run", profile: p.name, mode: this.mode(), origin: this.origin },
    });
  }

  /** Snapshots the running Claude sessions now, as the tab bar does every 30s. */
  saveNow(cx) {
    if (this.saving) return;
    this.saving = true;
    this.saveError = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await saveSessions({ ask: keepMode(shared(KEEP_KEY)) !== "auto" });
      } catch (e) {
        this.saveError = String(e?.message ?? e);
      }
      this.saving = false;
      cx.notify();
    });
  }

  setUsage(on, cx) {
    setShared(SHOWN_KEY, on);
    cx.notify();
  }

  manage() {
    closeOverlay(props()?.overlay);
    run("mod.open", { name: "claude-account" });
  }

  key(e, cx) {
    const n = this.profiles.length;
    if (e.key === "escape") closeOverlay(props()?.overlay);
    else if (e.key === "down" && n) this.at = (this.at + 1) % n;
    else if (e.key === "up" && n) this.at = (this.at + n - 1) % n;
    else if (e.key === "enter") this.choose(this.profiles[this.at]);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  /** "Saved 2 sessions · 12s ago" (hover: which) and a Save now button. */
  savedRow(t) {
    const s = shared(SAVED_KEY);
    const mine = s && s.home === home() ? s : null;
    const ago = (ms) => ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))}s ago`
      : ms < 3600000 ? `${Math.round(ms / 60000)}m ago` : `${Math.round(ms / 3600000)}h ago`;
    const n = mine?.sessions?.length ?? 0;
    const text = this.saveError ? this.saveError
      : !mine ? "Sessions not saved yet"
      : `${n ? `Saved ${n} Claude session${n === 1 ? "" : "s"}` : "No Claude sessions to save"} · ${ago(Date.now() - mine.at)}`;
    const names = n ? mine.sessions.join(", ") : "";
    return h_flex().id("saved-row").h(22).gap(6).items_center()
      .child(svg(ICON(this.saveError ? "x" : "check")).size(11).flex_none().text_color(this.saveError ? t.blocked : mine ? t.done : t.dim))
      .child(div().id("saved-hint").flex_1().min_w(0).truncate().text_size(10.5)
        .text_color(this.saveError ? t.blocked : t.muted).when(Boolean(names), (el) => el.tooltip(names)).child(text))
      .child(h_flex().id("save-now").flex_none().h(20).px(7).gap(4).items_center().rounded(5).border_1().border_color(t.input)
        .bg(t.raised).text_size(10.5).text_color(t.foreground)
        .when(!this.saving, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.saveNow(cx)))
        .when(this.saving, (el) => el.child(svg(ICON("spinner")).size(10).spin(900)))
        .child(this.saving ? "Saving…" : "Save now"));
  }

  render() {
    const t = theme();
    const current = profileOfLive(this.profiles, this.live);
    const mode = this.mode();

    const row = (p, i) => {
      const on = p === current;
      return h_flex().id(`m-${p.name}`).h(40).px(8).gap(9).items_center().rounded(7).cursor_pointer()
        .when(i === this.at, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover))
        .on_click(() => (on ? closeOverlay(props()?.overlay) : this.choose(p)))
        .child(div().w(14).flex_none().child(on ? svg(ICON("check")).size(14).text_color(t.done) : ""))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(12.8).font_medium().text_color(t.foreground).truncate().child(p.name))
          .child(div().text_size(11).text_color(t.muted).truncate().child(p.email ?? "")))
        .child(usageBadge(t, cachedUsage(p)));
    };

    const segment = (key, now) => ([id, label]) =>
      div().id(`${key}-${id}`).flex_1().h(24).flex().items_center().justify_center().rounded(5).text_size(11.5).cursor_pointer()
        .bg(now === id ? t.raised : t.popover).text_color(now === id ? t.foreground : t.muted)
        .when(now === id, (el) => el.border_1().border_color(t.border))
        .hover((s) => s.text_color(t.foreground))
        .on_click(() => setShared(key, id))
        .child(label);

    const list = v_flex().gap(1);
    if (this.loading) list.child(h_flex().h(40).px(8).gap(8).items_center().text_size(12).text_color(t.muted)
      .child(svg(ICON("spinner")).size(13).spin(900)).child("Reading accounts…"));
    else if (this.error) list.child(div().px(8).py(6).text_size(11.5).text_color(t.blocked).child(this.error));
    else if (!this.profiles.length) list.child(div().px(8).py(6).text_size(12).text_color(t.muted).child("No accounts yet. Add one with Manage accounts below."));
    else list.children(this.profiles.map(row));

    const frame = (el) => el.rounded(8).bg(t.popover).border_1().border_color(t.border).shadow_lg();
    const shown = usageShown();
    const keep = keepMode(shared(KEEP_KEY));

    const menu = frame(v_flex()).w(300).flex_none().p(6).gap(4)
      .child(v_flex().px(8).pt(4).pb(2)
        .child(div().text_size(11).text_color(t.dim).child("Claude account"))
        .child(div().text_size(11.5).text_color(t.muted).truncate().child(this.live?.emailAddress ?? "Not logged in")))
      .child(list)
      .child(div().mx(6).my(2).h(1).bg(t.border))
      .child(v_flex().px(6).gap(4)
        .child(div().text_size(11).text_color(t.dim).child("After switching"))
        .child(h_flex().p(2).gap(2).rounded(7).bg(t.popover).border_1().border_color(t.input).children(MODES.map(segment("claude-account.restart", mode))))
        .child(div().text_size(10.5).text_color(t.dim).truncate().child(
          MODES.find(([id]) => id === mode)[2] + (mode === "this" && this.origin ? ` (${this.origin})` : ""))))
      .child(div().mx(6).my(2).h(1).bg(t.border))
      .child(v_flex().px(6).gap(4)
        .child(div().text_size(11).text_color(t.dim).child("After a reboot"))
        .child(h_flex().p(2).gap(2).rounded(7).bg(t.popover).border_1().border_color(t.input).children(KEEP_MODES.map(segment(KEEP_KEY, keep))))
        .child(div().text_size(10.5).text_color(t.dim).truncate().child(KEEP_MODES.find(([id]) => id === keep)[2]))
        .when(keep !== "off", (el) => el.child(this.savedRow(t))))
      .child(div().mx(6).my(2).h(1).bg(t.border))
      .child(h_flex().id("show-usage").h(30).px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12.5)
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.setUsage(!shown, cx))
        .child(svg(ICON("clock")).size(14).text_color(t.muted)).child(shown ? "Hide usage" : "Show usage"))
      .child(h_flex().id("manage").h(30).px(8).gap(8).items_center().rounded(7).cursor_pointer().text_size(12.5)
        .hover((s) => s.bg(t.hover)).on_click(() => this.manage())
        .child(svg(ICON("settings")).size(14).text_color(t.muted)).child("Manage accounts…"));

    // Right-aligned, so the menu stays under the chip with or without the panel.
    return h_flex().id("claude-menu").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().gap(8).items_start().justify_end().text_color(t.foreground)
      .when(shown, (el) => el.child(frame(div()).w(340).flex_none().child(usagePanel(t, {
        profiles: this.profiles,
        current,
        loading: this.loading || this.refreshing,
        onRefresh: (cx) => this.refresh(cx, true),
        onClose: (cx) => this.setUsage(false, cx),
      }))))
      .child(menu);
  }
}
