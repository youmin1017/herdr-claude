import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout, updates } from "herdr";

// The sidebar footer of main-claude: "+ Add machine", with Settings as an icon
// on its right (one row instead of the old two).

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Same rule as workspace-chrome: the rail goes by the sidebar's width.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

export default class FooterClaude extends View {
  render() {
    const t = theme();
    const collapsed = narrow();
    const addMachine = () => run("mod.open", { name: "machine-add" });
    const iconButton = (id, icon, label, action) => h_flex().id(id).size(26).flex_none().items_center().justify_center().rounded(7)
      .text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(action)
      .child(svg(`mods/footer-claude/${icon}.svg`).size(14));
    const settings = iconButton("settings", "settings", "Settings", () => run("app.settings")).relative()
      .when(Boolean(updates().app.ready), el => el.child(div().absolute().top(4).right(4).size(5).rounded_full().bg(t.accent)));

    if (collapsed) return h_flex().size_full().bg(t.chrome).border_t(1).border_color(t.border).items_center().justify_center()
      .child(iconButton("machine", "plus", "Add machine", addMachine).w(20))
      .child(settings.w(20));

    return h_flex().size_full().bg(t.chrome).border_t(1).border_color(t.border).px(8).gap(4).items_center().text_size(13)
      .child(h_flex().id("machine").flex_1().min_w(0).h(28).px(8).gap(9).items_center().rounded(8)
        .text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground)).cursor_pointer().on_click(addMachine)
        .child(svg("mods/footer-claude/plus.svg").size(14)).child(div().truncate().child("Add machine")))
      .child(settings);
  }
}
