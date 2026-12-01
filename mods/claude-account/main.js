// Claude account switching (aisw). One mod, three views, picked by props().view:
//   (none)  the full dialog: manage and switch accounts (palette: "Claude: Switch account")
//   "menu"  the tab bar chip's popup: click an account to switch
//   "run"   a small window that does the switch (kind: "window", so closing the menu
//           doesn't cancel it)
//   "usage" the Usage window: each account's plan limits

import { View } from "gpui-kit";
import { props } from "herdr";
import { Dialog } from "./dialog.js";
import { Menu } from "./menu.js";
import { Runner } from "./runner.js";
import { UsageView } from "./usageview.js";

const VIEWS = { menu: Menu, run: Runner, usage: UsageView };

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
