import { View, div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { panes, spaces, home, theme, run, layout, checking } from "herdr";
import { editorRows, blockHeight, iconOf, ROW, RAIL_ROW } from "./core/logic.js";

// The sidebar's Editors list, under Agents in main-claude: every pane running
// Neovim, Vim, Helix, Emacs, nano…; click one to go to it. The block sizes itself
// to its rows (the heading alone when there are none).

const BLOCK = "editors";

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

// The program's icon: this mod's full-color logo, the table's picture, or its
// one-color glyph in the brand color (the text color where that wouldn't show).
function icon(t, p, size) {
  const i = iconOf(p, t.chrome, t.foreground);
  if (!i) return null;
  return i.picture ? image(i.picture).w(size).h(size).flex_none() : svg(i.glyph).size(size).flex_none().text_color(i.color);
}

export default class Editors extends View {
  // Fits the block to its rows. Only when this mod is the layout's `editors` block,
  // and only on a change, so the resize's re-render doesn't resize again.
  fit(n, rail) {
    if (checking()) return;
    const node = find(layout(), BLOCK);
    if (node?.content?.mod !== "editors") return;
    const px = blockHeight(n, rail);
    if (node.size?.px !== px) run("layout.resize", { id: BLOCK, px });
  }

  render() {
    const t = theme();
    const rail = narrow();
    const rows = editorRows(panes(), spaces(), home());
    this.fit(rows.length, rail);
    const go = (r) => () => run("pane.focus", { pane: r.pane });

    if (rail) {
      return v_flex().size_full().min_h(0).bg(t.chrome).when(rows.length > 0, el => el.border_t(1).border_color(t.border))
        .child(v_flex().id("ed-list").flex_1().min_h(0).pt(4).overflow_y_scrollbar().children(rows.map(r =>
          h_flex().id(`ed-${r.pane}`).h(RAIL_ROW).mx(6).flex_none().rounded(6).items_center().justify_center()
            .when(r.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
            .tooltip(r.detail ? `${r.name} · ${r.detail}` : r.name).on_click(go(r))
            .child(icon(t, r.program, 15) ?? div().text_size(11).text_color(t.muted).child(r.program.name.slice(0, 2))))));
    }

    const row = (r) => h_flex().id(`ed-${r.pane}`).px(8).h(ROW).flex_none().rounded(8).items_center().gap(9)
      .when(r.focused, el => el.bg(t.selected)).hover(s => s.bg(t.hover)).cursor_pointer()
      .when(Boolean(r.cwd), el => el.tooltip(r.cwd)).on_click(go(r))
      .when(Boolean(icon(t, r.program, 16)), el => el.child(icon(t, r.program, 16)))
      .child(h_flex().flex_1().min_w(0).gap(5).items_center()
        .child(div().min_w(0).max_w(r.detail ? 150 : 220).truncate().text_color(t.foreground).child(r.name))
        .when(Boolean(r.detail), el => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${r.detail}`))))
      .when(Boolean(r.machine), el => el.child(div().flex_none().text_size(10).text_color(t.dim).child(r.machine)))
      .when(r.modified, el => el.child(div().id(`ed-mod-${r.pane}`).size(7).mx(3).flex_none().rounded(4).bg(t.dim).tooltip("Unsaved changes")));

    return v_flex().size_full().min_h(0).bg(t.chrome).border_t(1).border_color(t.border).text_size(13)
      .child(h_flex().px(16).h(41).pt(14).pb(5).flex_none().items_center().gap(6)
        .child(div().text_size(11.5).font_medium().text_color(t.dim).child("Editors"))
        .when(rows.length > 0, el => el.child(div().text_size(11).text_color(t.dim).child(String(rows.length)))))
      .child(v_flex().id("ed-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().children(rows.map(row)));
  }
}
