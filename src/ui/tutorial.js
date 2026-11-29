import { attachDialogBehavior } from "./dialog.js";

// مودال ترحيب من شاشة واحدة — واجهة «وَكِيل» v2 (DESIGN.md):
// لا شرح من خمس خطوات؛ جملة الهدف وزر واحد «ابدأ». الإرشاد الحقيقي داخل
// اللعب عبر بطاقة الإرشاد في «النهاردة» (buildOnboardingCard).
// نفس مفتاح الإنجاز القديم — يظهر مرة واحدة فقط.
const KEY = "football-agent.tutorial.done";

export function mountTutorial(doc = document, storage = globalThis.localStorage) {
  try {
    if (storage.getItem(KEY)) return;
  } catch {
    return;
  }

  let restoreFocus = () => {};
  const overlay = doc.createElement("div");
  overlay.className = "tutorial-overlay";
  const box = doc.createElement("div");
  box.className = "tutorial-box";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "مرحبًا بك في وَكِيل");
  box.setAttribute("tabindex", "-1");

  const h = doc.createElement("h2");
  h.textContent = "أنت وكيل لاعبين";
  const p = doc.createElement("p");
  p.textContent = "هدفك: وقّع أول عميل. ابعت كشاف، استنى التقرير، وقدّم عرض تمثيل — وهنمشي معاك خطوة بخطوة من شاشة «النهاردة». أنت لا تختار التشكيلة — أنت وكيل، دورك التفاوض والتمثيل.";
  const start = doc.createElement("button");
  start.type = "button";
  start.className = "backup-btn tutorial-start";
  start.textContent = "ابدأ";

  const done = () => {
    try { storage.setItem(KEY, "1"); } catch {}
    restoreFocus();
    overlay.remove();
  };

  start.addEventListener("click", done);
  box.append(h, p, start);
  overlay.append(box);
  doc.body.append(overlay);
  restoreFocus = attachDialogBehavior(box, { onClose: done });
  start.focus();
}
