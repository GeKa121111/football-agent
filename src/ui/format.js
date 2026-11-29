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

// تنسيق الأرقام بالأرقام العربية المشرقية — منقولة حرفيًا من src/app.js
// (كانت دالة محلية) لأن بطاقة «دليلك السريع» المشتركة تحتاجها خارج app.js.
export function formatHomeNumber(value) {
  return new Intl.NumberFormat("ar-EG").format(Number(value) || 0);
}
