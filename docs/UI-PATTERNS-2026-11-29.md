# أنماط واجهات الألعاب المشابهة — التطبيق في «وَكِيل» (29 نوفمبر 2026)

تطبيق الأنماط الـ 12 من الدراسة في
`research/UI-STUDY-2026-11-29.md` (خارج الريبو)، على فرع
`rebuild/ui-patterns-2026-11-29`. المحركات والحفظ v9 لم تُمسّ؛
حقل حفظ جديد واحد فقط: `ui.visitedViews` (تتبّع أول زيارة لكل صفحة).

## الأنماط المطبقة

| # | النمط | أين في الكود |
|---|---|---|
| 1 | شريط سفلي مثبّت + زر «قدّم أسبوع» ثابت | الشريط: PR #82 (`position: fixed` ≤760px). الزر: زر عائم `.advance-week-fab` في `src/ui/layout/app-shell.js` (يظهر ≤760px فقط، فوق الشريط)، مربوط بـ `advanceWeek` في `src/app.js`. يفتح ملخص الأسبوع. |
| 2 | «عملائي أولًا» + شارة «عميلك» | PR #82: `src/ui/client-lists.js` (تبويبات العلاقة)، وشارة `player-client-badge` في `src/app.js`. |
| 3 | بيانات القرار على بطاقة اللاعب | `getPlayerCardDecision` في `src/ui/wakil-screens.js` (ثقة/ولاء/خطر رحيل/انتهاء العقد/نوع العقد والعمولة — للعملاء فقط، مشتقة، بلا حقول حفظ جديدة). الشريط في `playerCard` (`src/app.js`) وبطاقة السوق (`renderWakilMarket`). الحالة بنص + رمز، مش باللون وحده (اختبار `wakil-a11y.spec.js:197`). |
| 4 | داشبورد «النهاردة» | `renderWakilToday`: ماتشات عملاء قادمة عبر `getClientFixtures` (من `getUpcomingFootballFixtures`)، وقسم «عقود بتخلص قريب» من `getCalendarData(...).contractsExpiring`. عدد البريد غير المقروء كان موجودًا أصلًا. |
| 5 | نسبة نجاح حية واحدة في التفاوض | `getNegotiationSuccess` في `src/ui/wakil-screens.js` (من حدود القبول الحتمية في `src/engines/transfers.js`)، معروضة في `openWakilNegotiation` وتتحدث مع كل تعديل. |
| 6 | إرشاد أول مرة + مساعدة سياقية | `src/ui/contextual-help.js` (نقي: `getVisitedViews`/`isFirstVisit`/`markViewVisited` + بطاقة `buildContextHintCard`)؛ خطاف مركزي في `navigate()` (`src/app.js`)؛ تلميحات في اللاعبين والكشاف والمباريات والوكالة والسوق والتقويم والتفاوض. مودال الترحيب وبطاقة الـ 3 خطوات كانا موجودين. |
| 7 | ملخص أسبوعي | `buildWeeklyDigest` + `renderWeeklyDigestContent` في `src/ui/wakil-screens.js`؛ `advanceWeek` في `src/app.js` يعرضه في مودال بدل التوست. |
| 8 | بطاقة هوية الوكيل | `buildAgentIdentityCard` في `src/ui/wakil-screens.js` أعلى `renderAgency`: المستوى والتقدم للسقف التالي + السمعة + 3 مهارات مشتقة من أثر الموظفين (تفاوض/كشافة/قانون). الإرهاق غير موجود في اللعبة فلا يُعرض. |
| 9 | «لمحة» (Peek) بدل Modal فوق Modal | `buildPlayerPeekData` في `src/app.js`: توسّع inline على البطاقة (Star Plan + مشاركات الموسم + فعلان سياقيان)، بلا مودال فوق مودال. |
| 10 | التحقق قبل الفعل | في التفاوض: زر «عارض بشروطي» معطّل مع سبب ظاهر بدل فشل بعد الضغط، + سطر معاينة قبل التأكيد («لو بعت بالشروط دي، النادي هيرد بمضاد بحد أدنى X»). |
| 11 | شارة «جديد» + فلتر «وصل حديثًا» | `getFreshScoutPlayerIds` + `isDateWithinWindow` في `src/ui/client-lists.js` (تقرير كشاف/ملاحظة رصد خلال 7 أيام داخل اللعبة)؛ شارة «جديد» بجانب الاسم في بطاقات اللاعبين والكشاف والسوق وعلى صفوف تقارير الكشاف الحديثة؛ تبويب خامس «وصل حديثًا» في القوائم الثلاث. في السوق: الأحرار بـ `sinceDate` حديث يُحسبون جددًا أيضًا. |
| 12 | يوم التطور (Development Day) | `getSeasonReview` يرجع `clients` (صف لوحة المسيرة + ألقاب الموسم الماضي + `isBest`)؛ التقويم يعرض بطاقة لكل عميل (Star Plan + ثقة + خطر مغادرة + ألقاب + «⭐ أفضل عميل») بدل السطرين المجمّعين. |

## ما لم ننسخه عن قصد (من الدراسة §5)

السحب والإفلات للتشكيلة، sidebar جانبي، محرك مباريات 3D، صور
مرخّصة، اقتصاد توكنز (freemium)، قوائم ضغط مطوّل كفعل أساسي،
Modal فوق Modal.

## ملاحظات

- تناقض معروف لم يُمسّ: `createInitialSave` يضع
  `agency.reputation: 1` بينما شاشة الوكالة تقرأ سمعة التمثيل
  (ابتداءً من 50) — رقمان مختلفان لنفس المفهوم، يحتاج توحيدًا
  لاحقًا في المحرك.
- الأنماط #1 و #2 كانا قد نُفذا في PR #82؛ هنا أُكمل النصف
  الثاني من #1 (زر الأسبوع الثابت).
- الاختبارات: وحدة في `tests/wakil-screens.test.js` و
  `tests/client-lists.test.js` و `tests/contextual-help.test.js`؛
  واجهة في `tests/e2e/ui-patterns.spec.js`.
