import assert from "node:assert/strict";
import test from "node:test";
import {
  COLOR_PRESETS, ICON_PRESETS, nodeIdLabel, getIcon, getColorPreset,
  applyColorPreset, applyNodeIcon, drawNodeIcon, appearanceConflict, composeTitleRenderer, syncNodeIconRenderer,
} from "../web/decorations.mjs";

function fixture() {
  return {
    id: "42",
    title: "KSampler",
    type: "KSampler",
    size: [180, 130],
    properties: { custom: "unchanged" },
    color: "#994455",
    bgcolor: "#221122",
  };
}

test("node IDs preserve string and numeric IDs without confusing execution order", () => {
  assert.equal(nodeIdLabel({ id: "14" }), "#14");
  assert.equal(nodeIdLabel({ id: 0 }), "#0");
  assert.equal(nodeIdLabel({ id: "1:2:3" }), "#1:2:3");
  assert.equal(nodeIdLabel({ id: null }), "Unassigned");
});

test("preset identifiers are unique and provide distinct header and body colors", () => {
  assert.equal(new Set(COLOR_PRESETS.map((color) => color.id)).size, COLOR_PRESETS.length);
  assert.equal(new Set(ICON_PRESETS.map((icon) => icon.id)).size, ICON_PRESETS.length);
  for (const preset of COLOR_PRESETS) {
    assert.match(preset.color, /^#[0-9a-f]{6}$/i);
    assert.match(preset.bgcolor, /^#[0-9a-f]{6}$/i);
    assert.notEqual(preset.color, preset.bgcolor);
  }
});

test("colors use native node fields, do not mutate titles or unrelated properties", () => {
  const node = fixture();
  assert.equal(applyColorPreset(node, "teal"), true);
  assert.equal(node.color, COLOR_PRESETS.find((preset) => preset.id === "teal").color);
  assert.equal(node.bgcolor, COLOR_PRESETS.find((preset) => preset.id === "teal").bgcolor);
  assert.equal(getColorPreset(node).id, "teal");
  assert.equal(node.title, "KSampler");
  assert.deepEqual(node.properties, { custom: "unchanged" });
});

test("existing native color setter is preferred, removal uses null", () => {
  const received = [];
  const node = {
    setColorOption(option) {
      received.push(option);
      this.color = option?.color;
      this.bgcolor = option?.bgcolor;
    },
  };
  assert.equal(applyColorPreset(node, "noir"), true);
  assert.deepEqual(received[0], {
    color: COLOR_PRESETS[0].color, bgcolor: COLOR_PRESETS[0].bgcolor,
  });
  assert.equal(applyColorPreset(node, null), true);
  assert.equal(received[1], null);
});

test("invalid color IDs are rejected without changing appearance", () => {
  const node = fixture();
  const original = { color: node.color, bgcolor: node.bgcolor };
  assert.equal(applyColorPreset(node, "javascript:alert(1)"), false);
  assert.equal(node.color, original.color);
  assert.equal(node.bgcolor, original.bgcolor);
  assert.equal(applyColorPreset(null, "teal"), false);
});

test("icon metadata is stored in native node properties and can be reset", () => {
  const node = fixture();
  assert.equal(applyNodeIcon(node, "note"), true);
  assert.equal(node.properties.efssNodeIcon, "note");
  assert.equal(node.title, "KSampler");
  assert.equal(node.properties.custom, "unchanged");
  assert.equal(getIcon(node).glyph, "✎");
  assert.equal(applyNodeIcon(node, null), true);
  assert.equal(node.properties.efssNodeIcon, "");
  assert.equal(getIcon(node), null);
});

test("an existing setProperty callback is used for persistence", () => {
  const node = {
    properties: {},
    setProperty(name, value) { this.properties[name] = value; },
  };
  assert.equal(applyNodeIcon(node, "warning"), true);
  assert.equal(node.properties.efssNodeIcon, "warning");
});

test("unknown icons do not render and cannot inject arbitrary SVG or HTML", () => {
  const node = fixture();
  assert.equal(applyNodeIcon(node, '<img src=x onerror="alert(1)">'), false);
  node.properties.efssNodeIcon = '<svg onload="alert(1)">';
  assert.equal(getIcon(node), null);
  assert.equal(drawNodeIcon(node, {}), false);
});

test("icon metadata round-trips as a normal workflow node property", () => {
  const original = fixture();
  applyColorPreset(original, "amethyst");
  applyNodeIcon(original, "star");
  const restored = JSON.parse(JSON.stringify(original));
  assert.equal(getIcon(restored).glyph, "★");
  assert.equal(getColorPreset(restored).id, "amethyst");
  assert.equal(restored.title, "KSampler");
});

test("botanical presets and glyphs survive workflow JSON without theme state", () => {
  for (const color of ["orchid", "blossom", "fern"]) {
    for (const icon of ["flower", "sparkle"]) {
      const node = fixture();
      assert.equal(applyColorPreset(node, color), true);
      assert.equal(applyNodeIcon(node, icon), true);
      const restored = JSON.parse(JSON.stringify(node));
      assert.equal(getColorPreset(restored).id, color);
      assert.equal(getIcon(restored).id, icon);
      assert.equal(restored.properties.custom, "unchanged");
      assert.equal(restored.title, "KSampler");
      assert.equal(applyNodeIcon(restored, null), true);
      assert.equal(getColorPreset(restored).id, color);
    }
  }
});

test("renderer is inert without icons and draws only to saved canvas context", () => {
  const calls = [];
  const ctx = {
    save: () => calls.push("save"),
    restore: () => calls.push("restore"),
    beginPath: () => calls.push("beginPath"),
    arc: (...args) => calls.push(["arc", ...args]),
    fill: () => calls.push("fill"),
    stroke: () => calls.push("stroke"),
    fillText: (...args) => calls.push(["fillText", ...args]),
  };
  const node = fixture();
  assert.equal(drawNodeIcon(node, ctx), false);
  assert.deepEqual(calls, []);
  applyNodeIcon(node, "output");
  assert.equal(drawNodeIcon(node, ctx), true);
  assert.equal(calls[0], "save");
  assert.equal(calls.at(-1), "restore");
  assert.equal(calls.filter((x) => Array.isArray(x) && x[0] === "fillText").length, 1);
});

test("very narrow nodes skip icon rendering without crashing", () => {
  const node = { properties: { efssNodeIcon: "warning" }, size: [45, 85] };
  const ctx = { save() { assert.fail("narrow node must not draw"); }, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, fillText() {} };
  assert.equal(drawNodeIcon(node, ctx), false);
});


test("renderer supports typed-array node dimensions used by LiteGraph", () => {
  const calls = [];
  const ctx = {
    save() { calls.push("save"); },
    restore() { calls.push("restore"); },
    beginPath() {},
    arc() {},
    fill() {},
    stroke() {},
    fillText() { calls.push("icon"); },
  };
  const node = {
    properties: { efssNodeIcon: "process" },
    size: new Float32Array([180, 120]),
  };
  assert.equal(drawNodeIcon(node, ctx), true);
  assert.deepEqual(calls, ["save", "icon", "restore"]);
});

test("renderingSize overrides stale size when LiteGraph provides both", () => {
  let arcX = null;
  const ctx = {
    save() {}, restore() {}, beginPath() {},
    arc(x) { arcX = x; }, fill() {}, stroke() {}, fillText() {},
  };
  const node = {
    properties: { efssNodeIcon: "note" },
    size: [80, 80],
    renderingSize: new Float32Array([240, 120]),
  };
  assert.equal(drawNodeIcon(node, ctx), true);
  assert.equal(arcX, 226);
});

test("renderer always restores canvas state after a drawing failure", () => {
  let restored = false;
  const ctx = {
    save() {}, restore() { restored = true; },
    beginPath() { throw new Error("canvas lost"); },
    arc() {}, fill() {}, stroke() {}, fillText() {},
  };
  assert.throws(() => drawNodeIcon({
    size: [150, 100], properties: { efssNodeIcon: "star" },
  }, ctx), /canvas lost/);
  assert.equal(restored, true);
});

test("appearance conflicts ignore unrelated edits and protect selected native fields", () => {
  const node = fixture();
  const initial = {
    color: node.color, bgcolor: node.bgcolor,
    icon: node.properties.efssNodeIcon,
  };
  node.properties.efssNodeIcon = "note";
  assert.equal(appearanceConflict(node, initial, { color: true }), false);
  assert.equal(appearanceConflict(node, initial, { icon: true }), true);
  assert.equal(appearanceConflict(node, initial, {}), false);
  node.color = "#123456";
  assert.equal(appearanceConflict(node, initial, { color: true }), true);
  assert.equal(appearanceConflict(node, initial, { icon: true }), true);
});

test("appearance conflicts fail closed on missing node snapshots", () => {
  assert.equal(appearanceConflict(null, {}, { color: true }), true);
  assert.equal(appearanceConflict({}, null, { icon: true }), true);
  assert.equal(appearanceConflict({ color: "#000" }, { color: "#111" }, { color: true }), true);
});

 test("native property rejection is reported without overriding metadata", () => {
  const node = { properties: { efssNodeIcon: "note" }, setProperty() {} };
  assert.equal(applyNodeIcon(node, "star"), false);
  assert.equal(getIcon(node).id, "note");
});

test("unassigned and malformed node identifiers are not shown as badges", () => {
  for (const id of [-1, "-1", NaN, Infinity, {}, true, " ", 1.5]) {
    assert.equal(nodeIdLabel({ id }), "Unassigned");
  }
});

 test("icon renderer skips incomplete canvas contexts without side effects", () => {
  const node = fixture();
  applyNodeIcon(node, "flower");
  let saved = false;
  assert.equal(drawNodeIcon(node, { save() { saved = true; } }), false);
  assert.equal(saved, false);
  assert.equal(drawNodeIcon(node, null), false);
});

test("title wrapper preserves receiver, arguments, return and native exceptions", () => {
  const node = fixture();
  applyNodeIcon(node, "star");
  let restored = false;
  const ctx = { save() {}, restore() { restored = true; }, beginPath() { throw Error("decoration"); }, arc() {}, fill() {}, stroke() {}, fillText() {} };
  const wrapped = composeTitleRenderer(function (...args) {
    assert.equal(this, node);
    assert.deepEqual(args, [ctx, 42]);
    return "native result";
  });
  assert.equal(wrapped.call(node, ctx, 42), "native result");
  assert.equal(restored, true);
  assert.throws(() => composeTitleRenderer(() => { throw Error("native failure"); }).call(node, ctx), /native failure/);
});

test("malformed dimensions never enter canvas drawing", () => {
  const ctx = { save() { assert.fail("invalid width"); }, restore() {}, beginPath() {}, arc() {}, fill() {}, stroke() {}, fillText() {} };
  for (const width of ["180", NaN, Infinity, -1, Symbol("width"), {}]) {
    assert.equal(drawNodeIcon({ size: [width, 100], properties: { efssNodeIcon: "flower" } }, ctx), false);
  }
});

test("title wrapper without an original callback remains inert on undecorated nodes", () => {
  const node = fixture();
  const ctx = { save() { assert.fail("undecorated node"); } };
  assert.equal(composeTitleRenderer(undefined).call(node, ctx), undefined);
});

test("title wrapper isolates a failing canvas save without calling restore", () => {
  const node = fixture();
  applyNodeIcon(node, "flower");
  const ctx = { save() { throw Error("lost context"); }, restore() { assert.fail("unmatched restore"); }, beginPath() {}, arc() {}, fill() {}, stroke() {}, fillText() {} };
  assert.equal(composeTitleRenderer(() => 17).call(node, ctx), 17);
});

test("native color refusal, partial writes and exceptions are reported", () => {
  const node = fixture();
  node.setColorOption = () => {};
  assert.equal(applyColorPreset(node, "teal"), false);
  node.setColorOption = (option) => { node.color = option.color; };
  assert.equal(applyColorPreset(node, "teal"), false);
  node.setColorOption = () => { throw Error("native rejection"); };
  assert.equal(applyColorPreset(node, "teal"), false);
  node.setColorOption = () => { node.color = null; node.bgcolor = null; };
  assert.equal(applyColorPreset(node, null), true);
});

test("throwing native property setters and frozen metadata fail without bypass", () => {
  const node = fixture();
  node.setProperty = () => { throw Error("rejected"); };
  assert.equal(applyNodeIcon(node, "star"), false);
  assert.deepEqual(node.properties, { custom: "unchanged" });
  delete node.setProperty;
  Object.freeze(node.properties);
  assert.equal(applyNodeIcon(node, "star"), false);
  assert.deepEqual(node.properties, { custom: "unchanged" });
});

test("native property setter owns property initialization", () => {
  const node = { setProperty() { assert.equal(this.properties, undefined); } };
  assert.equal(applyNodeIcon(node, "star"), false);
  assert.equal(node.properties, undefined);
});

test("icon callback is installed once and restored when the icon is removed", () => {
  const node = fixture();
  const original = () => 42;
  node.onDrawTitle = original;
  applyNodeIcon(node, "star");
  assert.equal(syncNodeIconRenderer(node), true);
  const wrapper = node.onDrawTitle;
  assert.notEqual(wrapper, original);
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(node.onDrawTitle, wrapper);
  applyNodeIcon(node, null);
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(node.onDrawTitle, original);
});

test("removing an icon restores inherited callbacks and respects foreign replacements", () => {
  const original = () => 17;
  const node = Object.assign(Object.create({ onDrawTitle: original }), fixture());
  applyNodeIcon(node, "flower");
  assert.equal(syncNodeIconRenderer(node), true);
  applyNodeIcon(node, null);
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(Object.hasOwn(node, "onDrawTitle"), false);
  assert.equal(node.onDrawTitle, original);
  applyNodeIcon(node, "star");
  syncNodeIconRenderer(node);
  const foreign = () => 99;
  node.onDrawTitle = foreign;
  applyNodeIcon(node, null);
  assert.equal(syncNodeIconRenderer(node), false);
  assert.equal(node.onDrawTitle, foreign);
});

 test("fallback color writes preflight read-only fields before changing either color", () => {
  const node = fixture();
  Object.defineProperty(node, "bgcolor", { writable: false });
  assert.equal(applyColorPreset(node, "teal"), false);
  assert.equal(node.color, "#994455");
  assert.equal(node.bgcolor, "#221122");
  const sealed = Object.preventExtensions({ color: "#994455" });
  assert.equal(applyColorPreset(sealed, "teal"), false);
  assert.equal(sealed.color, "#994455");
});

test("fallback icon edits preserve malformed metadata and initialize only missing metadata", () => {
  for (const properties of [false, 0, "", "legacy", [], 42]) {
    const node = { properties };
    assert.equal(applyNodeIcon(node, "flower"), false);
    assert.equal(node.properties, properties);
  }
  for (const properties of [undefined, null]) {
    const node = { properties };
    assert.equal(applyNodeIcon(node, "flower"), true);
    assert.deepEqual(node.properties, { efssNodeIcon: "flower" });
  }
});

test("missing metadata is initialized with the icon even when the host freezes the assigned object", () => {
  let stored;
  const node = {
    get properties() { return stored; },
    set properties(value) { stored = Object.freeze(value); },
  };
  assert.equal(applyNodeIcon(node, "flower"), true);
  assert.deepEqual(stored, { efssNodeIcon: "flower" });
});


test("fallback colors reject inherited read-only descriptors before any mutation", () => {
  const base = {};
  Object.defineProperty(base, "bgcolor", { value: "#221122", writable: false });
  const node = Object.assign(Object.create(base), { color: "#994455" });
  assert.equal(applyColorPreset(node, "teal"), false);
  assert.equal(node.color, "#994455");
  assert.equal(node.bgcolor, "#221122");
  assert.equal(Object.hasOwn(node, "bgcolor"), false);
});

test("inherited getters without setters prevent partial color updates", () => {
  const base = {};
  Object.defineProperty(base, "bgcolor", { get() { return "#221122"; } });
  const node = Object.assign(Object.create(base), { color: "#994455" });
  assert.equal(applyColorPreset(node, "orchid"), false);
  assert.equal(node.color, "#994455");
  assert.equal(Object.hasOwn(node, "bgcolor"), false);
});

test("sealed nodes cannot shadow even writable inherited color slots", () => {
  const base = { bgcolor: "#221122" };
  const node = Object.preventExtensions(Object.assign(Object.create(base), { color: "#994455" }));
  assert.equal(applyColorPreset(node, "teal"), false);
  assert.equal(node.color, "#994455");
  assert.equal(node.bgcolor, "#221122");
});

test("extensible nodes can shadow writable inherited native colors", () => {
  const node = Object.assign(Object.create({ bgcolor: "#221122" }), { color: "#994455" });
  assert.equal(applyColorPreset(node, "teal"), true);
  assert.equal(Object.hasOwn(node, "bgcolor"), true);
  assert.equal(getColorPreset(node)?.id, "teal");
});

test("inherited setter-backed colors remain compatible with native host objects", () => {
  const state = { color: "#994455", bgcolor: "#221122" };
  const base = {};
  for (const key of ["color", "bgcolor"]) {
    Object.defineProperty(base, key, {
      get() { return state[key]; },
      set(value) { state[key] = value; },
    });
  }
  const node = Object.create(base);
  assert.equal(applyColorPreset(node, "fern"), true);
  assert.equal(getColorPreset(node)?.id, "fern");
  assert.equal(Object.hasOwn(node, "color"), false);
});

test("explicit native refusal is reported even if the requested fields were written", () => {
  const node = fixture();
  node.setColorOption = function(option) { Object.assign(this, option); return false; };
  node.setProperty = function(key, value) { this.properties[key] = value; return false; };
  assert.equal(applyColorPreset(node, "teal"), false);
  assert.equal(applyNodeIcon(node, "star"), false);
});

test("inaccessible icon metadata does not suppress a valid skin callback", () => {
  const node = fixture();
  node.properties.efssNodeSkin = "fairy-bloom";
  Object.defineProperty(node.properties, "efssNodeIcon", {
    get() { throw new Error("host metadata unavailable"); },
  });
  assert.equal(syncNodeIconRenderer(node), true);
  assert.equal(typeof node.onDrawTitle, "function");
  assert.equal(syncNodeIconRenderer(node), true);
});

 test("inherited title accessor is never invoked or shadowed during installation", () => {
  let reads = 0;
  const base = { get onDrawTitle() { reads++; return () => 1; } };
  const node = Object.assign(Object.create(base), fixture());
  applyNodeIcon(node, "flower");
  assert.equal(syncNodeIconRenderer(node), false);
  assert.equal(reads, 0);
  assert.equal(Object.hasOwn(node, "onDrawTitle"), false);
});

test("preset lookup reads native color fields once and isolates throwing getters", () => {
  let headerReads = 0, bodyReads = 0;
  const preset = COLOR_PRESETS[0];
  const node = {
    get color() { headerReads++; return preset.color; },
    get bgcolor() { bodyReads++; return preset.bgcolor; },
  };
  assert.equal(getColorPreset(node), preset);
  assert.deepEqual([headerReads, bodyReads], [1, 1]);
  for (const key of ["color", "bgcolor"]) {
    const broken = { color: preset.color, bgcolor: preset.bgcolor };
    Object.defineProperty(broken, key, { get() { throw Error("unavailable"); } });
    assert.equal(getColorPreset(broken), null);
  }
});

test("icon lookup and direct drawing tolerate inaccessible metadata", () => {
  const node = { get properties() { throw Error("unavailable"); } };
  assert.equal(getIcon(node), null);
  assert.equal(drawNodeIcon(node, { save() { assert.fail("must not draw"); } }), false);
});

test("inaccessible skin and attribute metadata do not block independent decorations", async () => {
  const { getNodeSkin, drawNodeSkin } = await import("../web/skins.mjs");
  const { getBackgroundMotif, getForegroundAccent, drawNodeBackground } = await import("../web/attributes.mjs");
  const node = { properties: { efssNodeForeground: "jade-corners", efssNodeIcon: "star" } };
  for (const key of ["efssNodeSkin", "efssNodeBackground"]) {
    Object.defineProperty(node.properties, key, { get() { throw Error("unavailable"); } });
  }
  assert.equal(getNodeSkin(node), null);
  assert.equal(getBackgroundMotif(node), null);
  assert.equal(drawNodeSkin(node, {}), false);
  assert.equal(drawNodeBackground(node, {}), false);
  assert.equal(getForegroundAccent(node).id, "jade-corners");
  assert.equal(getIcon(node).id, "star");
});
