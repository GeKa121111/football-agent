// ملف portraits.css يُستورد من هنا (DESIGN.md) — لكن استيراد CSS ثابت
// يكسر اختبارات Node، فالاستيراد ديناميكي ومحروس بوجود document:
// في المتصفح (Vite) يُضمّ الملف، وفي Node يُتخطى. بلا top-level await
// حتى لا يكسر هدف بناء Vite (es2020).
if (typeof document !== "undefined") {
  import("../styles/portraits.css").catch(() => {});
}
import {
  hashIdentity,
  derivePortraitFeatures,
  portraitRegionForPlayer,
  PORTRAIT_LIBRARY_VERSION,
  PORTRAIT_RENDER_STYLE,
  PORTRAIT_RENDER_STYLES
} from "../data/player-portrait-catalog.js";
import { renderFlatPortrait } from "./portraits/style-flat.js";
import { renderShadedPortrait } from "./portraits/style-shaded.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const HAIR_STYLES = new Set(["curly", "fade", "wavy", "short", "buzz", "long", "bald", "flat-top"]);
const FACE_SHAPES = new Set(["oval", "round", "angular", "square", "long"]);
const FACIAL_HAIR = new Set(["none", "stubble", "short-beard", "full-beard"]);
const KIT_PATTERNS = new Set(["solid", "stripes", "sash", "chevron"]);
const NOSES = new Set(["small", "medium", "wide"]);
const MOUTHS = new Set(["slight-smile", "neutral", "wide-smile", "serious"]);
const EYEBROWS = new Set(["thin", "medium", "thick"]);
const EYE_SHAPES = new Set(["normal", "narrow", "wide"]);
const ACCESSORIES = new Set(["none", "headband", "earring"]);
const COLLARS = new Set(["round", "v", "polo"]);

// خلفية البورتريه حسب المركز (UXUI §3.2): لون فاتح ثابت للمركز،
// مش حسب النادي، عشان الخلفية متتغيرش لما اللاعب ينتقل.
export const POSITION_BACKGROUNDS = Object.freeze({
  goalkeeper: Object.freeze({ tint: "#fef3c7", deep: "#fde68a", label: "حارس" }),
  defence: Object.freeze({ tint: "#dbeafe", deep: "#bfdbfe", label: "دفاع" }),
  midfield: Object.freeze({ tint: "#e6f4ec", deep: "#bbf7d0", label: "وسط" }),
  attack: Object.freeze({ tint: "#fee2e2", deep: "#fecaca", label: "هجوم" })
});

export function positionKeyForRole(role) {
  const text = String(role ?? "").trim();
  if (/goalkeeper|حارس|GK/i.test(text)) return "goalkeeper";
  if (/defen|دفاع|مدافع/i.test(text)) return "defence";
  if (/midfield|وسط/i.test(text)) return "midfield";
  if (/attack|forward|striker|هجوم|مهاجم|جناح/i.test(text)) return "attack";
  return "midfield";
}

let portraitSequence = 0;

// FNV-1a hash — حتمي، من غير Math.random، حتى يبقى وجه اللاعب ثابتًا
// عبر الجلسات والأجهزة حتى لو لم يُحفظ portraitSeed مع اللاعب.
// نفس اللاعب = نفس الـ seed = نفس البورتريه دائمًا (قاعدة UXUI.md §3.4).
// مصدر واحد في الكتالوج (hashIdentity)؛ هذه الدالة غلاف بنفس التوقيع.
export function derivePortraitSeed(value) {
  return hashIdentity(value);
}

function safeHex(value, fallback) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function safeChoice(value, choices, fallback) {
  return choices.has(value) ? value : fallback;
}

/**
 * Produces a stable, sanitized portrait profile from a player's presentation data.
 * This is intentionally presentation-only and does not affect player attributes.
 * الملامح الغائبة تُشتق من المسار الموحّد derivePortraitFeatures في
 * الكتالوج — نفس المسار الذي يبني التعيينات المخزّنة — حتى لا ينحرف
 * لاعب بلا ملامح صريحة عن التعيين المخزّن لنفس الـ seed.
 */
export function getPortraitProfile(player = {}) {
  const appearance = player.appearance && typeof player.appearance === "object"
    ? player.appearance
    : {};
  const legacyHair = typeof player.hairStyle === "string"
    ? player.hairStyle.replace(/^hair-/, "")
    : "short";
  const shirtNumber = Number.isInteger(player.shirtNumber)
    ? Math.min(99, Math.max(1, player.shirtNumber))
    : 10;
  const seed = Number.isInteger(player.portraitSeed)
    ? player.portraitSeed
    : (typeof player.id === "string" ? derivePortraitSeed(player.id) : null);
  const age = Number.isInteger(player.age) ? player.age : null;
  const derived = seed === null
    ? null
    : derivePortraitFeatures(seed, {
      age: age ?? 20,
      region: portraitRegionForPlayer(player)
    });
  const pickField = (value, set, fallback) =>
    (typeof value === "string" && set.has(value)) ? value : (derived ? derived[fallback] : fallback);

  return Object.freeze({
    skin: safeHex(player.skin, "#bd8468"),
    hair: safeHex(player.hair, "#29221f"),
    kit: safeHex(player.kit, "#553c91"),
    kitLight: safeHex(player.kitLight, "#c3a6ed"),
    eyeColor: safeHex(appearance.eyeColor, derived?.eyeColor ?? "#382820"),
    eyeShape: pickField(appearance.eyeShape, EYE_SHAPES, "eyeShape"),
    faceShape: safeChoice(appearance.faceShape, FACE_SHAPES, derived?.faceShape ?? "oval"),
    hairStyle: safeChoice(appearance.haircut ?? legacyHair, HAIR_STYLES, derived?.haircut ?? "short"),
    facialHair: safeChoice(appearance.facialHair, FACIAL_HAIR, derived?.facialHair ?? "none"),
    kitPattern: safeChoice(appearance.kitPattern, KIT_PATTERNS, derived?.kitPattern ?? "solid"),
    nose: pickField(appearance.nose, NOSES, "nose"),
    mouth: pickField(appearance.mouth, MOUTHS, "mouth"),
    eyebrows: pickField(appearance.eyebrows, EYEBROWS, "eyebrows"),
    accessory: pickField(appearance.accessory, ACCESSORIES, "accessory"),
    collar: pickField(appearance.collar, COLLARS, "collar"),
    hairSheen: typeof appearance.hairSheen === "boolean" ? appearance.hairSheen : (derived?.hairSheen ?? false),
    background: positionKeyForRole(player.role ?? player.position),
    role: typeof player.role === "string" ? player.role : (typeof player.position === "string" ? player.position : ""),
    age,
    wrinkles: age !== null && age >= 35,
    shirtNumber,
    portraitAssetId: typeof player.portraitAssetId === "string"
      ? player.portraitAssetId
      : (typeof player.id === "string" ? "portrait-" + player.id.toLowerCase().replace(/[^a-z0-9-]+/g, "-") : null),
    portraitVersion: Number.isInteger(player.portraitVersion) && player.portraitVersion > 0
      ? player.portraitVersion
      : PORTRAIT_LIBRARY_VERSION,
    portraitStyle: typeof player.portraitStyle === "string" ? player.portraitStyle : PORTRAIT_RENDER_STYLE,
    portraitSeed: seed
  });
}

function svgElement(tag, parent, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) element.setAttribute(name, String(value));
  }
  if (parent) parent.append(element);
  return element;
}

function addGradient(defs, id, stops, attributes = {}) {
  const gradient = svgElement("linearGradient", defs, { id, ...attributes });
  stops.forEach(([offset, color, opacity]) => {
    svgElement("stop", gradient, {
      offset,
      "stop-color": color,
      "stop-opacity": opacity ?? 1
    });
  });
  return gradient;
}

/**
 * Creates an original inline SVG football portrait.
 * The player identity remains visible to assistive technology through the wrapper.
 * v2: ستايلان — "flat" (افتراضي) و"shaded" — بنفس الهندسة، والرسم
 * مفوّض إلى src/ui/portraits/style-flat.js / style-shaded.js.
 * fit: "slice" (افتراضي — يملأ الحاوية بقصّ الزائد) أو "meet" (يظهر
 * الوجه كاملًا بلا قصّ — لبطاقات القوائم العريضة حيث كان slice يقصّ
 * قمة الرأس والشعر في حاوية 336×222).
 */
export function createPlayerPortrait(player, { featured = false, style = "flat", fit = "slice" } = {}) {
  if (typeof document === "undefined") {
    throw new Error("رسم اللاعب يحتاج إلى بيئة متصفح.");
  }

  const profile = getPortraitProfile(player);
  const renderStyle = PORTRAIT_RENDER_STYLES.includes(style) ? style : "flat";
  const sequence = ++portraitSequence;
  const gradientId = `portrait-bg-${sequence}`;

  const wrapper = document.createElement("div");
  wrapper.className = featured
    ? "player-portrait is-featured"
    : "player-portrait";
  wrapper.setAttribute("role", "img");
  wrapper.setAttribute("aria-label", "رسم اللاعب " + (player?.name || "لاعب"));
  wrapper.dataset.portraitAssetId = profile.portraitAssetId || "portrait-unassigned";
  wrapper.dataset.portraitVersion = String(profile.portraitVersion);
  wrapper.dataset.portraitStyle = profile.portraitStyle;
  wrapper.dataset.renderStyle = renderStyle;
  wrapper.dataset.portraitFit = fit === "meet" ? "meet" : "slice";
  wrapper.dataset.portraitSeed = profile.portraitSeed === null ? "" : String(profile.portraitSeed);
  wrapper.dataset.role = typeof player?.role === "string" ? player.role : "";
  wrapper.dataset.hairStyle = profile.hairStyle;
  wrapper.dataset.faceShape = profile.faceShape;
  wrapper.dataset.facialHair = profile.facialHair;
  wrapper.dataset.kitPattern = profile.kitPattern;
  wrapper.dataset.nose = profile.nose;
  wrapper.dataset.mouth = profile.mouth;
  wrapper.dataset.background = profile.background;
  wrapper.dataset.accessory = profile.accessory;
  // وصف أغنى لقارئ الشاشة (UXUI §4.3): المركز والعمر مع الاسم.
  const positionLabel = POSITION_BACKGROUNDS[profile.background]?.label ?? "";
  const descriptionParts = [positionLabel, Number.isInteger(player?.age) ? player.age + " سنة" : ""].filter(Boolean);
  if (descriptionParts.length > 0) {
    wrapper.setAttribute("aria-description", "بورتريه اللاعب " + (player?.name || "لاعب") + "، " + descriptionParts.join("، "));
  }

  const background = POSITION_BACKGROUNDS[profile.background] ?? POSITION_BACKGROUNDS.midfield;

  const svg = svgElement("svg", wrapper, {
    class: "portrait-svg",
    viewBox: "0 0 240 300",
    role: "presentation",
    "aria-hidden": "true",
    focusable: "false",
    preserveAspectRatio: fit === "meet" ? "xMidYMid meet" : "xMidYMid slice"
  });

  const defs = svgElement("defs", svg);
  addGradient(defs, gradientId, [
    ["0%", background.tint], ["100%", background.deep]
  ], { x1: "0", y1: "0", x2: "0.8", y2: "1" });

  svgElement("rect", svg, { width: 240, height: 300, fill: `url(#${gradientId})` });
  svgElement("ellipse", svg, {
    cx: 120, cy: 104, rx: 106, ry: 117,
    fill: "#ffffff", opacity: 0.45
  });
  svgElement("path", svg, {
    d: "M0 228 Q48 194 91 216 T180 213 T240 221 V300 H0 Z",
    fill: background.deep,
    opacity: 0.45
  });

  for (let index = 0; index < 6; index += 1) {
    svgElement("path", svg, {
      d: `M${-38 + index * 16} 0 L${42 + index * 16} 0 L${-12 + index * 16} 182 L${-88 + index * 16} 182 Z`,
      fill: "#ffffff",
      opacity: 0.018
    });
  }

  if (renderStyle === "shaded") {
    renderShadedPortrait(svg, profile, sequence);
  } else {
    renderFlatPortrait(svg, profile, sequence);
  }

  svgElement("path", svg, {
    d: "M0 0 H240 V300 H0 Z",
    fill: "none",
    stroke: "#ffffff",
    "stroke-opacity": 0.08,
    "stroke-width": 2
  });

  return wrapper;
}
