// "Log in new account" (kind: "window", props { name }): opens a tab running
// `claude auth login` with its config in a fresh folder under ~/.ai-accounts, so the
// current login is untouched, then watches that folder and saves what the login
// wrote as `name`. The folder is deleted afterwards, or on Cancel. Gives up after
// 10 minutes.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, notify, run, checking } from "herdr";
import { loginPlan, prepareLogin, finishLogin, cleanupLogin } from "./core/accounts.js";

const WAIT_MS = 10 * 60 * 1000;

export class Login {
  init(_props, cx) {
    this.state = "waiting"; // "waiting" | "done" | "failed" | "cancelled"
    this.error = null;
    this.dir = null;
    if (checking()) return;
    const name = props()?.name;
    cx.spawn(async (cx) => {
      try {
        const { dir, argv } = loginPlan(name);
        this.dir = dir;
        await prepareLogin(dir);
        run("tab.new", { name: `Claude login: ${name}`, argv, focus: true });
        const until = Date.now() + WAIT_MS;
        let saved = null;
        while (!saved && this.state === "waiting" && Date.now() < until) {
          await cx.sleep(2000);
          saved = await finishLogin(dir, name);
        }
        if (this.state !== "waiting") return;
        if (!saved) throw new Error("No login after 10 minutes");
        this.state = "done";
        cx.notify();
        notify({ title: `Saved Claude account "${name}"`, body: saved.email, level: "success" });
        await cleanupLogin(dir).catch(() => {});
        await cx.sleep(1200);
        closeOverlay(props()?.overlay);
      } catch (e) {
        if (this.state !== "waiting") return;
        this.state = "failed";
        this.error = String(e?.message ?? e);
        if (this.dir) await cleanupLogin(this.dir).catch(() => {});
        cx.notify();
      }
    });
  }

  cancel(cx) {
    if (this.state === "waiting") {
      this.state = "cancelled";
      if (this.dir) cx.spawn(async () => { await cleanupLogin(this.dir).catch(() => {}); });
    }
    closeOverlay(props()?.overlay);
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const stop = (_e, cx) => cx.stop_propagation();
    const waiting = this.state === "waiting";
    return v_flex().size_full().p(14).gap(8).bg(t.popover).text_color(t.foreground)
      .child(h_flex().gap(8).items_center()
        .child(waiting
          ? svg("mods/workspace-chrome/spinner.svg").size(14).text_color(t.working).spin(900)
          : svg(`mods/workspace-chrome/${this.error ? "x" : "circle-check"}.svg`).size(14).text_color(this.error ? t.blocked : t.done))
        .child(div().flex_1().text_size(13.5).font_semibold().child(`Logging in "${p.name ?? ""}"`))
        .child(div().id("login-close").px(6).text_size(11.5).text_color(t.dim).cursor_pointer()
          .on_mouse_down("left", stop).on_click((_e, cx) => this.cancel(cx)).child(waiting ? "Cancel" : "Close")))
      .child(div().text_size(11.5).text_color(this.error ? t.blocked : t.muted).child(
        this.error ?? (waiting
          ? "Finish the login in the new tab (it opens the browser). It's saved here as soon as it's done; your current login stays as it is."
          : "Saved.")));
  }
}
