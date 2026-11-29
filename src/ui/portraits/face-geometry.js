// هندسة الوجه المشتركة لبورتريهات «وَكِيل» v2 (DESIGN.md).
// viewBox واحد 240×300 لكل الستايلين، وأرقام الثلث/الأخماس مثبتة هنا
// حتى لا ينحرف أي ستايل عنها:
// - قمة الرأس y≈30، خط الشعر y≈62، الذقن y≈182
// - الثلث متساوية ~40px: حاجب y≈100، قاعدة أنف y≈140
// - العينان y≈112، مركزان x≈99/141، عرض العين 20-22، الفجوة = عرض عين
// - الأنف طول ~40 وعرض قاعدة 14-18؛ الفم y≈160 عرض 28-36
// - الأذن ملتصقة بحد الوجه (أعلاها مستوى الحاجب y≈100)
// - الرقبة عرض 40-44 وارتفاع ~28 مع ظل تحت الفك
// - القميص يبدأ y≈195 والرقم font-size≈26

export const PORTRAIT_VIEWBOX = Object.freeze({ width: 240, height: 300 });

export const FACE_GEOMETRY = Object.freeze({
  centerX: 120,
  crownY: 30,
  hairlineY: 62,
  chinY: 182,
  browY: 100,
  noseBaseY: 140,
  eyeY: 112,
  eyeLeftX: 99,
  eyeRightX: 141,
  eyeWidth: 21,
  noseLength: 40,
  noseBaseWidth: 16,
  mouthY: 160,
  mouthWidth: 32,
  earTopY: 100,
  neckWidth: 42,
  neckTopY: 168,
  neckBottomY: 196,
  shirtTopY: 195,
  shirtNumberFontSize: 26
});

// أشكال الوجه الخمسة — مميزة فعلًا بعضها عن بعض:
// oval: بيضاوي متوازن؛ round: أعرض وخدود ممتلئة؛ angular: عظام خد
// بارزة وذقن مدببة؛ square: جانبان مستقيمان وفك قوي؛ long: أضيق وأطول.
export const FACE_PATHS = Object.freeze({
  oval: "M120 62 C94 62 78 86 79 120 C80 152 97 178 120 182 C143 178 160 152 161 120 C162 86 146 62 120 62 Z",
  round: "M120 64 C91 64 73 88 74 122 C75 154 95 178 120 180 C145 178 165 154 166 122 C167 88 149 64 120 64 Z",
  angular: "M120 62 C93 62 77 84 79 112 C80 128 88 138 95 152 Q104 172 120 184 Q136 172 145 152 Q152 138 161 112 C163 84 147 62 120 62 Z",
  square: "M120 64 C93 64 77 82 77 116 L77 146 Q79 170 96 178 Q110 183 120 183 Q130 183 144 178 Q161 170 163 146 L163 116 C163 82 147 64 120 64 Z",
  long: "M120 58 C95 58 81 82 82 118 C83 152 98 182 120 188 C142 182 157 152 158 118 C159 82 145 58 120 58 Z"
});

// نصف عرض الوجه عند خط العين (y≈112) لكل شكل — لتموضع الأذن.
export const FACE_HALF_WIDTH_AT_EYE = Object.freeze({
  oval: 41,
  round: 45,
  angular: 41,
  square: 43,
  long: 39
});

export const EYEBROW_WIDTHS = Object.freeze({ thin: 2.5, medium: 4, thick: 6 });
export const EYE_SHAPE_RY = Object.freeze({ normal: 5.1, narrow: 3.4, wide: 6.6 });
export const NOSE_BASE_HALF_WIDTHS = Object.freeze({ small: 7, medium: 8.5, wide: 10 });
export const MOUTH_HALF_WIDTHS = Object.freeze({
  "slight-smile": 14,
  neutral: 14,
  "wide-smile": 18,
  serious: 15
});

// --- أدوات لون: كل التظليل مشتق حسابيًا من لون البشرة/الشعر —
// ممنوع أي لون ظل ثابت (كان #7f4e3d يكسر كل درجات البشرة في v1).
function hexToRgb(hex) {
  const value = hex.replace("#", "");
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}

function rgbToHex({ r, g, b }) {
  const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
  return "#" + [clamp(r), clamp(g), clamp(b)]
    .map((n) => n.toString(16).padStart(2, "0")).join("");
}

// mix(a, b, t): ‏t=0 يعطي a، وt=1 يعطي b.
export function mixColors(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t
  });
}

// shade(hex, amount): ‏amount سالب يغمّق نحو الأسود، وموجب يفتّح نحو الأبيض.
export function shadeColor(hex, amount) {
  return amount < 0 ? mixColors(hex, "#000000", -amount) : mixColors(hex, "#ffffff", amount);
}

export function skinShadow(skin) { return shadeColor(skin, -0.22); }
export function skinDeepShadow(skin) { return shadeColor(skin, -0.4); }
export function skinLight(skin) { return shadeColor(skin, 0.28); }
export function skinOutline(skin) { return shadeColor(skin, -0.48); }
export function hairLight(hair) { return shadeColor(hair, 0.3); }
export function hairOutline(hair) { return shadeColor(hair, -0.35); }
// لون الشفاه مشتق من البشرة ممزوجًا بأحمر داكن — لا لون ثابت.
export function lipColor(skin) { return mixColors(shadeColor(skin, -0.28), "#7a2e2e", 0.55); }

// تراجع خط الشعر مع العمر (26+ تدريجيًا): 0 عند 25 سنة، و1 عند 40+.
// يحرّك خط الشعر عند الصدغين للأعلى فقط؛ منتصف الجبهة ثابت.
export function hairlineRecession(age) {
  if (!Number.isFinite(age) || age < 26) return 0;
  return Math.min(1, (age - 26) / 14);
}

// اتساع الأكتاف حسب المركز: حارس/قلب دفاع +12%، الباقي بلا تغيير.
export function shoulderScale(role) {
  const text = String(role ?? "");
  if (/goalkeeper|حارس|GK/i.test(text)) return 1.12;
  if (/defen|دفاع|مدافع|قلب/i.test(text)) return 1.12;
  return 1;
}

export function svgEl(tag, parent, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== null) element.setAttribute(name, String(value));
  }
  if (parent) parent.append(element);
  return element;
}
