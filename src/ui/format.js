// تنسيق العملات — دوال pure مستخرجة حرفيًا من src/app.js.
export function formatMoney(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EGP",
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}

export function formatEuroMoney(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}

// سطر توضيح العملتين الموحّد (دفعة الفجوات 2026-11-29): نص واحد يُعرض
// في كل موضع مالي بدل صياغات متعددة.
export const CURRENCY_NOTE = "رصيد الوكالة والتشغيل بالجنيه المصري. عمولات اللاعبين باليورو وتظهر كمستحقات غير محصلة، ولا تدخل الرصيد أو السيولة حتى تُحصَّل؛ ولا يُحوَّل بين العملتين.";

// تنسيق الأرقام بالأرقام العربية المشرقية — منقولة حرفيًا من src/app.js
// (كانت دالة محلية) لأن بطاقة «دليلك السريع» المشتركة تحتاجها خارج app.js.
export function formatHomeNumber(value) {
  return new Intl.NumberFormat("ar-EG").format(Number(value) || 0);
}
