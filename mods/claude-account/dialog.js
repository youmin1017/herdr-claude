// The full account dialog: manage profiles (save the current login, log in a new
// account) and switch. Up/Down picks an account, Enter switches, Esc closes.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { props, closeOverlay, theme, focused, agents, notify, run, checking } from "herdr";
import { NAME_RE, aisw, liveAccount, loadProfiles, profileOfLive, findClaudes, performSwitch } from "./lib.js";

const ICON = (n) => `mods/workspace-chrome/${n}.svg`;

export class Dialog {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.at = 0;
    this.mode = null; // "this" | "all" | "none"
    this.busy = false;
    this.loading = true;
    this.error = null;
    this.log = [];
    this.profiles = [];
    this.live = null;
    this.claudes = [];
    this.origin = focused()?.terminal ?? null;
    this.newName = "";
    this.input = InputState.new({ value: "", placeholder: "New account name, e.g. work" });
    this.input.on("change", (_e, cx) => { this.newName = this.input.value().trim(); cx.notify(); });
    if (checking()) { this.loading = false; return; }
    this.reload(cx);
  }

  reload(cx) {
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const [{ profiles }, live, claudes] = await Promise.all([loadProfiles(), liveAccount(), findClaudes()]);
        this.profiles = profiles;
        this.live = live;
        this.claudes = claudes;
        const current = profileOfLive(profiles, live);
        const i = profiles.findIndex((p) => p !== current);
        this.at = Math.max(0, Math.min(this.at || (i < 0 ? 0 : i), profiles.length - 1));
        if (!this.mode) this.mode = this.here() ? "this" : claudes.length ? "all" : "none";
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.loading = false;
      cx.notify();
    });
  }

  here() {
    return this.claudes.find((c) => c.terminal === this.origin) ?? null;
  }

  targets() {
    if (this.mode === "this") return this.here() ? [this.here()] : [];
    if (this.mode === "all") return this.claudes;
    return [];
  }

  say(cx, line) {
    this.log.push(line);
    cx.notify();
  }

  close() {
    if (!this.busy) closeOverlay(props()?.overlay);
  }

  doSwitch(cx) {
    const p = this.profiles[this.at];
    if (!p || this.busy || this.loading) return;
    this.busy = true;
    this.log = [];
    this.error = null;
    cx.spawn(async (cx) => {
      try {
        const n = await performSwitch({ profile: p.name, mode: this.mode, origin: this.origin }, cx, (l) => this.say(cx, l));
        notify({
          title: `Claude account: ${p.name}`,
          body: n ? `Resumed ${n} Claude session${n > 1 ? "s" : ""}` : (p.email ?? "Claude sessions started from now on use this account"),
          level: "success",
        });
        this.busy = false;
        closeOverlay(props()?.overlay);
      } catch (e) {
        this.busy = false;
        this.error = String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  saveLive(cx) {
    const name = this.newName;
    if (!NAME_RE.test(name) || this.busy) return;
    this.busy = true;
    this.error = null;
    this.log = [`Saving the current login as "${name}"…`];
    cx.spawn(async (cx) => {
      const r = await aisw(["add", "claude", name, "--from-live"]);
      this.busy = false;
      if (!r.ok) this.error = r.message;
      else { this.log.push("Saved"); this.input.set_value(""); this.newName = ""; }
      this.reload(cx);
      cx.notify();
    });
  }

  loginNew() {
    const name = this.newName;
    if (!NAME_RE.test(name) || this.busy) return;
    closeOverlay(props()?.overlay);
    run("tab.new", { name: `aisw login ${name}`, argv: ["aisw", "add", "claude", name], focus: true });
  }

  key(e, cx) {
    const n = this.profiles.length;
    if (e.key === "escape") this.close();
    else if (e.key === "down" && n) this.at = (this.at + 1) % n;
    else if (e.key === "up" && n) this.at = (this.at + n - 1) % n;
    else if (e.key === "enter") this.doSwitch(cx);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const current = profileOfLive(this.profiles, this.live);
    const here = this.here();
    const others = this.claudes.filter((c) => !this.targets().includes(c));
    const where = (c) => {
      const a = agents().find((x) => x.address === c.terminal);
      return a ? `${a.space_name} / ${a.tab_name}` : c.cwd ?? "";
    };

    const button = (id, label, primary, enabled, onClick) =>
      h_flex().id(id).h(30).px(12).items_center().rounded(7).border_1()
        .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
        .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium()
        .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick))
        .when(!enabled, (el) => el.opacity(0.45))
        .child(label);

    const section = (text) => div().pt(12).pb(6).text_size(11.5).text_color(t.dim).child(text);

    const profileRow = (p, i) =>
      h_flex().id(`acct-${p.name}`).h(40).px(10).gap(10).items_center().rounded(8)
        .when(i === this.at, (el) => el.bg(t.selected))
        .hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => { this.at = i; cx.notify(); })
        .child(div().w(16).flex_none().child(i === this.at ? svg(ICON("chevron-right")).size(14).text_color(t.accent) : ""))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(13).font_medium().text_color(t.foreground).truncate().child(p.label ? `${p.name} · ${p.label}` : p.name))
          .child(div().text_size(11.5).text_color(t.muted).truncate().child([p.email, p.org].filter(Boolean).join(" · ") || p.auth || "")))
        .when(p === current, (el) => el.child(
          h_flex().px(8).h(20).items_center().rounded(10).bg(t.raised).text_size(11).text_color(t.done).child("Active")));

    const modeRow = (id, label, detail, enabled) =>
      h_flex().id(`mode-${id}`).py(5).px(10).gap(9).items_center().rounded(7)
        .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.mode = id; cx.notify(); }))
        .when(!enabled, (el) => el.opacity(0.45))
        .child(div().size(12).flex_none().rounded(6).border_1().border_color(this.mode === id ? t.accent : t.input)
          .when(this.mode === id, (el) => el.bg(t.accent)))
        .child(div().text_size(12.5).text_color(t.foreground).child(label))
        .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim).truncate().child(detail));

    const body = v_flex().flex_1().min_h(0).overflow_y_scrollbar();
    if (this.loading && !this.profiles.length) {
      body.child(h_flex().gap(8).py(20).items_center().text_color(t.muted).text_size(12.5)
        .child(svg(ICON("spinner")).size(14).spin(900)).child("Reading aisw accounts and running Claude sessions…"));
    } else {
      body.child(section(`Logged in as ${this.live?.emailAddress ?? "(nobody)"}${current ? ` (${current.name})` : this.live ? " (not saved as a profile yet)" : ""}`));
      if (!this.profiles.length)
        body.child(div().px(10).py(8).text_size(12.5).text_color(t.muted)
          .child("No aisw profiles yet. Type a name below, then Save current login or Log in new account."));
      body.children(this.profiles.map(profileRow));

      body.child(section("After switching, resume"));
      body.child(modeRow("this", "This terminal", here ? `${here.terminal} · ${where(here)} · ${here.session.slice(0, 8)}` : "No Claude in the focused terminal", Boolean(here)));
      body.child(modeRow("all", `All Claude sessions (${this.claudes.length})`, this.claudes.map((c) => c.terminal).join(", "), this.claudes.length > 0));
      body.child(modeRow("none", "Switch only", "Only Claude sessions started later use the new account", true));
      if (others.length && this.mode !== "none")
        body.child(div().px(10).pt(4).text_size(11.5).text_color(t.blocked)
          .child(`${others.length} other Claude session${others.length > 1 ? "s" : ""} (${others.map((c) => c.terminal).join(", ")}) won't restart. They share the same credentials file and may write the old account back when they refresh their token.`));
      if (this.mode === "none" && this.claudes.length)
        body.child(div().px(10).pt(4).text_size(11.5).text_color(t.blocked)
          .child("Running Claude sessions won't restart and may write the old account back when they refresh their token."));

      body.child(section("Add an account"));
      body.child(h_flex().gap(8).items_center()
        .child(Input.new(this.input).flex_1().h(30).px(9).rounded(7).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground))
        .child(button("save-live", "Save current login", false, NAME_RE.test(this.newName) && !this.busy, (_e, cx) => this.saveLive(cx)))
        .child(button("login-new", "Log in new account", false, NAME_RE.test(this.newName) && !this.busy, () => this.loginNew())));
    }

    const status = v_flex().gap(2).text_size(11.5)
      .children(this.log.slice(-4).map((l) => div().text_color(t.muted).truncate().child(l)))
      .when(Boolean(this.error), (el) => el.child(div().text_color(t.blocked).child(this.error)));

    const selected = this.profiles[this.at];
    return v_flex().id("claude-account").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(16).gap(6).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(15).font_semibold().child("Claude account"))
        .child(h_flex().id("reload").cursor_pointer().on_click((_e, cx) => { if (!this.busy) this.reload(cx); })
          .child(svg("mods/claude-account/refresh.svg").size(13).text_color(t.dim).when(this.loading, (el) => el.spin(900))))
        .child(div().text_size(11).text_color(t.dim).child(this.busy ? "Working…" : "Esc")))
      .child(body)
      .child(status)
      .child(h_flex().pt(6).gap(8).justify_end()
        .child(button("cancel", "Cancel", false, !this.busy, () => this.close()))
        .child(button("switch", this.busy ? "Switching…" : selected ? `Switch to ${selected.name}` : "Switch", true,
          Boolean(selected) && !this.busy && !this.loading, (_e, cx) => this.doSwitch(cx))));
  }
}
