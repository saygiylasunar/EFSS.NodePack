/**
 * EFSS Node Skins — opt-in, per-node Classic LiteGraph title accents.
 * Static Canvas drawing only: no animation loop, DOM overlay, network asset,
 * global stylesheet override or LiteGraph prototype modification.
 *
 * Native widget content, title, node dimensions and workflow connections remain
 * untouched. The selected ID is stored in node.properties.efssNodeSkin.
 */
export const SKIN_PRESETS = Object.freeze([
  Object.freeze({
    id: "aero-glass", name: "Aero Glass", detail: "Clear aqua · glass highlight",
    base: "#143b50", accent: "#76e6ec", edge: "#a7faff", shine: "rgba(235, 255, 255, .19)",
    motif: "bubbles",
  }),
  Object.freeze({
    id: "aero-nocturne", name: "Aero Nocturne", detail: "Night blue · cyan illumination",
    base: "#101c38", accent: "#62bdf4", edge: "#b5faff", shine: "rgba(155, 220, 255, .14)",
    motif: "stars",
  }),
  Object.freeze({
    id: "liquid-jade", name: "Liquid Jade", detail: "Emerald · dewdrop reflections",
    base: "#15392c", accent: "#83efc3", edge: "#d2ffe6", shine: "rgba(198, 255, 225, .14)",
    motif: "bubbles",
  }),
  Object.freeze({
    id: "sunset-glass", name: "Sunset Glass", detail: "Copper · warm glass reflections",
    base: "#432a24", accent: "#ffb778", edge: "#ffe2b4", shine: "rgba(255, 211, 155, .18)",
    motif: "stars",
  }),
  Object.freeze({
    id: "fairy-bloom", name: "Fairy Bloom", detail: "Forest · orchid · rose petals",
    base: "#2f2039", accent: "#f0a9de", edge: "#e5c4ff", shine: "rgba(255, 207, 240, .18)",
    motif: "petals",
  }),
]);

const BY_ID = new Map(SKIN_PRESETS.map((skin) => [skin.id, skin]));

export function getNodeSkin(node) {
  try {
    const id = node?.properties?.efssNodeSkin;
    return BY_ID.get(id) ?? null;
  } catch {
    return null;
  }
}

/** Only known style IDs can be persisted; arbitrary CSS/HTML is never accepted. */
export function applyNodeSkin(node, skinId) {
  if (!node || (skinId !== null && !BY_ID.has(skinId))) return false;
  const value = skinId ?? "";
  try {
    if (typeof node.setProperty === "function") {
      if (node.setProperty("efssNodeSkin", value) === false) return false;
    } else if (node.properties == null) {
      node.properties = { efssNodeSkin: value };
    } else {
      if (typeof node.properties !== "object" || Array.isArray(node.properties)) return false;
      if (!Object.hasOwn(node, "properties")) return false;
      node.properties.efssNodeSkin = value;
    }
    return node.properties?.efssNodeSkin === value;
  } catch {
    // Native setter rejections and frozen/malformed metadata remain untouched.
    return false;
  }
}

/**
 * Paint only the title's thin rim, top highlight and rightmost ornament.
 * Invoked *after* the native title callback; the interior title text and
 * main node body must stay visually unobstructed.
 */
export function drawNodeSkin(node, ctx) {
  const skin = getNodeSkin(node);
  if (!skin || !ctx) return false;
  if (!["save", "restore", "fillRect"].every((key) => typeof ctx[key] === "function")) return false;
  const width = node?.renderingSize?.[0] ?? node?.size?.[0];
  if (!Number.isFinite(width) || width < 95) return false;

  ctx.save();
  try {
    ctx.shadowColor = "transparent";
    ctx.globalAlpha = 1;

    // Specular glass highlight, kept transparent so existing title text stays visible.
    if (typeof ctx.createLinearGradient === "function") {
      const gloss = ctx.createLinearGradient(0, -30, 0, -8);
      gloss.addColorStop(0, skin.shine);
      gloss.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = gloss;
      ctx.fillRect(1, -29, width - 2, 16);
    }

    ctx.fillStyle = skin.edge;
    ctx.fillRect(2, -30, width - 4, 1);
    ctx.fillStyle = skin.accent;
    ctx.fillRect(6, -2, Math.min(46, width * .24), 2);
    ctx.fillStyle = skin.base;
    ctx.fillRect(width - 5, -27, 2, 23);

    // Small static decoration on the far right; never a competing #ID badge.
    if (width >= 145 && typeof ctx.beginPath === "function" &&
        typeof ctx.arc === "function" && typeof ctx.fill === "function") {
      const dots = skin.motif === "petals"
        ? [[width - 43, -21, 2.5], [width - 35, -14, 3], [width - 45, -9, 1.5]]
        : skin.motif === "stars"
          ? [[width - 42, -23, 2], [width - 36, -12, 1.5]]
          : [[width - 44, -20, 3], [width - 36, -11, 1.8]];
      ctx.fillStyle = skin.edge;
      for (const [x, y, radius] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } finally {
    ctx.restore();
  }
  return true;
}
