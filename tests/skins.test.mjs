import assert from "node:assert/strict";
import test from "node:test";
import {
  SKIN_PRESETS, getNodeSkin, applyNodeSkin, drawNodeSkin,
} from "../web/skins.mjs";

function node(properties = {}) {
  return {
    id: 37, type: "KSampler", title: "Keep this title",
    size: [185, 160], properties: { original: "untouched", ...properties },
  };
}

function canvas() {
  const log = [];
  const ctx = {
    save() { log.push("save"); },
    restore() { log.push("restore"); },
    fillRect(...args) { log.push(["rect", ...args]); },
    createLinearGradient() {
      log.push("gradient");
      return { addColorStop() {} };
    },
    beginPath() { log.push("path"); },
    arc(...args) { log.push(["arc", ...args]); },
    fill() { log.push("fill"); },
  };
  return { ctx, log };
}

test("skin presets are distinct, static, and use strictly internal color tokens", () => {
  assert.equal(SKIN_PRESETS.length, 4);
  assert.equal(new Set(SKIN_PRESETS.map((s) => s.id)).size, SKIN_PRESETS.length);
  for (const skin of SKIN_PRESETS) {
    assert.match(skin.base, /^#[0-9a-f]{6}$/i);
    assert.match(skin.edge, /^#[0-9a-f]{6}$/i);
    assert.match(skin.accent, /^#[0-9a-f]{6}$/i);
    assert.match(skin.shine, /^rgba\(/);
    assert.ok(["bubbles", "stars", "petals"].includes(skin.motif));
  }
});

test("per-node skin persists through normal workflow JSON without modifying other fields", () => {
  const original = node({ efssNodeIcon: "flower" });
  assert.equal(applyNodeSkin(original, "fairy-bloom"), true);
  assert.equal(original.properties.efssNodeSkin, "fairy-bloom");
  const restored = JSON.parse(JSON.stringify(original));
  assert.equal(getNodeSkin(restored).id, "fairy-bloom");
  assert.equal(restored.title, "Keep this title");
  assert.equal(restored.properties.original, "untouched");
  assert.equal(restored.properties.efssNodeIcon, "flower");
  assert.equal(restored.color, undefined);
});

test("skin reset removes the visual effect and leaves icon metadata untouched", () => {
  const n = node({ efssNodeIcon: "star" });
  applyNodeSkin(n, "aero-glass");
  assert.equal(applyNodeSkin(n, null), true);
  assert.equal(n.properties.efssNodeSkin, "");
  assert.equal(getNodeSkin(n), null);
  assert.equal(n.properties.efssNodeIcon, "star");
});

test("unknown skin values cannot inject CSS, URLs, or arbitrary drawing", () => {
  const n = node();
  assert.equal(applyNodeSkin(n, "<svg onload=alert(1)>"), false);
  assert.equal(applyNodeSkin(n, "url(https://malicious.test/x)"), false);
  n.properties.efssNodeSkin = "<svg onload=alert(1)>";
  assert.equal(getNodeSkin(n), null);
  const { ctx, log } = canvas();
  assert.equal(drawNodeSkin(n, ctx), false);
  assert.equal(log.length, 0);
});

test("native setter rejections and malformed metadata fail closed", () => {
  const n = node();
  n.setProperty = () => {};
  assert.equal(applyNodeSkin(n, "aero-glass"), false);
  n.setProperty = () => { throw new Error("refused"); };
  assert.equal(applyNodeSkin(n, "liquid-jade"), false);
  delete n.setProperty;
  n.properties = "legacy";
  assert.equal(applyNodeSkin(n, "aero-nocturne"), false);
  assert.equal(n.properties, "legacy");
});

test("frozen metadata is not bypassed, missing metadata is initialized once", () => {
  const n = node();
  Object.freeze(n.properties);
  assert.equal(applyNodeSkin(n, "fairy-bloom"), false);
  const empty = { properties: null };
  assert.equal(applyNodeSkin(empty, "aero-glass"), true);
  assert.deepEqual(empty.properties, { efssNodeSkin: "aero-glass" });
});

test("skins are inert without an explicit opt-in or on narrow nodes", () => {
  const { ctx, log } = canvas();
  assert.equal(drawNodeSkin(node(), ctx), false);
  const narrow = node({ efssNodeSkin: "aero-glass" });
  narrow.size = [74, 100];
  assert.equal(drawNodeSkin(narrow, ctx), false);
  assert.deepEqual(log, []);
});

test("each skin draws a static narrow accent and always restores Canvas state", () => {
  for (const skin of SKIN_PRESETS) {
    const n = node({ efssNodeSkin: skin.id });
    const { ctx, log } = canvas();
    assert.equal(drawNodeSkin(n, ctx), true);
    assert.equal(log[0], "save");
    assert.equal(log.at(-1), "restore");
    const rects = log.filter((value) => Array.isArray(value) && value[0] === "rect");
    // Top gloss + thin rims: no full-body paint.
    assert.equal(rects.length, 4);
    assert.ok(rects.every((rect) => rect[2] < 0), "skin must only touch title area");
    assert.equal(n.title, "Keep this title");
    assert.equal(n.size[0], 185);
  }
});

test("basic 2D contexts without gradient support still render edge accents", () => {
  const ctx = {
    save() {}, restore() {}, fillRect() {},
  };
  assert.equal(drawNodeSkin(node({ efssNodeSkin: "liquid-jade" }), ctx), true);
});

test("throwing drawing context always restores saved Canvas state", () => {
  const { ctx, log } = canvas();
  ctx.fillRect = () => { throw new Error("context lost"); };
  assert.throws(() => drawNodeSkin(node({ efssNodeSkin: "fairy-bloom" }), ctx), /context lost/);
  assert.equal(log.at(-1), "restore");
});
