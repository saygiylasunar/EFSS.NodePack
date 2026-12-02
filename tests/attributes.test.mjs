import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKGROUND_MOTIFS, FOREGROUND_ACCENTS, PANEL_FONTS, safePanelFont,
  getBackgroundMotif, getForegroundAccent, applyBackgroundMotif,
  applyForegroundAccent, drawNodeBackground, drawNodeForeground,
} from "../web/attributes.mjs";

function fixture() {
  return {
    title: "Original KSampler", id: "123", size: [190, 120],
    color: "#154269", bgcolor: "#101a23",
    properties: { legacy: "keep", efssNodeIcon: "flower", efssNodeSkin: "fairy-bloom" },
    widgets_values: ["# Original Markdown\n\n<template stays raw>"],
  };
}
function canvas() {
  const events = [];
  return {
    events,
    save() { events.push("save"); },
    restore() { events.push("restore"); },
    beginPath() { events.push("begin"); },
    arc(...p) { events.push(["arc", ...p]); },
    fill() { events.push("fill"); },
    stroke() { events.push("stroke"); },
    fillRect(...p) { events.push(["rect", ...p]); },
    rect(...p) { events.push(["clipRect", ...p]); },
    clip() { events.push("clip"); },
    ellipse(...p) { events.push(["ellipse", ...p]); },
  };
}

test("background, foreground and dialog fonts have unique allowlisted names", () => {
  for (const collection of [BACKGROUND_MOTIFS, FOREGROUND_ACCENTS, PANEL_FONTS]) {
    assert.equal(collection.length, new Set(collection.map((p) => p.id)).size);
    assert.ok(collection.every((p) => /^[a-z][a-z-]+$/.test(p.id)));
  }
  assert.equal(safePanelFont("aero"), "aero");
  assert.equal(safePanelFont("mono"), "mono");
  assert.equal(safePanelFont("unexpected; color:red"), "system");
});

test("new attributes store independent native workflow metadata", () => {
  const node = fixture();
  assert.equal(getBackgroundMotif(node), null);
  assert.equal(getForegroundAccent(node), null);
  assert.equal(applyBackgroundMotif(node, "fairy-petals"), true);
  assert.equal(applyForegroundAccent(node, "fairy-dust"), true);
  const restored = JSON.parse(JSON.stringify(node));
  assert.equal(getBackgroundMotif(restored).name, "Fairy Petals");
  assert.equal(getForegroundAccent(restored).name, "Fairy Dust");
  assert.equal(restored.properties.legacy, "keep");
  assert.equal(restored.properties.efssNodeIcon, "flower");
  assert.equal(restored.properties.efssNodeSkin, "fairy-bloom");
  assert.equal(restored.color, "#154269");
  assert.equal(restored.bgcolor, "#101a23");
  assert.equal(restored.title, "Original KSampler");
  assert.deepEqual(restored.widgets_values, node.widgets_values);
});

test("native setter refusal is authoritative; no bypass or partial mutation", () => {
  const node = fixture();
  node.setProperty = () => {};
  assert.equal(applyBackgroundMotif(node, "aqua-bubbles"), false);
  assert.equal(applyForegroundAccent(node, "glass-edge"), false);
  assert.equal(getBackgroundMotif(node), null);
  node.setProperty = () => { throw Error("not permitted"); };
  assert.equal(applyBackgroundMotif(node, "night-stars"), false);
});

test("invalid IDs, malformed metadata and frozen objects fail closed", () => {
  const node = fixture();
  assert.equal(applyBackgroundMotif(node, "<svg onload=alert(1)>"), false);
  assert.equal(applyForegroundAccent(node, "url(https://evil.test)"), false);
  assert.equal(getBackgroundMotif({ properties: { efssNodeBackground: "malicious" } }), null);
  for (const bad of [0, "legacy", [], false]) {
    const other = { properties: bad };
    assert.equal(applyBackgroundMotif(other, "aqua-bubbles"), false);
    assert.equal(other.properties, bad);
  }
  Object.freeze(node.properties);
  assert.equal(applyForegroundAccent(node, "jade-corners"), false);
});

test("reset is independently reversible and uses a stable serializable empty ID", () => {
  const node = fixture();
  assert.equal(applyBackgroundMotif(node, "forest-leaves"), true);
  assert.equal(applyForegroundAccent(node, "jade-corners"), true);
  assert.equal(applyBackgroundMotif(node, null), true);
  assert.equal(node.properties.efssNodeBackground, "");
  assert.equal(getBackgroundMotif(node), null);
  assert.equal(getForegroundAccent(node).id, "jade-corners");
  assert.equal(applyForegroundAccent(node, null), true);
  assert.equal(getForegroundAccent(node), null);
  assert.equal(node.properties.efssNodeSkin, "fairy-bloom");
});

test("missing metadata is initialized as one assignment", () => {
  let value;
  const node = { get properties() { return value; }, set properties(next) { value = Object.freeze(next); } };
  assert.equal(applyBackgroundMotif(node, "night-stars"), true);
  assert.equal(value.efssNodeBackground, "night-stars");
});

test("motifs are inert on non-opt-in, collapsed, narrow or malformed nodes", () => {
  const ctx = canvas();
  const node = fixture();
  assert.equal(drawNodeBackground(node, ctx), false);
  assert.equal(ctx.events.length, 0);
  applyBackgroundMotif(node, "aqua-bubbles");
  node.flags = { collapsed: true };
  assert.equal(drawNodeBackground(node, ctx), false);
  node.flags.collapsed = false;
  for (const size of [[99, 200], [200, 63], [NaN, 99], [180, "130"]]) {
    node.size = size;
    assert.equal(drawNodeBackground(node, ctx), false);
  }
  assert.equal(ctx.events.length, 0);
});

test("each static motif draws only a clipped, bounded corner illustration", () => {
  for (const preset of BACKGROUND_MOTIFS) {
    const node = fixture();
    applyBackgroundMotif(node, preset.id);
    const ctx = canvas();
    assert.equal(drawNodeBackground(node, ctx), true);
    assert.equal(ctx.events[0], "save");
    assert.equal(ctx.events.at(-1), "restore");
    assert.ok(ctx.events.includes("clip"), "background pattern is clipped within node body");
    const rectangles = ctx.events.filter((e) => Array.isArray(e) && e[0] === "rect");
    assert.ok(rectangles.length <= 6);
    assert.ok(ctx.events.length <= 22, "constant-time rendering");
  }
});

test("foreground glints only paint narrow edge strips", () => {
  for (const preset of FOREGROUND_ACCENTS) {
    const node = fixture();
    applyForegroundAccent(node, preset.id);
    const ctx = canvas();
    assert.equal(drawNodeForeground(node, ctx), true);
    const rectangles = ctx.events.filter((e) => Array.isArray(e) && e[0] === "rect");
    assert.ok(rectangles.length >= 2 && rectangles.length <= 3);
    assert.ok(rectangles.every(([, x, y, w, h]) =>
      x >= 0 && y > 0 && x + w < node.size[0] && y + h < node.size[1]));
    assert.equal(ctx.events.at(-1), "restore");
  }
});

test("rendering safely restores context when illustration primitives throw", () => {
  const node = fixture();
  applyBackgroundMotif(node, "night-stars");
  applyForegroundAccent(node, "glass-edge");
  const background = canvas();
  background.fillRect = () => { throw Error("lost canvas"); };
  assert.throws(() => drawNodeBackground(node, background), /lost canvas/);
  assert.equal(background.events.at(-1), "restore");
  const foreground = canvas();
  foreground.fillRect = () => { throw Error("lost canvas"); };
  assert.throws(() => drawNodeForeground(node, foreground), /lost canvas/);
  assert.equal(foreground.events.at(-1), "restore");
});
