// الستايل A — كرتون Flat نضيف (الافتراضي في v2).
// بلا تدرجات؛ 2-3 درجات لون لكل عنصر، حدود stroke موحدة 2.5-3px بلون
// أغمق من البشرة/الشعر (لا أسود نقي)، أنف L صغير، فم بخط سميك +
// تعبئة شفاه بلون مشتق من البشرة. ترتيب الرسم إلزامي: اللحية قبل الفم.
import {
  FACE_PATHS,
  FACE_HALF_WIDTH_AT_EYE,
  FACE_GEOMETRY as G,
  EYEBROW_WIDTHS,
  EYE_SHAPE_RY,
  NOSE_BASE_HALF_WIDTHS,
  MOUTH_HALF_WIDTHS,
  skinShadow,
  skinDeepShadow,
  skinOutline,
  shadeColor,
  hairLight,
  lipColor,
  hairlineRecession,
  shoulderScale,
  svgEl
} from "./face-geometry.js";

const OUTLINE_WIDTH = 2.75;

function addEye(athlete, x, profile) {
  const soft = profile.age !== null && profile.age < 21;
  const ry = (EYE_SHAPE_RY[profile.eyeShape] ?? EYE_SHAPE_RY.normal) * (soft ? 1.1 : 1);
  // جفن علوي — خط يحدد العين بدل عيون الدمى البلاستيكية في v1.
  // تلميع v2: العين أضيق (rx ‏8.5 بدل 10) بعد ملاحظة أن العيون واسعة قليلًا.
  svgEl("path", athlete, {
    d: `M ${x - 9.5} ${G.eyeY - 4} Q ${x} ${G.eyeY - 10} ${x + 9.5} ${G.eyeY - 4}`,
    fill: "none",
    stroke: skinDeepShadow(profile.skin),
    "stroke-width": 2.5,
    "stroke-linecap": "round"
  });
  svgEl("ellipse", athlete, {
    cx: x, cy: G.eyeY + 1, rx: 8.5, ry,
    fill: "#f7efe4"
  });
  svgEl("circle", athlete, {
    cx: x + 0.7, cy: G.eyeY + 1, r: 3.8,
    fill: profile.eyeColor,
    stroke: skinDeepShadow(profile.eyeColor),
    "stroke-width": 1
  });
  svgEl("circle", athlete, {
    cx: x + 1.5, cy: G.eyeY, r: 1.8,
    fill: "#17151a"
  });
  svgEl("circle", athlete, {
    cx: x - 1, cy: G.eyeY - 1.5, r: 1.1,
    fill: "#ffffff", opacity: 0.9
  });
  // خط الرموش السفلي الخفيف — يغلق شكل العين.
  svgEl("path", athlete, {
    d: `M ${x - 7} ${G.eyeY + 5} Q ${x} ${G.eyeY + 7} ${x + 7} ${G.eyeY + 5}`,
    fill: "none",
    stroke: skinShadow(profile.skin),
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
    "stroke-width": EYEBROW_WIDTHS[profile.eyebrows] ?? EYEBROW_WIDTHS.medium,
    "stroke-linecap": "round"
  });
}

const NOSE_PATHS = {
  small: "M120 116 L120 136 Q120 140 124 140",
  medium: "M120 114 Q116 132 119 138 Q122 142 127 140",
  wide: "M118 114 Q111 134 116 141 Q120 144 128 141 Q132 137 129 122"
};

function addNose(athlete, profile) {
  svgEl("path", athlete, {
    d: NOSE_PATHS[profile.nose] ?? NOSE_PATHS.medium,
    fill: "none",
    stroke: skinDeepShadow(profile.skin),
    "stroke-opacity": 0.75,
    "stroke-width": 2.6,
    "stroke-linecap": "round"
  });
}

function addMouth(athlete, profile) {
  const half = MOUTH_HALF_WIDTHS[profile.mouth] ?? MOUTH_HALF_WIDTHS["slight-smile"];
  const lip = lipColor(profile.skin);
  const y = G.mouthY;
  if (profile.mouth === "wide-smile") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 2} Q 120 ${y + 11} ${120 + half} ${y - 2} Q 120 ${y + 4} ${120 - half} ${y - 2} Z`,
      fill: lip
    });
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 2} Q 120 ${y + 8} ${120 + half} ${y - 2}`,
      fill: "none",
      stroke: skinDeepShadow(profile.skin),
      "stroke-width": 2.5,
      "stroke-linecap": "round"
    });
  } else if (profile.mouth === "slight-smile") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 1} Q 120 ${y + 7} ${120 + half} ${y - 1} Q 120 ${y + 3} ${120 - half} ${y - 1} Z`,
      fill: lip
    });
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y - 1} Q 120 ${y + 5} ${120 + half} ${y - 1}`,
      fill: "none",
      stroke: skinDeepShadow(profile.skin),
      "stroke-width": 2.5,
      "stroke-linecap": "round"
    });
  } else if (profile.mouth === "serious") {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y + 1} Q 120 ${y - 3} ${120 + half} ${y + 1}`,
      fill: "none",
      stroke: lip,
      "stroke-width": 3.5,
      "stroke-linecap": "round"
    });
  } else {
    svgEl("path", athlete, {
      d: `M ${120 - half} ${y} L ${120 + half} ${y}`,
      fill: "none",
      stroke: lip,
      "stroke-width": 3.5,
      "stroke-linecap": "round"
    });
  }
}

// اللحية — تُرسم قبل الفم دائمًا (إصلاح v2 الإلزامي): الفم يظهر فوقها.
// مشتركة بين الستايلين (نفس الهندسة).
export function addFacialHair(athlete, profile) {
  if (profile.facialHair === "none") return;
  const hair = profile.hair;
  if (profile.facialHair === "stubble") {
    svgEl("path", athlete, {
      d: "M84 138 Q88 162 104 174 Q120 182 136 174 Q152 162 156 138 L150 158 Q138 174 120 176 Q102 174 90 158 Z",
      fill: hair,
      opacity: 0.28
    });
    return;
  }
  const full = profile.facialHair === "full-beard";
  svgEl("path", athlete, {
    d: full
      ? "M80 126 Q82 160 96 176 Q120 192 144 176 Q158 160 160 126 L154 158 Q142 180 120 182 Q98 180 86 158 Z"
      : "M82 132 Q86 158 100 172 Q120 182 140 172 Q154 158 158 132 L152 156 Q140 174 120 176 Q100 174 88 156 Z",
    fill: hair,
    opacity: 0.95
  });
  // شارب فوق الشفة — جزء من اللحية، قبل الفم.
  svgEl("path", athlete, {
    d: "M104 152 Q112 147 120 151 Q128 147 136 152 Q128 155 120 152 Q112 155 104 152 Z",
    fill: hair,
    opacity: 0.95
  });
}

function hairCapPath(style, recession) {
  // خط الشعر عند الصدغين يرتفع مع التراجع (26+)؛ المنتصف ثابت y≈62.
  const templeY = 66 - recession * 10;
  const templeX = 90 + recession * 3;
  const templeXR = 150 - recession * 3;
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
      "stroke-opacity": 0.22,
      "stroke-width": 3,
      "stroke-linecap": "round"
    });
    return;
  }

  // خصل متفرقة على محيط الغطاء — شعر خصل لا كتل فقاعية.
  if (style === "curly") {
    for (const [cx, cy, r] of [
      [92, 58, 7], [106, 47, 8], [120, 43, 8], [134, 47, 8], [148, 57, 7], [84, 76, 6], [156, 76, 6]
    ]) {
      svgEl("circle", athlete, { cx, cy, r, fill: profile.hair });
    }
  }

  svgEl("path", athlete, {
    d: hairCapPath(style, recession),
    fill: profile.hair,
    stroke: skinOutline(profile.hair),
    "stroke-width": 1.5,
    "stroke-linejoin": "round"
  });

  // خصلات خفيفة بلون أفتح من الشعر نفسه.
  const strands = {
    short: ["M92 66 Q104 52 118 60", "M122 58 Q136 50 148 62"],
    wavy: ["M90 64 Q102 50 114 62 T138 60", "M96 76 Q112 64 130 74"],
    curly: ["M100 54 Q112 46 126 52", "M92 68 Q104 60 116 66"],
    fade: ["M96 62 Q112 52 130 60"],
    buzz: ["M94 68 Q120 54 146 68"],
    long: ["M92 66 Q104 52 118 60", "M124 58 Q138 50 148 62"],
    "flat-top": ["M98 52 L142 52"]
  }[style] ?? [];
  for (const d of strands) {
    svgEl("path", athlete, {
      d,
      fill: "none",
      stroke: hairLight(profile.hair),
      "stroke-opacity": 0.5,
      "stroke-width": 2,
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
  }
  if (style === "fade") {
    // تدرّج جانبي: طبقة شفافة أقصر على الجانبين.
    svgEl("path", athlete, {
      d: "M82 88 Q92 70 108 68 L132 68 Q148 72 158 88 L154 104 L146 92 Q132 80 120 80 Q104 80 92 92 L86 104 Z",
      fill: profile.hair,
      opacity: 0.55
    });
  }
}

// القميص — مشترك بين الستايلين (نفس الهندسة، يبدأ y≈195).
export function addShirt(athlete, profile, uid) {
  const scale = shoulderScale(profile.role);
  const kit = svgEl("g", athlete, {
    class: "portrait-kit",
    transform: scale === 1 ? undefined : `translate(120 0) scale(${scale} 1) translate(-120 0)`
  });
  const shirtPath = "M84 196 Q96 190 106 192 L120 200 L134 192 Q144 190 156 196 C180 200 198 210 208 228 L230 300 H10 L32 228 C42 210 60 200 84 196 Z";
  const clipId = `portrait-shirt-${uid}`;
  const defs = athlete.ownerSVGElement.querySelector("defs") ?? svgEl("defs", athlete.ownerSVGElement);
  const clip = svgEl("clipPath", defs, { id: clipId });
  svgEl("path", clip, { d: shirtPath });
  svgEl("path", kit, { d: shirtPath, fill: profile.kit });
  const details = svgEl("g", kit, { "clip-path": `url(#${clipId})` });
  if (profile.kitPattern === "stripes") {
    [-38, 0, 38].forEach((offset) => {
      svgEl("path", details, {
        d: `M${120 + offset} 190 L${151 + offset} 190 L${192 + offset} 306 L${161 + offset} 306 Z`,
        fill: profile.kitLight,
        opacity: 0.86
      });
    });
  } else if (profile.kitPattern === "sash") {
    // تلميع v2: الوشاح كان قطريًا حادًا (~45°) فيعبر منطقة الرقم
    // (x ‏105-135، y ‏253-272) فيتداخل معه؛ صار مائلًا بلطف (~26°)
    // فيمر فوق الرقم بفارق ~20px ولا يلمسه أبدًا.
    svgEl("path", details, {
      d: "M52 192 L84 185 L198 240 L166 247 Z",
      fill: profile.kitLight,
      opacity: 0.9
    });
  } else if (profile.kitPattern === "chevron") {
    svgEl("path", details, {
      d: "M78 196 L120 224 L162 196 L177 211 L120 254 L63 211 Z",
      fill: profile.kitLight,
      opacity: 0.86
    });
  } else {
    svgEl("path", details, {
      d: "M48 228 Q120 246 192 228",
      fill: "none",
      stroke: profile.kitLight,
      "stroke-width": 3,
      opacity: 0.48
    });
  }
  // الياقة عند خط الرقبة (y≈194).
  if (profile.collar === "polo") {
    svgEl("path", kit, {
      d: "M100 192 L140 192 L140 205 L100 205 Z",
      fill: profile.kitLight,
      opacity: 0.9
    });
    svgEl("circle", kit, { cx: 120, cy: 199, r: 1.8, fill: "#ffffff", opacity: 0.9 });
  } else if (profile.collar === "round") {
    svgEl("path", kit, {
      d: "M102 194 Q120 212 138 194",
      fill: "none",
      stroke: profile.kitLight,
      "stroke-width": 5,
      "stroke-linecap": "round"
    });
  } else {
    svgEl("path", kit, {
      d: "M103 195 L120 210 L137 195",
      fill: "none",
      stroke: profile.kitLight,
      "stroke-width": 5,
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    });
  }
  svgEl("path", kit, {
    d: "M55 212 Q67 200 84 199 M185 199 Q202 200 213 212",
    fill: "none",
    stroke: profile.kitLight,
    "stroke-opacity": 0.3,
    "stroke-width": 2,
    "stroke-linecap": "round"
  });
  svgEl("path", kit, {
    d: "M89 200 L100 300 M151 200 L140 300",
    fill: "none",
    stroke: profile.kitLight,
    "stroke-width": 2,
    opacity: 0.34
  });

  // شارة صغيرة + رقم القميص (font-size≈26 — لا يهيمن كما في v1).
  const badge = svgEl("g", athlete, { class: "portrait-shirt-badge" });
  svgEl("path", badge, {
    d: "M151 214 L169 214 L167 232 L160 238 L153 232 Z",
    fill: profile.kitLight,
    stroke: "#ffffff",
    "stroke-opacity": 0.56,
    "stroke-width": 1.2
  });
  svgEl("path", badge, {
    d: "M157 219 L163 219 L162 227 L160 229 L158 227 Z",
    fill: profile.kit
  });
  svgEl("circle", badge, { cx: 160, cy: 223, r: 2, fill: "#ffffff", opacity: 0.9 });
  // تلميع v2: الرقم بإطار داكن (paint-order: stroke) فيبقى مقروءًا فوق
  // أي نمط (خطوط/وشاح/شيفرون) بدل أن يضيع الأبيض على الفاتح.
  svgEl("text", athlete, {
    x: 120, y: 272,
    "text-anchor": "middle",
    fill: "#ffffff",
    "fill-opacity": 0.9,
    stroke: shadeColor(profile.kit, -0.5),
    "stroke-width": 4,
    "paint-order": "stroke",
    "font-size": G.shirtNumberFontSize,
    "font-family": "Arial, sans-serif",
    "font-weight": 900
  }).textContent = String(profile.shirtNumber);
}

export function renderFlatPortrait(svg, profile, uid) {
  const athlete = svgEl("g", svg, { class: "portrait-athlete" });
  const outline = skinOutline(profile.skin);
  const shadow = skinShadow(profile.skin);

  addShirt(athlete, profile, uid);

  // الرقبة (عرض 40-44) + ظل تحت الفك.
  svgEl("path", athlete, {
    d: "M99 168 L141 168 L143 196 L97 196 Z",
    fill: profile.skin
  });
  svgEl("path", athlete, {
    d: "M98 180 Q120 192 142 180 L142 196 L98 196 Z",
    fill: shadow,
    opacity: 0.25
  });

  // الوجه — حدود موحدة بلون أغمق من البشرة.
  svgEl("path", athlete, {
    d: FACE_PATHS[profile.faceShape],
    fill: profile.skin,
    stroke: outline,
    "stroke-width": OUTLINE_WIDTH,
    "stroke-linejoin": "round"
  });
  // ظل خد خفيف (درجة واحدة مشتقة من البشرة).
  svgEl("path", athlete, {
    d: "M86 128 Q90 156 106 172",
    fill: "none",
    stroke: shadow,
    "stroke-opacity": 0.2,
    "stroke-width": 5,
    "stroke-linecap": "round"
  });
  svgEl("path", athlete, {
    d: "M154 128 Q150 156 134 172",
    fill: "none",
    stroke: shadow,
    "stroke-opacity": 0.2,
    "stroke-width": 5,
    "stroke-linecap": "round"
  });

  // الأذنان ملتصقتان بحد الوجه، أعلاهما مستوى الحاجب — تُرسمان بعد
  // الوجه حتى لا يغطيهما.
  const halfWidth = FACE_HALF_WIDTH_AT_EYE[profile.faceShape] ?? 41;
  for (const cx of [120 - halfWidth, 120 + halfWidth]) {
    svgEl("ellipse", athlete, {
      cx, cy: 116, rx: 7.5, ry: 15,
      fill: profile.skin,
      stroke: outline,
      "stroke-width": 2
    });
    svgEl("path", athlete, {
      d: `M ${cx - 2} 110 Q ${cx + 3} 116 ${cx - 2} 124`,
      fill: "none",
      stroke: shadow,
      "stroke-width": 1.8,
      "stroke-linecap": "round"
    });
  }

  // اللحية قبل الفم — وقبل العينين والأنف أيضًا (طبقة سفلية على الوجه).
  addFacialHair(athlete, profile);
  addEye(athlete, G.eyeLeftX, profile);
  addEye(athlete, G.eyeRightX, profile);
  addEyebrow(athlete, G.eyeLeftX, profile);
  addEyebrow(athlete, G.eyeRightX, profile);
  addNose(athlete, profile);
  addMouth(athlete, profile);
  addHair(athlete, profile);

  // إكسسوار نادر فقط: عصابة رأس أو حلق صغير. ممنوع نظارة شمس أو وشم وجه.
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
