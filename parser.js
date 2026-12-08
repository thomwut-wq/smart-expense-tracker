/*
 * Natural-language parser for the Smart Expense Tracker.
 *
 * Turns a sentence such as "Spent 150 baht on lunch today" into a structured
 * object: { type, amount, category, description }.
 *
 * Works both in the browser (attached to window.ExpenseParser) and in Node
 * (module.exports) so the same logic can be unit-tested.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ExpenseParser = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Categories and the keywords that map a sentence to them.
  // These are the defaults; callers may override or extend them via
  // setCategoryKeywords() to support user-defined categories.
  var DEFAULT_CATEGORY_KEYWORDS = {
    Food: [
      "food", "lunch", "dinner", "breakfast", "brunch", "snack", "snacks",
      "coffee", "tea", "restaurant", "cafe", "groceries", "grocery", "meal",
      "drinks", "drink", "pizza", "burger", "eat", "eating", "ate",
      "ข้าว", "กิน", "อาหาร", "เที่ยง", "เย็น", "เช้า", "ขนม", "กาแฟ",
      "ชา", "ร้านอาหาร", "ของกิน", "เครื่องดื่ม", "ดื่ม",
      "ส้มตำ", "ก๋วยเตี๋ยว", "ผัดไทย", "หมูกระทะ", "ชาบู", "บุฟเฟ่ต์"
    ],
    Travel: [
      "travel", "trip", "taxi", "grab", "uber", "bus", "train", "flight",
      "flights", "fuel", "gas", "petrol", "parking", "transport", "transit",
      "hotel", "airbnb", "ticket", "tickets", "metro", "bts", "mrt",
      "เดินทาง", "ท่องเที่ยว", "แท็กซี่", "รถเมล์", "รถไฟ", "เครื่องบิน",
      "น้ำมัน", "จอดรถ", "โรงแรม", "ตั๋ว", "มอเตอร์ไซค์", "รถ", "บิทีเอส", "เอ็มอาร์ที"
    ],
    Bills: [
      "bill", "bills", "rent", "electricity", "electric", "water", "internet",
      "wifi", "phone", "mobile", "utilities", "utility", "subscription",
      "insurance", "loan", "mortgage", "tax", "taxes",
      "บิล", "ค่าเช่า", "เช่า", "ค่าไฟ", "ไฟ", "ค่าน้ำ", "น้ำ", "ค่าเน็ต",
      "อินเทอร์เน็ต", "โทรศัพท์", "ค่าโทร", "สมัครสมาชิก", "ประกัน", "กู้",
      "ภาษี", "ผ่อน", "ค่าบริการ"
    ],
    Shopping: [
      "shopping", "clothes", "clothing", "shoes", "shirt", "dress", "amazon",
      "lazada", "shopee", "gadget", "gadgets", "electronics", "laptop",
      "phone case", "gift", "gifts",
      "ช้อป", "ช้อปปิ้ง", "เสื้อผ้า", "เสื้อ", "กางเกง", "รองเท้า", "ชุด",
      "ของใช้", "ของ", "แกดเจ็ต", "อิเล็กทรอนิกส์", "แล็ปท็อป", "โน้ตบุ๊ก",
      "ของขวัญ", "ลาซาด้า", "ช้อปปี้"
    ],
    Entertainment: [
      "movie", "movies", "cinema", "netflix", "spotify", "game", "games",
      "gaming", "concert", "party", "entertainment", "bar", "club",
      "หนัง", "ภาพยนตร์", "โรงหนัง", "เกม", "เล่นเกม", "คอนเสิร์ต",
      "ปาร์ตี้", "บาร์", "คลับ", "เครื่องเล่น", "สิ่งบันเทิง"
    ],
    Health: [
      "health", "doctor", "hospital", "clinic", "medicine", "pharmacy",
      "gym", "fitness", "dentist", "medical",
      "สุขภาพ", "หมอ", "โรงพยาบาล", "คลินิก", "ยา", "ร้านขายยา",
      "ฟิตเนส", "ยิม", "จิตแพทย์", "ทันตแพทย์", "ฟัน", "เช็คอัป"
    ],
    Income: [
      "salary", "freelance", "freelancing", "bonus", "refund", "refunded",
      "income", "paycheck", "dividend", "dividends", "interest", "sold",
      "sale", "wage", "wages", "commission", "tip", "tips", "gift",
      "ot", "overtime", "oncall", "on-call", "on call",
      "เงินเดือน", "เงิน", "รายได้", "โบนัส", "คอมมิชชั่น", "ดิวิเดนด์",
      "เงินปันผล", "เฟรแลนซ์", "ขาย", "รับ", "ได้รับ", "โอที",
      "ออนคอล", "ทิป", "เครดิต", "เงินคืน"
    ]
  };

  // Active keyword map (a copy that callers may override).
  var CATEGORY_KEYWORDS = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_KEYWORDS));

  // Verbs / words that indicate money coming in.
  var INCOME_VERBS = [
    "earned", "earn", "received", "receive", "got", "get", "income",
    "made", "make", "sold", "deposited", "deposit", "credited", "refunded",
    "gained", "gain", "won", "win",
    // Thai
    "ได้รับ", "รับ", "ขาย", "รายได้", "เข้า", "โอนเข้า"
  ];

  // Verbs that indicate money going out.
  var EXPENSE_VERBS = [
    "spent", "spend", "paid", "pay", "bought", "buy", "purchased", "purchase",
    "expense", "cost", "withdrew", "withdraw", "charged",
    // Thai
    "จ่าย", "ซื้อ", "ใช้", "เสีย", "จ่ายค่า", "โอนออก", "หัก"
  ];

  var FILLER_WORDS = [
    "on", "for", "from", "to", "a", "an", "the", "of", "at", "in", "my",
    "some", "today", "yesterday", "tomorrow", "tonight", "this", "that", "with", "and",
    "last", "next", "ago",
    "baht", "thb", "dollars", "dollar", "usd", "rupees", "rupee", "euros",
    "euro", "eur", "bucks", "money", "cash", "about", "around", "roughly",
    // Weekday names (used by date detection, not part of description).
    "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
    // Month names (used by date detection, not part of description).
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
    // Thai filler / date words
    "วัน", "ที่", "ของ", "ที่แล้ว", "หน้า", "เมื่อ", "วันนี้", "เมื่อวาน", "พรุ่งนี้",
    "บาท", "เงิน", "ประมาณ", "ราว", "ไว้",
    "อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์",
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม",
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
  ];

  function titleCase(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  // Detect a date from the sentence. Returns an ISO string or null.
  // Supports: today, yesterday, tomorrow, "last monday", "next friday",
  // "on 2024-01-15", "on 15/01/2024", "on Jan 15", "on 15 Jan".
  function detectDate(text, words) {
    var now = new Date();
    var lower = text.toLowerCase();

    // Helper: convert a local-time Date to ISO at noon (avoids timezone
    // shifting the calendar date backwards for negative-offset zones).
    function toIsoNoon(d) {
      d.setHours(12, 0, 0, 0);
      return d.toISOString();
    }

    // Relative keywords.
    if (lower.indexOf("today") !== -1 || lower.indexOf("วันนี้") !== -1) return toIsoNoon(new Date(now));
    if (lower.indexOf("yesterday") !== -1 || lower.indexOf("เมื่อวาน") !== -1) {
      var y = new Date(now); y.setDate(y.getDate() - 1); return toIsoNoon(y);
    }
    if (lower.indexOf("tomorrow") !== -1 || lower.indexOf("พรุ่งนี้") !== -1) {
      var t = new Date(now); t.setDate(t.getDate() + 1); return toIsoNoon(t);
    }

    var DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    var DAYS_TH = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัส", "ศุกร์", "เสาร์"];
    var MONTHS = ["january","february","march","april","may","june","july","august",
      "september","october","november","december"];
    var MONTHS_SHORT = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
    var MONTHS_TH = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน",
      "กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
    var MONTHS_TH_SHORT = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.",
      "ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];

    // "last <day>" / "next <day>" — English
    var dayMatch = lower.match(/(?:last|next)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)/);
    // Thai: "วันจันทร์ที่แล้ว" / "จันทร์หน้า" / "เมื่อ จันทร์" / "หน้า จันทร์"
    if (!dayMatch) {
      for (var di = 0; di < DAYS_TH.length; di++) {
        var re = new RegExp("(?:เมื่อ|ที่แล้ว|หน้า)\\s*ว??" + DAYS_TH[di] + "|" + DAYS_TH[di] + "\\s*(?:ที่แล้ว|หน้า)");
        if (re.test(lower)) {
          var isLast = /เมื่อ|ที่แล้ว/.test(lower);
          var dth = new Date(now);
          var curTh = dth.getDay();
          var diffTh = (di - curTh + 7 * (isLast ? -1 : 1)) % 7;
          if (isLast && diffTh === 0) diffTh = -7;
          if (!isLast && diffTh === 0) diffTh = 7;
          dth.setDate(dth.getDate() + diffTh);
          return toIsoNoon(dth);
        }
      }
    }
    if (dayMatch) {
      var targetIdx = DAYS.indexOf(dayMatch[1]);
      var dir = dayMatch[0].indexOf("last") === 0 ? -1 : 1;
      var d = new Date(now);
      var cur = d.getDay();
      var diff = (targetIdx - cur + 7 * dir) % 7;
      if (dir === -1 && diff === 0) diff = -7;
      if (dir === 1 && diff === 0) diff = 7;
      d.setDate(d.getDate() + diff);
      return toIsoNoon(d);
    }

    // ISO date: 2024-01-15
    var isoMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
    if (isoMatch) {
      var d1 = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
      if (!isNaN(d1.getTime())) return toIsoNoon(d1);
    }

    // DD/MM/YYYY or DD-MM-YYYY
    var dmyMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
    if (dmyMatch) {
      var d2 = new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
      if (!isNaN(d2.getTime())) return toIsoNoon(d2);
    }

    // "Jan 15" or "15 Jan" (current year)
    var monthName = MONTHS.concat(MONTHS_SHORT);
    for (var i = 0; i < monthName.length; i++) {
      var mIdx = i % 12;
      var m = monthName[i];
      // "Jan 15"
      var m1 = lower.match(new RegExp("\\b" + m + "\\s+(\\d{1,2})\\b"));
      if (m1) {
        var d3 = new Date(now.getFullYear(), mIdx, Number(m1[1]));
        if (!isNaN(d3.getTime())) return toIsoNoon(d3);
      }
      // "15 Jan"
      var m2 = lower.match(new RegExp("\\b(\\d{1,2})\\s+" + m + "\\b"));
      if (m2) {
        var d4 = new Date(now.getFullYear(), mIdx, Number(m2[1]));
        if (!isNaN(d4.getTime())) return toIsoNoon(d4);
      }
    }

    // Thai month names: "15 มกราคม" / "ม.ค. 15"
    var allMonthsTh = MONTHS_TH.concat(MONTHS_TH_SHORT);
    for (var ti = 0; ti < allMonthsTh.length; ti++) {
      var tmIdx = ti % 12;
      var tm = allMonthsTh[ti].replace(/\./g, "\\."); // escape dots in short forms
      // "15 มกราคม"
      var tm1 = lower.match(new RegExp("(\\d{1,2})\\s*" + tm));
      if (tm1) {
        var td1 = new Date(now.getFullYear(), tmIdx, Number(tm1[1]));
        if (!isNaN(td1.getTime())) return toIsoNoon(td1);
      }
      // "ม.ค. 15"
      var tm2 = lower.match(new RegExp(tm + "\\s*(\\d{1,2})"));
      if (tm2) {
        var td2 = new Date(now.getFullYear(), tmIdx, Number(tm2[1]));
        if (!isNaN(td2.getTime())) return toIsoNoon(td2);
      }
    }

    return null;
  }

  // A number with an optional "k"/"m" multiplier (e.g. "5k" = 5000).
  var NUMBER = "(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k|m)?";
  // Amounts written next to a currency: "120 baht", "95 บาท", "฿85", "$40".
  var AMOUNT_BEFORE_CURRENCY = new RegExp(
    NUMBER + "\\s*(?:baht|thb|dollars?|usd|rupees?|euros?|บาท|฿|\\$|€)", "i");
  var AMOUNT_AFTER_CURRENCY = new RegExp(
    "(?:฿|\\$|€|\\bthb|\\busd)\\s*" + NUMBER, "i");
  // A number standing on its own, not part of "7-11", "24/7", "2024-01-15"
  // or "12:30".
  var STANDALONE_AMOUNT = new RegExp(
    "(?<![\\w\\-/:.])" + NUMBER + "(?![\\w\\-/:])", "i");
  var ANY_AMOUNT = new RegExp(NUMBER + "\\b", "i");

  // Extract the monetary amount. Handles 1,250.50 / 150 / 5k etc.
  // Store names and dates can hold digits too ("food at 7-11 120 baht"), so
  // prefer a number marked by a currency, then a standalone number, and
  // only then the first number in the text.
  function extractAmount(text) {
    var match = text.match(AMOUNT_BEFORE_CURRENCY) ||
      text.match(AMOUNT_AFTER_CURRENCY) ||
      text.match(STANDALONE_AMOUNT) ||
      text.match(ANY_AMOUNT);
    if (!match) return null;
    var num = parseFloat(match[1].replace(/,/g, ""));
    if (isNaN(num)) return null;
    var suffix = (match[2] || "").toLowerCase();
    if (suffix === "k") num *= 1000;
    if (suffix === "m") num *= 1000000;
    return Math.round(num * 100) / 100;
  }

  // Check if a word matches any keyword — exact match, or substring match
  // for Thai text (Thai has no word boundaries/spaces, so "ค่าข้าว" should
  // match the keyword "ข้าว").
  function matchesKeyword(word, keyword) {
    if (word === keyword) return true;
    // Only do substring matching for Thai characters (U+0E00–U+0E7F).
    var isThai = /[\u0E00-\u0E7F]/.test(keyword);
    if (isThai && word.indexOf(keyword) !== -1) return true;
    return false;
  }

  function detectType(words) {
    for (var i = 0; i < words.length; i++) {
      for (var vi = 0; vi < INCOME_VERBS.length; vi++) {
        if (matchesKeyword(words[i], INCOME_VERBS[vi])) return "income";
      }
    }
    for (var j = 0; j < words.length; j++) {
      for (var vj = 0; vj < EXPENSE_VERBS.length; vj++) {
        if (matchesKeyword(words[j], EXPENSE_VERBS[vj])) return "expense";
      }
    }
    return null;
  }

  function detectCategory(words, type) {
    for (var category in CATEGORY_KEYWORDS) {
      if (!Object.prototype.hasOwnProperty.call(CATEGORY_KEYWORDS, category)) {
        continue;
      }
      var keywords = CATEGORY_KEYWORDS[category];
      for (var i = 0; i < words.length; i++) {
        for (var ki = 0; ki < keywords.length; ki++) {
          if (matchesKeyword(words[i], keywords[ki])) {
            return category;
          }
        }
      }
    }
    if (type === "income") return "Income";
    return "Other";
  }

  // An amount ("120", "1,250.50", "5k") or a date ("2024-01-15",
  // "15/01/2024"): left out of the description. Store names that contain
  // digits, such as "7-11" or "7-eleven", are not either and are kept.
  var AMOUNT_WORD = /^\d[\d,]*(?:\.\d+)?[km]?$/;
  var DATE_WORD = /^\d{1,4}[-\/]\d{1,2}[-\/]\d{1,4}$/;

  // Build a readable description from the remaining meaningful words.
  function buildDescription(words) {
    var verbs = INCOME_VERBS.concat(EXPENSE_VERBS);
    var kept = words.filter(function (w) {
      if (AMOUNT_WORD.test(w) || DATE_WORD.test(w)) return false;
      if (verbs.indexOf(w) !== -1) return false;
      if (FILLER_WORDS.indexOf(w) !== -1) return false;
      return w.length > 0;
    });
    if (kept.length === 0) return "";
    return kept.map(function (w, i) {
      return i === 0 ? titleCase(w) : w;
    }).join(" ");
  }

  function parse(input) {
    if (!input || typeof input !== "string") return null;
    var text = input.trim();
    if (!text) return null;

    var amount = extractAmount(text);

    // Tokenise, stripping punctuation but keeping word characters.
    // \w only matches [A-Za-z0-9_], so we also include the Thai Unicode
    // block (U+0E00–U+0E7F) to support Thai-language input.
    var words = text
      .toLowerCase()
      .replace(/[^\w\s.,\u0E00-\u0E7F]/g, " ")
      .split(/\s+/)
      .filter(Boolean);

    // Detect type from verbs first. If no verb is found, fall back to the
    // category as a hint: a sentence that matches the "Income" category
    // (e.g. "Salary 100000") should be treated as income, not expense.
    var detectedType = detectType(words);
    var category = detectCategory(words, detectedType || "expense");
    var type = detectedType || (category === "Income" ? "income" : "expense");
    var date = detectDate(text, words);
    // For the description, keep "-" and "/" inside a word so "7-11" and
    // "t-shirt" stay whole. Type and category above use the split words, so
    // "t-shirt" still matches the keyword "shirt".
    var descriptionWords = text
      .toLowerCase()
      .replace(/[^\w\s.,\-\/฀-๿]/g, " ")
      .split(/\s+/)
      .map(function (w) { return w.replace(/^[-\/]+|[-\/]+$/g, ""); })
      .filter(Boolean);
    var description = buildDescription(descriptionWords);

    return {
      type: type,
      amount: amount,
      category: category,
      description: description,
      date: date
    };
  }

  // Replace the active category keyword map. The argument should be an object
  // mapping category names to arrays of lowercase keyword strings. Pass null
  // or {} to reset to defaults.
  function setCategoryKeywords(map) {
    if (!map || typeof map !== "object") {
      CATEGORY_KEYWORDS = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_KEYWORDS));
      return;
    }
    CATEGORY_KEYWORDS = {};
    Object.keys(map).forEach(function (cat) {
      var kws = map[cat];
      if (Array.isArray(kws)) {
        CATEGORY_KEYWORDS[cat] = kws.map(function (k) { return String(k).toLowerCase(); });
      }
    });
  }

  function getCategories() {
    return Object.keys(CATEGORY_KEYWORDS).concat("Other");
  }

  return {
    parse: parse,
    setCategoryKeywords: setCategoryKeywords,
    getCategories: getCategories,
    CATEGORIES: ["Food", "Travel", "Bills", "Shopping", "Entertainment", "Health", "Income", "Other"]
  };
});
