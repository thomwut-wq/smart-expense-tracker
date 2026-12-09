/* Smart Expense Tracker — UI logic and LocalStorage persistence. */
(function () {
  "use strict";

  var Auth = window.ExpenseAuth;
  var I18n = window.I18n;
  var t = I18n.t;
  var Theme = window.Theme;
  var Sync = window.Sync || null;
  var currentTab = "dashboard";
  var STORAGE_KEY = "smart-expense-tracker:transactions"; // overwritten per user
  var BUDGETS_KEY = "smart-expense-tracker:budgets"; // overwritten per user
  var CATEGORIES_KEY = "smart-expense-tracker:categories"; // overwritten per user
  var Parser = window.ExpenseParser;
  var TxEdit = window.TxEdit;
  var Recurring = window.Recurring;
  var RECURRING_KEY = "smart-expense-tracker:recurring"; // overwritten per user
  var CATEGORIES = Parser.CATEGORIES;

  // Default colors used for category bars (Tailwind-ish hex values).
  var DEFAULT_CATEGORY_COLORS = {
    Food: "#f97316",
    Travel: "#0ea5e9",
    Bills: "#ef4444",
    Shopping: "#a855f7",
    Entertainment: "#ec4899",
    Health: "#10b981",
    Income: "#22c55e",
    Other: "#64748b"
  };
  // Active colors map (merged with user-defined colors at runtime).
  var CATEGORY_COLORS = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_COLORS));

  // Custom categories: { name: { color, keywords: [..] } }
  var customCategories = {};

  var state = { transactions: [], budgets: {}, recurring: [], dueCards: [] };
  // Report state: 'week' | 'month', offset 0 = current period, -1 = previous, …
  var report = { period: "month", offset: 0 };
  // Table filter state.
  var filters = { search: "", type: "", category: "", from: "", to: "" };

  // ---- Persistence (via Sync layer — falls back to LocalStorage) --------
  function load() {
    if (Sync) {
      state.transactions = Sync.loadTransactions();
    } else {
      try {
        var raw = localStorage.getItem(STORAGE_KEY);
        state.transactions = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(state.transactions)) state.transactions = [];
      } catch (e) {
        state.transactions = [];
      }
    }
  }

  function save() {
    if (Sync) {
      Sync.saveTransactions(state.transactions);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state.transactions));
      } catch (e) {
        /* storage full or unavailable — ignore */
      }
    }
  }

  // ---- Budget persistence ------------------------------------------------
  function loadBudgets() {
    if (Sync) {
      state.budgets = Sync.loadBudgets();
    } else {
      try {
        var raw = localStorage.getItem(BUDGETS_KEY);
        state.budgets = raw ? JSON.parse(raw) : {};
        if (!state.budgets || typeof state.budgets !== "object") state.budgets = {};
      } catch (e) {
        state.budgets = {};
      }
    }
  }

  function saveBudgets() {
    if (Sync) {
      Sync.saveBudgets(state.budgets);
    } else {
      try {
        localStorage.setItem(BUDGETS_KEY, JSON.stringify(state.budgets));
      } catch (e) {
        /* ignore */
      }
    }
  }

  // ---- Custom categories -------------------------------------------------
  function loadCustomCategories() {
    if (Sync) {
      customCategories = Sync.loadCategories();
    } else {
      try {
        var raw = localStorage.getItem(CATEGORIES_KEY);
        customCategories = raw ? JSON.parse(raw) : {};
        if (!customCategories || typeof customCategories !== "object") customCategories = {};
      } catch (e) {
        customCategories = {};
      }
    }
    applyCustomCategories();
  }

  function saveCustomCategories() {
    if (Sync) {
      Sync.saveCategories(customCategories);
    } else {
      try {
        localStorage.setItem(CATEGORIES_KEY, JSON.stringify(customCategories));
      } catch (e) {
        /* ignore */
      }
    }
  }

  // Merge custom colors + keywords into the active maps and the parser.
  // A custom colour goes into style="background:...": accept #hex only, so
  // a tampered or synced value cannot break out of the attribute.
  function safeColor(c) {
    return typeof c === "string" && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : null;
  }

  function applyCustomCategories() {
    // Reset to defaults, then overlay custom.
    CATEGORY_COLORS = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_COLORS));
    var keywordMap = JSON.parse(JSON.stringify(Parser.CATEGORIES.reduce(function (acc, c) {
      if (c !== "Other") acc[c] = [];
      return acc;
    }, {})));
    // We need the default keywords — read them from the parser's defaults by
    // parsing a known phrase per category is unreliable, so we keep a copy of
    // the default keyword map here as well.
    Object.keys(DEFAULT_KEYWORDS).forEach(function (cat) {
      keywordMap[cat] = DEFAULT_KEYWORDS[cat].slice();
    });
    // Overlay custom categories.
    Object.keys(customCategories).forEach(function (cat) {
      var entry = customCategories[cat] || {};
      if (safeColor(entry.color)) CATEGORY_COLORS[cat] = safeColor(entry.color);
      keywordMap[cat] = Array.isArray(entry.keywords) ? entry.keywords.slice() : [];
    });
    // Update the parser with the merged keyword map.
    Parser.setCategoryKeywords(keywordMap);
    // Update the CATEGORIES list used by selects.
    CATEGORIES = Parser.getCategories();
  }

  // Default keywords mirrored from parser.js (so we can merge custom + defaults).
  // Kept in sync manually with parser.js DEFAULT_CATEGORY_KEYWORDS.
  var DEFAULT_KEYWORDS = {
    Food: ["food", "lunch", "dinner", "breakfast", "brunch", "snack", "snacks",
      "coffee", "tea", "restaurant", "cafe", "groceries", "grocery", "meal",
      "drinks", "drink", "pizza", "burger", "eat", "eating", "ate",
      "ข้าว", "กิน", "อาหาร", "เที่ยง", "เย็น", "เช้า", "ขนม", "กาแฟ",
      "ชา", "ร้านอาหาร", "ของกิน", "เครื่องดื่ม", "ดื่ม",
      "ส้มตำ", "ก๋วยเตี๋ยว", "ผัดไทย", "หมูกระทะ", "ชาบู", "บุฟเฟ่ต์"],
    Travel: ["travel", "trip", "taxi", "grab", "uber", "bus", "train", "flight",
      "flights", "fuel", "gas", "petrol", "parking", "transport", "transit",
      "hotel", "airbnb", "ticket", "tickets", "metro", "bts", "mrt",
      "เดินทาง", "ท่องเที่ยว", "แท็กซี่", "รถเมล์", "รถไฟ", "เครื่องบิน",
      "น้ำมัน", "จอดรถ", "โรงแรม", "ตั๋ว", "มอเตอร์ไซค์", "รถ", "บิทีเอส", "เอ็มอาร์ที"],
    Bills: ["bill", "bills", "rent", "electricity", "electric", "water", "internet",
      "wifi", "phone", "mobile", "utilities", "utility", "subscription",
      "insurance", "loan", "mortgage", "tax", "taxes",
      "บิล", "ค่าเช่า", "เช่า", "ค่าไฟ", "ไฟ", "ค่าน้ำ", "น้ำ", "ค่าเน็ต",
      "อินเทอร์เน็ต", "โทรศัพท์", "ค่าโทร", "สมัครสมาชิก", "ประกัน", "กู้",
      "ภาษี", "ผ่อน", "ค่าบริการ"],
    Shopping: ["shopping", "clothes", "clothing", "shoes", "shirt", "dress", "amazon",
      "lazada", "shopee", "gadget", "gadgets", "electronics", "laptop",
      "phone case", "gift", "gifts",
      "ช้อป", "ช้อปปิ้ง", "เสื้อผ้า", "เสื้อ", "กางเกง", "รองเท้า", "ชุด",
      "ของใช้", "ของ", "แกดเจ็ต", "อิเล็กทรอนิกส์", "แล็ปท็อป", "โน้ตบุ๊ก",
      "ของขวัญ", "ลาซาด้า", "ช้อปปี้"],
    Entertainment: ["movie", "movies", "cinema", "netflix", "spotify", "game", "games",
      "gaming", "concert", "party", "entertainment", "bar", "club",
      "หนัง", "ภาพยนตร์", "โรงหนัง", "เกม", "เล่นเกม", "คอนเสิร์ต",
      "ปาร์ตี้", "บาร์", "คลับ", "เครื่องเล่น", "สิ่งบันเทิง"],
    Health: ["health", "doctor", "hospital", "clinic", "medicine", "pharmacy",
      "gym", "fitness", "dentist", "medical",
      "สุขภาพ", "หมอ", "โรงพยาบาล", "คลินิก", "ยา", "ร้านขายยา",
      "ฟิตเนส", "ยิม", "จิตแพทย์", "ทันตแพทย์", "ฟัน", "เช็คอัป"],
    Income: ["salary", "freelance", "freelancing", "bonus", "refund", "refunded",
      "income", "paycheck", "dividend", "dividends", "interest", "sold",
      "sale", "wage", "wages", "commission", "tip", "tips", "gift",
      "ot", "overtime", "oncall", "on-call", "on call",
      "เงินเดือน", "เงิน", "รายได้", "โบนัส", "คอมมิชชั่น", "ดิวิเดนด์",
      "เงินปันผล", "เฟรแลนซ์", "ขาย", "รับ", "ได้รับ", "โอที",
      "ออนคอล", "ทิป", "เครดิต", "เงินคืน"]
  };

  // ---- Helpers -----------------------------------------------------------
  function formatMoney(n) {
    return Number(n).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, {
      day: "2-digit", month: "short", year: "numeric"
    });
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function el(id) { return document.getElementById(id); }

  // ---- Mutations ---------------------------------------------------------
  function addTransaction(tx) {
    state.transactions.unshift({
      id: uid(),
      type: tx.type,
      amount: Math.abs(Number(tx.amount)) || 0,
      category: tx.category || "Other",
      description: tx.description || "",
      date: tx.date || new Date().toISOString()
    });
    TxEdit.sortByDateDesc(state.transactions);
    save();
    render();
  }

  function deleteTransaction(id) {
    state.transactions = state.transactions.filter(function (t) {
      return t.id !== id;
    });
    save();
    if (Sync) Sync.deleteTransactionRemote(id);
    render();
  }

  // Replace a transaction with its edited copy. "missing" means the row was
  // removed meanwhile (deleted on another device and pulled in). `original`
  // is the row as the form was filled from it: fields the form left alone
  // keep any change another device made since (TxEdit.mergeEdit).
  function updateTransaction(id, fields, original) {
    var index = -1;
    for (var i = 0; i < state.transactions.length; i++) {
      if (state.transactions[i].id === id) { index = i; break; }
    }
    if (index === -1) return "missing";
    var current = state.transactions[index];
    if (original) fields = TxEdit.mergeEdit(original, current, fields);
    var edited = TxEdit.applyEdit(current, fields);
    if (!edited) return "invalid";
    state.transactions[index] = edited;
    TxEdit.sortByDateDesc(state.transactions);
    save();
    render();
    return "ok";
  }

  // ---- Recurring items ---------------------------------------------------
  function loadRecurring() {
    if (Sync) {
      state.recurring = Sync.loadRecurring();
      return;
    }
    try {
      var list = JSON.parse(localStorage.getItem(RECURRING_KEY) || "[]");
      state.recurring = Array.isArray(list) ? list : [];
    } catch (e) {
      state.recurring = [];
    }
  }

  // changedIds: the items to upload; omit to upload all of them.
  function saveRecurring(changedIds) {
    if (Sync) {
      Sync.saveRecurring(state.recurring, changedIds);
      return;
    }
    try {
      localStorage.setItem(RECURRING_KEY, JSON.stringify(state.recurring));
    } catch (e) { /* storage full or unavailable — ignore */ }
  }

  function findRecurring(id) {
    for (var i = 0; i < state.recurring.length; i++) {
      if (state.recurring[i].id === id) return i;
    }
    return -1;
  }

  // Add what automatic items owe and refresh the due cards. Safe to run
  // any time: occurrences already dealt with are never added again.
  function runRecurring() {
    if (!Recurring) return;
    var result = Recurring.runDue(state.recurring, state.transactions, Recurring.todayLocal());
    var changedIds = [];
    result.items.forEach(function (item, i) {
      if (item !== state.recurring[i]) changedIds.push(item.id);
    });
    if (changedIds.length) {
      state.recurring = result.items;
      saveRecurring(changedIds);
    }
    state.dueCards = result.cards;
    if (result.added.length) {
      var have = {};
      state.transactions.forEach(function (t) { have[t.id] = true; });
      result.added.forEach(function (t) {
        if (!have[t.id]) state.transactions.push(t);
      });
      TxEdit.sortByDateDesc(state.transactions);
      save();
      render();
    } else {
      renderDueCard();
    }
    if (currentTab === "settings") renderRecurringList();
  }

  // Mark one occurrence done; with an amount, also record its transaction.
  function resolveDue(itemId, date, amount) {
    var index = findRecurring(itemId);
    if (index === -1) return;
    var item = state.recurring[index];
    if (amount !== undefined) {
      var tx = Recurring.toTransaction(item, date, amount);
      if (!state.transactions.some(function (t) { return t.id === tx.id; })) {
        state.transactions.push(tx);
        TxEdit.sortByDateDesc(state.transactions);
        save();
      }
    }
    state.recurring[index] = Recurring.markDone(item, date);
    saveRecurring([itemId]);
    state.dueCards = state.dueCards.filter(function (c) {
      return !(c.itemId === itemId && c.date === date);
    });
    el("dueStatus").textContent = t(amount !== undefined ? "recordedToast" : "skippedToast", { name: item.name });
    render();
  }

  function dayToLocalISO(day) { return day + "T12:00:00"; }

  function dateLocale() { return I18n.getLang() === "th" ? "th-TH" : "en-GB"; }

  // "Every month on day 5", "ทุก 2 สัปดาห์ วันศุกร์", …
  function describeSchedule(item) {
    var start = new Date(dayToLocalISO(item.startDate));
    var n = item.interval || 1;
    var many = n > 1 ? "N" : "";
    if (item.frequency === "week") {
      return t("schedWeek" + many, { n: n, day: start.toLocaleDateString(dateLocale(), { weekday: "long" }) });
    }
    if (item.frequency === "year") {
      return t("schedYear" + many, { n: n, date: start.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" }) });
    }
    return t("schedMonth" + many, { n: n, day: Number(item.startDate.slice(8, 10)) });
  }

  function renderRecurringList() {
    var list = el("recurringList");
    if (!list) return;
    if (!state.recurring.length) {
      list.innerHTML = '<li class="py-3 text-sm text-muted">' + escapeHtml(t("recNone")) + '</li>';
      return;
    }
    var rows = state.recurring.map(function (item) {
      return { item: item, next: Recurring.nextDue(item) };
    }).sort(function (a, b) {
      if (a.next === b.next) return String(a.item.name).localeCompare(String(b.item.name));
      if (!a.next) return 1;
      if (!b.next) return -1;
      return a.next < b.next ? -1 : 1;
    });
    list.innerHTML = rows.map(function (row) {
      var item = row.item;
      var isIncome = item.type === "income";
      var amount = item.fixed
        ? '<span class="font-bold ' + (isIncome ? "text-positive-700" : "text-negative-700") + '">' +
            (isIncome ? "+" : "-") + formatMoney(item.amount) + '</span>'
        : '<span class="text-sm font-semibold text-muted">' + escapeHtml(t("varies")) + '</span>';
      var next = row.next
        ? t("recNext", { date: formatDate(dayToLocalISO(row.next)) })
        : t("recEnded");
      return (
        '<li>' +
          '<button type="button" data-rec-id="' + escapeHtml(item.id) + '" class="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2 py-3 text-left transition hover:bg-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">' +
            '<span class="min-w-0 flex-1">' +
              '<span class="block truncate font-semibold text-ink-2">' + escapeHtml(item.name) +
                (item.auto ? ' <span class="ml-1 rounded-full bg-accent-100 px-2 py-0.5 align-middle text-[11px] font-bold text-accent-fg">' + escapeHtml(t("recAutoShort")) + '</span>' : '') +
              '</span>' +
              '<span class="block text-xs text-muted">' + escapeHtml(describeSchedule(item)) + ' · ' + escapeHtml(next) + '</span>' +
            '</span>' +
            amount +
          '</button>' +
        '</li>'
      );
    }).join("");
  }

  // ---- Recurring dialog --------------------------------------------------
  var editingRecurringId = null;

  function recurringFormValues() {
    return {
      name: el("recName").value,
      type: el("recTypeIncome").checked ? "income" : "expense",
      category: el("recCategory").value,
      interval: el("recInterval").value,
      frequency: el("recFrequency").value,
      startDate: el("recStart").value,
      endDate: el("recEnd").value,
      fixed: el("recFixed").checked,
      amount: el("recAmount").value,
      auto: el("recAuto").checked
    };
  }

  function syncRecurringForm() {
    var fixed = el("recFixed").checked;
    el("recAuto").disabled = !fixed;
    if (!fixed) el("recAuto").checked = false;
    el("recInterval").max = el("recFrequency").value === "week" ? "52" : "12";
    // Backfill only applies to a new item: an edited schedule restarts today.
    var note = "";
    if (!editingRecurringId) {
      var values = recurringFormValues();
      values.fixed = true; values.amount = "1"; values.name = values.name || "x";
      var draft = Recurring.normalize(values);
      if (draft) {
        var today = Recurring.todayLocal();
        var past = Recurring.pending(draft, today, {}).filter(function (d) { return d < today; }).length;
        if (past) note = t("recBackfill", { count: past });
      }
    }
    el("recBackfill").textContent = note;
    el("recBackfill").classList.toggle("hidden", !note);
  }

  function openRecurringDialog(id) {
    var index = id ? findRecurring(id) : -1;
    var item = index === -1 ? null : state.recurring[index];
    editingRecurringId = item ? item.id : null;
    el("recurringDialogTitle").textContent = t(item ? "editRecurring" : "addRecurring");
    el("recCategory").innerHTML = CATEGORIES.map(function (c) {
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    }).join("");
    el("recName").value = item ? item.name : "";
    el(item && item.type === "income" ? "recTypeIncome" : "recTypeExpense").checked = true;
    el("recCategory").value = item ? item.category : (CATEGORIES.indexOf("Bills") !== -1 ? "Bills" : CATEGORIES[0]);
    el("recInterval").value = item ? item.interval : 1;
    el("recFrequency").value = item ? item.frequency : "month";
    el("recStart").value = item ? item.startDate : Recurring.todayLocal();
    el("recEnd").value = item && item.endDate ? item.endDate : "";
    el("recFixed").checked = item ? !!item.fixed : true;
    el("recAmount").value = item && item.amount != null ? item.amount : "";
    el("recAuto").checked = item ? !!item.auto : false;
    el("recurringDelete").classList.toggle("hidden", !item);
    el("recError").classList.add("hidden");
    syncRecurringForm();
    el("recurringDialog").showModal();
    placeSessionWarning();
    el("recName").focus();
  }

  function closeRecurringDialog() {
    var dialog = el("recurringDialog");
    if (dialog.open) dialog.close();
  }

  function handleRecurringSubmit(e) {
    e.preventDefault();
    var values = recurringFormValues();
    var index = editingRecurringId ? findRecurring(editingRecurringId) : -1;
    var old = index === -1 ? null : state.recurring[index];
    if (old) {
      values.id = old.id;
      values.handledThrough = old.handledThrough;
      values.doneDates = old.doneDates;
    }
    var item = Recurring.normalize(values);
    if (!item) {
      el("recError").classList.remove("hidden");
      (values.name.trim() ? el("recAmount") : el("recName")).focus();
      return;
    }
    if (old) {
      item = Recurring.reschedule(old, item, Recurring.todayLocal());
      state.recurring[index] = item;
    } else {
      state.recurring.push(item);
    }
    saveRecurring([item.id]);
    closeRecurringDialog();
    runRecurring();
    renderRecurringList();
  }

  function bindRecurringDialog() {
    var dialog = el("recurringDialog");
    el("addRecurringBtn").addEventListener("click", function () { openRecurringDialog(); });
    el("recurringList").addEventListener("click", function (e) {
      var button = e.target.closest ? e.target.closest("button[data-rec-id]") : null;
      if (button) openRecurringDialog(button.getAttribute("data-rec-id"));
    });
    el("recurringForm").addEventListener("submit", handleRecurringSubmit);
    ["recFixed", "recFrequency", "recInterval", "recStart", "recEnd"].forEach(function (id) {
      el(id).addEventListener("change", syncRecurringForm);
    });
    el("recurringForm").addEventListener("input", function () { el("recError").classList.add("hidden"); });
    el("recurringDialogClose").addEventListener("click", closeRecurringDialog);
    el("recurringCancel").addEventListener("click", closeRecurringDialog);
    el("recurringDelete").addEventListener("click", function () {
      if (!editingRecurringId || !window.confirm(t("confirmDeleteRec"))) return;
      var id = editingRecurringId;
      state.recurring = state.recurring.filter(function (it) { return it.id !== id; });
      saveRecurring([]);
      if (Sync) Sync.deleteRecurringRemote(id);
      closeRecurringDialog();
      runRecurring();
      renderRecurringList();
    });
    // Backdrop click closes, unless the press started inside (see bindTxDialog).
    var pressedOnBackdrop = false;
    dialog.addEventListener("pointerdown", function (e) { pressedOnBackdrop = e.target === dialog; });
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog && pressedOnBackdrop) closeRecurringDialog();
      pressedOnBackdrop = false;
    });
    el("recurringDialog").addEventListener("close", placeSessionWarning);
    dialog.addEventListener("close", function () {
      var back = editingRecurringId &&
        el("recurringList").querySelector('button[data-rec-id="' + editingRecurringId.replace(/"/g, "") + '"]');
      (back || el("addRecurringBtn")).focus();
    });
  }

  var dueSignature = "";
  function renderDueCard() {
    var section = el("dueSection");
    if (!section) return;
    var cards = state.dueCards || [];
    // Rebuild only when the cards change, so typing in an amount is not
    // wiped by an unrelated re-render.
    var signature = I18n.getLang() + "|" + JSON.stringify(cards);
    if (signature === dueSignature) return;
    dueSignature = signature;
    section.classList.toggle("hidden", cards.length === 0);
    el("dueCount").textContent = cards.length ? String(cards.length) : "";
    el("dueList").innerHTML = cards.map(function (card, i) {
      var isIncome = card.type === "income";
      var amountHtml;
      if (card.fixed) {
        amountHtml = '<span class="font-bold ' + (isIncome ? "text-positive-700" : "text-negative-700") + '">' +
          (isIncome ? "+" : "-") + formatMoney(card.amount) + '</span>';
      } else {
        amountHtml =
          '<label class="sr-only" for="dueAmount' + i + '">' + escapeHtml(t("dueAmountLabel", { name: card.name })) + '</label>' +
          '<input id="dueAmount' + i + '" type="text" inputmode="decimal" autocomplete="off" aria-describedby="dueError' + i + '"' +
            ' value="' + (card.amount == null ? "" : escapeHtml(String(card.amount))) + '" placeholder="0.00"' +
            ' class="w-28 rounded-xl border-2 border-line bg-sunken/50 px-3 py-2 text-right text-base transition focus:border-accent-600 focus:bg-surface focus:outline-none focus:ring-4 focus:ring-accent-100 aria-[invalid=true]:border-negative-400 sm:text-sm" />';
      }
      return (
        '<li class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3" data-item="' + escapeHtml(card.itemId) + '" data-date="' + escapeHtml(card.date) + '" data-index="' + i + '">' +
          '<div class="min-w-0 flex-1 basis-40">' +
            '<p class="truncate font-semibold text-ink-2">' + escapeHtml(card.name) + '</p>' +
            '<p class="text-xs text-muted">' + escapeHtml(formatDate(dayToLocalISO(card.date))) + '</p>' +
          '</div>' +
          amountHtml +
          '<div class="flex gap-1">' +
            '<button type="button" data-due-action="record" class="min-h-[44px] rounded-xl bg-gradient-to-r from-ink-2 to-ink px-4 text-sm font-bold text-surface shadow-soft transition hover:from-ink-3 hover:to-ink-2 active:scale-[0.98]">' + escapeHtml(t("record")) + '</button>' +
            '<button type="button" data-due-action="skip" class="min-h-[44px] rounded-xl px-4 text-sm font-semibold text-muted transition hover:bg-subtle">' + escapeHtml(t("skip")) + '</button>' +
          '</div>' +
          '<p id="dueError' + i + '" role="alert" class="hidden w-full text-xs font-semibold text-negative-700">' + escapeHtml(t("amountInvalid")) + '</p>' +
        '</li>'
      );
    }).join("");
  }

  function bindDueList() {
    el("dueList").addEventListener("click", function (e) {
      var button = e.target.closest ? e.target.closest("button[data-due-action]") : null;
      if (!button) return;
      var row = button.closest("li");
      var index = Number(row.getAttribute("data-index"));
      var card = state.dueCards[index];
      if (!card) return;
      if (button.getAttribute("data-due-action") === "skip") {
        resolveDue(card.itemId, card.date);
        return;
      }
      var amount = card.amount;
      if (!card.fixed) {
        var input = el("dueAmount" + index);
        amount = Number(String(input.value).replace(/,/g, "").trim());
        var ok = input.value.trim() !== "" && isFinite(amount) && amount > 0;
        input.setAttribute("aria-invalid", ok ? "false" : "true");
        el("dueError" + index).classList.toggle("hidden", ok);
        if (!ok) { input.focus(); return; }
      }
      resolveDue(card.itemId, card.date, amount);
    });
    el("dueList").addEventListener("input", function (e) {
      if (e.target.tagName !== "INPUT") return;
      e.target.setAttribute("aria-invalid", "false");
      var err = el(e.target.getAttribute("aria-describedby"));
      if (err) err.classList.add("hidden");
    });
  }

  // ---- Edit dialog -------------------------------------------------------
  var txDialogRowIndex = 0; // position of the edited row, for focus after delete
  var txDialogOriginal = null; // the row as the form was filled from it

  function setAmountError(on) {
    if (on) el("eAmount").setAttribute("aria-invalid", "true");
    else el("eAmount").removeAttribute("aria-invalid");
    el("eAmountError").classList.toggle("hidden", !on);
  }

  // The row being edited was deleted on another device: say so in the
  // dialog and leave it open, so the user sees why nothing was saved.
  function showTxDeletedNotice() {
    var notice = el("txDialogNotice");
    notice.textContent = t("txDeletedElsewhere");
    notice.classList.remove("hidden");
  }

  function openTxDialog(id) {
    var tx = null;
    state.transactions.forEach(function (t) { if (t.id === id) tx = t; });
    if (!tx) return;
    var dialog = el("txDialog");
    var cat = el("eCategory");
    cat.innerHTML = el("fCategory").innerHTML;
    // A custom category deleted since this row was saved: keep it selectable
    // rather than silently switching the row to the first category.
    if (!Array.prototype.some.call(cat.options, function (o) { return o.value === tx.category; })) {
      var opt = document.createElement("option");
      opt.value = opt.textContent = tx.category;
      cat.appendChild(opt);
    }
    el("eType").value = tx.type;
    el("eAmount").value = tx.amount;
    setAmountError(false);
    el("txDialogNotice").classList.add("hidden");
    txDialogOriginal = tx;
    el("eDate").value = TxEdit.toDateInputValue(tx.date);
    cat.value = tx.category;
    el("eDescription").value = tx.description || "";
    el("txDialogClose").setAttribute("aria-label", t("close"));
    dialog.setAttribute("data-id", id);
    txDialogRowIndex = 0;
    var rows = el("txBody").querySelectorAll("tr[data-id]");
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].getAttribute("data-id") === id) { txDialogRowIndex = i; break; }
    }
    if (!dialog.open) dialog.showModal();
    placeSessionWarning();
    el("eAmount").focus();
  }

  function closeTxDialog() {
    var dialog = el("txDialog");
    if (dialog && dialog.open) dialog.close();
  }

  function handleTxEditSubmit(e) {
    e.preventDefault();
    var id = el("txDialog").getAttribute("data-id");
    var result = updateTransaction(id, {
      type: el("eType").value,
      amount: el("eAmount").value,
      date: el("eDate").value,
      category: el("eCategory").value,
      description: el("eDescription").value
    }, txDialogOriginal);
    if (result === "invalid") {
      setAmountError(true);
      el("eAmount").focus();
      return;
    }
    if (result === "missing") {
      showTxDeletedNotice();
      render();
      return;
    }
    closeTxDialog();
  }

  function bindTxDialog() {
    var dialog = el("txDialog");
    el("txEditForm").addEventListener("submit", handleTxEditSubmit);
    el("txDialog").addEventListener("close", placeSessionWarning);
    el("eAmount").addEventListener("input", function () {
      if (el("eAmount").getAttribute("aria-invalid") === "true") setAmountError(false);
    });
    el("txDialogClose").addEventListener("click", closeTxDialog);
    el("txDialogCancel").addEventListener("click", closeTxDialog);
    el("txDialogDelete").addEventListener("click", function () {
      if (!window.confirm(t("confirmDeleteTx"))) return;
      deleteTransaction(dialog.getAttribute("data-id"));
      closeTxDialog();
    });
    // A click on the dialog element itself is a click on the backdrop. Only
    // close when the press also started there: a text selection dragged out
    // of an input and released over the backdrop must not discard the edits.
    var pressedOnBackdrop = false;
    dialog.addEventListener("pointerdown", function (e) {
      pressedOnBackdrop = e.target === dialog;
    });
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog && pressedOnBackdrop) closeTxDialog();
      pressedOnBackdrop = false;
    });
    // Save and Delete re-render the table, so the row that opened the dialog
    // is gone by the time it closes; put focus back on its replacement.
    dialog.addEventListener("close", function () {
      focusRowButton(dialog.getAttribute("data-id"), txDialogRowIndex);
    });
    // Rows are re-rendered often, so listen once on the table body. The edit
    // button's click bubbles here too, so this one handler covers both.
    el("txBody").addEventListener("click", function (e) {
      var row = e.target.closest("tr[data-id]");
      if (row) openTxDialog(row.getAttribute("data-id"));
    });
  }

  // Focus the edit button of row `id`, or, if that row is gone (deleted or
  // filtered out), the row now at `index`, or the last row.
  function focusRowButton(id, index) {
    if (el("appScreen").classList.contains("hidden")) return;
    var buttons = el("txBody").querySelectorAll("button[data-edit-id]");
    if (buttons.length === 0) return;
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].getAttribute("data-edit-id") === id) { buttons[i].focus(); return; }
    }
    buttons[Math.min(Math.max(index, 0), buttons.length - 1)].focus();
  }

  // ---- Rendering ---------------------------------------------------------
  function render() {
    renderDueCard();
    renderSummary();
    renderTrendChart();
    renderChart();
    renderReport();
    renderBudgets();
    renderTable();
  }

  // ---- Trend line chart --------------------------------------------------
  function renderTrendChart() {
    var container = el("trendChart");
    if (state.transactions.length === 0) {
      container.innerHTML = '<p class="text-sm text-muted">' + t("noTransactionsYet") + '</p>';
      return;
    }

    // Bucket transactions by day (YYYY-MM-DD).
    var byDay = {};
    state.transactions.forEach(function (t) {
      var d = new Date(t.date);
      if (isNaN(d.getTime())) return;
      var key = d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, "0") + "-" +
        String(d.getDate()).padStart(2, "0");
      if (!byDay[key]) byDay[key] = { income: 0, expense: 0 };
      if (t.type === "income") byDay[key].income += t.amount;
      else byDay[key].expense += t.amount;
    });

    var days = Object.keys(byDay).sort();
    if (days.length === 0) {
      container.innerHTML = '<p class="text-sm text-muted">' + t("noTransactionsYet") + '</p>';
      return;
    }

    // Layout.
    var W = 640, H = 220;
    var padL = 56, padR = 16, padT = 12, padB = 28;
    var plotW = W - padL - padR;
    var plotH = H - padT - padB;

    var maxVal = 0;
    days.forEach(function (k) {
      maxVal = Math.max(maxVal, byDay[k].income, byDay[k].expense);
    });
    if (maxVal <= 0) maxVal = 1;
    // Round the y-axis up to a nice number.
    var niceMax = niceCeil(maxVal);

    var n = days.length;
    function xFor(i) {
      if (n === 1) return padL + plotW / 2;
      return padL + (plotW * i) / (n - 1);
    }
    function yFor(v) {
      return padT + plotH - (plotH * v) / niceMax;
    }

    function buildLine(field) {
      var pts = days.map(function (k, i) {
        return xFor(i) + "," + yFor(byDay[k][field]);
      });
      return pts.join(" ");
    }

    // Y gridlines (4 ticks: 0, 1/3, 2/3, max).
    var gridLines = "";
    var yTicks = [0, niceMax / 3, (2 * niceMax) / 3, niceMax];
    yTicks.forEach(function (v) {
      var y = yFor(v);
      gridLines += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' +
        (W - padR) + '" y2="' + y.toFixed(1) +
        '" class="stroke-line" stroke-width="1" />';
      gridLines += '<text x="' + (padL - 8) + '" y="' + (y + 3).toFixed(1) +
        '" text-anchor="end" font-size="10" class="fill-muted">' +
        formatMoney(v) + '</text>';
    });

    // X labels — thin out when there are many days.
    var xLabels = "";
    var step = Math.max(1, Math.ceil(n / 6));
    days.forEach(function (k, i) {
      if (i % step !== 0 && i !== n - 1) return;
      var x = xFor(i);
      var label = formatShortDate(k);
      xLabels += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) +
        '" text-anchor="middle" font-size="10" class="fill-muted">' +
        escapeHtml(label) + '</text>';
    });

    // For a single day, draw dots instead of a flat line so it's visible.
    var incomeSeries, expenseSeries;
    if (n === 1) {
      var cx = xFor(0);
      incomeSeries = '<circle cx="' + cx + '" cy="' + yFor(byDay[days[0]].income) +
        '" r="4" class="fill-positive-500" />';
      expenseSeries = '<circle cx="' + cx + '" cy="' + yFor(byDay[days[0]].expense) +
        '" r="4" class="fill-negative-500" />';
    } else {
      incomeSeries = '<polyline points="' + buildLine("income") +
        '" fill="none" class="stroke-positive-500" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />';
      expenseSeries = '<polyline points="' + buildLine("expense") +
        '" fill="none" class="stroke-negative-500" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />';
    }

    // A text alternative for screen readers: the period and its totals.
    var totalIn = 0, totalOut = 0;
    days.forEach(function (k) { totalIn += byDay[k].income; totalOut += byDay[k].expense; });
    var chartLabel = t("trendChartLabel", {
      from: formatShortDate(days[0]), to: formatShortDate(days[n - 1]),
      income: formatMoney(totalIn), expense: formatMoney(totalOut)
    });
    container.innerHTML =
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="w-full h-auto fade-in" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + escapeHtml(chartLabel) + '">' +
        gridLines +
        xLabels +
        expenseSeries +
        incomeSeries +
      '</svg>';
  }

  function niceCeil(v) {
    if (v <= 0) return 1;
    var pow = Math.pow(10, Math.floor(Math.log10(v)));
    var n = v / pow;
    var nice;
    if (n <= 1) nice = 1;
    else if (n <= 2) nice = 2;
    else if (n <= 5) nice = 5;
    else nice = 10;
    return nice * pow;
  }

  function formatShortDate(yyyymmdd) {
    var parts = yyyymmdd.split("-");
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
  }

  // ---- Reports / period summary ------------------------------------------
  // Returns { start, end, prevStart, prevEnd, label } as local-time Dates.
  // offset 0 = current period, -1 = previous, +1 = next, …
  function getPeriodRange(period, offset) {
    var now = new Date();
    var year = now.getFullYear();
    var month = now.getMonth();
    var start, end, prevStart, prevEnd, label;

    if (period === "week") {
      // Week starts on Monday.
      var day = now.getDay(); // 0=Sun … 6=Sat
      var diffToMon = (day + 6) % 7;
      var thisMon = new Date(year, month, now.getDate() - diffToMon);
      start = new Date(thisMon);
      start.setDate(start.getDate() + offset * 7);
      end = new Date(start);
      end.setDate(end.getDate() + 6);
      prevStart = new Date(start);
      prevStart.setDate(prevStart.getDate() - 7);
      prevEnd = new Date(start);
      prevEnd.setDate(prevEnd.getDate() - 1);
      var fmt = function (d) {
        return d.toLocaleDateString(undefined, { day: "2-digit", month: "short" });
      };
      label = fmt(start) + " – " + fmt(end);
    } else {
      // Month.
      start = new Date(year, month + offset, 1);
      end = new Date(year, month + offset + 1, 0);
      prevStart = new Date(year, month + offset - 1, 1);
      prevEnd = new Date(year, month + offset, 0);
      label = start.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    }

    // Normalize to start-of-day / end-of-day for comparisons.
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    prevStart.setHours(0, 0, 0, 0);
    prevEnd.setHours(23, 59, 59, 999);
    return { start: start, end: end, prevStart: prevStart, prevEnd: prevEnd, label: label };
  }

  function inRange(iso, from, to) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return false;
    return d >= from && d <= to;
  }

  function sumPeriod(from, to) {
    var income = 0, expense = 0;
    state.transactions.forEach(function (t) {
      if (!inRange(t.date, from, to)) return;
      if (t.type === "income") income += t.amount;
      else expense += t.amount;
    });
    return { income: income, expense: expense, balance: income - expense };
  }

  function deltaPercent(curr, prev) {
    if (prev === 0) return null; // can't compute
    return ((curr - prev) / Math.abs(prev)) * 100;
  }

  function renderDelta(elId, curr, prev, positiveIsGood) {
    var deltaEl = el(elId);
    var pct = deltaPercent(curr, prev);
    if (pct === null || pct === 0) {
      deltaEl.classList.add("hidden");
      return;
    }
    var up = pct > 0;
    // positiveIsGood: true → up is green; false → up is red.
    var color = (up === positiveIsGood) ? "text-positive-700" : "text-negative-700";
    var arrow = up ? "▲" : "▼";
    deltaEl.textContent = arrow + " " + Math.abs(pct).toFixed(1) + "% " + t("vsPrev");
    deltaEl.className = "text-xs font-bold " + color;
    deltaEl.classList.remove("hidden");
  }

  function renderReport() {
    var range = getPeriodRange(report.period, report.offset);
    el("reportRange").textContent = range.label;

    // Active tab styling.
    var weekTab = el("reportTabWeek");
    var monthTab = el("reportTabMonth");
    if (report.period === "week") {
      weekTab.className = "flex-1 rounded-xl bg-surface px-4 py-2 text-ink shadow-soft transition sm:flex-none";
      monthTab.className = "flex-1 rounded-xl px-4 py-2 text-ink-4 transition sm:flex-none";
    } else {
      weekTab.className = "flex-1 rounded-xl px-4 py-2 text-ink-4 transition sm:flex-none";
      monthTab.className = "flex-1 rounded-xl bg-surface px-4 py-2 text-ink shadow-soft transition sm:flex-none";
    }

    var cur = sumPeriod(range.start, range.end);
    var prev = sumPeriod(range.prevStart, range.prevEnd);

    el("reportIncome").textContent = formatMoney(cur.income);
    el("reportExpense").textContent = formatMoney(cur.expense);
    var balEl = el("reportBalance");
    balEl.textContent = formatMoney(cur.balance);
    balEl.className = "mt-2 text-2xl font-extrabold " +
      (cur.balance < 0 ? "text-negative-700" : "text-ink");

    // Deltas: income up = good, expense up = bad, balance up = good.
    renderDelta("reportIncomeDelta", cur.income, prev.income, true);
    renderDelta("reportExpenseDelta", cur.expense, prev.expense, false);
    renderDelta("reportBalanceDelta", cur.balance, prev.balance, true);

    // Top categories in period (expenses only).
    var catTotals = {};
    var grand = 0;
    state.transactions.forEach(function (t) {
      if (t.type !== "expense") return;
      if (!inRange(t.date, range.start, range.end)) return;
      catTotals[t.category] = (catTotals[t.category] || 0) + t.amount;
      grand += t.amount;
    });
    var cats = Object.keys(catTotals).sort(function (a, b) {
      return catTotals[b] - catTotals[a];
    });
    var topContainer = el("reportTopCategories");
    if (cats.length === 0 || grand === 0) {
      topContainer.innerHTML = '<p class="text-sm text-muted">' + t("noExpensesPeriod") + '</p>';
      return;
    }
    topContainer.innerHTML = cats.slice(0, 5).map(function (cat) {
      var amt = catTotals[cat];
      var pct = Math.round((amt / grand) * 100);
      var color = CATEGORY_COLORS[cat] || "#8b5cf6";
      return (
        '<div class="flex items-center gap-3">' +
          '<span class="inline-block h-3 w-3 shrink-0 rounded-full ring-2 ring-surface shadow-sm" style="background:' + color + '"></span>' +
          '<span class="w-24 shrink-0 text-sm font-semibold text-ink-3">' + escapeHtml(cat) + '</span>' +
          '<div class="h-2.5 flex-1 overflow-hidden rounded-full bg-subtle">' +
            '<div class="h-full rounded-full transition-all duration-500" style="width:' + pct + '%;background:' + color + '"></div>' +
          '</div>' +
          '<span class="w-28 shrink-0 text-right text-sm font-medium text-muted">' + formatMoney(amt) + ' (' + pct + '%)</span>' +
        '</div>'
      );
    }).join("");
  }

  // ---- Export / Import --------------------------------------------------
  function downloadFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 0);
  }

  function timestamp() {
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" +
      pad(d.getHours()) + pad(d.getMinutes());
  }

  function exportJSON() {
    if (state.transactions.length === 0) {
      window.alert(t("noTransactionsExport"));
      return;
    }
    var payload = {
      app: "smart-expense-tracker",
      version: 1,
      exportedAt: new Date().toISOString(),
      count: state.transactions.length,
      transactions: state.transactions
    };
    downloadFile("transactions-" + timestamp() + ".json",
      JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
  }

  function exportCSV() {
    if (state.transactions.length === 0) {
      window.alert(t("noTransactionsExport"));
      return;
    }
    downloadFile("transactions-" + timestamp() + ".csv",
      Csv.toCSV(state.transactions), "text/csv;charset=utf-8");
  }

  function normalizeTx(raw) {
    if (!raw || typeof raw !== "object") return null;
    var type = String(raw.type || "expense").toLowerCase();
    if (type !== "income" && type !== "expense") type = "expense";
    var amount = Math.abs(Number(raw.amount)) || 0;
    return {
      id: String(raw.id || uid()),
      type: type,
      amount: amount,
      category: raw.category || "Other",
      description: raw.description || "",
      date: raw.date || new Date().toISOString()
    };
  }

  function importFromJSON(text, mode) {
    var data;
    try { data = JSON.parse(text); } catch (e) {
      return { ok: false, error: "Invalid JSON file." };
    }
    var list = Array.isArray(data) ? data : data.transactions;
    if (!Array.isArray(list)) {
      return { ok: false, error: "No transactions array found in JSON." };
    }
    var incoming = list.map(normalizeTx).filter(Boolean);
    return applyImport(incoming, mode);
  }

  function importFromCSV(text, mode) {
    var rows = Csv.parseCSV(text).map(function (cells) { return cells.map(Csv.unguard); });
    if (rows.length < 2) {
      return { ok: false, error: "CSV file has no data rows." };
    }
    var header = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var idx = {};
    ["id", "date", "type", "amount", "category", "description"].forEach(function (k) {
      idx[k] = header.indexOf(k);
    });
    var incoming = [];
    for (var r = 1; r < rows.length; r++) {
      var cells = rows[r];
      if (cells.length === 1 && cells[0] === "") continue; // skip blank
      incoming.push(normalizeTx({
        id: idx.id >= 0 ? cells[idx.id] : "",
        date: idx.date >= 0 ? cells[idx.date] : "",
        type: idx.type >= 0 ? cells[idx.type] : "expense",
        amount: idx.amount >= 0 ? cells[idx.amount] : 0,
        category: idx.category >= 0 ? cells[idx.category] : "Other",
        description: idx.description >= 0 ? cells[idx.description] : ""
      }));
    }
    return applyImport(incoming, mode);
  }

  function applyImport(incoming, mode) {
    if (incoming.length === 0) {
      return { ok: false, error: "No valid transactions found in the file." };
    }
    if (mode === "replace") {
      state.transactions = incoming;
    } else {
      // Merge: dedupe by id, then prepend new ones.
      var existingIds = {};
      state.transactions.forEach(function (t) { existingIds[t.id] = true; });
      var fresh = incoming.filter(function (t) { return !existingIds[t.id]; });
      state.transactions = fresh.concat(state.transactions);
    }
    save();
    render();
    return { ok: true, count: incoming.length };
  }

  function showImportHint(message, ok) {
    var hint = el("importHint");
    hint.textContent = message;
    hint.className = "mt-3 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    hint.classList.remove("hidden");
  }

  function handleImportFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var mode = el("importMode").value;
    var reader = new FileReader();
    reader.onload = function () {
      var text = String(reader.result || "");
      var name = file.name.toLowerCase();
      var result;
      if (name.endsWith(".json")) {
        result = importFromJSON(text, mode);
      } else if (name.endsWith(".csv")) {
        result = importFromCSV(text, mode);
      } else {
        // Try to autodetect.
        result = text.trim().charAt(0) === "{" || text.trim().charAt(0) === "["
          ? importFromJSON(text, mode)
          : importFromCSV(text, mode);
      }
      if (!result.ok) {
        showImportHint(result.error, false);
      } else {
        showImportHint(t("importSuccess", { count: result.count, mode: mode }), true);
      }
    };
    reader.onerror = function () {
      showImportHint("Could not read the file.", false);
    };
    reader.readAsText(file);
    // Reset input so the same file can be chosen again later.
    e.target.value = "";
  }

  // ---- Budgets ----------------------------------------------------------
  // Spend for the current calendar month, per expense category.
  function currentMonthSpendByCategory() {
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    var end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
    var totals = {};
    state.transactions.forEach(function (t) {
      if (t.type !== "expense") return;
      var d = new Date(t.date);
      if (isNaN(d.getTime()) || d < start || d > end) return;
      totals[t.category] = (totals[t.category] || 0) + t.amount;
    });
    return totals;
  }

  function renderBudgets() {
    var container = el("budgetList");
    var cats = Object.keys(state.budgets);
    if (cats.length === 0) {
      container.innerHTML =
        '<p class="text-sm text-muted">' + t("noBudgets") + '</p>';
      return;
    }
    var spend = currentMonthSpendByCategory();
    container.innerHTML = cats.sort().map(function (cat) {
      var limit = Number(state.budgets[cat]) || 0;
      var spent = spend[cat] || 0;
      var pct = limit > 0 ? (spent / limit) * 100 : 0;
      var barPct = Math.min(pct, 100);
      var color, statusText, statusClass;
      if (pct >= 100) {
        color = "rgb(var(--negative-500))";
        statusText = t("overBudget");
        statusClass = "text-negative-700";
      } else if (pct >= 80) {
        color = "rgb(var(--warning-500))";
        statusText = t("nearLimit");
        statusClass = "text-warning-700";
      } else {
        color = "rgb(var(--positive-500))";
        statusText = t("onTrack");
        statusClass = "text-positive-700";
      }
      var catColor = CATEGORY_COLORS[cat] || "#64748b";
      return (
        '<div class="fade-in rounded-2xl bg-gradient-to-br from-sunken to-sunken/50 p-4 ring-1 ring-subtle">' +
          '<div class="flex items-center justify-between">' +
            '<span class="flex items-center gap-2 text-sm font-bold text-ink-2">' +
              '<span class="inline-block h-3 w-3 rounded-full ring-2 ring-surface shadow-sm" style="background:' + catColor + '"></span>' +
              escapeHtml(cat) +
            '</span>' +
            '<span class="rounded-full px-2.5 py-0.5 text-xs font-bold ' + statusClass + ' ' + (pct >= 100 ? 'bg-negative-50' : pct >= 80 ? 'bg-warning-50' : 'bg-positive-50') + '">' + statusText + '</span>' +
          '</div>' +
          '<div class="mt-3 h-3 w-full overflow-hidden rounded-full bg-subtle">' +
            '<div class="h-full rounded-full transition-all duration-500" style="width:' + barPct + '%;background:' + color + '"></div>' +
          '</div>' +
          '<div class="mt-2 flex items-center justify-between text-xs text-muted">' +
            '<span class="font-medium">' + t("spent") + ' ' + formatMoney(spent) + '</span>' +
            '<span class="font-medium">' + t("limit") + ' ' + formatMoney(limit) + ' (' + pct.toFixed(0) + '%)</span>' +
          '</div>' +
          '<div class="mt-2.5 text-right">' +
            '<button data-cat="' + escapeHtml(cat) + '" class="budget-del rounded-lg bg-negative-50 px-3 py-1.5 text-xs font-bold text-negative-700 transition hover:bg-negative-100">' + t("remove") + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    Array.prototype.forEach.call(container.querySelectorAll(".budget-del"), function (btn) {
      btn.addEventListener("click", function () {
        var cat = btn.getAttribute("data-cat");
        delete state.budgets[cat];
        saveBudgets();
        if (Sync) Sync.deleteBudgetRemote(cat);
        renderBudgets();
      });
    });
  }

  function showBudgetHint(message, ok) {
    var hint = el("budgetHint");
    hint.textContent = message;
    hint.className = "mt-3 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    hint.classList.remove("hidden");
  }

  function handleBudgetSubmit(e) {
    e.preventDefault();
    var cat = el("budgetCategory").value;
    var amount = parseFloat(el("budgetAmount").value);
    if (!cat) {
      showBudgetHint(t("budgetChooseCat"), false);
      return;
    }
    if (isNaN(amount) || amount <= 0) {
      showBudgetHint(t("budgetPositive"), false);
      el("budgetAmount").focus();
      return;
    }
    state.budgets[cat] = amount;
    saveBudgets();
    renderBudgets();
    el("budgetForm").reset();
    showBudgetHint(t("budgetSet", { cat: cat, amount: formatMoney(amount) }), true);
  }

  // ---- Custom categories UI ---------------------------------------------
  var editingCategory = null; // name when editing, null when adding

  function showCatHint(message, ok) {
    var hint = el("catHint");
    hint.textContent = message;
    hint.className = "mt-3 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    hint.classList.remove("hidden");
  }

  function renderCategoryList() {
    var container = el("categoryList");
    var names = Object.keys(customCategories).sort();
    if (names.length === 0) {
      container.innerHTML =
        '<p class="text-sm text-muted">' + t("noCustomCategories") + '</p>';
      return;
    }
    container.innerHTML = names.map(function (name) {
      var entry = customCategories[name] || {};
      var color = safeColor(entry.color) || CATEGORY_COLORS[name] || "#64748b";
      var kws = Array.isArray(entry.keywords) ? entry.keywords.join(", ") : "";
      return (
        '<div class="flex items-center justify-between rounded-2xl bg-gradient-to-br from-sunken to-sunken/50 p-3.5 ring-1 ring-subtle">' +
          '<div class="flex min-w-0 items-center gap-3">' +
            '<span class="inline-block h-4 w-4 shrink-0 rounded-full ring-2 ring-surface shadow-sm" style="background:' + color + '"></span>' +
            '<div class="min-w-0">' +
              '<p class="truncate text-sm font-bold text-ink-2">' + escapeHtml(name) + '</p>' +
              '<p class="truncate text-xs text-muted">' + escapeHtml(kws || t("noKeywords")) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="flex shrink-0 items-center gap-1.5">' +
            '<button data-edit="' + escapeHtml(name) + '" class="cat-edit rounded-lg bg-accent-50 px-2.5 py-1.5 text-xs font-bold text-accent-fg transition hover:bg-accent-100">' + t("edit") + '</button>' +
            '<button data-del="' + escapeHtml(name) + '" class="cat-del rounded-lg bg-negative-50 px-2.5 py-1.5 text-xs font-bold text-negative-700 transition hover:bg-negative-100">' + t("delete") + '</button>' +
          '</div>' +
        '</div>'
      );
    }).join("");

    Array.prototype.forEach.call(container.querySelectorAll(".cat-edit"), function (btn) {
      btn.addEventListener("click", function () {
        startEditCategory(btn.getAttribute("data-edit"));
      });
    });
    Array.prototype.forEach.call(container.querySelectorAll(".cat-del"), function (btn) {
      btn.addEventListener("click", function () {
        var name = btn.getAttribute("data-del");
        if (!window.confirm(t("confirmDeleteCat", { name: name }))) return;
        delete customCategories[name];
        saveCustomCategories();
        if (Sync) Sync.deleteCategoryRemote(name);
        applyCustomCategories();
        refreshCategorySelects();
        renderCategoryList();
      });
    });
  }

  function startEditCategory(name) {
    var entry = customCategories[name] || {};
    editingCategory = name;
    el("catName").value = name;
    el("catColor").value = safeColor(entry.color) || "#6366f1";
    el("catKeywords").value = Array.isArray(entry.keywords) ? entry.keywords.join(", ") : "";
    el("catSaveBtn").textContent = t("saveChanges");
    el("catCancelBtn").classList.remove("hidden");
    el("catName").focus();
  }

  function resetCategoryForm() {
    editingCategory = null;
    el("categoryForm").reset();
    el("catColor").value = "#6366f1";
    el("catSaveBtn").textContent = t("addCategory");
    el("catCancelBtn").classList.add("hidden");
    el("catHint").classList.add("hidden");
  }

  function handleCategorySubmit(e) {
    e.preventDefault();
    var name = el("catName").value.trim();
    var color = el("catColor").value || "#6366f1";
    var kwText = el("catKeywords").value.trim();
    if (!name) {
      showCatHint(t("catEnterName"), false);
      return;
    }
    // Normalize name: title-case for consistency with built-ins.
    var normName = name.charAt(0).toUpperCase() + name.slice(1);
    var keywords = kwText
      ? kwText.split(",").map(function (k) { return k.trim().toLowerCase(); }).filter(Boolean)
      : [];

    // When adding (not editing), prevent duplicates.
    if (!editingCategory && customCategories[normName]) {
      showCatHint(t("catExists"), false);
      return;
    }
    // If editing and the name changed, move the entry.
    if (editingCategory && editingCategory !== normName) {
      delete customCategories[editingCategory];
    }
    customCategories[normName] = { color: color, keywords: keywords };
    saveCustomCategories();
    applyCustomCategories();
    refreshCategorySelects();
    renderCategoryList();
    resetCategoryForm();
    showCatHint(t("catSaved", { name: normName }), true);
  }

  // Refresh all <select> elements that list categories.
  function refreshCategorySelects() {
    populateCategorySelect();
    populateFilterCategories();
    renderBudgets();
  }

  function renderSummary() {
    var income = 0, expense = 0;
    state.transactions.forEach(function (t) {
      if (t.type === "income") income += t.amount;
      else expense += t.amount;
    });
    var balance = income - expense;
    el("totalIncome").textContent = formatMoney(income);
    el("totalExpense").textContent = formatMoney(expense);
    var balanceEl = el("balance");
    balanceEl.textContent = formatMoney(balance);
    balanceEl.className = "mt-3 text-3xl font-extrabold tracking-tight " +
      (balance < 0 ? "text-negative-700" : "text-accent-fg");
  }

  function renderChart() {
    var container = el("categoryChart");
    var totals = {};
    var grand = 0;
    state.transactions.forEach(function (t) {
      if (t.type !== "expense") return;
      totals[t.category] = (totals[t.category] || 0) + t.amount;
      grand += t.amount;
    });

    var cats = Object.keys(totals).sort(function (a, b) {
      return totals[b] - totals[a];
    });

    if (cats.length === 0 || grand === 0) {
      container.innerHTML = '<p class="text-sm text-muted">' + t("noExpensesYet") + '</p>';
      return;
    }

    container.innerHTML = cats.map(function (cat) {
      var amt = totals[cat];
      var pct = Math.round((amt / grand) * 100);
      var color = CATEGORY_COLORS[cat] || "#64748b";
      return (
        '<div class="fade-in">' +
          '<div class="mb-1.5 flex items-center justify-between text-sm">' +
            '<span class="flex items-center gap-2 font-semibold text-ink-3">' +
              '<span class="inline-block h-3 w-3 rounded-full ring-2 ring-surface shadow-sm" style="background:' + color + '"></span>' +
              escapeHtml(cat) +
            '</span>' +
            '<span class="font-medium text-muted">' + formatMoney(amt) + ' (' + pct + '%)</span>' +
          '</div>' +
          '<div class="h-2.5 w-full overflow-hidden rounded-full bg-subtle">' +
            '<div class="h-full rounded-full transition-all duration-500" style="width:' + pct + '%;background:' + color + '"></div>' +
          '</div>' +
        '</div>'
      );
    }).join("");
  }

  // ---- Table filtering --------------------------------------------------
  function applyFilters(list) {
    var q = filters.search.trim().toLowerCase();
    var from = filters.from ? new Date(filters.from + "T00:00:00") : null;
    var to = filters.to ? new Date(filters.to + "T23:59:59") : null;
    return list.filter(function (t) {
      if (filters.type && t.type !== filters.type) return false;
      if (filters.category && t.category !== filters.category) return false;
      if (q) {
        var desc = String(t.description || "").toLowerCase();
        if (desc.indexOf(q) === -1) return false;
      }
      if (from || to) {
        var d = new Date(t.date);
        if (isNaN(d.getTime())) return false;
        if (from && d < from) return false;
        if (to && d > to) return false;
      }
      return true;
    });
  }

  function filtersActive() {
    return !!(filters.search || filters.type || filters.category || filters.from || filters.to);
  }

  function renderTable() {
    var body = el("txBody");
    var empty = el("emptyState");
    var noMatch = el("noMatchState");
    var clearBtn = el("clearAllBtn");
    var countLabel = el("filterCount");
    var resetBtn = el("filterReset");

    if (state.transactions.length === 0) {
      body.innerHTML = "";
      empty.classList.remove("hidden");
      noMatch.classList.add("hidden");
      clearBtn.classList.add("hidden");
      countLabel.textContent = "";
      resetBtn.classList.add("hidden");
      return;
    }
    empty.classList.add("hidden");
    clearBtn.classList.remove("hidden");

    var visible = applyFilters(state.transactions);
    var total = state.transactions.length;

    // Filter count + reset button.
    if (filtersActive()) {
      countLabel.textContent = t("showing", { shown: visible.length, total: total });
      resetBtn.classList.remove("hidden");
    } else {
      countLabel.textContent = total + " " + t(total === 1 ? "transaction" : "transactions");
      resetBtn.classList.add("hidden");
    }

    if (visible.length === 0) {
      body.innerHTML = "";
      noMatch.classList.remove("hidden");
      return;
    }
    noMatch.classList.add("hidden");

    body.innerHTML = visible.map(function (t) {
      var isIncome = t.type === "income";
      var sign = isIncome ? "+" : "-";
      var amtClass = isIncome ? "text-positive-700" : "text-negative-700";
      var color = CATEGORY_COLORS[t.category] || "#64748b";
      return (
        // The row stays a plain table row so screen readers can read its
        // cells; tapping anywhere on it opens the editor, and the button in
        // the description cell is the keyboard and screen-reader way in.
        '<tr data-id="' + escapeHtml(t.id) + '" class="cursor-pointer border-b border-sunken last:border-0 transition hover:bg-accent-50/30">' +
          '<td class="whitespace-nowrap px-3 py-3 text-muted">' + formatDate(t.date) + '</td>' +
          '<td class="px-3 py-3">' +
            '<button type="button" data-edit-id="' + escapeHtml(t.id) + '" aria-label="' +
              escapeHtml(I18n.t("editRowHint", { desc: t.description || t.category })) + '"' +
              ' class="-mx-1 rounded-md px-1 text-left font-medium text-ink-2 underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400">' +
              escapeHtml(t.description || "—") +
            '</button>' +
          '</td>' +
          '<td class="px-3 py-3">' +
            '<span class="inline-flex items-center gap-1.5 rounded-full bg-subtle px-2.5 py-1 text-xs font-semibold text-ink-4">' +
              '<span class="inline-block h-2 w-2 rounded-full" style="background:' + color + '"></span>' +
              escapeHtml(t.category) +
            '</span>' +
          '</td>' +
          '<td class="whitespace-nowrap px-3 py-3 text-right font-bold ' + amtClass + '">' + sign + formatMoney(t.amount) + '</td>' +
        '</tr>'
      );
    }).join("");
  }

  function populateFilterCategories() {
    var sel = el("filterCategory");
    if (!sel) return;
    // Preserve current selection.
    var current = sel.value;
    sel.innerHTML = '<option value="">All categories</option>' +
      CATEGORIES.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join("");
    sel.value = current;
  }

  function resetFilters() {
    filters = { search: "", type: "", category: "", from: "", to: "" };
    el("filterSearch").value = "";
    el("filterType").value = "";
    el("filterCategory").value = "";
    el("filterFrom").value = "";
    el("filterTo").value = "";
    renderTable();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ---- Smart input -------------------------------------------------------
  function showHint(message, ok) {
    var hint = el("smartHint");
    hint.textContent = message;
    hint.className = "mt-3 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    hint.classList.remove("hidden");
  }

  function handleSmartParse() {
    var input = el("smartInput");
    var result = window.ExpenseParser.parse(input.value);
    if (!result) {
      showHint(t("pleaseType"), false);
      return;
    }

    // Without an amount we can't save automatically — populate the manual form
    // so the user can fill in the missing amount and add it themselves.
    if (result.amount == null) {
      el("fType").value = result.type;
      el("fCategory").value = result.category;
      el("fDescription").value = result.description;
      el("fAmount").value = "";
      // Pre-fill the date if the parser detected one.
      if (result.date) {
        el("fDate").value = result.date.slice(0, 10);
      }
      showHint(t("parsedAs") + " " + result.type + " / " + result.category +
        t("noAmountHint"), false);
      el("fAmount").focus();
      return;
    }

    // One-click: add the transaction straight from the parsed sentence.
    addTransaction({
      type: result.type,
      amount: result.amount,
      category: result.category,
      description: result.description,
      date: result.date || undefined
    });
    input.value = "";
    var dateNote = result.date
      ? " · " + formatDate(result.date)
      : "";
    showHint(t("added") + " " + result.type + " · " + result.category + " · " +
      formatMoney(result.amount) + dateNote + ".", true);
  }

  // ---- Init --------------------------------------------------------------
  function populateCategorySelect() {
    var sel = el("fCategory");
    // Custom category names are user text: escape them.
    sel.innerHTML = CATEGORIES.map(function (c) {
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    }).join("");
    // Budget category uses expense categories only (Income/Other excluded from
    // budgeting sense, but we still list all so the user can pick).
    var bsel = el("budgetCategory");
    if (bsel) {
      bsel.innerHTML = CATEGORIES.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join("");
    }
  }

  function bindEvents() {
    bindTxDialog();
    bindDueList();
    bindRecurringDialog();
    // A phone left open past midnight: check what became due on return.
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible" && !el("appScreen").classList.contains("hidden")) runRecurring();
    });
    el("smartParseBtn").addEventListener("click", handleSmartParse);
    el("smartInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); handleSmartParse(); }
    });

    Array.prototype.forEach.call(document.querySelectorAll(".example-chip"), function (chip) {
      chip.addEventListener("click", function () {
        el("smartInput").value = chip.textContent.trim();
        handleSmartParse();
      });
    });

    el("manualForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var amount = parseFloat(el("fAmount").value);
      if (isNaN(amount) || amount <= 0) {
        el("fAmount").focus();
        return;
      }
      var dateVal = el("fDate").value;
      var dateIso = dateVal
        ? new Date(dateVal + "T12:00:00").toISOString()
        : new Date().toISOString();
      addTransaction({
        type: el("fType").value,
        amount: amount,
        category: el("fCategory").value,
        description: el("fDescription").value.trim(),
        date: dateIso
      });
      el("manualForm").reset();
      el("fCategory").selectedIndex = 0;
      el("smartInput").value = "";
      el("smartHint").classList.add("hidden");
    });

    el("clearAllBtn").addEventListener("click", function () {
      if (state.transactions.length === 0) return;
      if (window.confirm(t("confirmDeleteAll"))) {
        state.transactions = [];
        save();
        if (Sync) Sync.clearAllTransactionsRemote();
        render();
      }
    });

    // Report controls.
    el("reportTabWeek").addEventListener("click", function () {
      report.period = "week";
      report.offset = 0;
      renderReport();
    });
    el("reportTabMonth").addEventListener("click", function () {
      report.period = "month";
      report.offset = 0;
      renderReport();
    });
    el("reportPrev").addEventListener("click", function () {
      report.offset -= 1;
      renderReport();
    });
    el("reportNext").addEventListener("click", function () {
      // Don't go beyond the current period.
      if (report.offset >= 0) return;
      report.offset += 1;
      renderReport();
    });
    el("reportToday").addEventListener("click", function () {
      report.offset = 0;
      renderReport();
    });

    // Budget form.
    el("budgetForm").addEventListener("submit", handleBudgetSubmit);

    // Export / Import.
    el("exportJsonBtn").addEventListener("click", exportJSON);
    el("exportCsvBtn").addEventListener("click", exportCSV);
    el("importFile").addEventListener("change", handleImportFile);

    // Search & filter.
    el("filterSearch").addEventListener("input", function () {
      filters.search = el("filterSearch").value;
      renderTable();
    });
    el("filterType").addEventListener("change", function () {
      filters.type = el("filterType").value;
      renderTable();
    });
    el("filterCategory").addEventListener("change", function () {
      filters.category = el("filterCategory").value;
      renderTable();
    });
    el("filterFrom").addEventListener("change", function () {
      filters.from = el("filterFrom").value;
      renderTable();
    });
    el("filterTo").addEventListener("change", function () {
      filters.to = el("filterTo").value;
      renderTable();
    });
    el("filterReset").addEventListener("click", resetFilters);

    // Custom categories.
    el("categoryForm").addEventListener("submit", handleCategorySubmit);
    el("catCancelBtn").addEventListener("click", function () {
      resetCategoryForm();
    });
  }

  // ---- Auth UI -----------------------------------------------------------
  function showAuthMessage(message, ok) {
    var msg = el("authMessage");
    msg.textContent = message;
    msg.className = "mt-4 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    msg.classList.remove("hidden");
  }

  function clearAuthMessage() {
    var msg = el("authMessage");
    msg.textContent = "";
    msg.classList.add("hidden");
  }

  function switchAuthTab(tab) {
    var signinTab = el("tabSignin");
    var registerTab = el("tabRegister");
    var signinForm = el("signinForm");
    var registerForm = el("registerForm");
    signinTab.setAttribute("aria-pressed", String(tab !== "register"));
    registerTab.setAttribute("aria-pressed", String(tab === "register"));
    if (tab === "register") {
      signinTab.className = "flex-1 rounded-xl px-3 py-2.5 text-ink-4 transition";
      registerTab.className = "flex-1 rounded-xl bg-surface px-3 py-2.5 text-accent-700 shadow-soft transition";
      signinForm.classList.add("hidden");
      registerForm.classList.remove("hidden");
    } else {
      signinTab.className = "flex-1 rounded-xl bg-surface px-3 py-2.5 text-accent-700 shadow-soft transition";
      registerTab.className = "flex-1 rounded-xl px-3 py-2.5 text-ink-4 transition";
      signinForm.classList.remove("hidden");
      registerForm.classList.add("hidden");
    }
    clearAuthMessage();
  }

  function showAuthScreen() {
    closeTxDialog();
    stopIdleTimer();
    try { if (Sync) Sync.stop(); } catch (e) { console.error("Sync.stop error:", e); }
    el("authScreen").classList.remove("hidden");
    el("appScreen").classList.add("hidden");
    // Reset forms.
    el("signinForm").reset();
    el("registerForm").reset();
    switchAuthTab("signin");
  }

  function showAppScreen(username) {
    STORAGE_KEY = Auth.transactionsKey(username);
    BUDGETS_KEY = Auth.budgetsKey(username);
    CATEGORIES_KEY = Auth.categoriesKey(username);
    RECURRING_KEY = "smart-expense-tracker:recurring:" + username;
    el("authScreen").classList.add("hidden");
    el("appScreen").classList.remove("hidden");
    // Header user info.
    el("headerUsername").textContent = username;
    el("headerAvatar").textContent = (username || "?").charAt(0).toUpperCase();
    // Initialize sync layer (falls back to pure LocalStorage if no Supabase).
    try {
      if (Sync) {
        Sync.init(username);
        Sync.onStatusChange(updateSyncStatus);
        Sync.onDataChange(applyRemoteChanges);
      }
    } catch (e) { console.error("Sync.init error:", e); }
    // Load this user's data: custom categories first (so selects populate
    // correctly), then transactions and budgets, then render the dashboard.
    loadCustomCategories();
    refreshCategorySelects();
    resetCategoryForm();
    renderCategoryList();
    load();
    loadBudgets();
    loadRecurring();
    render();
    runRecurring();
    // Show the dashboard tab by default.
    switchTab("dashboard");
    // Start the idle session timer.
    startIdleTimer();
    // Pull remote data in the background (non-blocking). Whatever it
    // changes is re-rendered by applyRemoteChanges, as are later polls.
    try {
      if (Sync) {
        Sync.pullAll().catch(function (e) { console.error("Sync.pullAll error:", e); });
      }
    } catch (e) { console.error("Sync init error:", e); }
  }

  // Re-render after a pull brought in changes from another device. Only the
  // parts that changed are rebuilt, so a half-filled form is not reset by a
  // poll that changed nothing it shows.
  function applyRemoteChanges(changed) {
    if (changed.categories) {
      loadCustomCategories();
      refreshCategorySelects();
      renderCategoryList();
    }
    if (changed.transactions) load();
    if (changed.budgets) loadBudgets();
    if (changed.recurring) loadRecurring();
    render();
    runRecurring();
    // The row open in the edit dialog may have just been deleted elsewhere.
    var dialog = el("txDialog");
    if (changed.transactions && dialog && dialog.open) {
      var id = dialog.getAttribute("data-id");
      if (!state.transactions.some(function (t) { return t.id === id; })) showTxDeletedNotice();
    }
  }

  async function handleSignin(e) {
    e.preventDefault();
    clearAuthMessage();
    var username = el("signinUsername").value;
    var password = el("signinPassword").value;
    var result = await Auth.login(username, password);
    if (!result.ok) {
      showAuthMessage(result.error, false);
      return;
    }
    showAppScreen(result.user.username);
  }

  async function handleRegister(e) {
    e.preventDefault();
    clearAuthMessage();
    var username = el("registerUsername").value;
    var password = el("registerPassword").value;
    var confirm = el("registerConfirm").value;
    if (password !== confirm) {
      showAuthMessage("Passwords do not match.", false);
      return;
    }
    var result = await Auth.register(username, password);
    if (!result.ok) {
      showAuthMessage(result.error, false);
      return;
    }
    showAppScreen(result.user.username);
  }

  // Every way out of the app ends the whole session: the cloud token and
  // the sync loop too. Leaving them behind (the idle logout once did) kept
  // the old account's token in the browser, and the next account to sign
  // in on it synced its rows into the old account.
  function endSession() {
    stopIdleTimer();
    if (Sync) Sync.stop();
    if (typeof Supabase !== "undefined" && Supabase.isAuthenticated()) {
      Supabase.signOut();
    }
    Auth.logout();
    showAuthScreen();
  }

  function handleSignout() {
    endSession();
  }

  // ---- Session timeout (idle auto-logout) --------------------------------
  var IDLE_LIMIT_MS = 15 * 60 * 1000;   // 15 minutes
  var WARNING_MS = 60 * 1000;            // warn 1 minute before logout
  var idleTimer = null;       // countdown to warning
  var logoutTimer = null;     // countdown to logout (after warning)
  var countdownTimer = null;  // visible countdown interval
  var lastActivity = 0;

  function startIdleTimer() {
    stopIdleTimer();
    lastActivity = Date.now();
    // Track user activity (mouse, keyboard, touch, scroll).
    var events = ["mousedown", "keydown", "touchstart", "scroll", "mousemove"];
    events.forEach(function (evt) {
      document.addEventListener(evt, onActivity, { passive: true });
    });
    // Check periodically.
    idleTimer = setInterval(checkIdle, 5000);
  }

  function stopIdleTimer() {
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    if (logoutTimer) { clearTimeout(logoutTimer); logoutTimer = null; }
    if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    hideSessionWarning();
    var events = ["mousedown", "keydown", "touchstart", "scroll", "mousemove"];
    events.forEach(function (evt) {
      document.removeEventListener(evt, onActivity);
    });
  }

  function onActivity() {
    lastActivity = Date.now();
    // If warning is showing, hide it and restart the idle timer.
    var warn = el("sessionWarning");
    if (warn && !warn.classList.contains("hidden")) {
      hideSessionWarning();
      if (logoutTimer) { clearTimeout(logoutTimer); logoutTimer = null; }
      if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
    }
  }

  function checkIdle() {
    var elapsed = Date.now() - lastActivity;
    var remaining = IDLE_LIMIT_MS - elapsed;
    if (remaining <= 0) {
      // Fully idle — show warning and start logout countdown.
      showSessionWarning();
    }
  }

  // The edit dialog is modal: it sits in the top layer and makes the rest
  // of the page inert, so a banner outside it can be neither seen nor
  // clicked. While the dialog is open the warning lives inside it.
  var sessionWarningHome = null;
  function placeSessionWarning() {
    var warn = el("sessionWarning");
    if (!warn) return;
    if (!sessionWarningHome) sessionWarningHome = { parent: warn.parentNode, next: warn.nextSibling };
    // Whichever dialog is open covers the page.
    var dialog = [el("txDialog"), el("recurringDialog")].filter(function (d) { return d && d.open; })[0];
    if (dialog && !warn.classList.contains("hidden")) {
      if (warn.parentNode !== dialog) dialog.appendChild(warn);
    } else if (warn.parentNode !== sessionWarningHome.parent) {
      sessionWarningHome.parent.insertBefore(warn, sessionWarningHome.next);
    }
  }

  function showSessionWarning() {
    if (logoutTimer) return; // already showing
    var warn = el("sessionWarning");
    var text = el("sessionWarningText");
    warn.classList.remove("hidden");
    placeSessionWarning();
    text.textContent = t("sessionWarning", { minutes: Math.ceil(WARNING_MS / 60000) });
    // The banner text counts down every second; announce the warning once.
    el("sessionWarningAnnounce").textContent = text.textContent;

    // Start countdown timer for display.
    var remaining = WARNING_MS;
    updateCountdown(remaining);
    countdownTimer = setInterval(function () {
      remaining -= 1000;
      if (remaining <= 0) {
        clearInterval(countdownTimer);
        countdownTimer = null;
        return;
      }
      updateCountdown(remaining);
    }, 1000);

    // Auto-logout after warning period.
    logoutTimer = setTimeout(function () {
      doIdleLogout();
    }, WARNING_MS);
  }

  function updateCountdown(ms) {
    var secs = Math.ceil(ms / 1000);
    var mins = Math.floor(secs / 60);
    var remSecs = secs % 60;
    var timeStr = mins + ":" + (remSecs < 10 ? "0" : "") + remSecs;
    var text = el("sessionWarningText");
    text.textContent = t("sessionWarning", { minutes: mins + (remSecs > 0 ? 1 : 0) }) +
      " (" + timeStr + ")";
  }

  function hideSessionWarning() {
    var warn = el("sessionWarning");
    if (warn) warn.classList.add("hidden");
    var announce = el("sessionWarningAnnounce");
    if (announce) announce.textContent = "";
    placeSessionWarning();
  }

  function doIdleLogout() {
    endSession();
    // Show a message on the auth screen.
    showAuthMessage(t("sessionExpired"), false);
  }

  function showAuthMessage(message, ok) {
    var msg = el("authMessage");
    msg.textContent = message;
    msg.className = "mt-4 text-xs font-medium " + (ok ? "text-positive-700" : "text-negative-700");
    msg.classList.remove("hidden");
  }

  function bindAuthEvents() {
    el("tabSignin").addEventListener("click", function () { switchAuthTab("signin"); });
    el("tabRegister").addEventListener("click", function () { switchAuthTab("register"); });
    el("signinForm").addEventListener("submit", handleSignin);
    el("registerForm").addEventListener("submit", handleRegister);
    el("signoutBtn").addEventListener("click", handleSignout);
    // Session timeout — "Stay signed in" button.
    el("sessionStayBtn").addEventListener("click", onActivity);
    // Tab navigation.
    Array.prototype.forEach.call(document.querySelectorAll(".app-tab"), function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.getAttribute("data-tab"));
      });
    });
    // Language toggle.
    el("langToggle").addEventListener("click", toggleLang);
    // Theme picker.
    el("themeToggle").addEventListener("click", toggleThemeDropdown);
    // Appearance (Auto / Light / Dark).
    el("modeToggle").addEventListener("click", function () { setModeMenuOpen(el("modeMenu").classList.contains("hidden")); });
    Array.prototype.forEach.call(document.querySelectorAll(".mode-option"), function (btn) {
      btn.addEventListener("click", function () {
        Theme.setMode(btn.getAttribute("data-mode"));
        setModeMenuOpen(false);
        updateModeLabel();
        el("modeToggle").focus();
      });
    });
    function closeModeMenuOnEscape(e) {
      if (e.key === "Escape" && !el("modeMenu").classList.contains("hidden")) {
        setModeMenuOpen(false);
        el("modeToggle").focus();
      }
    }
    el("modeMenu").addEventListener("keydown", closeModeMenuOnEscape);
    el("modeToggle").addEventListener("keydown", closeModeMenuOnEscape);
    // Tabbing out of the picker closes it, so it never hangs over the page.
    el("modeMenu").addEventListener("focusout", function (e) {
      var to = e.relatedTarget;
      if (to && !el("modeMenu").contains(to) && to !== el("modeToggle")) setModeMenuOpen(false);
    });
    document.addEventListener("click", function (e) {
      var dd = el("themeDropdown");
      var btn = el("themeToggle");
      if (dd && !dd.contains(e.target) && btn && !btn.contains(e.target)) {
        dd.classList.add("hidden");
      }
      var mm = el("modeMenu");
      var mb = el("modeToggle");
      if (mm && !mm.contains(e.target) && mb && !mb.contains(e.target)) {
        setModeMenuOpen(false);
      }
    });
  }

  // ---- Theme picker ------------------------------------------------------
  function toggleThemeDropdown() {
    var dd = el("themeDropdown");
    if (dd.classList.contains("hidden")) {
      renderThemeOptions();
      dd.classList.remove("hidden");
    } else {
      dd.classList.add("hidden");
    }
  }

  function renderThemeOptions() {
    var container = el("themeOptions");
    var themes = Theme.getThemes();
    var lang = I18n.getLang();
    var active = Theme.get();
    var html = "";
    Object.keys(themes).forEach(function (id) {
      var th = themes[id];
      var label = lang === "th" ? th.labelTh : th.label;
      var isActive = id === active;
      html +=
        '<button data-theme="' + id + '" class="theme-option flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ' +
          (isActive ? "bg-accent-50 font-bold text-accent-fg" : "text-ink-4 hover:bg-sunken") + '">' +
          '<span class="inline-block h-5 w-5 shrink-0 rounded-full ring-2 ring-surface shadow-sm" style="background:' + th.colors[600] + '"></span>' +
          '<span>' + escapeHtml(label) + '</span>' +
          (isActive ? '<svg class="ml-auto h-4 w-4" viewBox="0 0 16 16" fill="none"><path d="M3.5 8L6.5 11L12.5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '') +
        '</button>';
    });
    container.innerHTML = html;
    Array.prototype.forEach.call(container.querySelectorAll(".theme-option"), function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-theme");
        Theme.set(id);
        el("themeDropdown").classList.add("hidden");
        updateThemeLabel();
        renderThemeOptions();
      });
    });
  }

  function updateThemeLabel() {
    var themes = Theme.getThemes();
    var th = themes[Theme.get()];
    if (!th) return;
    var lang = I18n.getLang();
    var label = lang === "th" ? th.labelTh : th.label;
    el("themeLabel").textContent = label;
    el("themeSwatch").style.background = th.colors[600];
  }

  // ---- Appearance (Auto / Light / Dark) -----------------------------------
  var MODE_ICONS = { auto: "🖥️", light: "☀️", dark: "🌙" };
  var MODE_KEYS = { auto: "modeAuto", light: "modeLight", dark: "modeDark" };

  function setModeMenuOpen(open) {
    el("modeMenu").classList.toggle("hidden", !open);
    el("modeToggle").setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      var checked = el("modeMenu").querySelector('[aria-pressed="true"]');
      if (checked) checked.focus();
    }
  }

  // Show the stored setting (not the resolved one: Auto stays "Auto" when
  // the system is dark) on the button and in the menu.
  function updateModeLabel() {
    var mode = Theme.getMode();
    var label = t(MODE_KEYS[mode]);
    el("modeIcon").textContent = MODE_ICONS[mode];
    el("modeLabel").textContent = label;
    el("modeToggle").setAttribute("aria-label", t("appearance") + ": " + label);
    Array.prototype.forEach.call(document.querySelectorAll(".mode-option"), function (btn) {
      var on = btn.getAttribute("data-mode") === mode;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.classList.toggle("bg-accent-50", on);
      btn.classList.toggle("font-bold", on);
      btn.classList.toggle("text-accent-fg", on);
      btn.classList.toggle("font-medium", !on);
      btn.classList.toggle("text-ink-4", !on);
    });
  }

  // ---- Tab navigation ----------------------------------------------------
  function switchTab(tab) {
    currentTab = tab;
    // Hide all panels.
    ["dashboard", "transactions", "budgets", "settings"].forEach(function (name) {
      var panel = el("tab-panel-" + name);
      if (panel) panel.classList.add("hidden");
    });
    // Show the selected panel.
    var panel = el("tab-panel-" + tab);
    if (panel) panel.classList.remove("hidden");
    // Update tab button styles.
    Array.prototype.forEach.call(document.querySelectorAll(".app-tab"), function (btn) {
      var isActive = btn.getAttribute("data-tab") === tab;
      btn.classList.toggle("border-accent-600", isActive);
      btn.classList.toggle("text-accent-fg", isActive);
      btn.classList.toggle("font-bold", isActive);
      btn.classList.toggle("border-transparent", !isActive);
      btn.classList.toggle("text-muted", !isActive);
      btn.classList.toggle("font-medium", !isActive);
      // The active tab is announced as the current page, not shown by colour alone.
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    });
    // Re-render the active tab's dynamic content.
    renderActiveTab();
  }

  function renderActiveTab() {
    switch (currentTab) {
      case "dashboard":
        renderDueCard();
        renderSummary();
        renderReport();
        renderTrendChart();
        renderChart();
        break;
      case "transactions":
        renderTable();
        break;
      case "budgets":
        renderBudgets();
        break;
      case "settings":
        renderRecurringList();
        renderCategoryList();
        break;
    }
  }

  function toggleLang() {
    var newLang = I18n.getLang() === "en" ? "th" : "en";
    I18n.setLang(newLang);
    updateLangToggleLabel();
    updateThemeLabel();
    updateModeLabel();
    // Re-render dynamic content that uses t().
    render();
    renderActiveTab();
    populateCategorySelect();
    populateFilterCategories();
  }

  function updateLangToggleLabel() {
    var btn = el("langToggle");
    if (!btn) return;
    btn.textContent = I18n.getLang() === "en" ? "ภาษาไทย" : "English";
  }

  // ---- Sync status indicator --------------------------------------------
  function updateSyncStatus(status) {
    var indicator = el("syncStatus");
    if (!indicator) return;
    var icons = {
      synced:  { icon: "☁️", label: "Synced",  cls: "bg-positive-100 text-positive-700" },
      pending: { icon: "⏳", label: "Syncing", cls: "bg-info-100 text-info-700" },
      error:   { icon: "⚠️", label: "Sync error", cls: "bg-negative-100 text-negative-700" },
      offline: { icon: "📡", label: "Offline", cls: "bg-warning-100 text-warning-700" },
      local:   { icon: "💾", label: "Local",   cls: "bg-subtle text-muted" }
    };
    var s = icons[status] || icons.local;
    var pending = Sync && Sync.getPendingCount ? Sync.getPendingCount() : 0;
    var label = pending > 0 && status !== "synced" ? s.label + " (" + pending + ")" : s.label;
    indicator.className = "flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-bold " + s.cls;
    indicator.innerHTML = '<span>' + s.icon + '</span><span class="sr-only lg:not-sr-only">' + escapeHtml(label) + '</span>';
    indicator.title = status === "synced"
      ? "Data is synced with Supabase"
      : status === "error"
      ? "Sync failed: " + Sync.getLastError() + " — " + pending + " change(s) waiting to retry"
      : status === "pending"
      ? pending + " change(s) waiting to sync"
      : status === "offline"
      ? "Offline — changes will sync when back online"
      : "Local mode — no Supabase configured";
  }

  // ---- Initialize Supabase from config.js (if present) ------------------
  function initSupabase() {
    if (typeof window.SUPABASE_CONFIG === "undefined") return;
    if (typeof Supabase === "undefined") return;
    var cfg = window.SUPABASE_CONFIG;
    if (cfg.url && cfg.anonKey) {
      Supabase.init(cfg.url, cfg.anonKey);
      Supabase.restoreSession();
      useCloudStorageNotes();
    }
  }

  // The login and footer notes say data stays in the browser. With Supabase
  // it does not, so point them at the cloud wording (applyTranslations, run
  // next and on every language switch, fills in the text).
  function useCloudStorageNotes() {
    var notes = document.querySelectorAll('[data-i18n="accountsNote"], [data-i18n="footerNote"]');
    for (var i = 0; i < notes.length; i++) {
      notes[i].setAttribute("data-i18n", notes[i].getAttribute("data-i18n") + "Cloud");
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    try {
      // Initialize Supabase from config.js (if present).
      initSupabase();
    } catch (e) {
      console.error("Supabase init error:", e);
    }
    // Apply saved/browser language to static text.
    I18n.applyTranslations();
    updateLangToggleLabel();
    // Apply saved theme.
    Theme.apply();
    updateThemeLabel();
    updateModeLabel();
    bindAuthEvents();
    populateCategorySelect();
    populateFilterCategories();
    bindEvents();
    var current = Auth.getCurrentUser();
    if (current) {
      showAppScreen(current.username);
    } else {
      showAuthScreen();
    }
  });
})();
