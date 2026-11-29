// صفحة معرض بورتريهات «وَكِيل» v2 — للتحقق البصري الإلزامي (DESIGN.md).
// يولّد 48 وجهًا تركيبيًا (4 مناطق × 4 أعمار 17/24/32/38 × 3 مراكز)،
// كل وجه بالستايلين flat وshaded، في صفحة HTML واحدة تُعرض عبر
// خادم Vite للتطوير وتُلتقط منها لقطات Playwright.
// تشغيل: node scripts/generate-portrait-sheet.js [مسار-الإخراج]
// الافتراضي: portrait-sheet.html في جذر المشروع (ملف مولّد، لا يُدمج).
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPortraitAssignment } from "../src/data/player-portrait-catalog.js";

const REGIONS = [
  { region: "mena", countryId: "country-eg", country: "مصر", label: "شمال أفريقيا" },
  { region: "north-europe", countryId: "country-gb", country: "إنجلترا", label: "شمال أوروبا" },
  { region: "med", countryId: "country-es", country: "إسبانيا", label: "المتوسط" },
  { region: "latam", countryId: "country-br", country: "البرازيل", label: "أمريكا اللاتينية" }
];
const AGES = [17, 24, 32, 38];
const ROLES = [
  { role: "حارس", position: "حارس مرمى" },
  { role: "وسط", position: "وسط" },
  { role: "هجوم", position: "مهاجم" }
];
const CLUB_COLORS = ["#2f6db3", "#9b273f", "#1d7a4d", "#7138a8", "#b45309", "#0e7490"];

const players = [];
let index = 0;
for (const region of REGIONS) {
  for (const age of AGES) {
    for (const role of ROLES) {
      index += 1;
      const id = `gallery-${region.region}-${age}-${role.role}`;
      const base = {
        id,
        name: "وجه " + index,
        age,
        countryId: region.countryId,
        country: region.country,
        role: role.role,
        position: role.position,
        rating: 70 + (index % 15),
        potential: 80 + (index % 15),
        shirtNumber: 1 + (index % 98),
        club: "نادي المعرض",
        league: "دوري المعرض"
      };
      const assignment = createPortraitAssignment(base, {
        primaryColor: CLUB_COLORS[index % CLUB_COLORS.length]
      });
      players.push({ ...base, ...assignment, _label: `${region.label} · ${age} سنة · ${role.role}` });
    }
  }
}

const outputPath = resolve(process.argv[2] ?? "portrait-sheet.html");
const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>معرض بورتريهات وَكِيل v2 — 48 وجهًا × ستايلين</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; background: #f4f1ea; color: #1c2433; font-family: system-ui, "Segoe UI", Arial, sans-serif; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  p.lead { margin: 0 0 20px; color: #5b6472; font-size: 13px; }
  h2 { margin: 28px 0 12px; font-size: 18px; border-bottom: 2px solid #1c2433; padding-bottom: 6px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px; }
  figure.face-card { margin: 0; background: #fff; border: 1px solid #ddd6c7; border-radius: 12px; overflow: hidden; }
  figure.face-card .player-portrait { display: block; aspect-ratio: 240 / 300; }
  figure.face-card figcaption { padding: 8px 10px; font-size: 11px; line-height: 1.6; color: #3c4454; border-top: 1px solid #eee9db; }
  figure.face-card figcaption b { display: block; font-size: 12px; color: #1c2433; }
</style>
</head>
<body>
<h1>معرض بورتريهات «وَكِيل» v2</h1>
<p class="lead">48 وجهًا تركيبيًا (4 مناطق × أعمار 17 / 24 / 32 / 38 × مراكز حارس / وسط / هجوم) — كل وجه بالستايلين. بلا أي شبه بلاعب حقيقي.</p>
<h2 id="section-flat-title">الستايل Flat — الافتراضي</h2>
<div class="grid" id="grid-flat"></div>
<h2 id="section-shaded-title">الستايل Shaded — المظلل</h2>
<div class="grid" id="grid-shaded"></div>
<script type="module">
import { createPlayerPortrait } from "/src/ui/player-portrait.js";
const players = ${JSON.stringify(players)};
for (const style of ["flat", "shaded"]) {
  const grid = document.querySelector("#grid-" + style);
  for (const player of players) {
    const card = document.createElement("figure");
    card.className = "face-card";
    card.append(createPlayerPortrait(player, { style }));
    const caption = document.createElement("figcaption");
    const title = document.createElement("b");
    title.textContent = player.name + " — " + player._label;
    caption.append(title);
    caption.append(document.createTextNode(
      player.appearance.haircut + " · " + player.appearance.faceShape + " · " +
      player.appearance.facialHair + " · " + player.appearance.nose + " / " + player.appearance.mouth
    ));
    card.append(caption);
    grid.append(card);
  }
}
</script>
</body>
</html>
`;

writeFileSync(outputPath, html, "utf8");
console.log("portrait sheet: " + players.length + " faces x 2 styles -> " + outputPath);
