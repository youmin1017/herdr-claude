// Asks which Claude sessions to bring back after herdr-core restarted (reboot,
// logout, crash), when "After a reboot" is Ask. tabs-claude's keep-claude.js opens
// it with props().sessions: [{terminal, session, cwd, title, space}] from
// `claudes.nu keep --ask`. Resume starts the checked ones and forgets the rest;
// Skip forgets them all; Esc closes and asks again the next time Herdr starts.
// "Always resume" turns on Auto-resume.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, spaces, notify, setShared, checking } from "herdr";
import { decideResume, KEEP_KEY } from "./lib.js";

const ICON = (n) => `mods/workspace-chrome/${n}.svg`;

export class Resume {
  init(_props, cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.sessions = Array.isArray(props()?.sessions) ? props().sessions : [];
    this.on = new Set(this.sessions.map((c) => c.session));
    this.always = false;
    this.busy = false;
    this.error = null;
  }

  close() {
    if (!this.busy) closeOverlay(props()?.overlay);
  }

  decide(ids, cx) {
    if (this.busy || checking()) return;
    this.busy = true;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const resumed = await decideResume(ids);
        if (this.always) setShared(KEEP_KEY, "auto");
        const ok = resumed.filter((x) => !x.error), failed = resumed.filter((x) => x.error);
        if (ok.length) notify({
          title: `Resumed ${ok.length} Claude session${ok.length === 1 ? "" : "s"}`,
          body: ok.map((x) => `${x.terminal}${x.how === "tab" ? " (new tab)" : ""}`).join(", "),
          level: "success",
        });
        if (failed.length) notify({
          title: `Couldn't resume ${failed.length} Claude session${failed.length === 1 ? "" : "s"}`,
          body: failed.map((x) => `${x.terminal}: ${x.error}`).join("\n"),
          level: "warning",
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

  toggle(id, cx) {
    if (this.busy) return;
    if (this.on.has(id)) this.on.delete(id); else this.on.add(id);
    cx.notify();
  }

  key(e, cx) {
    if (e.key === "escape") this.close();
    else if (e.key === "enter") this.decide([...this.on], cx);
    else return;
    cx.stop_propagation();
  }

  render(cx) {
    const t = theme();
    const spaceName = (id) => spaces().find((s) => s.id === id)?.name ?? null;

    const check = (on) => div().size(14).flex_none().flex().items_center().justify_center().rounded(4).border_1()
      .border_color(on ? t.accent : t.input).when(on, (el) => el.bg(t.accent))
      .when(on, (el) => el.child(svg(ICON("check")).size(11).text_color(t.accent_foreground)));

    const row = (c) => {
      const on = this.on.has(c.session);
      const where = [spaceName(c.space), c.cwd].filter(Boolean).join(" · ");
      return h_flex().id(`s-${c.session}`).py(6).px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => this.toggle(c.session, cx))
        .child(check(on))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_size(12.8).font_medium().text_color(t.foreground).truncate().child(c.title ?? c.session.slice(0, 8)))
          .child(div().text_size(11).text_color(t.muted).truncate().child(where)))
        .child(div().text_size(11).text_color(t.dim).child(c.terminal));
    };

    const button = (id, label, primary, enabled, onClick) =>
      h_flex().id(id).h(30).px(12).items_center().rounded(7).border_1()
        .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
        .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium()
        .when(enabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)).on_click(onClick))
        .when(!enabled, (el) => el.opacity(0.45))
        .child(label);

    const n = this.on.size;
    return v_flex().id("claude-resume").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).p(16).gap(8).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center().gap(8)
        .child(div().flex_1().text_size(15).font_semibold().child("Resume Claude sessions?"))
        .child(div().text_size(11).text_color(t.dim).child(this.busy ? "Resuming…" : "Esc: later")))
      .child(div().text_size(12).text_color(t.muted)
        .child("herdr-core restarted (reboot, logout or a crash), so these Claude sessions stopped. Pick the ones to bring back with --resume."))
      .child(v_flex().flex_1().min_h(0).overflow_y_scrollbar().gap(1).children(this.sessions.map(row)))
      .child(h_flex().id("always").py(4).px(10).gap(10).items_center().rounded(7).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.always = !this.always; cx.notify(); })
        .child(check(this.always))
        .child(div().text_size(12).text_color(t.foreground).child("Always resume without asking (Auto-resume)")))
      .when(Boolean(this.error), (el) => el.child(div().text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(h_flex().pt(4).gap(8).justify_end()
        .child(button("skip", "Skip", false, !this.busy, (_e, cx) => this.decide([], cx)))
        .child(button("resume", this.busy ? "Resuming…" : `Resume ${n}`, true, n > 0 && !this.busy, (_e, cx) => this.decide([...this.on], cx))));
  }
}
