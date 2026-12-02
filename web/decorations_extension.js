/**
 * EFSS Appearance — optional, isolated node color and icon controls.
 * Never patches LiteGraph prototypes, node titles, widgets, or other extensions.
 */
import { app } from "../../scripts/app.js";
import {
  COLOR_PRESETS, ICON_PRESETS, nodeIdLabel, getIcon,
  getColorPreset, applyColorPreset, applyNodeIcon, syncNodeIconRenderer,
  syncNodeAttributeRenderers,
  appearanceConflict,
} from "./decorations.mjs";
import { SKIN_PRESETS, getNodeSkin, applyNodeSkin } from "./skins.mjs";
import { BACKGROUND_MOTIFS, FOREGROUND_ACCENTS, PANEL_FONTS,
  getBackgroundMotif, getForegroundAccent, applyBackgroundMotif,
  applyForegroundAccent, safePanelFont } from "./attributes.mjs";

const openDialogs = new WeakMap();
const CSS_ID = "efss-appearance-styles";

function loadStyles() {
  if (document.getElementById(CSS_ID)) return;
  const link = document.createElement("link");
  link.id = CSS_ID;
  link.rel = "stylesheet";
  link.href = new URL("./decorations.css", import.meta.url).href;
  document.head.append(link);
}

function element(tag, className = "", text = "") {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function button(label, className, callback) {
  const b = element("button", className, label);
  b.type = "button";
  b.addEventListener("click", callback);
  return b;
}

function openAppearanceDialog(node) {
  const previous = openDialogs.get(node);
  if (previous?.isConnected) {
    previous.focus();
    return;
  }
  loadStyles();
  const initialGraph = node.graph;
  const initial = {
    color: node.color,
    bgcolor: node.bgcolor,
    icon: node.properties?.efssNodeIcon,
    skin: node.properties?.efssNodeSkin,
    background: node.properties?.efssNodeBackground,
    foreground: node.properties?.efssNodeForeground,
  };
  const originalPreset = getColorPreset(node);
  const hasCustomColor = !originalPreset && (node.color != null || node.bgcolor != null);
  // Undefined means keep existing custom colors, not reset to Default.
  let draftColor = hasCustomColor ? undefined : (originalPreset?.id ?? null);
  let draftIcon = getIcon(node)?.id ?? null;
  let draftSkin = getNodeSkin(node)?.id ?? null;
  let colorTouched = false;
  let iconTouched = false;
  let skinTouched = false;
  let draftBackground = getBackgroundMotif(node)?.id ?? null;
  let draftForeground = getForegroundAccent(node)?.id ?? null;
  let backgroundTouched = false;
  let foregroundTouched = false;

  const dialog = element("dialog", "efss-appearance-dialog");
  dialog.setAttribute("aria-label", "EFSS node appearance");
  try {
    dialog.dataset.efssFont = safePanelFont(window.localStorage.getItem("efss.panelFont"));
  } catch {
    dialog.dataset.efssFont = "system";
  }
  const heading = element("header", "efss-appearance-header");
  heading.append(
    element("span", "efss-appearance-kicker", "EFSS / NODE APPEARANCE"),
    element("h2", "", "Node appearance")
  );

  const nodeInfo = element("div", "efss-appearance-node");
  const typeText = String(node.title || node.type || "Untitled node");
  nodeInfo.append(
    element("span", "efss-appearance-node-name", typeText),
    element("code", "efss-appearance-node-id", nodeIdLabel(node))
  );

  const colorSection = element("fieldset", "efss-appearance-fieldset");
  colorSection.append(element("legend", "", "Node color"));
  const colorHint = element("p", "efss-appearance-hint",
    "Applies the standard LiteGraph header/body color fields. Saved with the workflow.");
  colorSection.append(colorHint);
  const colors = element("div", "efss-appearance-options");
  const colorButtons = [];

  function updateSelection(buttons, selection) {
    for (const [b, value] of buttons) {
      b.setAttribute("aria-pressed", String(value === selection));
    }
  }

  const colorItems = [
    { id: null, name: "Default", color: "#344356", bgcolor: "#172331" },
    ...COLOR_PRESETS,
  ];
  for (const item of colorItems) {
    const b = button(item.name, "efss-appearance-swatch", () => {
      draftColor = item.id;
      colorTouched = true;
      updateSelection(colorButtons, draftColor);
    });
    b.style.setProperty("--efss-swatch-color", item.color);
    b.style.setProperty("--efss-swatch-bg", item.bgcolor);
    b.title = item.id === null ? "Remove node color overrides" :
      item.name + " color scheme";
    colorButtons.push([b, item.id]);
    colors.append(b);
  }
  colorSection.append(colors);
  updateSelection(colorButtons, draftColor);
  if (hasCustomColor) {
    const keep = button("Keep custom", "efss-appearance-icon efss-appearance-keep", () => {
      draftColor = undefined;
      colorTouched = false;
      updateSelection(colorButtons, draftColor);
    });
    keep.title = "Preserve the original header and body colors";
    colorButtons.push([keep, undefined]);
    colors.prepend(keep);
    updateSelection(colorButtons, draftColor);
    colorSection.append(element("p", "efss-appearance-hint",
      "Keep custom preserves your original colors. Default removes overrides."));
  }

  const iconSection = element("fieldset", "efss-appearance-fieldset");
  iconSection.append(element("legend", "", "Node icon"));
  iconSection.append(element("p", "efss-appearance-hint",
    "A small badge on the Classic LiteGraph title bar; no change to the actual node title."));
  const icons = element("div", "efss-appearance-options");
  const iconButtons = [];
  for (const item of [{ id: null, name: "None", glyph: "–" }, ...ICON_PRESETS]) {
    const b = button(item.glyph + "  " + item.name, "efss-appearance-icon", () => {
      draftIcon = item.id;
      iconTouched = true;
      updateSelection(iconButtons, draftIcon);
    });
    b.title = item.name;
    iconButtons.push([b, item.id]);
    icons.append(b);
  }
  iconSection.append(icons);
  updateSelection(iconButtons, draftIcon);

  const skinSection = element("fieldset", "efss-appearance-fieldset");
  skinSection.append(element("legend", "", "Frutiger / Node skin"));
  skinSection.append(element("p", "efss-appearance-hint",
    "Optional static glass and botanical accents on Classic node headers. Saved independently of colors and icons."));
  const skins = element("div", "efss-appearance-skins");
  const skinButtons = [];
  for (const item of [{ id: null, name: "None", detail: "Native ComfyUI appearance",
    base: "#1b2636", accent: "#a6b7c7", shine: "transparent" }, ...SKIN_PRESETS]) {
    const b = button("", "efss-appearance-skin", () => {
      draftSkin = item.id;
      skinTouched = true;
      updateSelection(skinButtons, draftSkin);
    });
    b.style.setProperty("--efss-skin-bg", item.base);
    b.style.setProperty("--efss-skin-accent", item.accent);
    b.style.setProperty("--efss-skin-shine", item.shine);
    b.append(
      element("span", "efss-appearance-skin-name", item.name),
      element("span", "efss-appearance-skin-detail", item.detail)
    );
    b.title = item.detail;
    skinButtons.push([b, item.id]);
    skins.append(b);
  }
  skinSection.append(skins);
  updateSelection(skinButtons, draftSkin);

  const backgroundSection = element("fieldset", "efss-appearance-fieldset");
  backgroundSection.append(element("legend", "", "Background motifs"));
  backgroundSection.append(element("p", "efss-appearance-hint",
    "Small vector illustrations behind Classic node widgets. None leaves the body untouched."));
  const backgrounds = element("div", "efss-appearance-attribute-grid");
  const backgroundButtons = [];
  for (const item of [{ id: null, name: "None", label: "No illustration", color: "#526478" }, ...BACKGROUND_MOTIFS]) {
    const b = button("", "efss-appearance-attribute", () => {
      draftBackground = item.id;
      backgroundTouched = true;
      updateSelection(backgroundButtons, draftBackground);
    });
    b.style.setProperty("--efss-attribute-color", item.color);
    b.dataset.efssMotif = item.id ?? "none";
    b.append(element("strong", "", item.name), element("small", "", item.label));
    backgroundButtons.push([b, item.id]);
    backgrounds.append(b);
  }
  updateSelection(backgroundButtons, draftBackground);
  backgroundSection.append(backgrounds);

  const foregroundSection = element("fieldset", "efss-appearance-fieldset");
  foregroundSection.append(element("legend", "", "Foreground accents"));
  foregroundSection.append(element("p", "efss-appearance-hint",
    "Static edge glints that do not cover node controls or #ID badges."));
  const foregrounds = element("div", "efss-appearance-attribute-grid");
  const foregroundButtons = [];
  for (const item of [{ id: null, name: "None", label: "Native edge", color: "#526478" }, ...FOREGROUND_ACCENTS]) {
    const b = button("", "efss-appearance-attribute", () => {
      draftForeground = item.id;
      foregroundTouched = true;
      updateSelection(foregroundButtons, draftForeground);
    });
    b.style.setProperty("--efss-attribute-color", item.color);
    b.dataset.efssAccent = item.id ?? "none";
    b.append(element("strong", "", item.name), element("small", "", item.label));
    foregroundButtons.push([b, item.id]);
    foregrounds.append(b);
  }
  updateSelection(foregroundButtons, draftForeground);
  foregroundSection.append(foregrounds);

  const fontSection = element("fieldset", "efss-appearance-fieldset");
  fontSection.append(element("legend", "", "Panel typography"));
  fontSection.append(element("p", "efss-appearance-hint",
    "Changes this EFSS settings panel only. Native ComfyUI node title fonts are not overridden."));
  const fonts = element("div", "efss-appearance-attribute-grid");
  const fontButtons = [];
  for (const item of PANEL_FONTS) {
    const b = button("", "efss-appearance-attribute", () => {
      dialog.dataset.efssFont = item.id;
      updateSelection(fontButtons, item.id);
      try { window.localStorage.setItem("efss.panelFont", item.id); } catch {
        // Storage might be unavailable; current dialog still previews the font.
      }
    });
    b.append(element("strong", "", item.name), element("small", "", item.label));
    fonts.append(b);
    fontButtons.push([b, item.id]);
  }
  updateSelection(fontButtons, dialog.dataset.efssFont);
  fontSection.append(fonts);

  const idSection = element("section", "efss-appearance-id-info");
  idSection.append(
    element("strong", "", "Node ID " + nodeIdLabel(node)),
    element("p", "", "To show #IDs directly on nodes, enable ComfyUI's built-in Node ID badge in Settings. IDs identify nodes within their graph; they are not execution order.")
  );

  const footer = element("footer", "efss-appearance-footer");
  const status = element("span", "efss-appearance-status",
    "Only explicit changes will be applied.");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  const controls = element("div", "efss-appearance-buttons");
  const cancel = button("Cancel", "efss-appearance-button", () => dialog.close());
  const apply = button("Apply", "efss-appearance-button efss-appearance-primary", () => {
    // A dialog may outlive a removed node or a replaced workflow.
    if (node.graph !== initialGraph || (initialGraph &&
        typeof initialGraph.getNodeById === "function" &&
        initialGraph.getNodeById(node.id) !== node)) {
      status.textContent = "Node is no longer in the original graph. Close and reopen.";
      return;
    }
    // Only guard fields that this dialog intends to write. An unrelated
    // appearance update must not block a legitimate independent edit.
    if (appearanceConflict(node, initial, {
      color: colorTouched, icon: iconTouched, skin: skinTouched,
      background: backgroundTouched, foreground: foregroundTouched,
    })) {
      status.textContent = "Selected appearance changed elsewhere. Close and reopen.";
      return;
    }
    // Re-selecting the current preset/icon is not a workflow change.
    const changeColor = colorTouched && (
      draftColor === null
        ? node.color != null || node.bgcolor != null
        : getColorPreset(node)?.id !== draftColor
    );
    const changeIcon = iconTouched &&
      (node.properties?.efssNodeIcon ?? "") !== (draftIcon ?? "");
    const changeSkin = skinTouched &&
      (node.properties?.efssNodeSkin ?? "") !== (draftSkin ?? "");
    const changeBackground = backgroundTouched &&
      (node.properties?.efssNodeBackground ?? "") !== (draftBackground ?? "");
    const changeForeground = foregroundTouched &&
      (node.properties?.efssNodeForeground ?? "") !== (draftForeground ?? "");
    if (!changeColor && !changeIcon && !changeSkin && !changeBackground && !changeForeground) {
      dialog.close();
      return;
    }
    const graph = node.graph ?? app.graph;
    let rejection = "";
    graph?.beforeChange?.(node);
    try {
      if (changeColor && !applyColorPreset(node, draftColor)) {
        rejection = "Node rejected the color change.";
      } else if (changeIcon && !applyNodeIcon(node, draftIcon)) {
        rejection = "Node rejected the icon change.";
      } else if (changeSkin && !applyNodeSkin(node, draftSkin)) {
        rejection = "Node rejected the skin change.";
      } else if (changeBackground && !applyBackgroundMotif(node, draftBackground)) {
        rejection = "Node rejected the background motif.";
      } else if (changeForeground && !applyForegroundAccent(node, draftForeground)) {
        rejection = "Node rejected the foreground accent.";
      }
      // Native setters may have partially updated metadata before rejecting it.
      if (changeIcon || changeSkin) syncNodeIconRenderer(node);
      if (changeBackground || changeForeground) syncNodeAttributeRenderers(node);
    } finally {
      graph?.afterChange?.();
      node.setDirtyCanvas?.(true, true);
      graph?.change?.();
    }
    if (rejection) {
      status.textContent = rejection + " Some changes may remain. Close and reopen.";
      return;
    }
    dialog.close();
  });
  controls.append(cancel, apply);
  footer.append(status, controls);

  const main = element("div", "efss-appearance-main");
  main.append(nodeInfo, colorSection, skinSection, backgroundSection,
    foregroundSection, iconSection, fontSection, idSection, footer);
  dialog.append(heading, main);
  document.body.append(dialog);
  openDialogs.set(node, dialog);
  dialog.addEventListener("close", () => {
    openDialogs.delete(node);
    dialog.remove();
  }, { once: true });
  try {
    if (typeof dialog.showModal !== "function") {
      throw new Error("Native dialog API unavailable");
    }
    dialog.showModal();
  } catch {
    // Do not leave an unusable dialog or stale registry entry in the DOM.
    openDialogs.delete(node);
    dialog.remove();
    console.warn("[EFSS] Node appearance requires the native dialog API.");
  }
}

app.registerExtension({
  name: "efss.nodepack.appearance",
  setup() {
    loadStyles();
  },
  nodeCreated(node) {
    // Only explicitly skin- or icon-bearing nodes get a local draw callback.
    syncNodeIconRenderer(node);
    syncNodeAttributeRenderers(node);
  },
  loadedGraphNode(node) {
    // Workflow restoration happens after the constructor; read properties now.
    syncNodeIconRenderer(node);
    syncNodeAttributeRenderers(node);
  },
  getNodeMenuItems(node) {
    if (!node || node.id === undefined) return [];
    return [
      null,
      {
        content: "EFSS · Node appearance…",
        callback: () => openAppearanceDialog(node),
      },
    ];
  },
});
