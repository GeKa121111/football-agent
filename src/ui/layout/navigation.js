// عناوين التنقل — واجهة «وَكِيل» v2: نفس الـ id السبعة، بعناوين فعلية
// (ماذا تفعل، لا اسم القسم) حتى يفهم اللاعب الجديد أين يذهب دون قراءة شرح.
export const NAV_ITEMS = Object.freeze([
  Object.freeze({ id: "dashboard", label: "النهاردة", icon: "⌂", hint: "قرارات اليوم" }),
  Object.freeze({ id: "players", label: "دوّر على لاعب", icon: "◉", hint: "قاعدة المواهب" }),
  Object.freeze({ id: "scouting", label: "ابعت كشاف", icon: "⌕", hint: "اكتشف المواهب" }),
  Object.freeze({ id: "football", label: "ماتشات عملائي", icon: "⚽", hint: "تابع عملاءك" }),
  Object.freeze({ id: "market", label: "انقل عميلك", icon: "⇄", hint: "فرص السوق" }),
  Object.freeze({ id: "agency", label: "وكالتي وعملائي", icon: "▦", hint: "إدارة العملاء" }),
  Object.freeze({ id: "calendar", label: "مواعيدي وعقودي", icon: "◷", hint: "الموسم والعقود" })
]);

export function isPrimaryView(view) {
  return NAV_ITEMS.some((item) => item.id === view);
}
