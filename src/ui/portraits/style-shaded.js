// الستايل B — مظلل أقرب للواقعي (v2).
// نفس هندسة الستايل Flat، مع: تدرج شعاعي مشتق برمجيًا من لون البشرة
// (تفتيح/تغمق حسابي — ممنوع #7f4e3d الثابت)، ظل فك وخد ناعم، عين
// بجفن علوي وظل محجر وقزحية بحلقة داكنة، شعر بطبقتين، تجاعيد خفيفة
// لمن هم 35+. ممنوع feGaussianBlur (48 بورتريه في الصفحة).
import {
  FACE_PATHS,
  FACE_HALF_WIDTH_AT_EYE,
  FACE_GEOMETRY as G,
  EYEBROW_WIDTHS,
  EYE_SHAPE_RY,
  MOUTH_HALF_WIDTHS,
  skinShadow,
  skinDeepShadow,
  skinLight,
  skinOutline,
  hairLight,
  lipColor,
  hairlineRecession,
  svgEl
} from "./face-geometry.js";
import { addFacialHair, addShirt } from "./style-flat.js";

const NOSE_PATHS = {
  small: "M120 116 L120 136 Q120 140 124 140",
  medium: "M120 114 Q116 132 119 138 Q122 142 127 140",
  wide: "M118 114 Q111 134 116 141 Q120 144 128 141 Q132 137 129 122"
};

function addEye(athlete, x, profile) {
  const soft = profile.age !== null && profile.age < 21;
  const ry = (EYE_SHAPE_RY[profile.eyeShape] ?? EYE_SHAPE_RY.normal) * (soft ? 1.1 : 1);
  const shadow = skinShadow(profile.skin);
  // ظل محجر خفيف فوق العين.
  // تلميع v2: العين أضيق (rx ‏8.5 بدل 10) بعد ملاحظة أن العيون واسعة قليلًا.
  svgEl("ellipse", athlete, {
    cx: x, cy: G.eyeY - 6, rx: 10.5, ry: 6,
    fill: shadow, opacity: 0.28
  });
  // جفن علوي سميك يحدد العين.
  svgEl("path", athlete, {
    d: `M ${x - 10.5} ${G.eyeY - 4} Q ${x} ${G.eyeY - 11} ${x + 10.5} ${G.eyeY - 4}`,
    fill: "none",
    stroke: skinDeepShadow(profile.skin),
    "stroke-width": 3,
    "stroke-linecap": "round"
  });
  svgEl("ellipse", athlete, {
    cx: x, cy: G.eyeY + 1, rx: 8.5, ry,
    fill: "#fbf3e6"
  });
  // قزحية بحلقة داكنة.
  svgEl("circle", athlete, {
    cx: x + 0.7, cy: G.eyeY + 1, r: 4,
    fill: profile.eyeColor,
    stroke: skinDeepShadow(profile.eyeColor),
    "stroke-width": 1.6
  });
  svgEl("circle", athlete, {
    cx: x + 1.5, cy: G.eyeY, r: 1.9,
    fill: "#17151a"
  });
  svgEl("circle", athlete, {
    cx: x - 1, cy: G.eyeY - 1.5, r: 1.2,
    fill: "#ffffff", opacity: 0.95
  });
  svgEl("circle", athlete, {
    cx: x + 3, cy: G.eyeY + 2.5, r: 0.8,
    fill: "#ffffff", opacity: 0.5
  });
  svgEl("path", athlete, {
    d: `M ${x - 7} ${G.eyeY + 5} Q ${x} ${G.eyeY + 7} ${x + 7} ${G.eyeY + 5}`,
    fill: "none",
    stroke: shadow,
    "stroke-width": 1.4,
    "stroke-linecap": "round",
    opacity: 0.7
  });
}

function addEyebrow(athlete, x, profile) {
  svgEl("path", athlete, {
    d: `M ${x - 11} ${G.browY + 4} Q ${x} ${G.browY - 2} ${x + 11} ${G.browY + 3}`,
    fill: "none",
    stroke: profile.hair,
    "stroke-width": (EYEBROW_WIDTHS[profile.eyebrows] ?? EYEBROW_WIDTHS.medium) + 0.6,
    "stroke-linecap": "round"
  });
  // ظل خفيف تحت الحاجب.
  svgEl("path", athlete, {
    d: `M ${x - 10} ${G.browY + 8} Q ${x} ${G.browY + 3} ${x + 10} ${G.browY + 7}`,
    fill: "none",
    stroke: skinShadow(profile.skin),
    "stroke-width": 2,
    "stroke-linecap": "round",
    opacity: 0.35
  });
}

function addNose(athlete, profile) {
  const shadow = skinShadow(profile.skin);
  // ظل جانب الأنف الناعم.
  svgEl("path", athlete, {
    d: "M126 118 Q130 132 128 140",
    fill: "none",
    stroke: shadow,
    "stroke-opacity": 0.35,
    "stroke-width": 4,
    "stroke-linecap": "round"
  });
  svgEl("path", athlete, {
    d: NOSE_PATHS[profile.nose] ?? NOSE_PATHS.medium,
    fill: "none",
    stroke: skinDeepShadow(profile.skin),
    "stroke-opacity": 0.8,
    "stroke-width": 2.6,
    "stroke-linecap": "round"
  });
  svgEl("path", athlete, {
    d: "M121 124 Q118 136 120 139",
    fill: "none",
    stroke: skinLight(profile.skin),
    "stroke-opacity": 0.5,
    "stroke-width": 1.5,
    "stroke-linecap": "round"
  });
}

function addMouth(athlete, profile) {
  const half = MOUTH_HALF_WIDTHS[profile.mouth] ?? MOUTH_HALF_WIDTHS["slight-smile"];
  const lip = lipColor(profile.skin);
  const y = G.mouthY;
  const deep = skinDeepShadow(profile.skin);
  if (profile.mouth === "wide-smile") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 2} Q 120 ${y + 11} ${120 + half} ${y - 2} Q 120 ${y + 4} ${120 - half} ${y - 2} Z`,
      fill: lip
    });
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 2} Q 120 ${y + 8} ${120 + half} ${y - 2}`,
      fill: "none", stroke: deep, "stroke-width": 2.5, "stroke-linecap": "round"
    });
    svgEl("path", athlete, {
      d: `M ${120 - half + 4} ${y + 1} Q 120 ${y + 6} ${120 + half - 4} ${y + 1}`,
      fill: "none", stroke: "#ffffff", "stroke-opacity": 0.35, "stroke-width": 1.5, "stroke-linecap": "round"
    });
  } else if (profile.mouth === "slight-smile") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 1} Q 120 ${y + 7} ${120 + half} ${y - 1} Q 120 ${y + 3} ${120 - half} ${y - 1} Z`,
      fill: lip
    });
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 1} Q 120 ${y + 5} ${120 + half} ${y - 1}`,
      fill: "none", stroke: deep, "stroke-width": 2.5, "stroke-linecap": "round"
    });
  } else if (profile.mouth === "serious") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y + 1} Q 120 ${y - 3} ${120 + half} ${y + 1}`,
      fill: "none", stroke: lip, "stroke-width": 3.5, "stroke-linecap": "round"
    });
  } else {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y} L ${120 + half} ${y}`,
      fill: "none", stroke: lip, "stroke-width": 3.5, "stroke-linecap": "round"
    });
  }
  // ظل تحت الشفة السفلية.
  svgEl("path", athlete, {
    d: `M ${120 - half + 4} ${y + 8} Q 120 ${y + 11} ${120 + half - 4} ${y + 8}`,
    fill: "none",
    stroke: skinShadow(profile.skin),
    "stroke-width": 2,
    "stroke-linecap": "round",
    opacity: 0.4
  });
}

function hairCapPath(style, recession) {
  const templeY = 66 - recession * 10;
  switch (style) {
    case "curly":
      return `M79 112 C70 82 82 50 104 42 C126 34 152 44 160 70 L158 104 C150 84 138 76 120 76 C102 76 90 86 84 104 Z`;
    case "fade":
      return `M82 104 C78 76 90 50 112 44 C134 38 154 54 158 78 L156 92 C148 78 136 74 120 74 C104 74 92 80 86 94 Z`;
    case "wavy":
      return `M78 110 C70 88 78 62 92 52 C104 44 114 48 120 42 C132 34 152 44 159 60 C168 76 164 96 157 110 C150 92 136 80 120 80 C104 80 90 92 84 108 Z`;
    case "buzz":
      return `M82 100 C80 72 98 50 120 50 C142 50 158 72 158 100 C150 82 136 74 120 74 C104 74 90 82 82 100 Z`;
    case "long":
      return `M76 114 C68 82 80 50 104 44 C128 38 154 50 162 78 L164 112 L156 108 L154 82 C146 68 132 64 120 64 C104 64 90 72 84 90 L82 110 Z`;
    case "flat-top":
      return `M86 98 L88 50 Q90 40 100 40 L140 40 Q150 40 152 50 L154 98 L144 84 Q120 76 96 84 Z`;
    case "bald":
      return "";
    case "short":
    default:
      return `M80 106 C76 78 88 48 108 40 C128 32 152 44 160 72 L158 100 C150 84 138 ${templeY} 120 62 C102 62 90 84 84 100 Z`;
  }
}

function addHair(athlete, profile) {
  const recession = hairlineRecession(profile.age);
  const style = profile.hairStyle;
  if (style === "bald") {
    svgEl("path", athlete, {
      d: "M100 60 Q120 50 140 60",
      fill: "none",
      stroke: "#ffffff",
      "stroke-opacity": 0.3,
      "stroke-width": 3,
      "stroke-linecap": "round"
    });
    return;
  }
  if (style === "curly") {
    for (const [cx, cy, r] of [
      [92, 58, 7], [106, 47, 8], [120, 43, 8], [134, 47, 8], [148, 57, 7], [84, 76, 6], [156, 76, 6]
    ]) {
      svgEl("circle", athlete, { cx, cy, r, fill: profile.hair });
    }
  }
  // الطبقة الأولى: الغطاء الكامل.
  svgEl("path", athlete, {
    d: hairCapPath(style, recession),
    fill: profile.hair,
    stroke: skinOutline(profile.hair),
    "stroke-width": 1.5,
    "stroke-linejoin": "round"
  });
  // الطبقة الثانية: خصل أفتح — لمعة وعمق.
  const strands = {
    short: ["M92 66 Q104 52 118 60", "M122 58 Q136 50 148 62", "M98 74 Q112 62 128 70"],
    wavy: ["M90 64 Q102 50 114 62 T138 60", "M96 76 Q112 64 130 74", "M88 84 Q104 72 122 80"],
    curly: ["M100 54 Q112 46 126 52", "M92 68 Q104 60 116 66", "M124 66 Q136 58 146 66"],
    fade: ["M96 62 Q112 52 130 60", "M100 72 Q116 62 132 70"],
    buzz: ["M94 68 Q120 54 146 68"],
    long: ["M92 66 Q104 52 118 60", "M124 58 Q138 50 148 62", "M96 76 Q110 64 124 72"],
    "flat-top": ["M98 52 L142 52", "M102 60 L138 60"]
  }[style] ?? [];
  for (const d of strands) {
    svgEl("path", athlete, {
      d,
      fill: "none",
      stroke: hairLight(profile.hair),
      "stroke-opacity": 0.65,
      "stroke-width": 2.2,
      "stroke-linecap": "round"
    });
  }
  // لمعة الشعر (سحبة v2 في نهاية السلسلة) — قوس فاتح أعلى الرأس.
  if (profile.hairSheen) {
    svgEl("path", athlete, {
      d: "M96 52 Q120 40 144 52",
      fill: "none",
      stroke: hairLight(profile.hair),
      "stroke-opacity": 0.55,
      "stroke-width": 3,
      "stroke-linecap": "round"
    });
  }
  if (style === "long") {
    // خصلتان جانبيتان رفيعتان مدببتان تلاصقان الفك — لا قضبان عريضة.
    svgEl("path", athlete, {
      d: "M80 102 Q75 128 79 152 Q82 159 86 150 Q85 126 88 104 Z",
      fill: profile.hair
    });
    svgEl("path", athlete, {
      d: "M160 102 Q165 128 161 152 Q158 159 154 150 Q155 126 152 104 Z",
      fill: profile.hair
    });
    svgEl("path", athlete, {
      d: "M81 108 Q79 134 83 152",
      fill: "none",
      stroke: hairLight(profile.hair),
      "stroke-opacity": 0.5,
      "stroke-width": 2,
      "stroke-linecap": "round"
    });
  }
  if (style === "fade") {
    svgEl("path", athlete, {
      d: "M82 88 Q92 70 108 68 L132 68 Q148 72 158 88 L154 104 L146 92 Q132 80 120 80 Q104 80 92 92 L86 104 Z",
      fill: profile.hair,
      opacity: 0.55
    });
  }
}

function addWrinkles(athlete, profile) {
  if (!profile.wrinkles) return;
  const shadow = skinShadow(profile.skin);
  // خطا جبهة خفيفان + تجاعيد زاوية العين — 35+ فقط، وفي المظلل فقط.
  svgEl("path", athlete, {
    d: "M96 78 Q120 74 144 78",
    fill: "none", stroke: shadow, "stroke-width": 1.6, "stroke-linecap": "round", opacity: 0.35
  });
  svgEl("path", athlete, {
    d: "M98 88 Q120 84 142 88",
    fill: "none", stroke: shadow, "stroke-width": 1.4, "stroke-linecap": "round", opacity: 0.28
  });
  for (const x of [G.eyeLeftX - 13, G.eyeRightX + 13]) {
    svgEl("path", athlete, {
      d: `M ${x} ${G.eyeY - 2} l ${x < 120 ? -5 : 5} -3 M ${x} ${G.eyeY + 2} l ${x < 120 ? -5 : 5} 1`,
      fill: "none", stroke: shadow, "stroke-width": 1.2, "stroke-linecap": "round", opacity: 0.3
    });
  }
}

export function renderShadedPortrait(svg, profile, uid) {
  const athlete = svgEl("g", svg, { class: "portrait-athlete" });
  const outline = skinOutline(profile.skin);
  const shadow = skinShadow(profile.skin);
  const deep = skinDeepShadow(profile.skin);
  const light = skinLight(profile.skin);

  // تدرج شعاعي مشتق من البشرة: فاتح أعلى اليسار، أغمق نحو الأطراف.
  const defs = svg.querySelector("defs") ?? svgEl("defs", svg);
  const gradientId = `portrait-face-${uid}`;
  const gradient = svgEl("radialGradient", defs, {
    id: gradientId, cx: "36%", cy: "26%", r: "80%"
  });
  svgEl("stop", gradient, { offset: "0%", "stop-color": light });
  svgEl("stop", gradient, { offset: "52%", "stop-color": profile.skin });
  svgEl("stop", gradient, { offset: "100%", "stop-color": shadow });

  addShirt(athlete, profile, uid);

  // الرقبة + ظل تحت الفك (أقوى من الـ Flat).
  svgEl("path", athlete, {
    d: "M99 168 L141 168 L143 196 L97 196 Z",
    fill: profile.skin
  });
  svgEl("path", athlete, {
    d: "M98 178 Q120 192 142 178 L142 196 L98 196 Z",
    fill: deep,
    opacity: 0.35
  });

  // الوجه بالتدرج المشتق + ظل خد وفك ناعم (طبقات شفافة، بلا blur).
  svgEl("path", athlete, {
    d: FACE_PATHS[profile.faceShape],
    fill: `url(#${gradientId})`,
    stroke: outline,
    "stroke-width": 2.75,
    "stroke-linejoin": "round"
  });
  svgEl("path", athlete, {
    d: "M86 126 Q90 156 106 174",
    fill: "none", stroke: shadow, "stroke-opacity": 0.26, "stroke-width": 7, "stroke-linecap": "round"
  });
  svgEl("path", athlete, {
    d: "M154 126 Q150 156 134 174",
    fill: "none", stroke: shadow, "stroke-opacity": 0.26, "stroke-width": 7, "stroke-linecap": "round"
  });
  svgEl("path", athlete, {
    d: "M100 176 Q120 186 140 176",
    fill: "none", stroke: deep, "stroke-opacity": 0.3, "stroke-width": 5, "stroke-linecap": "round"
  });
  // لمعة خفيفة على الجبهة والخد.
  svgEl("ellipse", athlete, {
    cx: 104, cy: 84, rx: 16, ry: 10,
    fill: "#ffffff", opacity: 0.08
  });

  // الأذنان ملتصقتان بحد الوجه — تُرسمان بعد الوجه حتى لا يغطيهما.
  const halfWidth = FACE_HALF_WIDTH_AT_EYE[profile.faceShape] ?? 41;
  for (const cx of [120 - halfWidth, 120 + halfWidth]) {
    svgEl("ellipse", athlete, {
      cx, cy: 116, rx: 7.5, ry: 15,
      fill: `url(#${gradientId})`,
      stroke: outline,
      "stroke-width": 2
    });
    svgEl("path", athlete, {
      d: `M ${cx - 2} 110 Q ${cx + 3} 116 ${cx - 2} 124`,
      fill: "none", stroke: shadow, "stroke-width": 1.8, "stroke-linecap": "round"
    });
  }

  addFacialHair(athlete, profile);
  addEye(athlete, G.eyeLeftX, profile);
  addEye(athlete, G.eyeRightX, profile);
  addEyebrow(athlete, G.eyeLeftX, profile);
  addEyebrow(athlete, G.eyeRightX, profile);
  addWrinkles(athlete, profile);
  addNose(athlete, profile);
  addMouth(athlete, profile);
  addHair(athlete, profile);

  if (profile.accessory === "headband") {
    svgEl("path", athlete, {
      d: "M82 96 Q120 78 158 96 L156 106 Q120 90 84 106 Z",
      fill: profile.kitLight,
      opacity: 0.95
    });
  } else if (profile.accessory === "earring") {
    svgEl("circle", athlete, {
      cx: 120 - halfWidth, cy: 132, r: 3,
      fill: "#e3b94e", stroke: "#ffffff", "stroke-width": 0.8
    });
  }
  return athlete;
}
