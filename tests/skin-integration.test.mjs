import assert from "node:assert/strict";
import test from "node:test";
import {
  applyNodeIcon, appearanceConflict, composeTitleRenderer, syncNodeIconRenderer,
} from "../web/decorations.mjs";
import { applyNodeSkin, getNodeSkin } from "../web/skins.mjs";

const createNode = () => ({
  id: 17, title: "KSampler", size: [185, 120],
  color: "#365d87", bgcolor: "#17283e",
  properties: { legacy: "safe" },
});

function context() {
  const events = [];
  return {
    events,
    save() { events.push("save"); },
    restore() { events.push("restore"); },
    fillRect(...args) { events.push(["rect", ...args]); },
    createLinearGradient() { return { addColorStop() {} }; },
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText(...args) { events.push(["glyph", ...args]); },
  };
}

test("a skin renders without icon or node modifications", () => {
  const node = createNode();
  const original = function () { return 42; };
  node.onDrawTitle = original;
  assert.equal(applyNodeSkin(node, "aero-glass"), true);
  assert.equal(syncNodeIconRenderer(node), true);
  const ctx = context();
  assert.equal(node.onDrawTitle(ctx), 42);
  assert.ok(ctx.events.some((event) => Array.isArray(event) && event[0] === "rect"));
  assert.ok(!ctx.events.some((event) => Array.isArray(event) && event[0] === "glyph"));
  assert.equal(node.title, "KSampler");
  assert.equal(node.color, "#365d87");
});

test("skin and icon share a single local wrapper and survive JSON serialization", () => {
  const node = createNode();
  applyNodeSkin(node, "fairy-bloom");
  applyNodeIcon(node, "flower");
  assert.equal(syncNodeIconRenderer(node), true);
  const wrapper = node.onDrawTitle;
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(node.onDrawTitle, wrapper);
  const ctx = context();
  node.onDrawTitle(ctx);
  assert.ok(ctx.events.some((event) => Array.isArray(event) && event[0] === "rect"));
  assert.ok(ctx.events.some((event) => Array.isArray(event) && event[0] === "glyph"));
  const restored = JSON.parse(JSON.stringify({
    color: node.color, bgcolor: node.bgcolor, title: node.title,
    properties: node.properties,
  }));
  assert.equal(getNodeSkin(restored).id, "fairy-bloom");
  assert.equal(restored.properties.efssNodeIcon, "flower");
  assert.equal(restored.properties.legacy, "safe");
});

test("either decoration can be removed while the other remains", () => {
  const node = createNode();
  applyNodeSkin(node, "liquid-jade");
  applyNodeIcon(node, "star");
  syncNodeIconRenderer(node);
  const wrapper = node.onDrawTitle;
  applyNodeIcon(node, null);
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(node.onDrawTitle, wrapper, "skin still requires wrapper");
  applyNodeSkin(node, null);
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(Object.hasOwn(node, "onDrawTitle"), false);
});

test("skin-only changes do not block parallel icon or color edits", () => {
  const node = createNode();
  const initial = {
    color: node.color, bgcolor: node.bgcolor,
    icon: node.properties.efssNodeIcon,
    skin: node.properties.efssNodeSkin,
  };
  applyNodeIcon(node, "note");
  assert.equal(appearanceConflict(node, initial, { skin: true }), false);
  applyNodeSkin(node, "aero-nocturne");
  assert.equal(appearanceConflict(node, initial, { skin: true }), true);
  assert.equal(appearanceConflict(node, initial, { color: true }), false);
});

test("the title renderer preserves errors from native callbacks while isolating skins", () => {
  const node = createNode();
  applyNodeSkin(node, "aero-nocturne");
  const callback = composeTitleRenderer(() => { throw new Error("native error"); });
  assert.throws(() => callback.call(node, context()), /native error/);
  const ctx = context();
  ctx.fillRect = () => { throw new Error("decoration failed"); };
  assert.equal(composeTitleRenderer(() => "native ok").call(node, ctx), "native ok");
  assert.ok(ctx.events.includes("restore"));
});

test("foreign local callback replacements stay owned by the other extension", () => {
  const node = createNode();
  applyNodeSkin(node, "aero-glass");
  syncNodeIconRenderer(node);
  const foreign = () => "foreign";
  node.onDrawTitle = foreign;
  applyNodeSkin(node, null);
  assert.equal(syncNodeIconRenderer(node), false);
  assert.equal(node.onDrawTitle, foreign);
});
