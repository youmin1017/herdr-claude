// The Claude account button at the tab bar's top right. It shows the account
// Claude Code is logged in as (the aisw profile name when one matches) and opens
// the claude-account mod's menu. Mods can't import each other, so this reads the
// files itself: ~/.claude.json and ~/.aisw.

import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, readTextFile, openOverlay, focused, shared } from "herdr";

async function readJson(path) {
  try {
    const text = await readTextFile(path);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** { name, email, at }: the live login and its aisw profile name, if any. */
export async function loadClaudeAccount() {
  // Forward slashes work on Windows too.
  const email = (await readJson(`${home()}/.claude.json`))?.oauthAccount?.emailAddress ?? null;
  const cfg = await readJson(`${home()}/.aisw/config.json`);
  let name = null;
  for (const n of Object.keys(cfg?.profiles?.claude ?? {})) {
    const acct = await readJson(`${home()}/.aisw/profiles/claude/${n}/oauth-account.json`);
    if (email && acct?.emailAddress?.toLowerCase() === email.toLowerCase()) { name = n; break; }
  }
  return { name, email, at: Date.now() };
}

export function claudeChip(t, polled) {
  // A switch just made (shared by the claude-account mod) wins until the next poll.
  const recent = shared("claude-account.current");
  const s = recent && (!polled || recent.at > polled.at) ? recent : polled;
  const text = s?.name ?? s?.email?.split("@")[0] ?? "Claude";
  return h_flex().id("claude-account-chip").h(26).max_w(200).px(8).gap(6).flex_none().items_center().rounded(6)
    .text_size(12).bg(t.chrome).text_color(t.muted)
    .hover((st) => st.bg(t.hover).text_color(t.foreground))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(() => openOverlay({
      mod: "claude-account",
      kind: "popup",
      width: 300,
      props: { view: "menu", origin: focused()?.terminal ?? null },
    }))
    .child(image("icons/claude.svg").size(14).flex_none())
    .child(div().min_w(0).truncate().child(text))
    .child(svg("mods/workspace-chrome/chevron-down.svg").size(12).flex_none().text_color(t.dim));
}
