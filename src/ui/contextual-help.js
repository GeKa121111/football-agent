// المساعدة السياقية عند أول زيارة لكل صفحة — النمط #6 في
// research/UI-STUDY-2026-11-29.md (FM Mobile: Assistant Help).
//
// الفكرة: بطاقة تلميح صغيرة قابلة للإغلاق تظهر مرة واحدة عند أول
// زيارة لصفحة (السوق/الكشاف/اللاعبون/الوكالة/التقويم/الماتشات/
// المفاوضات)، وتُسجَّل الزيارة في الحفظ (save.ui.visitedViews) عند
// إغلاقها. لا حقل حفظ جديد للبطاقة نفسها — «زار الصفحة» هو الحالة
// الوحيدة المخزَّنة، وحفظ v9 قديم بلا الحقل يُعامل كأول زيارة.

import { node, actionButton } from "./dom.js";

// تلميح كل صفحة: عنوان + سطر واحد عملي. شاشة «النهاردة» مستثناة
// لأن بطاقة الإرشاد (3 خطوات) وبطاقة «اعمل إيه دلوقتي» تغطيانها.
export const CONTEXTUAL_HINTS = Object.freeze({
  players: Object.freeze({
    title: "قوائمك أولًا",
    body: "هنا بتشوف عملائك ولاعبي الكشاف أولًا — شارة «عميلك» الخضرا بتميّز المتعاقد معاهم، وفلتر «وصل حديثًا» بيوريك أجدد المواهب."
  }),
  scouting: Object.freeze({
    title: "الكشاف بيجيب لك المواهب",
    body: "ابعت بعثة لدولة واختار المركز، واستنى التقرير — اللاعبون الجدد بيظهروا بشارة «جديد» لمدة أسبوع من وصول التقرير."
  }),
  market: Object.freeze({
    title: "السوق: وقّع وانقل",
    body: "المواهب الحرة هنا، وعروض عملائك في تبويب «عروض عملائي» — زر «تفاوض» بيفتح المفاوضات، ونسبة النجاح الحية بتقولك العرض هيتقبل ولا لأ."
  }),
  agency: Object.freeze({
    title: "الوكالة: عقودك وفريقك",
    body: "عقود التمثيل النشطة هنا، وبطاقة هويتك فوق بتلخّص مستواك وسمعتك ومهارات فريقك."
  }),
  calendar: Object.freeze({
    title: "مواعيدك وعقودك",
    body: "عقود التمثيل اللي بتخلص قريب بتظهر هنا، و«سنة في مراجعة» بتلخّص نمو كل عميل بطاقة بطاقة."
  }),
  football: Object.freeze({
    title: "ماتشات عملائك",
    body: "تابع نتائج عملائك وماتشاتهم الجاية — الأداء هنا بيأثر على قيمتهم وثقتهم فيك."
  }),
  negotiation: Object.freeze({
    title: "نسبة النجاح بتتحرك معاك",
    body: "كل تعديل في الراتب أو القيمة بيحدّث «فرصة قبول العرض» فورًا — خلّي القيمة قريبة من القيمة السوقية والراتب قريب من موقف النادي."
  })
});

export function getVisitedViews(save = {}) {
  const visited = save?.ui?.visitedViews;
  return Array.isArray(visited) ? visited.filter((view) => typeof view === "string") : [];
}

export function isFirstVisit(save = {}, view) {
  if (typeof view !== "string" || !CONTEXTUAL_HINTS[view]) return false;
  return !getVisitedViews(save).includes(view);
}

// يسجّل الزيارة في الحفظ (يُنشئ save.ui عند الحاجة). يعيد true إن
// كانت زيارة أولى وسُجّلت، وfalse إن كانت مسجلة أصلًا أو الصفحة بلا
// تلميح. الكتابة على القرص مسؤولية المتصل (حفظ هادئ بلا toast).
export function markViewVisited(save = {}, view) {
  if (!isFirstVisit(save, view)) return false;
  if (!save.ui || typeof save.ui !== "object" || Array.isArray(save.ui)) save.ui = {};
  save.ui.visitedViews = [...getVisitedViews(save), view];
  return true;
}

// بطاقة التلميح: عنوان + سطر + زر «فهمت». عند الإغلاق تُزال البطاقة
// من الصفحة ويُستدعى onDismiss (الذي يسجّل الزيارة في الحفظ).
export function buildContextHintCard(view, onDismiss) {
  const hint = CONTEXTUAL_HINTS[view];
  if (!hint) return null;
  const card = node("section", "context-hint");
  card.dataset.view = view;
  card.setAttribute("role", "note");
  card.setAttribute("aria-label", "تلميح: " + hint.title);
  const copy = node("div", "context-hint-copy");
  copy.append(node("strong", "", "💡 " + hint.title), node("p", "", hint.body));
  const dismiss = actionButton("فهمت", "button-outline context-hint-dismiss", () => {
    card.remove();
    if (typeof onDismiss === "function") onDismiss(view);
  });
  dismiss.setAttribute("aria-label", "إغلاق تلميح: " + hint.title);
  card.append(copy, dismiss);
  return card;
}
