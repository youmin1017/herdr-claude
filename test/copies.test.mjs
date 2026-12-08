// Mods can't import each other's files, so tab-plus carries a copy of
// claude-account's core/logic.js and core/sessions.js. They must stay the same:
//   cp mods/claude-account/core/{logic,sessions}.js mods/tab-plus/core/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const f of ["logic.js", "sessions.js"]) {
  test(`tab-plus/core/${f} is claude-account's`, () => {
    const a = readFileSync(new URL(`../mods/claude-account/core/${f}`, import.meta.url), "utf8");
    const b = readFileSync(new URL(`../mods/tab-plus/core/${f}`, import.meta.url), "utf8");
    assert.ok(a === b, `copy it: cp mods/claude-account/core/${f} mods/tab-plus/core/`);
  });
}
