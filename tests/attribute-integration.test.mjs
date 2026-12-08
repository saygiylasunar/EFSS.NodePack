import assert from "node:assert/strict";
import test from "node:test";
import {
  appearanceConflict, syncNodeAttributeRenderers, composeBackgroundRenderer,
  composeForegroundRenderer, syncNodeIconRenderer,
} from "../web/decorations.mjs";
import {
  applyBackgroundMotif, applyForegroundAccent,
} from "../web/attributes.mjs";
import { applyNodeSkin } from "../web/skins.mjs";

function node() {
  return { size: [185, 140], title: "Keep title", color: "#234567",
    properties: { efssNodeIcon: "flower" } };
}
function context(events) {
  return {
    save() { events.push("save"); },
    restore() { events.push("restore"); },
    beginPath() {}, arc() {}, fill() {}, stroke() {},
    fillRect() { events.push("paint"); },
    rect() {}, clip() {},
  };
}

test("the new background/foreground wrappers retain callback semantics and draw order", () => {
  const n = node();
  applyBackgroundMotif(n, "night-stars");
  applyForegroundAccent(n, "glass-edge");
  const events = [];
  const originalBg = function (...args) {
    assert.equal(this, n);
    assert.equal(args[1], "canvas");
    events.push("native-background");
    return "background-result";
  };
  const originalFg = function (...args) {
    assert.equal(this, n);
    assert.equal(args[1], "canvas");
    events.push("native-foreground");
    return "foreground-result";
  };
  const ctx = context(events);
  assert.equal(composeBackgroundRenderer(originalBg).call(n, ctx, "canvas"), "background-result");
  assert.ok(events.indexOf("native-background") < events.indexOf("paint"), "motif stays visible after the host background");
  events.length = 0;
  assert.equal(composeForegroundRenderer(originalFg).call(n, ctx, "canvas"), "foreground-result");
  assert.ok(events.indexOf("native-foreground") < events.indexOf("paint"));
});

test("native drawing errors propagate but optional motif errors remain isolated", () => {
  const n = node();
  applyBackgroundMotif(n, "night-stars");
  applyForegroundAccent(n, "jade-corners");
  const errors = context([]);
  errors.fillRect = () => { throw Error("decorative failure"); };
  assert.equal(composeBackgroundRenderer(() => 10).call(n, errors), 10);
  assert.equal(composeForegroundRenderer(() => 11).call(n, errors), 11);
  assert.throws(
    () => composeBackgroundRenderer(() => { throw Error("native failure"); }).call(n, errors),
    /native failure/
  );
  assert.throws(
    () => composeForegroundRenderer(() => { throw Error("native failure"); }).call(n, errors),
    /native failure/
  );
});

test("node-local wrappers are installed only on opt-in nodes and removed independently", () => {
  const n = node();
  assert.equal(syncNodeAttributeRenderers(n), false);
  assert.equal(Object.hasOwn(n, "onDrawBackground"), false);
  assert.equal(Object.hasOwn(n, "onDrawForeground"), false);

  const original = () => 9;
  n.onDrawBackground = original;
  applyBackgroundMotif(n, "aqua-bubbles");
  applyForegroundAccent(n, "glass-edge");
  assert.equal(syncNodeAttributeRenderers(n), true);
  const bg = n.onDrawBackground, fg = n.onDrawForeground;
  assert.notEqual(bg, original);
  assert.equal(syncNodeAttributeRenderers(n), true);
  assert.equal(n.onDrawBackground, bg);
  assert.equal(n.onDrawForeground, fg);

  applyBackgroundMotif(n, null);
  assert.equal(syncNodeAttributeRenderers(n), true);
  assert.equal(n.onDrawBackground, original);
  assert.equal(n.onDrawForeground, fg);
  applyForegroundAccent(n, null);
  assert.equal(syncNodeAttributeRenderers(n), true);
  assert.equal(Object.hasOwn(n, "onDrawForeground"), false);
});

test("foreign replacements and inherited callbacks retain ownership", () => {
  const inherited = () => 12;
  const n = Object.assign(Object.create({ onDrawBackground: inherited }), node());
  applyBackgroundMotif(n, "forest-leaves");
  syncNodeAttributeRenderers(n);
  const foreign = () => 99;
  n.onDrawBackground = foreign;
  applyBackgroundMotif(n, null);
  assert.equal(syncNodeAttributeRenderers(n), false);
  assert.equal(n.onDrawBackground, foreign);
  const n2 = Object.assign(Object.create({ onDrawBackground: inherited }), node());
  applyBackgroundMotif(n2, "fairy-petals");
  syncNodeAttributeRenderers(n2);
  applyBackgroundMotif(n2, null);
  syncNodeAttributeRenderers(n2);
  assert.equal(Object.hasOwn(n2, "onDrawBackground"), false);
  assert.equal(n2.onDrawBackground, inherited);
});

test("attributes stay independent from node title, skin, color and native icon renderer", () => {
  const n = node();
  const initial = {
    color: n.color, bgcolor: n.bgcolor, icon: n.properties.efssNodeIcon,
    skin: n.properties.efssNodeSkin, background: undefined, foreground: undefined,
  };
  applyBackgroundMotif(n, "fairy-petals");
  assert.equal(appearanceConflict(n, initial, { background: true }), true);
  assert.equal(appearanceConflict(n, initial, { foreground: true }), false);
  assert.equal(appearanceConflict(n, initial, { color: true, skin: true, icon: true }), false);
  applyNodeSkin(n, "fairy-bloom");
  syncNodeIconRenderer(n);
  syncNodeAttributeRenderers(n);
  assert.equal(n.title, "Keep title");
  assert.equal(n.color, "#234567");
  assert.equal(n.properties.efssNodeIcon, "flower");
  assert.equal(n.properties.efssNodeSkin, "fairy-bloom");
  const restored = JSON.parse(JSON.stringify({
    properties: n.properties, title: n.title, color: n.color,
  }));
  assert.equal(restored.properties.efssNodeBackground, "fairy-petals");
  assert.equal(restored.properties.efssNodeSkin, "fairy-bloom");
});

test("accessor-owned host callbacks are left unchanged", () => {
  const n = node();
  let called;
  Object.defineProperty(n, "onDrawBackground", {
    configurable: true, get() { return called; }, set(x) { called = x; },
  });
  applyBackgroundMotif(n, "aqua-bubbles");
  assert.equal(syncNodeAttributeRenderers(n), false);
  const descriptor = Object.getOwnPropertyDescriptor(n, "onDrawBackground");
  assert.equal(typeof descriptor.get, "function");
  assert.equal(called, undefined);
});


test("native background errors abort optional drawing without hiding the host failure", () => {
  const n = node();
  applyBackgroundMotif(n, "fairy-petals");
  const events = [];
  const callback = composeBackgroundRenderer(() => {
    events.push("native-error");
    throw new Error("native background failed");
  });
  assert.throws(() => callback.call(n, context(events)), /native background failed/);
  assert.deepEqual(events, ["native-error"], "EFSS must not paint after native failure");
});

test("a host's opaque background paint no longer hides the motif", () => {
  const n = node();
  applyBackgroundMotif(n, "night-stars");
  const events = [];
  const native = function (ctx) { ctx.fillRect(0, 0, 180, 140); events.push("native-done"); };
  composeBackgroundRenderer(native).call(n, context(events));
  const lastNative = events.indexOf("native-done");
  const lastMotif = events.lastIndexOf("paint");
  assert.ok(lastMotif > lastNative, "EFSS motif paints over the host body fill");
});

test("unreadable background metadata does not prevent a valid foreground hook", () => {
  const n = node();
  applyForegroundAccent(n, "glass-edge");
  Object.defineProperty(n.properties, "efssNodeBackground", {
    get() { throw Error("host getter"); },
  });
  assert.equal(syncNodeAttributeRenderers(n), true);
  assert.equal(typeof n.onDrawForeground, "function");
  assert.equal(n.onDrawBackground, undefined);
});

test("conflict guard fails closed only for selected inaccessible fields", () => {
  const n = node();
  Object.defineProperty(n.properties, "efssNodeIcon", {
    get() { throw Error("host getter"); },
  });
  assert.equal(appearanceConflict(n, { color: n.color, bgcolor: n.bgcolor }, { color: true }), false);
  assert.equal(appearanceConflict(n, {}, { icon: true }), true);
});

test("inherited body and foreground accessors are not shadowed or invoked", () => {
  let reads = 0;
  const base = { get onDrawBackground() { reads++; }, get onDrawForeground() { reads++; } };
  const n = Object.assign(Object.create(base), node());
  applyBackgroundMotif(n, "fairy-petals");
  applyForegroundAccent(n, "glass-edge");
  assert.equal(syncNodeAttributeRenderers(n), false);
  assert.equal(reads, 0);
  assert.equal(Object.hasOwn(n, "onDrawBackground"), false);
  assert.equal(Object.hasOwn(n, "onDrawForeground"), false);
});
