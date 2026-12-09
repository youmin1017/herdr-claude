// node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { isEditor, parseTitle, folderLabel, editorRows, blockHeight, contrast, glyphColor, iconOf, LOGOS, HEADER, ROW, MAX_ROWS } from "../mods/editors/core/logic.js";

const nvim = { key: "nvim", name: "Neovim", agent: false, shell: false };
const hx = { key: "hx", name: "Helix", agent: false, shell: false };
const zsh = { key: "shell", name: "zsh", agent: false, shell: true };

test("isEditor", () => {
  assert.ok(isEditor(nvim));
  assert.ok(isEditor(hx));
  assert.ok(!isEditor(zsh));
  assert.ok(!isEditor({ key: "claude", agent: true }));
  assert.ok(!isEditor(undefined));
});

test("parseTitle: Vim and Neovim's set title", () => {
  assert.deepEqual(parseTitle("main.js (~/src/app) - NVIM", nvim), { file: "main.js", modified: false });
  assert.deepEqual(parseTitle("main.js + (~/src/app) - Nvim", nvim), { file: "main.js", modified: true });
  assert.deepEqual(parseTitle("notes.md = (/tmp) - VIM", nvim), { file: "notes.md", modified: false });
  assert.deepEqual(parseTitle("a b.txt +- (C:\\x (y)) - GVIM", nvim), { file: "a b.txt", modified: true });
  assert.deepEqual(parseTitle("[No Name] - NVIM", nvim), { file: null, modified: false });
  assert.deepEqual(parseTitle("[No Name] + - NVIM", nvim), { file: null, modified: true });
  assert.deepEqual(parseTitle("src/lib.rs - NVIM", nvim), { file: "lib.rs", modified: false });
});

test("parseTitle: a shell's command-line title", () => {
  assert.deepEqual(parseTitle("nvim main.js", nvim), { file: "main.js", modified: false });
  assert.deepEqual(parseTitle("nvim -O a.js ../b/c.js", nvim), { file: "c.js", modified: false });
  assert.deepEqual(parseTitle("/usr/bin/nvim +12 lib.rs", nvim), { file: "lib.rs", modified: false });
  assert.deepEqual(parseTitle("hx .", hx), { file: null, modified: false });
  assert.deepEqual(parseTitle("nvim -d", nvim), { file: null, modified: false });
});

test("parseTitle: titles that name no file", () => {
  for (const t of ["", null, "nvim", "Neovim", "~/projects/app", "/home/me", "C:\\Users\\me", "me@box: ~/src", "me@box"]) {
    assert.deepEqual(parseTitle(t, nvim), { file: null, modified: false }, String(t));
  }
  assert.deepEqual(parseTitle("README.md", hx), { file: "README.md", modified: false });
});

test("folderLabel", () => {
  assert.equal(folderLabel("/home/me", "/home/me/"), "~");
  assert.equal(folderLabel("/home/me/src/app", "/home/me"), "app");
  assert.equal(folderLabel("C:\\Users\\me\\src", "C:\\Users\\me"), "src");
  assert.equal(folderLabel(null, "/home/me"), null);
});

test("editorRows", () => {
  const spaces = [
    { id: "s1", name: "app", tabs: [{ id: "tA" }, { id: "tB" }] },
    { id: "s2", name: "dots", tabs: [{ id: "tC" }] },
  ];
  const panes = [
    { pane: "p5", terminal: "t5", tab: "tC", program: hx, title: "hx", cwd: "/home/me/dots", focused: false, name: null },
    { pane: "p1", terminal: "t1", tab: "tA", program: zsh, title: "~/src/app", cwd: "/home/me/src/app", focused: false, name: null },
    { pane: "p2", terminal: "t2", tab: "tB", program: nvim, title: "main.js + (~/src/app) - NVIM", cwd: "/home/me/src/app", focused: true, name: null },
    { pane: "p3", mod: "files", terminal: null, tab: "tA", program: nvim, title: "files", focused: false, name: null },
    { pane: "p6", terminal: "t13", tab: "tC", program: nvim, title: "t13", cwd: "/home/me/src/crm", focused: false, name: null },
    { pane: "p4", terminal: "vps/t9", tab: "tA", program: nvim, title: "t9", cwd: "/root", focused: false, name: "Config" },
  ];
  assert.deepEqual(editorRows(panes, spaces, "/home/me"), [
    { pane: "p4", terminal: "vps/t9", program: nvim, name: "Config", detail: "root", modified: false, focused: false, cwd: "/root", machine: "vps" },
    { pane: "p2", terminal: "t2", program: nvim, name: "main.js", detail: "app", modified: true, focused: true, cwd: "/home/me/src/app", machine: null },
    { pane: "p5", terminal: "t5", program: hx, name: "dots", detail: null, modified: false, focused: false, cwd: "/home/me/dots", machine: null },
    { pane: "p6", terminal: "t13", program: nvim, name: "crm", detail: "dots", modified: false, focused: false, cwd: "/home/me/src/crm", machine: null },
  ]);
  assert.deepEqual(editorRows([], spaces, "/home/me"), []);
});

test("blockHeight", () => {
  assert.equal(blockHeight(0), HEADER);
  assert.equal(blockHeight(2), HEADER + 2 * ROW + 8);
  assert.equal(blockHeight(50), blockHeight(MAX_ROWS));
  assert.equal(blockHeight(0, true), 0);
  assert.equal(blockHeight(1, true), 34);
});

test("contrast", () => {
  assert.equal(Math.round(contrast("#000", "#ffffff")), 21);
  assert.equal(contrast("#57a143", "#57a143"), 1);
  assert.equal(contrast("#57a143ff", "#57a143"), 1);
  assert.equal(contrast("green", "#000"), null);
});

test("glyphColor", () => {
  assert.equal(glyphColor({ tile: "#57a143" }, "#1e1e1e", "#eee"), "#57a143");
  assert.equal(glyphColor({ tile: "#111111" }, "#1e1e1e", "#eee"), "#eee");
  assert.equal(glyphColor({ tile: null }, "#1e1e1e", "#eee"), "#eee");
  assert.equal(glyphColor({ tile: "#57a143" }, "rgb(0,0,0)", "#eee"), "#eee");
});

test("iconOf", () => {
  const bg = "#1e1e1e", fg = "#eee";
  assert.deepEqual(iconOf({ ...nvim, icon: "icons/nvim.svg", tint: true, tile: "#57a143" }, bg, fg), { picture: "mods/editors/icons/neovim.svg" });
  assert.deepEqual(iconOf({ key: "nano", icon: "icons/nano.svg", tint: true }, bg, fg), { picture: "mods/editors/icons/nano.svg" });
  assert.deepEqual(iconOf({ ...hx, icon: "icons/hx.svg", tint: true, tile: "#706bc8" }, bg, fg), { glyph: "icons/hx.svg", color: "#706bc8" });
  assert.deepEqual(iconOf({ key: "micro", icon: "icons/micro.svg", tint: true, tile: "#706bc8" }, bg, fg), { glyph: "icons/micro.svg", color: "#706bc8" });
  assert.deepEqual(iconOf({ key: "x", icon: "icons/x.png", tint: false }, bg, fg), { picture: "icons/x.png" });
  assert.equal(iconOf({ key: "x", icon: null }, bg, fg), null);
});

test("every logo is shipped", async () => {
  const { existsSync } = await import("node:fs");
  for (const path of Object.values(LOGOS)) assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), path);
});
