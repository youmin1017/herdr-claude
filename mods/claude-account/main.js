// Claude account switching (core/accounts.js). One mod, five views, picked by props().view:
//   (none)  the full dialog: manage and switch accounts (palette: "Claude: Switch account")
//   "menu"  the tab bar chip's popup: click an account to switch; the Usage panel
//           (each account's plan limits) sits on its left
//   "login"  a window that waits for "Log in new account" to finish and saves it
//   "resume" after herdr-core restarted: asks which Claude sessions to resume
//   "run"   a small window that does the switch (kind: "window", so closing the menu
//           doesn't cancel it)

import { View } from "gpui-kit";
import { props } from "herdr";
import { Dialog } from "./dialog.js";
import { Menu } from "./menu.js";
import { Runner } from "./runner.js";
import { Resume } from "./resume.js";
import { Login } from "./login.js";

const VIEWS = { menu: Menu, run: Runner, resume: Resume, login: Login };

export default class ClaudeAccount extends View {
  init(p, cx) {
    const V = VIEWS[props()?.view] ?? Dialog;
    this.impl = new V();
    this.impl.init(p, cx);
  }

  render(cx) {
    return this.impl.render(cx);
  }
}
