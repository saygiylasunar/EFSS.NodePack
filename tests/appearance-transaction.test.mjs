import assert from "node:assert/strict";
import test from "node:test";
import { applyAppearanceEdits, getColorPreset, getIcon } from "../web/decorations.mjs";
import { getNodeSkin } from "../web/skins.mjs";
import { getBackgroundMotif, getForegroundAccent } from "../web/attributes.mjs";

const fixture = () => ({
  title: "KSampler", color: "#664422", bgcolor: "#241d19",
  properties: { unrelated: "preserve", workflowVersion: 1 },
});

test("all five requested appearance changes are applied in one edit", () => {
  const node = fixture();
  const result = applyAppearanceEdits(node, {
    color: "orchid", icon: "flower", skin: "fairy-bloom",
    background: "fairy-petals", foreground: "fairy-dust",
  });
  assert.deepEqual(result, {
    applied: ["color", "icon", "skin", "background", "foreground"],
    rejected: [],
  });
  assert.equal(getColorPreset(node)?.id, "orchid");
  assert.equal(getIcon(node)?.id, "flower");
  assert.equal(getNodeSkin(node)?.id, "fairy-bloom");
  assert.equal(getBackgroundMotif(node)?.id, "fairy-petals");
  assert.equal(getForegroundAccent(node)?.id, "fairy-dust");
  const workflow = JSON.parse(JSON.stringify(node));
  assert.equal(workflow.properties.unrelated, "preserve");
  assert.equal(workflow.title, "KSampler");
});

test("a failed icon setter does not suppress skin and motif updates", () => {
  const node = fixture();
  node.setProperty = function (key, value) {
    if (key === "efssNodeIcon") return;
    this.properties[key] = value;
  };
  const result = applyAppearanceEdits(node, {
    color: "fern", icon: "star", skin: "liquid-jade",
    background: "forest-leaves", foreground: "jade-corners",
  });
  assert.deepEqual(result, {
    applied: ["color", "skin", "background", "foreground"], rejected: ["icon"],
  });
  assert.equal(getColorPreset(node)?.id, "fern");
  assert.equal(getIcon(node), null);
  assert.equal(getNodeSkin(node)?.id, "liquid-jade");
  assert.equal(getBackgroundMotif(node)?.id, "forest-leaves");
  assert.equal(getForegroundAccent(node)?.id, "jade-corners");
});

test("native color rejection does not suppress icon or skin changes", () => {
  const node = fixture();
  node.setColorOption = () => {};
  const result = applyAppearanceEdits(node, {
    color: "blossom", icon: "sparkle", skin: "aero-glass",
  });
  assert.deepEqual(result, { applied: ["icon", "skin"], rejected: ["color"] });
  assert.equal(node.color, "#664422");
  assert.equal(getIcon(node)?.id, "sparkle");
});

test("only requested fields change; legacy fields and Markdown are untouched", () => {
  const node = fixture();
  node.properties.efssNodeSkin = "unknown-old-skin";
  node.widgets_values = ["# Source\r\ncustom <xml>"];
  assert.deepEqual(applyAppearanceEdits(node, { icon: "note" }), {
    applied: ["icon"], rejected: [],
  });
  assert.equal(node.properties.efssNodeSkin, "unknown-old-skin");
  assert.equal(node.color, "#664422");
  assert.deepEqual(node.widgets_values, ["# Source\r\ncustom <xml>"]);
});

test("independent reset keeps unrelated properties and native colors", () => {
  const node = fixture();
  applyAppearanceEdits(node, {
    icon: "flower", skin: "fairy-bloom",
    background: "night-stars", foreground: "glass-edge",
  });
  const result = applyAppearanceEdits(node, {
    icon: null, skin: null, background: null, foreground: null,
  });
  assert.equal(result.rejected.length, 0);
  assert.equal(getIcon(node), null);
  assert.equal(getNodeSkin(node), null);
  assert.equal(getBackgroundMotif(node), null);
  assert.equal(getForegroundAccent(node), null);
  assert.equal(node.color, "#664422");
  assert.equal(node.properties.unrelated, "preserve");
});

test("rejected unrecognized IDs are reported without aborting valid selections", () => {
  const node = fixture();
  const result = applyAppearanceEdits(node, {
    icon: "<svg onload=alert(1)>", background: "aqua-bubbles", ignored: "bad",
  });
  assert.deepEqual(result, { applied: ["background"], rejected: ["icon"] });
  assert.equal(getIcon(node), null);
  assert.equal(getBackgroundMotif(node)?.id, "aqua-bubbles");
});

test("throwing draft getters and descriptor traps do not suppress independent edits", () => {
  for (const draft of [
    { get icon() { throw Error("getter"); }, color: "fern", skin: "fairy-bloom" },
    new Proxy({ icon: "star", color: "fern", skin: "fairy-bloom" }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === "icon") throw Error("descriptor");
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    }),
  ]) {
    const node = fixture();
    assert.deepEqual(applyAppearanceEdits(node, draft), {
      applied: ["color", "skin"], rejected: ["icon"],
    });
    assert.equal(getNodeSkin(node)?.id, "fairy-bloom");
  }
});

test("explicit native refusal of skin and motifs does not prevent independent icon updates", () => {
  const node = fixture();
  node.setProperty = function(key, value) {
    this.properties[key] = value;
    return key === "efssNodeIcon";
  };
  assert.deepEqual(applyAppearanceEdits(node, {
    icon: "star", skin: "fairy-bloom", background: "fairy-petals", foreground: "fairy-dust",
  }), { applied: ["icon"], rejected: ["skin", "background", "foreground"] });
});

test("fallback edits cannot mutate a shared inherited property bag", () => {
  const shared = { unrelated: "keep" };
  const base = { properties: shared };
  const first = Object.create(base);
  const second = Object.create(base);
  const result = applyAppearanceEdits(first, { icon: "flower", skin: "fairy-bloom", background: "fairy-petals", foreground: "fairy-dust" });
  assert.deepEqual(result, { applied: [], rejected: ["icon", "skin", "background", "foreground"] });
  assert.deepEqual(second.properties, { unrelated: "keep" });
});
