import { exportSaveText } from "../core/backup.js";
import { attachDialogBehavior } from "./dialog.js";
import { formatMoney, formatHomeNumber } from "./format.js";

// مودال «ابدأ وكالة جديدة» — تأكيد صريح بخطوتين: زر يفتح المودال،
// وزر تأكيد منفصل داخله لا يعمل إلا بعد تفعيل خانة إقرار واضحة، حتى
// لا يُمسح الحفظ بضغطة خاطئة. زر التصدير يستخدم آلية التصدير
// الموجودة في src/core/backup.js — لا نظام نسخ جديد هنا.
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

export function openNewAgencyDialog({ doc = document, save = {}, onConfirm } = {}) {
  const agency = save.agency ?? {};
  const career = save.career ?? {};
  const clients = Array.isArray(agency.clients) ? agency.clients.length : 0;

  const overlay = el("div", "new-agency-overlay");
  const box = el("div", "new-agency-box");
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "ابدأ وكالة جديدة");
  box.setAttribute("tabindex", "-1");

  let restoreFocus = () => {};
  const closeDialog = () => {
    if (!overlay.isConnected) return;
    overlay.remove();
    restoreFocus();
  };

  const msg = el("p", "new-agency-msg");
  msg.setAttribute("aria-live", "polite");

  const summary = el("ul", "new-agency-summary");
  [
    ["الموسم", formatHomeNumber(career.season ?? 1)],
    ["اليوم", formatHomeNumber(career.day ?? 1)],
    ["العملاء", formatHomeNumber(clients)],
    ["الرصيد", formatMoney(agency.balance ?? 0)]
  ].forEach(([label, value]) => {
    const item = el("li", "");
    item.append(el("span", "", label + ": "), el("strong", "", value));
    summary.append(item);
  });

  const exportButton = el("button", "backup-btn new-agency-export", "تنزيل نسخة احتياطية أولًا");
  exportButton.type = "button";
  exportButton.addEventListener("click", () => {
    try {
      const blob = new Blob([exportSaveText()], { type: "application/json" });
      const a = el("a");
      a.href = URL.createObjectURL(blob);
      a.download = "football-agent-save.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      msg.textContent = "تم تنزيل النسخة الاحتياطية — احتفظ بالملف في مكان آمن.";
    } catch (e) {
      msg.textContent = e.message || "تعذر تصدير الحفظ.";
    }
  });

  const ackId = "new-agency-ack";
  const ackRow = el("label", "new-agency-ack-row");
  ackRow.setAttribute("for", ackId);
  const ack = el("input", "new-agency-ack");
  ack.type = "checkbox";
  ack.id = ackId;
  ackRow.append(ack, el("span", "", "أفهم أن الحفظ الحالي سيُمسح نهائيًا، وأن استرجاعه ممكن فقط من نسخة احتياطية صدّرتها بنفسي."));

  const cancel = el("button", "backup-btn new-agency-cancel", "إلغاء");
  cancel.type = "button";
  cancel.addEventListener("click", closeDialog);

  const confirm = el("button", "new-agency-confirm", "امسح الحفظ وابدأ من جديد");
  confirm.type = "button";
  confirm.disabled = true;
  ack.addEventListener("change", () => {
    confirm.disabled = !ack.checked;
  });
  confirm.addEventListener("click", () => {
    if (confirm.disabled) return;
    closeDialog();
    if (typeof onConfirm === "function") onConfirm();
  });

  const actions = el("div", "new-agency-actions");
  actions.append(cancel, confirm);

  box.append(
    el("h2", "", "ابدأ وكالة جديدة؟"),
    el("p", "new-agency-warning", "سيُمسح الحفظ الحالي نهائيًا — العملاء والعقود والرصيد والسمعة وكل تقدم الموسم — وتبدأ وكالة جديدة من الصفر مع الإرشاد الأول."),
    summary,
    el("p", "new-agency-note", "خانات النسخ الاحتياطي المحفوظة داخل اللعبة لا تُمسح؛ ويمكنك استعادة الحفظ منها بعد البدء من جديد."),
    exportButton,
    ackRow,
    msg,
    actions
  );

  overlay.append(box);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeDialog();
  });
  doc.body.append(overlay);
  restoreFocus = attachDialogBehavior(box, { onClose: closeDialog });
  // التركيز الافتراضي على الخيار الآمن (إلغاء)، لا على زر المسح.
  cancel.focus();
}
