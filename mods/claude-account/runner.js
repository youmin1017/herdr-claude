// The window that does a switch (kind: "window"): props { profile, mode, origin }.
// On success it posts a notification and closes itself; on failure it stays open
// with the error.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, notify, checking } from "herdr";
import { performSwitch } from "./lib.js";

export class Runner {
  init(_props, cx) {
    this.log = [];
    this.error = null;
    this.done = false;
    if (checking()) return;
    const { profile, mode, origin } = props() ?? {};
    cx.spawn(async (cx) => {
      try {
        const n = await performSwitch({ profile, mode, origin }, cx, (l) => { this.log.push(l); cx.notify(); });
        this.done = true;
        this.log.push(n ? `Done, resumed ${n} Claude session${n > 1 ? "s" : ""}` : "Done");
        cx.notify();
        notify({ title: `Claude account: ${profile}`, body: n ? `Resumed ${n} Claude session${n > 1 ? "s" : ""}` : "Running Claude sessions use it from their next request", level: "success" });
        await cx.sleep(1200);
        closeOverlay(props()?.overlay);
      } catch (e) {
        this.error = String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const running = !this.done && !this.error;
    const stop = (_e, cx) => cx.stop_propagation();
    return v_flex().size_full().p(14).gap(8).bg(t.popover).text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .child(running
          ? svg("mods/workspace-chrome/spinner.svg").size(14).text_color(t.working).spin(900)
          : svg(`mods/workspace-chrome/${this.error ? "x" : "circle-check"}.svg`).size(14).text_color(this.error ? t.blocked : t.done))
        .child(div().flex_1().text_size(13.5).font_semibold().child(`Switching Claude to "${p.profile ?? ""}"`))
        .when(!running, (el) => el.child(div().id("run-close").px(6).text_size(11.5).text_color(t.dim).cursor_pointer()
          .on_mouse_down("left", stop).on_click(() => closeOverlay(p.overlay)).child("Close"))))
      .child(v_flex().flex_1().min_h(0).gap(2).text_size(11.5)
        .children(this.log.slice(-5).map((l) => div().text_color(t.muted).truncate().child(l)))
        .when(Boolean(this.error), (el) => el.child(div().text_color(t.blocked).child(this.error))))
      .when(running, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(p.mode === "none"
        ? "Running Claude sessions pick up the new account on their next request"
        : "Chosen Claude sessions are stopped with Ctrl+C, then resumed with --resume")));
  }
}
