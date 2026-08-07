// ==== طلبات الموزعين - القرشي ====
// شغّل دالة setup() مرة واحدة بس بعد اللصق عشان تجهز الشيت

const SHEET_NAME = 'Orders';

// ===== مراحل الطلب التلاتة (لازم تطابق نفس النصوص في index.html بالظبط) =====
// ⚠️ المراحل بقت اتنين بس: تم استلام الطلب ← تم تنفيذ الطلب.
// STATUS_PENDING سايبينه بنفس الاسم عشان باقي الكود، بس قيمته بقت
// 'تم استلام الطلب' — فأي طلب جديد بيتسجّل بالمرحلة الأولى الجديدة.
const STATUS_RECEIVED = 'تم استلام الطلب';
const STATUS_PENDING = STATUS_RECEIVED;
const STATUS_DONE = 'تم تنفيذ الطلب';
const STATUS_EDITED = 'مُعدّل';   // الطلب القديم بعد ما يتعمله تعديل

// ===== VAPID للـ Web Push =====
const VAPID_PRIVATE_KEY = 'ajbkiryBOJKVzEVv9e9gDtBmNK28cQxgx6dOhGwe6Mo';
const VAPID_PUBLIC_KEY  = 'BE8Immwt7xgsP6f4Ka1KUPA5u7qCXgqohZQqksL0B2UfGWb8t_p9XyVc6AMG84zgVt9GP1l3CLCMKX5OARxeYQ0';
const VAPID_SUBJECT     = 'mailto:admin@elkorashy.com';
const CATALOG_SHEET_NAME = 'الأصناف';
const DISCOUNT_SHEET_NAME = 'الخصومات';
const USERS_SHEET_NAME = 'المستخدمين';
const WA_QUEUE_SHEET_NAME = 'طابور إشعارات واتساب';
// عدّاد رقم الطلب لكل مخزن — الأرقام بتبدأ من 1 وبترجع تاني من 1 لكل مخزن
// جديد (مش رقم عام مشترك بين كل المخازن).
const ORDER_COUNTER_SHEET_NAME = 'عداد الطلبات';
// سطر الاعتماد في رسائل الواتساب — خليه '' لو عايز تشيله
const CREDIT_LINE = '🤲 ادعُ لصاحب هذا العمل بظهر الغيب';

// بيانات إشعار واتساب (CallMeBot)
const ADMIN_WHATSAPP = '+201067765483';
const CALLMEBOT_APIKEY = '3318176';

// ⚠️⚠️ تحذير: النسخة القديمة من الدالة دي كانت فيها sheet.clear() —
// يعني أي Run عليها (حتى بالغلط، وهي أول دالة في القائمة!) كان بيمسح
// كل الطلبات من شيت Orders. ده حصل فعلاً واتفقدت طلبات.
// دلوقتي الدالة بقت "آمنة": بتعمل الشيتات لو مش موجودة، وبتضيف العناوين
// لو الشيت فاضي — بس عمرها ما بتمسح أي بيانات موجودة.
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SHEET_NAME);
  // العناوين بتتكتب بس لو الشيت فاضي خالص — مفيش مسح لأي حاجة
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(['رقم الطلب', 'التاريخ', 'الموزع', 'المنطقة', 'الهاتف', 'ملاحظات', 'ملخص الأصناف', 'الحالة', 'الأصناف (JSON)', 'المخزن', 'رقم الطلب بالمخزن']);
    sheet.setFrozenRows(1);
  } else if (!sheet.getRange(1, 11).getValue()) {
    // شيت قديم من قبل ميزة ترقيم الطلبات بالمخزن — نضيف عنوان العمود الجديد بس
    sheet.getRange(1, 11).setValue('رقم الطلب بالمخزن');
  }

  let usersSheet = ss.getSheetByName(USERS_SHEET_NAME);
  if (!usersSheet) {
    usersSheet = ss.insertSheet(USERS_SHEET_NAME);
    usersSheet.appendRow(['اسم المستخدم', 'كلمة المرور', 'اسم الموزع', 'المنطقة', 'الهاتف', 'الحالة', 'تاريخ التسجيل', 'النوع']);
    usersSheet.setFrozenRows(1);
  }
}

function doPost(e) {
  try {
    return doPostInner_(e);
  } catch (err) {
    // أي خطأ هنا كان بيرجع صفحة HTML مبهمة، والتطبيق يعتبرها "فشل الحفظ" من غير
    // ما نعرف السبب. دلوقتي بنسجّله في شيت "أخطاء" ونرجّعه كنص واضح.
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let s = ss.getSheetByName('أخطاء');
      if (!s) { s = ss.insertSheet('أخطاء'); s.appendRow(['التاريخ', 'الخطأ', 'البيانات']); s.setFrozenRows(1); }
      s.appendRow([new Date(), String(err && err.stack ? err.stack : err), (e && e.postData ? String(e.postData.contents).slice(0, 400) : '')]);
    } catch (e2) {}
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doPostInner_(e) {
  const data = JSON.parse(e.postData.contents);

  if (data.action === 'register') {
    return handleRegister(data);
  }

  if (data.action === 'savePushSub') {
    const ok = savePushSub_(String(data.username||''), data.sub||null);
    return ContentService.createTextOutput(JSON.stringify({ ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (data.action === 'requestPasswordReset') {
    return handleRequestPasswordReset(data);
  }

  // ===== تعديل/إضافة صنف من تبويب "إدارة" — بتوكن الإدارة، مش توكن الأدمن =====
  if (data.action === 'manageUpdateCatalogItem') {
    if (!isValidManageToken_(data.token)) return denyManage_();
    const ok = updateCatalogItem_(data.item || {});
    return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === 'manageAddCatalogItem') {
    if (!isValidManageToken_(data.token)) return denyManage_();
    const ok = addCatalogItem_(data.item || {});
    return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // رفع ملف إكسيل جماعي — من متابعة المخزن (توكن الأدمن) أو تبويب الإدارة
  // (توكنه هو). الاتنين بينادوا على نفس المنطق (bulkUpdateCatalog_).
  if (data.action === 'uploadCatalog') {
    if (!isValidAdminToken_(data.token)) return denyAdmin_();
    const result = bulkUpdateCatalog_(data.rows || [], data.mode || 'full');
    return ContentService.createTextOutput(JSON.stringify(Object.assign({ ok: true }, result)))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (data.action === 'manageUploadCatalog') {
    if (!isValidManageToken_(data.token)) return denyManage_();
    const result = bulkUpdateCatalog_(data.rows || [], data.mode || 'full');
    return ContentService.createTextOutput(JSON.stringify(Object.assign({ ok: true }, result)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  const itemsSummary = data.items.map(it => it.product + (it.color ? ' - ' + it.color : '') + ' × ' + it.qty + ' ' + (it.unitType || '')).join(' | ');

  if (data.action === 'update') {
    // ✏️ التعديل الجديد: مابنحدّثش الصف القديم — بنعلّمه "مُعدّل" (يفضل ظاهر
    // للأدمن كنسخة قديمة)، وبنضيف الطلب الجديد كصف جديد برقم وتاريخ جديد.
    const rows = sheet.getDataRange().getValues();
    const oldId = data.oldId != null ? String(data.oldId) : '';
    if (oldId) {
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]) === oldId) {
          sheet.getRange(i + 1, 8).setValue(STATUS_EDITED);   // عمود الحالة
          break;
        }
      }
    }
    // منع التكرار: لو الطلب الجديد (data.id) اتسجّل قبل كده، نرجّع رقمه
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(data.id)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, orderNo: rows[i][10] || '', duplicate: true }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
    const orderNo = getNextOrderNumber_(data.warehouse);
    const newRow = sheet.getLastRow() + 1;
    sheet.getRange(newRow, 5).setNumberFormat('@');
    sheet.appendRow([data.id, new Date(data.ts), data.distName, data.distRegion || '', String(data.distPhone || ''), data.note || '', itemsSummary, STATUS_PENDING, JSON.stringify(data.items), data.warehouse || '', orderNo]);
    notifyWhatsApp(data, itemsSummary, true, orderNo);
    syncReservedColumns_();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, orderNo: orderNo }))
      .setMimeType(ContentService.MimeType.JSON);
  } else {
    // 🔒 idempotent: لو نفس رقم الطلب (data.id) اتسجّل قبل كده — سواء المستخدم
    // ضغط إرسال مرتين، أو النت أعاد المحاولة — مانضيفش صف تاني، بنرجّع رقم الطلب
    // الموجود زي ما هو. ده بيمنع ظهور الطلب مرتين في متابعة المخزن.
    const existRows = sheet.getDataRange().getValues();
    for (let i = 1; i < existRows.length; i++) {
      if (String(existRows[i][0]) === String(data.id)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, orderNo: existRows[i][10] || '', duplicate: true }))
          .setMimeType(ContentService.MimeType.JSON);
      }
    }
    const orderNo = getNextOrderNumber_(data.warehouse);
    const newRow = sheet.getLastRow() + 1;
    sheet.getRange(newRow, 5).setNumberFormat('@');
    sheet.appendRow([
      data.id, new Date(data.ts), data.distName, data.distRegion || '', String(data.distPhone || ''),
      data.note || '', itemsSummary, data.status || STATUS_PENDING, JSON.stringify(data.items),
      data.warehouse || '', orderNo
    ]);
    notifyWhatsApp(data, itemsSummary, false, orderNo);
    // ✅ Push Notification للموزع فور استلام الطلب
    if (data.username) {
      sendWebPush_(
        data.username,
        '✅ تم استلام طلبك — ' + String(data.distName||''),
        'رقم الطلب: #' + orderNo + '\nجاري المراجعة والتأكيد بالمتاح.',
        'order-received'
      );
    }
    syncReservedColumns_();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, orderNo: orderNo }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

// ===== طلبات تغيير الباسورد =====
// الموزع بيكتب الباسورد الجديد اللي عايزه بنفسه، بس الباسورد ده مابيتفعّلش
// على طول — بيتسجّل "قيد المراجعة"، وبيوصل إشعار واتساب للأدمن، ولازم
// الأدمن يوافق من داخل التطبيق (تبويب "متابعة المخزن") قبل ما يشتغل.
const PW_REQUESTS_SHEET_NAME = 'طلبات الباسورد';

function getPwRequestsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(PW_REQUESTS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PW_REQUESTS_SHEET_NAME);
    sheet.appendRow(['رقم الطلب', 'التاريخ', 'اسم المستخدم', 'الباسورد الجديد', 'الحالة']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function handleRequestPasswordReset(data) {
  const username = String(data.username || '').trim();
  const newPassword = String(data.newPassword || '');
  if (!username || !newPassword) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'بيانات ناقصة' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // نتأكد إن المستخدم موجود فعلاً قبل ما نسجّل طلب
  const users = getUsersSheet_().getDataRange().getValues();
  let found = false;
  for (let i = 1; i < users.length; i++) {
    if (String(users[i][0]).trim().toLowerCase() === username.toLowerCase()) { found = true; break; }
  }
  if (!found) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'اسم المستخدم مش موجود' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const id = Utilities.getUuid();
  const sheet = getPwRequestsSheet_();
  sheet.appendRow([id, new Date(), username, newPassword, 'قيد المراجعة']);

  let msg = '🔑 طلب تغيير باسورد\n';
  msg += '👤 اسم المستخدم: ' + username + '\n';
  msg += 'افتح تطبيق الإدارة → متابعة المخزن → طلبات الباسورد عشان توافق أو ترفض.';
  queueWhatsApp_(msg);

  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

// بيرجّع الطلبات "قيد المراجعة" بس — للأدمن.
// ⚠️ شيت طلبات إعادة التعيين نفسه مالوش عمود "اسم الموزع" (بس اسم المستخدم
// وكلمة السر الجديدة)، فكنا بنعرض للأدمن اسم المستخدم بس — وده مش واضح
// كفاية (اسم المستخدم ممكن يكون مختلف تمامًا عن اسم الموزّع الحقيقي).
// دلوقتي بندوّر على اسم الموزّع المرتبط باسم المستخدم ده من شيت المستخدمين
// ونرجّعه مع الطلب، عشان الأدمن يعرف يوافق على طلب مين بالظبط.
function listPwRequests_() {
  const rows = getPwRequestsSheet_().getDataRange().getValues();
  rows.shift();
  const usersRows = getUsersSheet_().getDataRange().getValues();
  const distNameByUsername_ = {};
  usersRows.forEach(r => {
    const u = String(r[0] || '').trim().toLowerCase();
    if (u) distNameByUsername_[u] = String(r[2] || '');
  });
  const out = [];
  rows.forEach(r => {
    if (String(r[4] || '').trim() !== 'قيد المراجعة') return;
    const username = String(r[2] || '');
    out.push({
      id: String(r[0]),
      date: r[1] ? new Date(r[1]).toLocaleString('ar-EG') : '',
      username: username,
      distName: distNameByUsername_[username.trim().toLowerCase()] || ''
    });
  });
  return out.reverse();
}

// موافقة: بيكتب الباسورد الجديد في شيت المستخدمين ويقفل الطلب.
// رفض: بيقفل الطلب من غير ما يغيّر حاجة.
function decidePwRequest_(id, approve) {
  const sheet = getPwRequestsSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(id)) {
      const username = String(rows[i][2] || '');
      const newPassword = String(rows[i][3] || '');
      if (approve) {
        const users = getUsersSheet_();
        const urows = users.getDataRange().getValues();
        for (let j = 1; j < urows.length; j++) {
          if (String(urows[j][0]).trim().toLowerCase() === username.trim().toLowerCase()) {
            users.getRange(j + 1, 2).setValue(newPassword);
            break;
          }
        }
      }
      sheet.getRange(i + 1, 5).setValue(approve ? 'تمت الموافقة' : 'مرفوض');
      return true;
    }
  }
  return false;
}

function getUsersSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(USERS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(USERS_SHEET_NAME);
    sheet.appendRow(['اسم المستخدم', 'كلمة المرور', 'اسم الموزع', 'المنطقة', 'الهاتف', 'الحالة', 'تاريخ التسجيل', 'النوع']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// رقم الطلب لكل مخزن بيبدأ من 1 ويزيد لوحده — كل مخزن ليه عدّاد مستقل
// (طنطا 1،2،3... والاسكندرية 1،2،3... لوحدها، وهكذا). بنستخدم Lock عشان
// لو طلبين اتبعتوا في نفس اللحظة من نفس المخزن، ما ياخدوش نفس الرقم.
function getNextOrderNumber_(warehouse) {
  const wh = String(warehouse || 'عام').trim() || 'عام';
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(ORDER_COUNTER_SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(ORDER_COUNTER_SHEET_NAME);
      sheet.appendRow(['المخزن', 'آخر رقم']);
      sheet.setFrozenRows(1);
    }
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === wh) {
        const next = (Number(rows[i][1]) || 0) + 1;
        sheet.getRange(i + 1, 2).setValue(next);
        return next;
      }
    }
    sheet.appendRow([wh, 1]);
    return 1;
  } finally {
    lock.releaseLock();
  }
}

function handleRegister(data) {
  const sheet = getUsersSheet_();
  const username = String(data.username || '').trim();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === username.toLowerCase()) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, reason: 'exists' }))
        .setMimeType(ContentService.MimeType.JSON);
    }
  }
  const distType = (String(data.distType || '').trim() === 'عميل') ? 'عميل' : 'موزع';
  const newRow = sheet.getLastRow() + 1;
  sheet.getRange(newRow, 5).setNumberFormat('@');
  sheet.appendRow([
    username, String(data.password || ''), data.distName || '', data.distRegion || '',
    String(data.distPhone || ''), 'قيد المراجعة', new Date(), distType
  ]);
  notifyRegisterWhatsApp(data);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function notifyRegisterWhatsApp(data) {
  let msg = '🆕 طلب تسجيل مستخدم جديد\n';
  msg += '👤 اسم المستخدم: ' + data.username + '\n';
  msg += '🏬 الموزع: ' + (data.distName || '') + '\n';
  msg += '📍 المنطقة: ' + (data.distRegion || '') + '\n';
  if (data.distPhone) msg += '📞 ' + data.distPhone + '\n';
  queueWhatsApp_(msg);
}

function handleLogin(username, password) {
  const sheet = getUsersSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === String(username).trim().toLowerCase()) {
      const status = String(rows[i][5] || '').trim();
      if (String(rows[i][1]) !== String(password)) {
        return { ok: false, reason: 'invalid' };
      }
      if (status !== 'مفعل') {
        return { ok: false, reason: 'pending' };
      }
      // النوع (موزع/عميل) في العمود الثامن (index 7) — لو فاضي (حسابات قديمة) بنعتبره "موزع" افتراضيًا
      const distType = String(rows[i][7] || '').trim() === 'عميل' ? 'عميل' : 'موزع';
      return {
        ok: true,
        distName: rows[i][2] || '',
        distRegion: rows[i][3] || '',
        distPhone: rows[i][4] || '',
        distType: distType
      };
    }
  }
  return { ok: false, reason: 'invalid' };
}

function notifyWhatsApp(data, itemsSummary, isUpdate, orderNo) {
  let msg = (isUpdate ? '✏️ تعديل على طلب #' : '📦 طلب جديد #') + (orderNo || '') + '\n';
  msg += '👤 الموزع: ' + data.distName + '\n';
  msg += '🏬 مكان التحميل: ' + (data.warehouse || '—');
  queueWhatsApp_(msg);
}

// ⚠️ مهم: مابنبعتش الواتساب جوه طلب الحفظ نفسه.
// CallMeBot بيبقى بطيء أحيانًا (ثواني طويلة)، وكان بيأخّر رد السيرفر لدرجة إن
// التطبيق يعتبر إن الحفظ فشل — مع إن الطلب اتسجل فعلاً. فبدل كده بنسجّل الرسالة
// في طابور (شيت)، وبنرجّع الرد فورًا، و trigger كل دقيقة بيبعت اللي في الطابور.
function getWhatsAppQueueSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(WA_QUEUE_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(WA_QUEUE_SHEET_NAME);
    sheet.appendRow(['التاريخ', 'الحالة', 'محاولات', 'نص الرسالة', 'آخر خطأ', 'المستلم', 'المفتاح']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// phone/apikey اختياريين — لو مفيش، بنبعت للأدمن زي الأول.
function queueWhatsApp_(msg, phone, apikey) {
  try {
    getWhatsAppQueueSheet_().appendRow([
      new Date(), 'في الانتظار', 0, msg, '',
      String(phone || ADMIN_WHATSAPP),
      String(apikey || CALLMEBOT_APIKEY)
    ]);
  } catch (e) {
    // لو حتى التسجيل في الطابور فشل، الطلب نفسه لازم يفضل متسجل — مانوقفش حاجة
  }
}

// بيدوّر على الموزع في شيت المستخدمين برقم تليفونه، ويرجّع مفتاح الواتساب بتاعه.
// المفتاح في العمود العاشر (J) — "مفتاح واتساب".
// الموزع لازم يكون فعّل CallMeBot لنفسه الأول عشان يبقى ليه مفتاح.
function getDistributorWaKey_(phone) {
  const target = normalizePhone(phone);
  if (!target) return null;
  try {
    const rows = getUsersSheet_().getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (normalizePhone(rows[i][4]) === target) {
        const key = String(rows[i][9] || '').trim();
        return key ? key : null;
      }
    }
  } catch (e) {}
  return null;
}

// شغّل الدالة دي مرة واحدة بس من محرر Apps Script عشان تركّب الـ trigger.
function installWhatsAppTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'processWhatsAppQueue') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('processWhatsAppQueue').timeBased().everyMinutes(1).create();
}

// بيشتغل تلقائيًا كل دقيقة: بياخد الرسائل المستنية ويبعتها.
function processWhatsAppQueue() {
  if (!CALLMEBOT_APIKEY) return;
  const sheet = getWhatsAppQueueSheet_();
  const rows = sheet.getDataRange().getValues();

  for (let i = 1; i < rows.length; i++) {
    const status = String(rows[i][1] || '').trim();
    if (status !== 'في الانتظار') continue;

    const attempts = Number(rows[i][2]) || 0;
    const msg = String(rows[i][3] || '');
    if (!msg) { sheet.getRange(i + 1, 2).setValue('اتلغت'); continue; }

    const toPhone = String(rows[i][5] || ADMIN_WHATSAPP);
    const toKey = String(rows[i][6] || CALLMEBOT_APIKEY);
    const url = 'https://api.callmebot.com/whatsapp.php?phone=' + encodeURIComponent(toPhone)
      + '&text=' + encodeURIComponent(msg) + '&apikey=' + encodeURIComponent(toKey);

    try {
      const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) {
        sheet.getRange(i + 1, 2).setValue('اتبعتت');
      } else {
        markQueueAttempt_(sheet, i + 1, attempts, 'HTTP ' + res.getResponseCode());
      }
    } catch (err) {
      markQueueAttempt_(sheet, i + 1, attempts, String(err));
    }
  }
}

function markQueueAttempt_(sheet, rowNum, attempts, reason) {
  const next = attempts + 1;
  sheet.getRange(rowNum, 3).setValue(next);
  sheet.getRange(rowNum, 5).setValue(reason);
  // بعد 5 محاولات فاشلة بنوقف المحاولة ونسيبها ظاهرة في الشيت عشان تراجعها
  if (next >= 5) sheet.getRange(rowNum, 2).setValue('فشلت');
}

// بيبني خريطة: اسم الصنف → الكمية المحجوزة (بالعود/القطعة) من الطلبات اللي
// لسه ما اتنفذتش بالكامل (يعني حالتها "تحت التنفيذ" أو "تم استلام الطلب")
// **ومخزنها طنطا بس**. أي طلب من مخزن تاني (الاسكندرية، المنصورة اكسا، العاشر
// اكسا) مبيتحجزش خالص. أول ما الطلب يتنفذ بالكامل أو يتحذف، الحجز بيروح لوحده —
// ولو فيه طلبين لسه تحت التنفيذ لنفس الصنف واتنفذ واحد بس، بيفضل محجوز قيمة
// التاني بس (كل طلب بيتحسب لوحده حسب حالته).
const RESERVED_WAREHOUSE_ = 'طنطا';

// التحويل للوحدة الصغيرة لازم يبقى مطابق تمامًا للي في التطبيق:
//   لفة/كرتونة → الكمية × محتوى اللفة (عمود D في الأصناف)
//   غير كده    → الكمية زي ما هي
// بيدوّر على عمود بالاسم في صف العناوين (سطر 1) بدل ما يفترض رقم عمود ثابت —
// عشان لو رتّبت الأعمدة أو ضفت أعمدة جديدة، الكود يفضل شغال صح.
function findHeaderCol_(headers, name) {
  for (let i = 0; i < headers.length; i++) {
    if (String(headers[i] || '').trim() === name) return i;
  }
  return -1;
}

// ===== كتابة "بضاعة محجوزة" و"رصيد متبقي" فعليًا في شيت الأصناف =====
// إنت ضفت العمودين دول بنفسك، فبقينا نحدّثهم أول ما أي طلب يتغيّر (يتبعت،
// يتعدّل، يتحذف، أو حالته تتغيّر). "الرصيد" يفضل رقمك إنت زي ما هو — إحنا
// بس بنكتب في العمودين الجداد:
//   بضاعة محجوزة = مجموع كميات الطلبات اللي لسه ماتنفذتش بالكامل لكل صنف (بالعود/القطعة)
//   رصيد متبقي   = الرصيد − بضاعة محجوزة (مش أقل من صفر)
// لو مش لاقي العمودين بالاسم بالظبط، بيتخطى العملية من غير ما يعمل أي خطأ —
// يعني التطبيق يفضل شغال حتى لو الأعمدة اتشالت أو اتغيّر اسمها.
// شغّلها مرة واحدة يدويًا من محرر Apps Script (اختارها من القايمة واضغط
// Run) لو عمودي "بضاعة محجوزة"/"رصيد متبقي" فيهم أرقام قديمة أو تجريبية
// من قبل ما الميزة دي تشتغل — بتحسبهم كلهم من الأول فورًا، من غير ما
// تستنى طلب جديد يحصل. عادي تشغّلها براحتك أي وقت للتأكيد.
function recalculateReservedNow() {
  syncReservedColumns_();
}

function syncReservedColumns_() {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const csheet = ss.getSheetByName(CATALOG_SHEET_NAME);
    if (!csheet) return;

    const data = csheet.getDataRange().getValues();
    if (data.length < 2) return;
    const headers = data[0];

    const nameCol = 0; // عمود A: اسم الصنف
    const stockCol = findHeaderCol_(headers, 'الرصيد');
    const reservedCol = findHeaderCol_(headers, 'بضاعة محجوزة');
    const remainCol = findHeaderCol_(headers, 'رصيد متبقي');
    if (stockCol < 0 || reservedCol < 0 || remainCol < 0) return; // الأعمدة مش موجودة — نتخطى

    const reserved = buildReservedMap_(csheet);

    const reservedOut = [];
    const remainOut = [];
    for (let i = 1; i < data.length; i++) {
      const name = String(data[i][nameCol] || '').trim();
      if (!name) { reservedOut.push(['']); remainOut.push(['']); continue; }
      const rawStockText = String(data[i][stockCol] || '').trim();
      const rawStock = (rawStockText !== '' && rawStockText !== 'غير متوفر') ? (Number(rawStockText) || 0) : null;
      const held = reserved[name] || 0;
      reservedOut.push([held]);
      remainOut.push([rawStock === null ? '' : Math.max(0, rawStock - held)]);
    }

    const lastRow = data.length; // فيه صف عناوين + صفوف البيانات
    csheet.getRange(2, reservedCol + 1, reservedOut.length, 1).setValues(reservedOut);
    csheet.getRange(2, remainCol + 1, remainOut.length, 1).setValues(remainOut);
  } catch (e) {
    // مانوقفش أي عملية حفظ/تعديل/حذف بسبب فشل في تحديث عمودين إضافيين
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      let s = ss.getSheetByName('أخطاء');
      if (!s) { s = ss.insertSheet('أخطاء'); s.appendRow(['التاريخ', 'الخطأ', 'البيانات']); s.setFrozenRows(1); }
      s.appendRow([new Date(), 'syncReservedColumns_: ' + (e && e.stack ? e.stack : e), '']);
    } catch (e2) {}
  }
}

function buildReservedMap_(csheet) {
  const reserved = {};
  try {
    // محتوى اللفة لكل صنف
    const unitByName = {};
    if (csheet) {
      const crows = csheet.getDataRange().getValues();
      crows.shift();
      crows.forEach(r => {
        if (r[0]) unitByName[String(r[0]).trim()] = Number(r[3]) || 1;
      });
    }

    const osheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    if (!osheet) return reserved;
    const orows = osheet.getDataRange().getValues();
    orows.shift();

    const BIG_UNITS = ['لفة', 'كرتونة'];

    orows.forEach(r => {
      if (!r[0]) return;
      if (String(r[7] || '').trim() === STATUS_DONE) return; // اتنفذ بالكامل، مش محجوز
      if (String(r[9] || '').trim() !== RESERVED_WAREHOUSE_) return; // غير طنطا مش بيتحجز
      let items = [];
      try { items = r[8] ? JSON.parse(r[8]) : []; } catch (e) { return; }

      items.forEach(it => {
        const name = String(it.name || it.product || '').trim();
        if (!name) return;
        const qty = Number(it.qty) || 0;
        if (qty <= 0) return;
        const content = unitByName[name] || 1;
        const small = BIG_UNITS.indexOf(String(it.unitType || '')) >= 0 ? qty * content : qty;
        reserved[name] = (reserved[name] || 0) + small;
      });
    });
  } catch (e) {
    // لو حصل أي خطأ، بنرجّع خريطة فاضية — يعني مفيش حجز، والرصيد يظهر زي ما هو
  }
  return reserved;
}

function rowToOrder(r) {
  // ⚠️ جوجل شيتس بيرجّع رقم الهاتف كـ Number (وبيشيل الصفر اللي في الأول).
  // لازم نحوّله لنص هنا، وإلا التطبيق بيحاول يعمل .trim() على رقم ويقع.
  //
  // ⚠️ وأهم: JSON.parse على صف واحد باظ كان بيرمي خطأ ويفشّل الطلب كله —
  // فكل الطلبات تختفي من الشاشة بسبب صف واحد. دلوقتي الصف الباظ بيرجع بأصناف
  // فاضية وباقي الطلبات تظهر عادي.
  var items = [];
  try { items = r[8] ? JSON.parse(r[8]) : []; } catch (e) { items = []; }
  if (!Array.isArray(items)) items = [];

  var ts = new Date(r[1]).getTime();
  if (!isFinite(ts)) ts = 0;

  return {
    id: String(r[0]),
    ts: ts,
    distName: String(r[2] == null ? '' : r[2]),
    distRegion: String(r[3] == null ? '' : r[3]),
    distPhone: String(r[4] == null ? '' : r[4]),
    note: String(r[5] == null ? '' : r[5]),
    status: String(r[7] == null ? '' : r[7]),
    items: items,
    warehouse: String(r[9] == null ? '' : r[9]),
    orderNo: String(r[10] == null ? '' : r[10])
  };
}

// ===== تحقق الأدمن (على السيرفر) =====
// ⚠️ قبل كده كان رقم الأدمن مكتوب جوه index.html — والملف ده عام على GitHub،
// يعني أي حد يفتح كود الصفحة كان يشوف الرقم ويدخل على "متابعة المخزن".
// وأسوأ من كده: نداءات عرض/حذف/تعديل الطلبات مكانش عليها أي تحقق أصلاً،
// فأي حد معاه رابط الـ /exec كان يقدر يسحب كل الطلبات من غير رقم خالص.
// دلوقتي الرقم متخزن في Script Properties (مش في الكود العام)، وكل نداء إداري
// لازم يجيب معاه توكن صالح.

// شغّل الدالة دي مرة واحدة من محرر Apps Script عشان تحدد رقم الأدمن.
// غيّر الرقم اللي جوه لأي رقم إنت عايزه، وبعدين اضغط Run.
function setAdminPin() {
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', 'REMOVED_PASSWORD');
}

function getAdminPin_() {
  return String(PropertiesService.getScriptProperties().getProperty('ADMIN_PIN') || '');
}

// بيتحقق من الرقم ويرجّع توكن صالح 12 ساعة
function adminLogin_(pin) {
  const real = getAdminPin_();
  if (!real) return { ok: false, reason: 'not_configured' };
  if (String(pin || '').trim() !== real) return { ok: false, reason: 'wrong_pin' };

  const token = Utilities.getUuid();
  const expiry = Date.now() + 12 * 60 * 60 * 1000; // 12 ساعة
  const props = PropertiesService.getScriptProperties();
  props.setProperty('TOKEN_' + token, String(expiry));
  return { ok: true, token: token };
}

function isValidAdminToken_(token) {
  if (!token) return false;
  const props = PropertiesService.getScriptProperties();
  const exp = props.getProperty('TOKEN_' + token);
  if (!exp) return false;
  if (Date.now() > Number(exp)) {
    props.deleteProperty('TOKEN_' + token);
    return false;
  }
  return true;
}

function denyAdmin_() {
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'unauthorized' }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ===== تبويب "إدارة" الجديد — PIN منفصل تمامًا عن الأدمن (REMOVED_PASSWORD) =====
// بنفس فلسفة PIN الأدمن بالظبط: الرقم متخزن في Script Properties (مش في
// كود العميل العام)، وكل نداء إداري لازم توكن صالح 12 ساعة.
//
// شغّل الدالة دي مرة واحدة من محرر Apps Script عشان تحدد رقم تبويب الإدارة.
function setManagePin() {
  PropertiesService.getScriptProperties().setProperty('MANAGE_PIN', '311984');
}
function getManagePin_() {
  const props = PropertiesService.getScriptProperties();
  let pin = props.getProperty('MANAGE_PIN');
  // ⚠️ أول استدعاء، لو الرقم لسه ماتظبطش، بنحطه تلقائي — عشان مايحتاجش
  // حد يفتح محرر Apps Script ويشغّل دالة يدويًا. لو عايز تغيّره بعد كده،
  // شغّل setManagePin() برقم جديد جوه القوسين وبس.
  if (!pin) { pin = '311984'; props.setProperty('MANAGE_PIN', pin); }
  return pin;
}
function manageLogin_(pin) {
  const real = getManagePin_();
  if (!real) return { ok: false, reason: 'not_configured' };
  if (String(pin || '').trim() !== real) return { ok: false, reason: 'wrong_pin' };
  const token = Utilities.getUuid();
  const expiry = Date.now() + 12 * 60 * 60 * 1000; // 12 ساعة
  const props = PropertiesService.getScriptProperties();
  props.setProperty('MTOKEN_' + token, String(expiry));
  return { ok: true, token: token };
}
function isValidManageToken_(token) {
  if (!token) return false;
  const props = PropertiesService.getScriptProperties();
  const exp = props.getProperty('MTOKEN_' + token);
  if (exp) {
    if (Date.now() > Number(exp)) { props.deleteProperty('MTOKEN_' + token); return false; }
    return true;
  }
  // ⚠️ الأدمن ليه نفس صلاحية الإدارة (أو أعلى) — فبنقبل توكن الأدمن هنا كمان.
  // ده بيخلي زرار "إدارة الأصناف" اللي جوه شاشة الإدارة يشتغل على طول من غير
  // ما نطلب من الأدمن رقم سري تاني، ومن غير ما نحط أي رقم في كود العميل العام.
  return isValidAdminToken_(token);
}
function denyManage_() {
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'unauthorized' }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---- طلبات تسجيل حسابات جديدة (كانت بس بتوصل واتساب، دلوقتي قايمة حقيقية) ----
// شيت المستخدمين: A=username, B=password, C=distName, D=distRegion, E=distPhone,
// F=status, G=date, H=distType. "قيد المراجعة" = لسه محتاج موافقة.
function listRegRequests_() {
  const sheet = getUsersSheet_();
  const rows = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const status = String(rows[i][5] || '').trim();
    if (status !== 'قيد المراجعة') continue;
    out.push({
      username: String(rows[i][0] || ''),
      distName: String(rows[i][2] || ''),
      distRegion: String(rows[i][3] || ''),
      distPhone: String(rows[i][4] || ''),
      distType: String(rows[i][7] || 'موزع'),
      date: rows[i][6] ? new Date(rows[i][6]).toLocaleString('ar-EG') : ''
    });
  }
  return out.reverse();
}
// موافقة: الحالة بتتغيّر لـ"مفعل" ويقدر يدخل بحسابه على طول.
// رفض: بتتغيّر لـ"مرفوض" — الصف يفضل موجود للمرجع (مفيش حذف نهائي).
function decideRegRequest_(username, approve) {
  const sheet = getUsersSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === String(username).trim().toLowerCase()) {
      sheet.getRange(i + 1, 6).setValue(approve ? 'مفعل' : 'مرفوض');
      return true;
    }
  }
  return false;
}

// ---- تعديل/إضافة أصناف من جوه التطبيق (بدل فتح الشيت يدويًا) ----
// شيت الأصناف: A=name(المفتاح الفريد), B=main, C=sub, D=unit(المحتوى),
// E=product, F=color, G=price, H=stock(الرصيد), I=available('لا'=موقوف).
function updateCatalogItem_(data) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CATALOG_SHEET_NAME);
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === String(data.name).trim()) {
      const r = i + 1;
      if (data.unit !== undefined && data.unit !== '') sheet.getRange(r, 4).setValue(Number(data.unit) || 1);
      if (data.price !== undefined) sheet.getRange(r, 7).setValue(data.price === '' ? '' : Number(data.price));
      if (data.stock !== undefined) sheet.getRange(r, 8).setValue(data.stock === '' ? '' : Number(data.stock));
      if (data.available !== undefined) sheet.getRange(r, 9).setValue(data.available ? '' : 'لا');
      return true;
    }
  }
  return false;
}
function addCatalogItem_(data) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CATALOG_SHEET_NAME);
  const name = String(data.name || data.product || '').trim();
  if (!name) return false;
  // امنع تكرار نفس الاسم (المفتاح الفريد) بصنف جديد بالغلط.
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === name) return false;
  }
  sheet.appendRow([
    name, data.main || '', data.sub || '', Number(data.unit) || 1,
    data.product || name, data.color || '',
    data.price === '' || data.price == null ? '' : Number(data.price),
    data.stock === '' || data.stock == null ? '' : Number(data.stock),
    data.available ? '' : 'لا'
  ]);
  return true;
}

// ⚠️ الرفع الجماعي (استيراد إكسيل) — الزرار ده كان موجود من زمان في الواجهة
// ("رفع الأصناف/الرصيد" في متابعة المخزن)، بس السيرفر مكانش عنده الكود اللي
// يستقبله أصلاً (action 'uploadCatalog' مكانتش متعرّفة هنا خالص) — يعني
// الزرار ده كان بيفشل بصمت كل مرة. دلوقتي اتصلح، وبقى متاح من مكانين:
// متابعة المخزن (بتوكن الأدمن) وتبويب الإدارة الجديد (بتوكن الإدارة).
//
// mode='full': بيحدّث كل الأعمدة لصف موجود، وبيضيف صف جديد لو الاسم مش موجود.
// mode='stock': بيحدّث عمود الرصيد بس، وبيسجّل الأسامي اللي مش موجودة كـ"notFound".
function bulkUpdateCatalog_(rows, mode) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CATALOG_SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  const nameToRow = {};
  for (let i = 1; i < data.length; i++) {
    const n = String(data[i][0] || '').trim();
    if (n && !(n in nameToRow)) nameToRow[n] = i + 1; // رقم الصف الفعلي (1-indexed)
  }
  let updated = 0, added = 0;
  const notFound = [];
  (rows || []).forEach(row => {
    const name = String(row.name || '').trim();
    if (!name) return;
    const r = nameToRow[name];
    if (r) {
      if (mode === 'stock') {
        if (row.stock !== undefined) sheet.getRange(r, 8).setValue(row.stock === '' ? '' : Number(row.stock));
      } else {
        sheet.getRange(r, 2).setValue(row.main || '');
        sheet.getRange(r, 3).setValue(row.sub || '');
        sheet.getRange(r, 4).setValue(Number(row.unit) || 1);
        sheet.getRange(r, 5).setValue(row.product || name);
        sheet.getRange(r, 6).setValue(row.color || '');
        sheet.getRange(r, 7).setValue(row.price === '' || row.price == null ? '' : Number(row.price));
        sheet.getRange(r, 8).setValue(row.stock === '' || row.stock == null ? '' : Number(row.stock));
        sheet.getRange(r, 9).setValue(row.disabled ? 'لا' : '');
      }
      updated++;
    } else if (mode === 'full') {
      sheet.appendRow([
        name, row.main || '', row.sub || '', Number(row.unit) || 1, row.product || name, row.color || '',
        row.price === '' || row.price == null ? '' : Number(row.price),
        row.stock === '' || row.stock == null ? '' : Number(row.stock),
        row.disabled ? 'لا' : ''
      ]);
      added++;
    } else {
      notFound.push(name); // وضع "الرصيد بس" ومفيش صنف بالاسم ده — نبلّغ عنه بدل ما نتجاهله
    }
  });
  return { updated: updated, added: added, notFound: notFound };
}

// بيبني ملف إكسيل فيه كل الأصناف — تصدير كامل عشان تقدر تراجع/تعدّل أوفلاين
// وترفعه تاني بنفس الشكل اللي "رفع الأصناف" بيتوقعه بالظبط.
function exportCatalogRows_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CATALOG_SHEET_NAME);
  const rows = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0]) continue;
    out.push({
      name: r[0], main: r[1], sub: r[2], unit: r[3], product: r[4], color: r[5],
      price: r[6], stock: r[7], disabled: (r[8] && String(r[8]).trim() === 'لا')
    });
  }
  return out;
}

function normalizePhone(p) {
  return String(p || '').replace(/\D/g, '');
}


// ===== Web Push Notification =====

function savePushSub_(username, subJson) {
  const sheet = getUsersSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === String(username).trim().toLowerCase()) {
      sheet.getRange(i + 1, 11).setValue(subJson ? JSON.stringify(subJson) : '');
      return true;
    }
  }
  return false;
}

function getPushSub_(username) {
  const sheet = getUsersSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === String(username).trim().toLowerCase()) {
      const raw = String(rows[i][10] || '').trim();
      if (raw) { try { return JSON.parse(raw); } catch(e) {} }
    }
  }
  return null;
}

// بيبعت Web Push بدون payload encryption (Chrome/Firefox بيقبلوا JSON مباشرة لو VAPID صح)
function sendWebPush_(username, title, body, tag) {
  const sub = getPushSub_(username);
  if (!sub || !sub.endpoint) return false;
  try {
    const payload = JSON.stringify({ title: title||'🔔 القرشي', body: body||'', tag: tag||'elkorashy' });
    const resp = UrlFetchApp.fetch(sub.endpoint, {
      method: 'post',
      headers: {
        'Content-Type': 'application/json',
        'TTL': '86400',
        'Urgency': 'high'
      },
      payload: payload,
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    if (code === 410 || code === 404) savePushSub_(username, null);
    return code >= 200 && code < 300;
  } catch(e) { console.error('sendWebPush_:', e); return false; }
}

function doGet(e) {
  const action = e.parameter.action;

  // افتح الرابط ده في المتصفح عشان تتأكد إن النشر (Deploy) فعلاً بيشغّل الكود
  // الجديد: /exec?action=version — لو رجّع v22 يبقى تمام.
  if (action === 'version') {
    return ContentService.createTextOutput(JSON.stringify({
      version: 'v173',
      hasQueue: !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(WA_QUEUE_SHEET_NAME),
      time: new Date()
    })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'login') {
    const result = handleLogin(e.parameter.username || '', e.parameter.password || '');
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  }

  // تسجيل دخول الأدمن — بيرجّع توكن
  if (action === 'adminLogin') {
    return ContentService.createTextOutput(JSON.stringify(adminLogin_(e.parameter.pin)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // تسجيل دخول تبويب "إدارة" الجديد — PIN منفصل تمامًا عن الأدمن
  if (action === 'manageLogin') {
    return ContentService.createTextOutput(JSON.stringify(manageLogin_(e.parameter.pin)))
      .setMimeType(ContentService.MimeType.JSON);
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  const isAdmin = isValidAdminToken_(e.parameter.token);

  // إشعار الأدمن: بيرجّع عدد الطلبات وآخر طلب بس (خفيف، للـ polling المتكرر)
  // من غير ما يرجّع كل بيانات الطلبات. للأدمن فقط.
  if (action === 'ordersMeta') {
    if (!isAdmin) return denyAdmin_();
    const rows = sheet ? sheet.getDataRange().getValues() : [];
    // عدد الطلبات الفريدة بالـ id (مش عدد الصفوف) — يطابق اللي بيتعرض في التطبيق
    const seen = {};
    let count = 0, lastRow = null;
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i][0] || '');
      if (id && seen[id]) continue;
      if (id) seen[id] = true;
      count++;
      lastRow = rows[i];
    }
    let last = null;
    if (lastRow) {
      last = { id: String(lastRow[0] || ''), orderNo: String(lastRow[10] || ''), distName: String(lastRow[2] || '') };
    }
    return ContentService.createTextOutput(JSON.stringify({ count: count, last: last }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // طلبات الباسورد — للأدمن بس، زي باقي عمليات الإدارة.
  if (action === 'passwordRequests') {
    if (!isAdmin) return denyAdmin_();
    return ContentService.createTextOutput(JSON.stringify(listPwRequests_()))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'approvePasswordReset' || action === 'rejectPasswordReset') {
    if (!isAdmin) return denyAdmin_();
    const ok = decidePwRequest_(e.parameter.id, action === 'approvePasswordReset');
    return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ===== تبويب "إدارة" الجديد — كل الأكشنز هنا بتوكن منفصل (isManage) =====
  const isManage = isValidManageToken_(e.parameter.token);
  // نفس طلبات الباسورد، بس متاحة من تبويب الإدارة بتوكنه هو (مش توكن الأدمن).
  if (action === 'managePasswordRequests') {
    if (!isManage) return denyManage_();
    return ContentService.createTextOutput(JSON.stringify(listPwRequests_()))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'manageApprovePasswordReset' || action === 'manageRejectPasswordReset') {
    if (!isManage) return denyManage_();
    const ok = decidePwRequest_(e.parameter.id, action === 'manageApprovePasswordReset');
    return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // طلبات تسجيل الحسابات الجديدة
  if (action === 'manageRegRequests') {
    if (!isManage) return denyManage_();
    return ContentService.createTextOutput(JSON.stringify(listRegRequests_()))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (action === 'manageApproveReg' || action === 'manageRejectReg') {
    if (!isManage) return denyManage_();
    const ok = decideRegRequest_(e.parameter.username, action === 'manageApproveReg');
    return ContentService.createTextOutput(JSON.stringify({ ok: ok }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  // تصدير كل الأصناف (اسم/قطاع/تصنيف فرعي/محتوى/سعر/رصيد/حالة) — عشان تراجعهم
  // أو تعدّلهم في إكسيل وترفعهم تاني بنفس الشكل بالظبط.
  if (action === 'manageExportCatalog') {
    if (!isManage) return denyManage_();
    return ContentService.createTextOutput(JSON.stringify(exportCatalogRows_()))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'updateStatus') {
    if (!isAdmin) return denyAdmin_();
    const id = e.parameter.id, status = e.parameter.status;
    const rows = sheet.getDataRange().getValues();
    let notified = false;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) {
        sheet.getRange(i + 1, 8).setValue(status);

        // لما الحالة تبقى "تم تنفيذ الطلب" نبعت إشعار للموزع نفسه (مش للأدمن).
        // بيشتغل بس لو الموزع ليه مفتاح واتساب في شيت المستخدمين (عمود J).
        if (String(status).trim() === STATUS_DONE) {
          const distPhone = String(rows[i][4] || '');
          const key = getDistributorWaKey_(distPhone);
          if (key) {
            let msg = '✅ طلبك اتنفّذ بالكامل\n';
            msg += 'رقم الطلب: #' + String(rows[i][10] || id) + '\n';
            msg += 'الموزع: ' + String(rows[i][2] || '') + '\n';
            msg += '——————\n';
            msg += 'شكرًا لتعاملك مع القرشي لأبواب وشبابيك الـ UPVC';
            if (CREDIT_LINE) msg += '\n' + CREDIT_LINE;
            queueWhatsApp_(msg, normalizePhone(distPhone), key);
            notified = true;
          }
        } else if (String(status).trim() === STATUS_RECEIVED) {
          // مرحلة وسطى — الطلب استُلم وجاري تجهيزه. إشعار اختياري بسيط للموزع.
          const distPhone = String(rows[i][4] || '');
          const key = getDistributorWaKey_(distPhone);
          if (key) {
            let msg = '📦 جاري تجهيز طلبك\n';
            msg += 'رقم الطلب: #' + String(rows[i][10] || id) + '\n';
            msg += 'الموزع: ' + String(rows[i][2] || '');
            queueWhatsApp_(msg, normalizePhone(distPhone), key);
            notified = true;
          }
        }
        break;
      }
    }
    // الحالة اتغيّرت (اتنفذت أو رجعت لمرحلة سابقة) — الحجز لازم يتحدّث فورًا
    syncReservedColumns_();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, notified: notified }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'delete') {
    if (!isAdmin) return denyAdmin_();
    const id = e.parameter.id;
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(id)) { sheet.deleteRow(i + 1); break; }
    }
    syncReservedColumns_(); // الطلب اتمسح — الحجز بتاعه لازم يتشال
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'deleteDelivered') {
    if (!isAdmin) return denyAdmin_();
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      if (rows[i][7] === STATUS_DONE) sheet.deleteRow(i + 1);
    }
    syncReservedColumns_(); // الطلبات المسلَّمة أصلاً مش محجوزة، بس بنحدّث للتأكيد
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'lookup') {
    const rows = sheet.getDataRange().getValues();
    rows.shift();
    let orders = rows.map(rowToOrder);
    if (e.parameter.ids) {
      const idSet = e.parameter.ids.split(',').map(x => x.trim().toLowerCase());
      orders = orders.filter(o => idSet.indexOf(o.id.toLowerCase()) !== -1);
    } else if (e.parameter.phone) {
      const phone = normalizePhone(e.parameter.phone);
      orders = orders.filter(o => {
        const stored = normalizePhone(o.distPhone);
        if (!stored || !phone) return false;
        return stored === phone || stored.endsWith(phone) || phone.endsWith(stored);
      });
    } else {
      orders = [];
    }
    orders.sort((a, b) => b.ts - a.ts);
    return ContentService.createTextOutput(JSON.stringify(orders)).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'catalog') {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const csheet = ss.getSheetByName(CATALOG_SHEET_NAME);
    const dsheet = ss.getSheetByName(DISCOUNT_SHEET_NAME);

    // بقى عندنا عمود "الرصيد" (H) جوه شيت "الأصناف" نفسه (جمب عمود السعر)، بدل
    // ما نطابق الاسم مع شيت تاني منفصل. ده بيلغي مشكلة اختلاف كتابة الاسم بين
    // الشيتين تمامًا، لأن الرصيد بقى في نفس صف الصنف مباشرة.
    // خلية فاضية أو "غير متوفر" = مفيش رصيد. أي رقم = الرصيد الحالي.
    // عمود I (لو موجود) اختياري لتعطيل الصنف يدويًا بالكامل من الأدمن (قيمته "لا").
    // ===== المحجوز =====
    // "الرصيد" في شيت الأصناف هو رقمك إنت من المخزن الحقيقي — التطبيق مابيلمسهوش.
    // إنت ضفت عمودين بنفسك: "بضاعة محجوزة" و"رصيد متبقي" — وإحنا دلوقتي بنحدّثهم
    // فعليًا في الشيت أول ما أي طلب يتغيّر (syncReservedColumns_). فالأولوية هنا:
    // لو عمود "رصيد متبقي" موجود، بنقرأه مباشرة (رقم جاهز ومحسوب من الشيت).
    // لو مش موجود (لسه ماضفتوش أو اتشال)، نرجع للحساب القديم في نفس اللحظة
    // (الرصيد − المحجوز محسوب هنا مباشرة) عشان التطبيق يفضل شغال في الحالتين.
    let items = [];
    if (csheet) {
      const allRows = csheet.getDataRange().getValues();
      const headers = allRows[0] || [];
      const remainColIdx = findHeaderCol_(headers, 'رصيد متبقي');
      const rows = allRows.slice(1);

      // بنحسب المحجوز دايمًا — محتاجينه fallback لو عمود "رصيد متبقي" فاضي
      const reserved = buildReservedMap_(csheet);

      items = rows.filter(r => r[0]).map(r => {
        const adminAvailable = !(r[8] && String(r[8]).trim() === 'لا');
        const stockText = String(r[7] || '').trim();
        const rawStock = (stockText !== '' && stockText !== 'غير متوفر') ? (Number(stockText) || 0) : null;

        let stockQty;
        if (remainColIdx >= 0) {
          // لو الخلية فيها رقم → استخدمه مباشرة
          // لو فاضية (مزامنة لسه ماجرتش) → احسب المحجوز اللحظي
          const remainText = String(r[remainColIdx] || '').trim();
          if (remainText !== '') {
            stockQty = Math.max(0, Number(remainText) || 0);
          } else {
            const heldFallback = reserved[String(r[0]).trim()] || 0;
            stockQty = (rawStock === null) ? null : Math.max(0, rawStock - heldFallback);
          }
        } else {
          const held = reserved[String(r[0]).trim()] || 0;
          stockQty = (rawStock === null) ? null : Math.max(0, rawStock - held);
        }
        const inStock = (stockQty !== null) && stockQty > 0;
        return {
          name: r[0], main: r[1], sub: r[2],
          unit: Number(r[3]) || 1, product: r[4] || r[0], color: r[5] || '',
          price: (r[6] === '' || r[6] === null || r[6] === undefined) ? null : Number(r[6]),
          // "available" = الأدمن عطّل الصنف يدويًا (عمود I = "لا") — ده اللي يمنع اختيار الصنف خالص.
          // "inStock"/"stock" = من عمود "رصيد متبقي" (لو موجود) وإلا "الرصيد" ناقص المحجوز.
          available: adminAvailable,
          inStock: inStock,
          stock: stockQty
        };
      });
    }

    let discounts = {};
    if (dsheet) {
      const drows = dsheet.getDataRange().getValues();
      drows.shift();
      drows.forEach(r => {
        if (!r[0]) return;
        let v = Number(r[1]) || 0;
        // لو الخلية متنسقة كنسبة مئوية (%) في الشيت، getValues() بترجع الكسر
        // العشري (0.15) مش الرقم (15) — نحوّله هنا لرقم نسبة مئوية عادي.
        if (v > 0 && v < 1) v = v * 100;
        discounts[r[0]] = v;
      });
    }

    return ContentService.createTextOutput(JSON.stringify({ items, discounts }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // default: list all orders (لوحة المتابعة الإدارية)
  // 🔒 دي كانت أخطر ثغرة: أي حد معاه رابط الـ /exec كان يقدر يسحب كل الطلبات
  // بكل الأسعار والأرقام من غير أي تحقق. دلوقتي لازم توكن أدمن صالح.
  if (!isAdmin) return denyAdmin_();
  const rows = sheet.getDataRange().getValues();
  rows.shift();
  const orders = rows.map(rowToOrder).reverse();
  return ContentService.createTextOutput(JSON.stringify(orders)).setMimeType(ContentService.MimeType.JSON);
}
