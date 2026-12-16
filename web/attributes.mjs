/**
 * EFSS node visual attributes. User-selected, static and Classic-only.
 * These lightweight vector illustrations are drawn in local node coordinates;
 * no raster downloads, timers, global prototype changes or widget overlays.
 */
export const BACKGROUND_MOTIFS = Object.freeze([
  Object.freeze({ id: "aqua-bubbles", name: "Aqua Bubbles", label: "Clear floating bubbles", color: "#a4edff" }),
  Object.freeze({ id: "fairy-petals", name: "Fairy Petals", label: "Tiny orchid petals", color: "#f5addd" }),
  Object.freeze({ id: "forest-leaves", name: "Forest Leaves", label: "Soft fern silhouettes", color: "#9be2b4" }),
  Object.freeze({ id: "circuit-grid", name: "Circuit Grid", label: "Fine electronic traces", color: "#8ce9e0" }),
  Object.freeze({ id: "rain-ripples", name: "Rain Ripples", label: "Quiet concentric water rings", color: "#a9d9ff" }),
  Object.freeze({ id: "night-stars", name: "Night Stars", label: "Fine distant starlight", color: "#cfcdff" }),
]);

export const FOREGROUND_ACCENTS = Object.freeze([
  Object.freeze({ id: "glass-edge", name: "Glass Edge", label: "Crystal side reflection", color: "#b4f5fd" }),
  Object.freeze({ id: "fairy-dust", name: "Fairy Dust", label: "Small rose-gold sparkles", color: "#ffcedd" }),
  Object.freeze({ id: "amber-meter", name: "Amber Meter", label: "Warm segmented edge", color: "#ffd08a" }),
  Object.freeze({ id: "jade-corners", name: "Jade Corners", label: "Botanical corner glints", color: "#c2f6cd" }),
]);

export const PANEL_FONTS = Object.freeze([
  Object.freeze({ id: "system", name: "System", label: "Clean and familiar" }),
  Object.freeze({ id: "aero", name: "Aero", label: "Rounded, airy UI" }),
  Object.freeze({ id: "mono", name: "Mono", label: "Technical, compact UI" }),
]);

const motifMap = new Map(BACKGROUND_MOTIFS.map((item) => [item.id, item]));
const accentMap = new Map(FOREGROUND_ACCENTS.map((item) => [item.id, item]));
const fontMap = new Map(PANEL_FONTS.map((item) => [item.id, item]));

export const safePanelFont = (id) => fontMap.has(id) ? id : "system";
function readAppearanceProperty(node, key, known) {
  try {
    return known.get(node?.properties?.[key]) ?? null;
  } catch {
    return null;
  }
}
export const getBackgroundMotif = (node) => readAppearanceProperty(node, "efssNodeBackground", motifMap);
export const getForegroundAccent = (node) => readAppearanceProperty(node, "efssNodeForeground", accentMap);

/**
 * Metadata is the only serialized change. Native setters always get first say.
 * This fallback deliberately refuses malformed or frozen metadata.
 */
function setAppearanceProperty(node, key, id, known) {
  if (!node || (id !== null && !known.has(id))) return false;
  const value = id ?? "";
  try {
    if (typeof node.setProperty === "function") {
      if (node.setProperty(key, value) === false) return false;
    }
    else if (node.properties == null) node.properties = { [key]: value };
    else {
      if (typeof node.properties !== "object" || Array.isArray(node.properties)) return false;
      if (!Object.hasOwn(node, "properties")) return false;
      node.properties[key] = value;
    }
    return node.properties?.[key] === value;
  } catch {
    return false;
  }
}

export const applyBackgroundMotif = (node, id) =>
  setAppearanceProperty(node, "efssNodeBackground", id, motifMap);
export const applyForegroundAccent = (node, id) =>
  setAppearanceProperty(node, "efssNodeForeground", id, accentMap);

/**
 * Motifs occupy low-importance corners, never widgets, slots, or titles.
 * We intentionally draw behind regular node widgets in onDrawBackground.
 */
export function drawNodeBackground(node, ctx) {
  const motif = getBackgroundMotif(node);
  if (!motif || !ctx || node?.flags?.collapsed) return false;
  if (!["save", "restore", "beginPath", "arc", "fill", "fillRect"].every(
    (name) => typeof ctx[name] === "function"
  )) return false;
  const width = node?.renderingSize?.[0] ?? node?.size?.[0];
  const height = node?.renderingSize?.[1] ?? node?.size?.[1];
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 110 || height < 80) return false;

  ctx.save();
  try {
    ctx.shadowColor = "transparent";
    const inheritedAlpha = ctx.globalAlpha;
    ctx.globalAlpha = inheritedAlpha * .22;
    ctx.fillStyle = motif.color;
    ctx.strokeStyle = motif.color;
    ctx.lineWidth = .9;
    // All coordinates are inside the bottom-right 55 x 62 px of node content.
    // Drawing is clipped to that corner when the host supports clipping.
    if (typeof ctx.rect === "function" && typeof ctx.clip === "function") {
      ctx.beginPath();
      ctx.rect(width - 62, height - 67, 59, 64);
      ctx.clip();
    }
    const dots = [
      [width - 18, height - 18, 9],
      [width - 43, height - 34, 6],
      [width - 27, height - 54, 4],
    ];
    if (motif.id === "aqua-bubbles") {
      if (typeof ctx.stroke !== "function") return false;
      for (const [x, y, r] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (motif.id === "rain-ripples") {
      if (typeof ctx.ellipse !== "function" || typeof ctx.stroke !== "function") return false;
      for (const [x, y, r] of dots) {
        for (const scale of [1, .55]) {
          ctx.beginPath();
          ctx.ellipse(x, y, r * scale, r * scale * .45, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    } else if (motif.id === "circuit-grid") {
      for (const [x, y, r] of dots) {
        ctx.fillRect(x - r * 2, y, r * 2, 1);
        ctx.fillRect(x - r * 2, y - r, 1, r);
        ctx.fillRect(x - 2, y - 2, 4, 4);
      }
    } else if (motif.id === "night-stars") {
      for (const [x, y, r] of dots) {
        ctx.fillRect(x - r * .12, y - r, r * .24, r * 2);
        ctx.fillRect(x - r, y - r * .12, r * 2, r * .24);
      }
    } else if (motif.id === "fairy-petals" && typeof ctx.ellipse === "function") {
      for (const [x, y, r] of dots) {
        for (let i = 0; i < 5; i++) {
          const a = i * Math.PI * 2 / 5;
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(a) * r * .55, y + Math.sin(a) * r * .55, r * .65, r * .32, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (typeof ctx.ellipse === "function") {
      for (const [x, y, r] of dots) {
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.4, r * .57, -.64, 0, Math.PI * 2);
        ctx.fill();
        if (motif.id === "forest-leaves" && typeof ctx.moveTo === "function" && typeof ctx.lineTo === "function" && typeof ctx.stroke === "function") {
          ctx.beginPath();
          ctx.moveTo(x - r, y + r * .7);
          ctx.lineTo(x + r, y - r * .7);
          ctx.globalAlpha = inheritedAlpha * .45;
          ctx.stroke();
          ctx.globalAlpha = inheritedAlpha * .22;
        }
      }
    } else {
      for (const [x, y, r] of dots) {
        ctx.beginPath();
        ctx.arc(x, y, r * .6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } finally {
    ctx.restore();
  }
  return true;
}

/** One-pixel accents on the far left and bottom edges, away from widget controls. */
export function drawNodeForeground(node, ctx) {
  const accent = getForegroundAccent(node);
  if (!accent || !ctx || node?.flags?.collapsed) return false;
  if (!["save", "restore", "fillRect"].every((name) => typeof ctx[name] === "function")) return false;
  const width = node?.renderingSize?.[0] ?? node?.size?.[0];
  const height = node?.renderingSize?.[1] ?? node?.size?.[1];
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 110 || height < 80) return false;
  ctx.save();
  try {
    ctx.shadowColor = "transparent";
    const inheritedAlpha = ctx.globalAlpha;
    ctx.globalAlpha = inheritedAlpha * (accent.id === "fairy-dust" ? .58 : .4);
    ctx.fillStyle = accent.color;
    ctx.fillRect(2, Math.max(8, height - 30), 1, 22);
    if (accent.id === "glass-edge") {
      ctx.fillRect(4, height - 2, Math.min(48, width * .27), 1);
    } else if (accent.id === "amber-meter") {
      for (let i = 0; i < 5; i++) {
        ctx.globalAlpha = inheritedAlpha * (.22 + i * .1);
        ctx.fillRect(5 + i * 7, height - 3, 5, 1);
      }
    } else if (accent.id === "fairy-dust") {
      ctx.fillRect(8, height - 8, 4, 1);
      ctx.fillRect(10, height - 10, 1, 5);
    } else {
      ctx.fillRect(4, height - 3, 20, 1);
      ctx.fillRect(width - 22, height - 3, 18, 1);
    }
  } finally {
    ctx.restore();
  }
  return true;
}
