// Brings Claude sessions back after herdr-core restarts (reboot, logout, crash).
// herdr-core recovers a kept terminal as a shell in its last folder without
// running its program again, so Claude would be gone. claude-account's
// scripts/claudes.nu `keep` snapshots which session runs in which terminal and,
// once the core has started again, types `claude --resume <session>` into each
// recovered shell (or opens a tab). Mods can't import each other, so this runs
// the script by path. shared "claude-account.keep" = false turns it off.

import { exec, appHome, terminals, notify, shared } from "herdr";

let busy = false;

export async function keepClaudes() {
  if (busy || shared("claude-account.keep") === false) return;
  busy = true;
  try {
    const known = terminals()
      .filter((t) => t.state === "live" && !String(t.address).includes("/") && t.pid)
      .map(({ address, pid, argv, cwd, labels }) => ({ address, pid, argv, cwd, labels }));
    const script = `${appHome()}/mods/claude-account/scripts/claudes.nu`;
    const r = await exec("nu", ["--no-config-file", script, "keep", "--terminals", JSON.stringify(known)], { timeout: 60000 });
    let out = null;
    try { out = JSON.parse(r.stdout); } catch {}
    if (!out?.resumed) return;
    const ok = out.resumed.filter((x) => !x.error), failed = out.resumed.filter((x) => x.error);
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
  } finally {
    busy = false;
  }
}
