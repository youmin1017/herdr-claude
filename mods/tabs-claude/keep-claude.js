// Brings Claude sessions back after herdr-core restarts (reboot, logout, crash).
// herdr-core recovers a kept terminal as a shell in its last folder without
// running its program again, so Claude would be gone. core/sessions.js (a copy of
// claude-account's) snapshots which session runs in which terminal and, once the
// core has started again, types `claude --resume <session>` into each recovered
// shell (or opens a tab).
//
// shared "claude-account.keep" picks what happens after a restart:
//   "ask" (or unset)  claude-account's "resume" dialog asks which to resume
//   "auto" (or true)  Auto-resume: resume them all without asking
//   "off" (or false)  nothing; no snapshots either
// shared "claude-account.resume.deciding" (a time) is set while that dialog
// resumes the chosen ones, so a snapshot here doesn't race it.

import { notify, shared, openOverlay } from "herdr";
import { keep } from "./core/sessions.js";

export function keepMode() {
  const v = shared("claude-account.keep");
  if (v === false || v === "off") return "off";
  if (v === true || v === "auto") return "auto";
  return "ask";
}

let busy = false;
// The sessions the dialog was last opened for in this window: Esc means "not now",
// so the same ones aren't asked again until Herdr starts again.
let asked = "";

export async function keepClaudes() {
  const mode = keepMode();
  if (busy || mode === "off") return;
  const deciding = shared("claude-account.resume.deciding");
  if (typeof deciding === "number" && Date.now() - deciding < 120000) return;
  busy = true;
  try {
    const out = await keep({ ask: mode === "ask" });
    if (out.ask.length) {
      const key = out.ask.map((c) => c.session).sort().join(",");
      if (key !== asked) {
        asked = key;
        openOverlay({ mod: "claude-account", kind: "dialog", modal: true, width: 520, height: 420, props: { view: "resume", sessions: out.ask } });
      }
    }
    if (out.resumed.length) notifyResumed(out.resumed);
  } finally {
    busy = false;
  }
}

/** Toasts what was resumed: [{terminal, how} | {terminal, error}]. */
function notifyResumed(resumed) {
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
}
