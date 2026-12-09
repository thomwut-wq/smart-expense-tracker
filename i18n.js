/*
 * Internationalization (i18n) for the Smart Expense Tracker.
 *
 * Supports English (en) and Thai (th). The active language is persisted in
 * LocalStorage and defaults to the browser language when available.
 *
 * Usage:
 *   I18n.setLang("th");            // switch language + update the DOM
 *   I18n.t("totalIncome");         // get a translated string
 *   I18n.getLang();                // current language code
 *
 * Static text in index.html uses data-i18n="key" attributes; calling
 * applyTranslations() walks the DOM and replaces textContent. Placeholders
 * use data-i18n-placeholder="key".
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.I18n = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STORAGE_KEY = "smart-expense-tracker:lang";
  var LANGS = ["en", "th"];
  var lang = "en";

  var STRINGS = {
    en: {
      // App / header
      appTitle: "Smart Expense Tracker",
      appTagline: "Type naturally — we'll do the bookkeeping.",
      signedInAs: "Signed in as",
      signOut: "Sign out",

      // Auth
      signin: "Sign in",
      createAccount: "Create account",
      username: "Username",
      password: "Password",
      confirmPassword: "Confirm password",
      accountsNote: "Accounts are stored locally in your browser. Each account keeps its own transactions.",
      accountsNoteCloud: "Accounts and transactions sync to the cloud, so you can sign in from any device. Each account sees only its own data.",

      // Summary
      totalIncome: "Total Income",
      totalExpenses: "Total Expenses",
      balance: "Balance",

      // Reports
      reports: "Reports",
      week: "Week",
      month: "Month",
      today: "Today",
      periodIncome: "Period income",
      periodExpenses: "Period expenses",
      periodBalance: "Period balance",
      topCategories: "Top categories this period",
      noExpensesPeriod: "No expenses in this period.",
      vsPrev: "vs prev",

      // Smart input
      smartInput: "Smart Input",
      smartInputTry: "Try:",
      smartInputPlaceholder: "e.g. Paid 1200 electricity bill",
      add: "Add",

      // Manual form
      addTransaction: "Add Transaction",
      type: "Type",
      expense: "Expense",
      income: "Income",
      amount: "Amount",
      date: "Date",
      dateHint: "(leave empty for today)",
      category: "Category",
      description: "Description",
      descriptionPlaceholder: "Optional",

      // Backup & restore
      backupRestore: "Backup & Restore",
      backupDesc: "Export your transactions to a file, or import them back to move data between browsers or accounts.",
      exportJson: "Export JSON",
      exportCsv: "Export CSV",
      importFromFile: "Import from file",
      chooseFile: "Choose file",
      mergeWithExisting: "Merge with existing",
      replaceAll: "Replace all",

      // Categories
      categories: "Categories",
      categoriesDesc: "Add your own categories or edit the color and keywords used by Smart Input to detect them.",
      categoryName: "Category name",
      keywords: "Keywords (comma-separated, e.g. lunch, food, eat)",
      addCategory: "Add category",
      saveChanges: "Save changes",
      cancel: "Cancel",
      edit: "Edit",
      delete: "Delete",
      editTransaction: "Edit transaction",
      deleteTransaction: "Delete transaction",
      confirmDeleteTx: "Delete this transaction?",
      editRowHint: "Edit {desc}",
      dueTitle: "Due",
      record: "Record",
      skip: "Skip",
      dueAmountLabel: "Amount for {name}",
      recordedToast: "Recorded {name}",
      skippedToast: "Skipped {name}",
      varies: "Varies",
      recurring: "Recurring",
      recurringDesc: "Bills and income that repeat. When one is due it shows on the Dashboard; automatic ones are recorded for you.",
      addRecurring: "Add recurring item",
      editRecurring: "Edit recurring item",
      recName: "Name",
      recEvery: "Repeats every",
      recUnit: "Unit",
      weeks: "week(s)",
      months: "month(s)",
      years: "year(s)",
      recStart: "First due date",
      recEnd: "Ends on (optional)",
      recFixed: "Same amount every time",
      recAuto: "Record automatically on the due date",
      recAutoHint: "Only for the same amount every time. Otherwise it waits on the Dashboard for you to record.",
      recBackfill: "The first due date is in the past: {count} due date(s) since then will be included.",
      recNext: "Next: {date}",
      recDelete: "Delete recurring item",
      recNone: "No recurring items yet.",
      recInvalid: "Check the name, the amount and the dates.",
      recEnded: "Ended",
      recAutoShort: "Automatic",
      confirmDeleteRec: "Delete this recurring item? Transactions already recorded stay.",
      schedWeek: "Every week on {day}",
      schedWeekN: "Every {n} weeks on {day}",
      schedMonth: "Every month on day {day}",
      schedMonthN: "Every {n} months on day {day}",
      schedYear: "Every year on {date}",
      schedYearN: "Every {n} years on {date}",
      close: "Close",
      noCustomCategories: "No custom categories yet. Add one above.",
      noKeywords: "no keywords",

      // Budgets
      monthlyBudgets: "Monthly Budgets",
      comparedThisMonth: "Compared with this month's spend",
      limitPerMonth: "Limit / month",
      set: "Set",
      onTrack: "On track",
      nearLimit: "Near limit",
      overBudget: "Over budget",
      spent: "Spent",
      limit: "Limit",
      noBudgets: "No budgets set yet. Add one above to track spending limits.",
      remove: "Remove",

      // Trend chart
      spendingTrend: "Spending Trend",
      noTransactionsYet: "No transactions yet.",

      // Category breakdown
      expensesByCategory: "Expenses by Category",
      noExpensesYet: "No expenses yet.",

      // Transaction history
      transactionHistory: "Transaction History",
      clearAll: "Clear all",
      searchPlaceholder: "🔍 Search description…",
      allTypes: "All types",
      allCategories: "All categories",
      dateRange: "Date range",
      resetFilters: "Reset filters",
      noTransactionsYet2: "No transactions yet. Add one above to get started.",
      noMatch: "No transactions match your filters.",
      deleteTransaction: "Delete transaction",

      // Table headers
      thDate: "Date",
      thDescription: "Description",
      thCategory: "Category",
      thAmount: "Amount",

      // Footer
      footerNote: "Data is stored locally in your browser (LocalStorage). Nothing leaves your device.",
      footerNoteCloud: "Data is saved in your browser and synced to the cloud (Supabase) for your account only.",

      // Dynamic messages
      added: "Added:",
      parsedAs: "Parsed as",
      noAmountHint: ". Couldn't find an amount — please fill it in below and click \"Add Transaction\".",
      pleaseType: "Please type something like 'Spent 150 on lunch'.",
      budgetSet: "Budget for {cat} set to {amount}/month.",
      budgetChooseCat: "Please choose a category.",
      budgetPositive: "Please enter a positive amount.",
      catSaved: "Saved category \"{name}\".",
      catEnterName: "Please enter a category name.",
      catExists: "That category already exists. Edit it instead.",
      importSuccess: "Imported {count} transaction(s) ({mode}).",
      noTransactionsExport: "No transactions to export.",
      confirmDeleteAll: "Delete all transactions? This cannot be undone.",
      confirmDeleteCat: "Delete category \"{name}\"? Existing transactions keep their category name.",
      transaction: "transaction",
      transactions: "transactions",
      showing: "Showing {shown} of {total}",
      noTransactionsAdd: "No transactions yet. Add one above to get started.",

      // Session timeout
      sessionExpired: "Your session has expired due to inactivity. Please sign in again.",
      sessionWarning: "You will be signed out in {minutes} minute(s) due to inactivity. Click to stay signed in.",
      staySignedIn: "Stay signed in",
      appearance: "Appearance",
      modeAuto: "Auto",
      modeLight: "Light",
      modeDark: "Dark",
      amountInvalid: "Enter an amount greater than 0.",
      searchLabel: "Search descriptions",
      filterTypeLabel: "Filter by type",
      filterCategoryLabel: "Filter by category",
      dateFrom: "From date",
      dateTo: "To date",
      importModeLabel: "How to import",
      categoryColor: "Category colour",
      trendChartLabel: "Spending trend chart, {from} to {to}: income {income}, expenses {expense}.",
      txDeletedElsewhere: "This transaction was deleted on another device, so your changes could not be saved.",
      sessionTimer: "Auto sign-out in {time}",

      // Tab labels
      tabDashboard: "Dashboard",
      tabTransactions: "Transactions",
      tabBudgets: "Budgets",
      tabSettings: "Settings"
    },

    th: {
      // App / header
      appTitle: "สมุดบันทึกการเงิน",
      appTagline: "พิมพ์ภาษาธรรมชาติ — เราจัดบัญชีให้",
      signedInAs: "ล็อกอินในนาม",
      signOut: "ออกจากระบบ",

      // Auth
      signin: "เข้าสู่ระบบ",
      createAccount: "สร้างบัญชี",
      username: "ชื่อผู้ใช้",
      password: "รหัสผ่าน",
      confirmPassword: "ยืนยันรหัสผ่าน",
      accountsNote: "บัญชีเก็บในเบราว์เซอร์ของคุณ แต่ละบัญชีมีรายการธุรกรรมแยกกัน",
      accountsNoteCloud: "บัญชีและรายการซิงก์ขึ้นคลาวด์ เข้าใช้จากอุปกรณ์ไหนก็ได้ แต่ละบัญชีเห็นเฉพาะข้อมูลของตัวเอง",

      // Summary
      totalIncome: "รายได้รวม",
      totalExpenses: "รายจ่ายรวม",
      balance: "คงเหลือ",

      // Reports
      reports: "รายงาน",
      week: "สัปดาห์",
      month: "เดือน",
      today: "เดือนนี้",
      periodIncome: "รายได้ช่วงนี้",
      periodExpenses: "รายจ่ายช่วงนี้",
      periodBalance: "คงเหลือช่วงนี้",
      topCategories: "หมวดที่ใช้เยอะช่วงนี้",
      noExpensesPeriod: "ไม่มีรายจ่ายในช่วงนี้",
      vsPrev: "เทียบช่วงก่อน",

      // Smart input
      smartInput: "ป้อนอัจฉริยะ",
      smartInputTry: "ลอง:",
      smartInputPlaceholder: "เช่น จ่าย 1200 ค่าไฟ",
      add: "เพิ่ม",

      // Manual form
      addTransaction: "เพิ่มรายการ",
      type: "ประเภท",
      expense: "รายจ่าย",
      income: "รายได้",
      amount: "จำนวนเงิน",
      date: "วันที่",
      dateHint: "(เว้นว่าง = วันนี้)",
      category: "หมวดหมู่",
      description: "รายละเอียด",
      descriptionPlaceholder: "ไม่บังคับ",

      // Backup & restore
      backupRestore: "สำรอง & กู้คืน",
      backupDesc: "ส่งออกรายการธุรกรรมเป็นไฟล์ หรือนำเข้าเพื่อย้ายข้อมูลระหว่างเครื่องหรือบัญชี",
      exportJson: "ส่งออก JSON",
      exportCsv: "ส่งออก CSV",
      importFromFile: "นำเข้าจากไฟล์",
      chooseFile: "เลือกไฟล์",
      mergeWithExisting: "รวมกับของเดิม",
      replaceAll: "แทนที่ทั้งหมด",

      // Categories
      categories: "หมวดหมู่",
      categoriesDesc: "เพิ่มหมวดของตัวเองหรือแก้สีและคำสำคัญที่ป้อนอัจฉริยะใช้จับหมวด",
      categoryName: "ชื่อหมวด",
      keywords: "คำสำคัญ (คั่นด้วยจุลภาค เช่น lunch, food, eat)",
      addCategory: "เพิ่มหมวด",
      saveChanges: "บันทึก",
      cancel: "ยกเลิก",
      edit: "แก้ไข",
      delete: "ลบ",
      editTransaction: "แก้ไขรายการ",
      deleteTransaction: "ลบรายการ",
      confirmDeleteTx: "ลบรายการนี้?",
      editRowHint: "แก้ไข {desc}",
      dueTitle: "ถึงกำหนด",
      record: "บันทึก",
      skip: "ข้าม",
      dueAmountLabel: "ยอดของ {name}",
      recordedToast: "บันทึก {name} แล้ว",
      skippedToast: "ข้าม {name} แล้ว",
      varies: "ไม่คงที่",
      recurring: "รายการประจำ",
      recurringDesc: "รายจ่ายและรายรับที่เกิดซ้ำ ถึงกำหนดแล้วจะขึ้นที่หน้าแรก ส่วนรายการอัตโนมัติจะบันทึกให้เอง",
      addRecurring: "เพิ่มรายการประจำ",
      editRecurring: "แก้ไขรายการประจำ",
      recName: "ชื่อรายการ",
      recEvery: "เกิดซ้ำทุก",
      recUnit: "หน่วย",
      weeks: "สัปดาห์",
      months: "เดือน",
      years: "ปี",
      recStart: "วันครบกำหนดครั้งแรก",
      recEnd: "สิ้นสุดวันที่ (ไม่บังคับ)",
      recFixed: "ยอดเท่ากันทุกครั้ง",
      recAuto: "บันทึกอัตโนมัติเมื่อถึงวัน",
      recAutoHint: "ใช้ได้เฉพาะรายการที่ยอดเท่ากันทุกครั้ง ถ้าไม่ติ๊ก รายการจะรอให้กดบันทึกที่หน้าแรก",
      recBackfill: "วันครบกำหนดครั้งแรกเลยมาแล้ว จะรวมงวดที่ผ่านมา {count} งวดด้วย",
      recNext: "ครั้งถัดไป: {date}",
      recDelete: "ลบรายการประจำ",
      recNone: "ยังไม่มีรายการประจำ",
      recInvalid: "ตรวจชื่อ ยอดเงิน และวันที่อีกครั้ง",
      recEnded: "สิ้นสุดแล้ว",
      recAutoShort: "อัตโนมัติ",
      confirmDeleteRec: "ลบรายการประจำนี้ไหม รายการที่บันทึกไปแล้วจะยังอยู่",
      schedWeek: "ทุกสัปดาห์ {day}",
      schedWeekN: "ทุก {n} สัปดาห์ {day}",
      schedMonth: "ทุกเดือน วันที่ {day}",
      schedMonthN: "ทุก {n} เดือน วันที่ {day}",
      schedYear: "ทุกปี วันที่ {date}",
      schedYearN: "ทุก {n} ปี วันที่ {date}",
      close: "ปิด",
      noCustomCategories: "ยังไม่มีหมวดกำหนดเอง เพิ่มได้ด้านบน",
      noKeywords: "ไม่มีคำสำคัญ",

      // Budgets
      monthlyBudgets: "งบประมาณรายเดือน",
      comparedThisMonth: "เทียบกับการใช้จ่ายเดือนนี้",
      limitPerMonth: "วงเงิน/เดือน",
      set: "ตั้ง",
      onTrack: "ในงบ",
      nearLimit: "ใกล้เกินงบ",
      overBudget: "เกินงบ",
      spent: "ใช้ไป",
      limit: "วงเงิน",
      noBudgets: "ยังไม่มีงบ ตั้งได้ด้านบนเพื่อจำกัดการใช้จ่าย",
      remove: "ลบ",

      // Trend chart
      spendingTrend: "แนวโน้มการใช้จ่าย",
      noTransactionsYet: "ยังไม่มีรายการ",

      // Category breakdown
      expensesByCategory: "รายจ่ายตามหมวด",
      noExpensesYet: "ยังไม่มีรายจ่าย",

      // Transaction history
      transactionHistory: "ประวัติรายการ",
      clearAll: "ล้างทั้งหมด",
      searchPlaceholder: "🔍 ค้นหารายละเอียด…",
      allTypes: "ทุกประเภท",
      allCategories: "ทุกหมวด",
      dateRange: "ช่วงวันที่",
      resetFilters: "รีเซ็ตตัวกรอง",
      noTransactionsYet2: "ยังไม่มีรายการ เพิ่มได้ด้านบน",
      noMatch: "ไม่มีรายการที่ตรงตัวกรอง",
      deleteTransaction: "ลบรายการ",

      // Table headers
      thDate: "วันที่",
      thDescription: "รายละเอียด",
      thCategory: "หมวด",
      thAmount: "จำนวน",

      // Footer
      footerNote: "ข้อมูลเก็บในเบราว์เซอร์ของคุณ (LocalStorage) ไม่ส่งออกไปไหน",
      footerNoteCloud: "ข้อมูลเก็บในเบราว์เซอร์และซิงก์ขึ้นคลาวด์ (Supabase) เฉพาะบัญชีของคุณ",

      // Dynamic messages
      added: "เพิ่มแล้ว:",
      parsedAs: "จับเป็น",
      noAmountHint: " ไม่พบจำนวนเงิน — กรุณากรอกด้านล่างแล้วกด \"เพิ่มรายการ\"",
      pleaseType: "กรุณาพิมพ์เช่น 'Spent 150 on lunch'",
      budgetSet: "ตั้งงบ {cat} = {amount}/เดือน",
      budgetChooseCat: "กรุณาเลือกหมวด",
      budgetPositive: "กรุณาใส่จำนวนบวก",
      catSaved: "บันทึกหมวด \"{name}\" แล้ว",
      catEnterName: "กรุณาใส่ชื่อหมวด",
      catExists: "หมวดนี้มีอยู่แล้ว แก้ไขแทนได้",
      importSuccess: "นำเข้า {count} รายการ ({mode})",
      noTransactionsExport: "ไม่มีรายการให้ส่งออก",
      confirmDeleteAll: "ลบรายการทั้งหมด? ย้อนกลับไม่ได้",
      confirmDeleteCat: "ลบหมวด \"{name}\"? รายการเดิมยังเก็บชื่อหมวดเดิม",
      transaction: "รายการ",
      transactions: "รายการ",
      showing: "แสดง {shown} จาก {total}",
      noTransactionsAdd: "ยังไม่มีรายการ เพิ่มได้ด้านบน",

      // Session timeout
      sessionExpired: "เซสชันหมดอายุเพราะไม่ได้ใช้งาน กรุณาเข้าสู่ระบบอีกครั้ง",
      sessionWarning: "จะออกจากระบบใน {minutes} นาทีเพราะไม่ได้ใช้งาน คลิกเพื่อยังใช้งานต่อ",
      staySignedIn: "ยังใช้งานต่อ",
      appearance: "การแสดงผล",
      modeAuto: "อัตโนมัติ",
      modeLight: "สว่าง",
      modeDark: "มืด",
      amountInvalid: "กรอกจำนวนเงินที่มากกว่า 0",
      searchLabel: "ค้นหารายละเอียด",
      filterTypeLabel: "กรองตามประเภท",
      filterCategoryLabel: "กรองตามหมวด",
      dateFrom: "ตั้งแต่วันที่",
      dateTo: "ถึงวันที่",
      importModeLabel: "วิธีนำเข้า",
      categoryColor: "สีหมวดหมู่",
      trendChartLabel: "กราฟแนวโน้มการใช้จ่าย {from} ถึง {to}: รายรับ {income} รายจ่าย {expense}",
      txDeletedElsewhere: "รายการนี้ถูกลบจากอุปกรณ์อื่นแล้ว จึงบันทึกการแก้ไขไม่ได้",
      sessionTimer: "ออกอัตโนมัติใน {time}",

      // Tab labels
      tabDashboard: "แดชบอร์ด",
      tabTransactions: "รายการ",
      tabBudgets: "งบประมาณ",
      tabSettings: "ตั้งค่า"
    }
  };

  function detectLang() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved && LANGS.indexOf(saved) !== -1) return saved;
    } catch (e) { /* ignore */ }
    var nav = (typeof navigator !== "undefined" && navigator.language) || "en";
    var base = nav.toLowerCase().slice(0, 2);
    return LANGS.indexOf(base) !== -1 ? base : "en";
  }

  function getLang() { return lang; }

  function setLang(newLang) {
    if (LANGS.indexOf(newLang) === -1) newLang = "en";
    lang = newLang;
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) { /* ignore */ }
    applyTranslations();
  }

  // Translate a key, with optional {placeholder} interpolation.
  function t(key, params) {
    var dict = STRINGS[lang] || STRINGS.en;
    var str = dict[key];
    if (str === undefined) str = (STRINGS.en[key] !== undefined ? STRINGS.en[key] : key);
    if (params) {
      Object.keys(params).forEach(function (k) {
        str = str.split("{" + k + "}").join(params[k]);
      });
    }
    return str;
  }

  // Walk the DOM and apply translations to elements with data-i18n /
  // data-i18n-placeholder attributes. Also set <html lang>: the Thai font
  // rules (:lang(th)) and screen readers read it, and on page load this is
  // the only i18n call app.js makes.
  function applyTranslations() {
    if (typeof document === "undefined") return;
    document.documentElement.lang = lang;
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      nodes[i].textContent = t(key);
    }
    var phNodes = document.querySelectorAll("[data-i18n-placeholder]");
    for (var j = 0; j < phNodes.length; j++) {
      var pkey = phNodes[j].getAttribute("data-i18n-placeholder");
      phNodes[j].setAttribute("placeholder", t(pkey));
    }
    // Accessible names for fields with no visible label.
    var alNodes = document.querySelectorAll("[data-i18n-aria-label]");
    for (var k = 0; k < alNodes.length; k++) {
      alNodes[k].setAttribute("aria-label", t(alNodes[k].getAttribute("data-i18n-aria-label")));
    }
  }

  // Initialize from saved/browser language.
  lang = detectLang();

  return {
    t: t,
    getLang: getLang,
    setLang: setLang,
    applyTranslations: applyTranslations,
    LANGS: LANGS
  };
});
