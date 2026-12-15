/**
 * EFSS Node Appearance state.
 * Native LiteGraph color fields and node.properties persist with workflows.
 * No top-level ComfyUI dependencies: this module is contract-testable.
 */

import { getNodeSkin, drawNodeSkin, applyNodeSkin } from "./skins.mjs";
import { getBackgroundMotif, getForegroundAccent, drawNodeBackground, drawNodeForeground, applyBackgroundMotif, applyForegroundAccent } from "./attributes.mjs";

export const COLOR_PRESETS = Object.freeze([
  Object.freeze({ id: "noir", name: "Noir", color: "#394756", bgcolor: "#121b27" }),
  Object.freeze({ id: "teal", name: "Teal", color: "#376a6b", bgcolor: "#152d34" }),
  Object.freeze({ id: "azure", name: "Azure", color: "#365d87", bgcolor: "#17283e" }),
  Object.freeze({ id: "amethyst", name: "Amethyst", color: "#72568f", bgcolor: "#2c213d" }),
  Object.freeze({ id: "amber", name: "Amber", color: "#90673d", bgcolor: "#382a1c" }),
  Object.freeze({ id: "rose", name: "Rose", color: "#89546e", bgcolor: "#37202d" }),
  Object.freeze({ id: "forest", name: "Forest", color: "#4c795f", bgcolor: "#1d3429" }),
  Object.freeze({ id: "orchid", name: "Orchid", color: "#794567", bgcolor: "#281e2c" }),
  Object.freeze({ id: "blossom", name: "Blossom", color: "#8b496b", bgcolor: "#382331" }),
  Object.freeze({ id: "fern", name: "Fern", color: "#38634b", bgcolor: "#192b20" }),
  Object.freeze({ id: "lagoon", name: "Lagoon", color: "#327d91", bgcolor: "#12323d" }),
  Object.freeze({ id: "wisteria", name: "Wisteria", color: "#7665a8", bgcolor: "#29243f" }),
  Object.freeze({ id: "moss", name: "Moss", color: "#657b42", bgcolor: "#26321b" }),
  Object.freeze({ id: "coral", name: "Coral", color: "#a45d58", bgcolor: "#402725" }),
]);

export const ICON_PRESETS = Object.freeze([
  Object.freeze({ id: "note", name: "Note", glyph: "✎" }),
  Object.freeze({ id: "star", name: "Favorite", glyph: "★" }),
  Object.freeze({ id: "model", name: "Model", glyph: "◆" }),
  Object.freeze({ id: "image", name: "Image", glyph: "▧" }),
  Object.freeze({ id: "output", name: "Output", glyph: "↗" }),
  Object.freeze({ id: "warning", name: "Warning", glyph: "⚠" }),
  Object.freeze({ id: "process", name: "Process", glyph: "⚙" }),
  Object.freeze({ id: "flower", name: "Flower", glyph: "✿" }),
  Object.freeze({ id: "sparkle", name: "Sparkle", glyph: "✦" }),
  Object.freeze({ id: "input", name: "Input", glyph: "↘" }),
  Object.freeze({ id: "text", name: "Text", glyph: "T" }),
  Object.freeze({ id: "audio", name: "Audio", glyph: "♫" }),
  Object.freeze({ id: "video", name: "Video", glyph: "▶" }),
  Object.freeze({ id: "check", name: "Complete", glyph: "✓" }),
  Object.freeze({ id: "experiment", name: "Experiment", glyph: "⚗" }),
]);

const COLOR_BY_ID = new Map(COLOR_PRESETS.map((preset) => [preset.id, preset]));
const ICON_BY_ID = new Map(ICON_PRESETS.map((icon) => [icon.id, icon]));

export function nodeIdLabel(node) {
  // IDs are graph-local and may be numbers or strings on modern frontends.
  let id;
  try { id = node?.id; } catch { return "Unassigned"; }
  if (typeof id === "number" ? !Number.isSafeInteger(id) || id < 0 :
      typeof id !== "string" || !id.trim() || id === "-1") return "Unassigned";
  return "#" + String(id);
}

export function getIcon(node) {
  try {
    const iconId = node?.properties?.efssNodeIcon;
    return ICON_BY_ID.get(iconId) ?? null;
  } catch {
    return null;
  }
}

export function getColorPreset(node) {
  try {
    const color = node?.color;
    const bgcolor = node?.bgcolor;
    if (!color || !bgcolor) return null;
    return COLOR_PRESETS.find((preset) =>
      preset.color === color && preset.bgcolor === bgcolor
    ) ?? null;
  } catch {
    return null;
  }
}

export function applyColorPreset(node, presetId) {
  if (!node || (presetId !== null && !COLOR_BY_ID.has(presetId))) return false;
  const preset = presetId === null ? null : COLOR_BY_ID.get(presetId);
  try {
    if (typeof node.setColorOption === "function") {
      if (node.setColorOption(preset ? { color: preset.color, bgcolor: preset.bgcolor } : null) === false) return false;
    } else {
      // Preflight both fields before writing either one. Inherited read-only
      // descriptors also reject assignment, and inherited writable fields
      // still require extensibility to create the corresponding own field.
      for (const key of ["color", "bgcolor"]) {
        let owner = node;
        let descriptor;
        while (owner != null) {
          descriptor = Object.getOwnPropertyDescriptor(owner, key);
          if (descriptor) break;
          owner = Object.getPrototypeOf(owner);
        }
        if (descriptor) {
          if ("value" in descriptor) {
            if (!descriptor.writable || (owner !== node && !Object.isExtensible(node))) return false;
          } else if (typeof descriptor.set !== "function") {
            return false;
          }
        } else if (!Object.isExtensible(node)) {
          return false;
        }
      }
      node.color = preset?.color;
      node.bgcolor = preset?.bgcolor;
    }
    return preset
      ? node.color === preset.color && node.bgcolor === preset.bgcolor
      : node.color == null && node.bgcolor == null;
  } catch {
    // Native setters may reject or partially apply a change.
    return false;
  }
}

export function applyNodeIcon(node, iconId) {
  if (!node || (iconId !== null && !ICON_BY_ID.has(iconId))) return false;
  // An empty string is intentional, serializable "no icon".
  const value = iconId ?? "";
  try {
    if (typeof node.setProperty === "function") {
      if (node.setProperty("efssNodeIcon", value) === false) return false;
    } else {
      // Initialize missing metadata only; never replace an existing non-object value.
      if (node.properties == null) {
        node.properties = { efssNodeIcon: value };
      } else {
        if (typeof node.properties !== "object" || Array.isArray(node.properties)) return false;
        if (!Object.hasOwn(node, "properties")) return false;
        node.properties.efssNodeIcon = value;
      }
    }
    return node.properties?.efssNodeIcon === value;
  } catch {
    // Do not bypass a native rejection or write to frozen metadata.
    return false;
  }
}

/**
 * Apply only explicitly requested appearance fields. Independent choices must
 * not be skipped just because an earlier setter succeeded or was rejected.
 * Each native setter remains authoritative; partial writes are reported
 * instead of bypassed or silently rolled back.
 */
export function applyAppearanceEdits(node, updates = {}) {
  const applied = [];
  const rejected = [];
  const operations = [
    ["color", applyColorPreset],
    ["icon", applyNodeIcon],
    ["skin", applyNodeSkin],
    ["background", applyBackgroundMotif],
    ["foreground", applyForegroundAccent],
  ];
  if (updates == null || typeof updates !== "object") return { applied, rejected };
  for (const [name, setter] of operations) {
    try {
      if (!Object.hasOwn(updates, name)) continue;
      if (setter(node, updates[name])) applied.push(name);
      else rejected.push(name);
    } catch {
      rejected.push(name);
    }
  }
  return { applied, rejected };
}

/** Draw a minimal glyph in Classic LiteGraph's title band. */
export function drawNodeIcon(node, ctx) {
  const icon = getIcon(node);
  if (!icon || !ctx) return false;
  const methods = ["save", "restore", "beginPath", "arc", "fill", "stroke", "fillText"];
  if (!methods.every((method) => typeof ctx[method] === "function")) return false;
  // Modern LiteGraph may expose a typed array for node dimensions.
  const width = node?.renderingSize?.[0] ?? node?.size?.[0];
  if (!Number.isFinite(width) || width < 70) return false;
  const x = width - 14;
  const y = -14;

  ctx.save();
  try {
    ctx.globalAlpha = 1;
    ctx.shadowColor = "transparent";
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#071723";
    ctx.fill();
    ctx.strokeStyle = "#9de0d8";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.font = "bold 14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f2fbfc";
    ctx.fillText(icon.glyph, x, y + 0.5);
  } finally {
    ctx.restore();
  }
  return true;
}

/**
 * Optimistic conflict guard for appearance edits. Only selected fields count:
 * concurrent icon changes do not invalidate a color-only edit and vice versa.
 */
export function appearanceConflict(node, initial, { color = false, icon = false, skin = false, background = false, foreground = false } = {}) {
  if (!node || !initial) return true;
  try {
    return Boolean(
    (color && (node.color !== initial.color || node.bgcolor !== initial.bgcolor)) ||
    (icon && node.properties?.efssNodeIcon !== initial.icon) ||
    (skin && node.properties?.efssNodeSkin !== initial.skin) ||
    (background && node.properties?.efssNodeBackground !== initial.background) ||
    (foreground && node.properties?.efssNodeForeground !== initial.foreground)
    );
  } catch {
    return true;
  }
}

/** Compose a node-local title callback for skins and icons without changing native semantics. */
export function composeTitleRenderer(original) {
  return function (...args) {
    const result = typeof original === "function" ? original.apply(this, args) : undefined;
    try {
      drawNodeSkin(this, args[0]);
    } catch {
      // Optional skin drawing must never interrupt ComfyUI drawing.
    }
    try {
      drawNodeIcon(this, args[0]);
    } catch {
      // Optional decoration must not interrupt native graph drawing.
    }
    return result;
  };
}

// A throwing icon accessor must not suppress an independently selected skin.
function hasTitleDecoration(node) {
  let icon = false;
  let skin = false;
  try { icon = Boolean(getIcon(node)); } catch { /* inaccessible metadata */ }
  try { skin = Boolean(getNodeSkin(node)); } catch { /* inaccessible metadata */ }
  return icon || skin;
}

function hasAccessorCallback(node, field) {
  for (let owner = node; owner != null; owner = Object.getPrototypeOf(owner)) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, field);
    if (descriptor) return !("value" in descriptor);
  }
  return false;
}

const titleRenderers = new WeakMap();

/**
 * Install or remove only our own node-local callback for optional skins/icons. If another extension
 * replaces it, leave that callback alone: it may already delegate to ours.
 */
export function syncNodeIconRenderer(node) {
  if (!node) return false;
  try {
    const previous = titleRenderers.get(node);
    if (previous) {
      if (node.onDrawTitle !== previous.wrapper) return false;
      if (hasTitleDecoration(node)) return true;
      if (previous.descriptor) {
        Object.defineProperty(node, "onDrawTitle", previous.descriptor);
      } else {
        delete node.onDrawTitle;
      }
      titleRenderers.delete(node);
      return true;
    }
    if (!hasTitleDecoration(node)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(node, "onDrawTitle");
    // Accessor-backed callbacks are owned by the host, including inherited ones.
    if (hasAccessorCallback(node, "onDrawTitle")) return false;
    const wrapper = composeTitleRenderer(node.onDrawTitle);
    if (descriptor) {
      Object.defineProperty(node, "onDrawTitle", { ...descriptor, value: wrapper });
    } else {
      Object.defineProperty(node, "onDrawTitle", {
        value: wrapper, writable: true, configurable: true, enumerable: false,
      });
    }
    titleRenderers.set(node, { descriptor, wrapper });
    return true;
  } catch {
    // Optional visual behavior must not break node creation or restoration.
    return false;
  }
}


const bodyRenderers = new WeakMap();
const foregroundRenderers = new WeakMap();

/** Draw decorative motifs after a host's custom background, before node widgets. */
export function composeBackgroundRenderer(original) {
  return function (...args) {
    // Let native and other extension callbacks paint the background first.
    // Otherwise a filled background can completely hide the chosen motif.
    const result = typeof original === "function" ? original.apply(this, args) : undefined;
    try { drawNodeBackground(this, args[0]); } catch { /* optional visual only */ }
    return result;
  };
}

/** Optional rim sits over node content, but never draws over controls. */
export function composeForegroundRenderer(original) {
  return function (...args) {
    const result = typeof original === "function" ? original.apply(this, args) : undefined;
    try { drawNodeForeground(this, args[0]); } catch { /* optional visual only */ }
    return result;
  };
}

function syncLocalRenderer(node, field, registry, enabled, compose) {
  try {
    const existing = registry.get(node);
    if (existing) {
      // Do not restore a callback another plugin has since replaced.
      if (node[field] !== existing.wrapper) return false;
      if (enabled) return true;
      if (existing.descriptor) Object.defineProperty(node, field, existing.descriptor);
      else delete node[field];
      registry.delete(node);
      return true;
    }
    if (!enabled) return false;
    const descriptor = Object.getOwnPropertyDescriptor(node, field);
    if (hasAccessorCallback(node, field)) return false;
    const wrapper = compose(node[field]);
    if (descriptor) Object.defineProperty(node, field, { ...descriptor, value: wrapper });
    else Object.defineProperty(node, field, {
      value: wrapper, writable: true, configurable: true, enumerable: false,
    });
    registry.set(node, { descriptor, wrapper });
    return true;
  } catch {
    return false;
  }
}

/**
 * Separate node-local drawing hooks for optional vector backgrounds/accents.
 * Never modifies prototypes, graph-wide canvas hooks, or node widgets.
 */
export function syncNodeAttributeRenderers(node) {
  if (!node) return false;
  let background = false;
  let foreground = false;
  try {
    background = syncLocalRenderer(node, "onDrawBackground", bodyRenderers,
      Boolean(getBackgroundMotif(node)), composeBackgroundRenderer);
  } catch { /* host metadata may be inaccessible */ }
  try {
    foreground = syncLocalRenderer(node, "onDrawForeground", foregroundRenderers,
      Boolean(getForegroundAccent(node)), composeForegroundRenderer);
  } catch { /* independent foreground metadata may be inaccessible */ }
  return background || foreground;
}
