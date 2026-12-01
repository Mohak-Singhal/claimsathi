"use strict";
/*
 * ClaimSathi voice conversation engine.
 *
 * This file owns only the conversation: the ordered questions, the spoken
 * number and date parsers, and the browser SpeechRecognition/SpeechSynthesis
 * wrappers. Every API call stays in app.js so the server contract, consent
 * gates and approval rules are unchanged.
 *
 * Parsing is deliberately best-effort. When a value cannot be read the engine
 * asks again, and the "Type instead" chip always gives the claimant a way to
 * answer without speaking.
 */
(function () {
  if (typeof window === "undefined") return;

  /* ------------------------------------------------------------------ *
   * Text normalisation
   * ------------------------------------------------------------------ */

  const DEVANAGARI = {
    "०": "0", "१": "1", "२": "2", "३": "3", "४": "4",
    "५": "5", "६": "6", "७": "7", "८": "8", "९": "9",
  };

  function normalizeDigits(value) {
    return String(value == null ? "" : value).replace(
      /[०-९]/g,
      (digit) => DEVANAGARI[digit] || digit,
    );
  }

  function tidy(value) {
    return normalizeDigits(value).replace(/\s+/g, " ").trim();
  }

  function titleCase(value) {
    return value.replace(/[A-Za-z][A-Za-z'’.-]*/g, (word) =>
      word.length > 2
        ? word[0].toUpperCase() + word.slice(1).toLowerCase()
        : word,
    );
  }

  /* ------------------------------------------------------------------ *
   * Spoken numbers
   * ------------------------------------------------------------------ */

  const SMALL = {
    // Hindi (romanised)
    ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5,
    chhe: 6, che: 6, chah: 6, chhah: 6, saat: 7, sat: 7, aath: 8, ath: 8,
    nau: 9, no: 9, das: 10, dus: 10, gyarah: 11, gyarha: 11, barah: 12,
    bara: 12, terah: 13, tera: 13, chaudah: 14, chauda: 14, pandrah: 15,
    pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17, atharah: 18,
    athara: 18, unnis: 19, unnees: 19, bees: 20, bis: 20, ikees: 21,
    ikis: 21, baees: 22, bais: 22, teis: 23, chaubees: 24, chaubis: 24,
    pachees: 25, pachis: 25, chhabbis: 26, chabbis: 26, satais: 27,
    sattais: 27, atthais: 28, athais: 28, untees: 29, untis: 29, tees: 30,
    tis: 30, chalis: 40, chalees: 40, pachas: 50, pachaas: 50, saath: 60,
    sath: 60, sattar: 70, assi: 80, nabbe: 90,
    // English
    one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
    eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
    fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
    nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
    seventy: 70, eighty: 80, ninety: 90,
    // Devanagari
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "पाँच": 5,
    "छह": 6, "सात": 7, "आठ": 8, "नौ": 9, "दस": 10, "ग्यारह": 11,
    "बारह": 12, "तेरह": 13, "चौदह": 14, "पंद्रह": 15, "सोलह": 16,
    "सत्रह": 17, "अठारह": 18, "उन्नीस": 19, "बीस": 20, "तीस": 30,
    "चालीस": 40, "पचास": 50, "साठ": 60, "सत्तर": 70, "अस्सी": 80,
    "नब्बे": 90,
  };

  const SCALE = {
    hundred: 100, sau: 100, "सौ": 100,
    thousand: 1000, hazaar: 1000, hajar: 1000, hazar: 1000, hajaar: 1000,
    "हज़ार": 1000, "हजार": 1000, k: 1000,
    lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000,
    "लाख": 100000,
    million: 1000000, "मिलियन": 1000000,
    crore: 10000000, crores: 10000000, "करोड़": 10000000,
  };

  const FRACTION = {
    dedh: 1.5, "डेढ़": 1.5, dhai: 2.5, adhai: 2.5, "ढ़ाई": 2.5,
    "ढाई": 2.5, sawa: 1.25, sava: 1.25, "सवा": 1.25,
  };

  /**
   * "48 hazaar 500", "pachaas hazaar", "ek lakh bees hazaar",
   * "forty eight thousand five hundred", "₹48,500" → number, or null.
   */
  function parseIndianNumber(raw) {
    const cleaned = normalizeDigits(raw)
      .toLowerCase()
      .replace(/[₹$]/g, " ")
      .replace(/rupees?|rupaye|rupaya|रुपये|रुपए|rs\.?|inr/g, " ")
      .replace(/(\d),(?=\d)/g, "$1")
      .replace(/,/g, " ")
      .replace(/[^0-9a-z\u0900-\u097f.\s-]/g, " ")
      .trim();
    if (!cleaned) return null;

    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (!tokens.length) return null;

    let total = 0;
    let current = 0;
    let seen = false;

    for (const token of tokens) {
      const bare = token.replace(/-/g, "");
      if (/^\d+(?:\.\d{1,2})?$/.test(bare)) {
        current += parseFloat(bare);
        seen = true;
        continue;
      }
      if (Object.hasOwn(FRACTION, bare)) {
        current += FRACTION[bare];
        seen = true;
        continue;
      }
      if (Object.hasOwn(SCALE, bare)) {
        const scale = SCALE[bare];
        if (scale === 100) current = (current || 1) * 100;
        else {
          total += (current || 1) * scale;
          current = 0;
        }
        seen = true;
        continue;
      }
      if (Object.hasOwn(SMALL, bare)) {
        current += SMALL[bare];
        seen = true;
      }
    }

    if (!seen) return null;
    const value = Math.round((total + current) * 100) / 100;
    if (!Number.isFinite(value) || value <= 0) return null;
    return value;
  }

  /* ------------------------------------------------------------------ *
   * Spoken dates
   * ------------------------------------------------------------------ */

  const MONTHS = [
    ["january", 1], ["janvari", 1], ["jan", 1], ["जनवरी", 1],
    ["february", 2], ["farvari", 2], ["feb", 2], ["फरवरी", 2],
    ["march", 3], ["mar", 3], ["मार्च", 3],
    ["april", 4], ["apr", 4], ["अप्रैल", 4],
    ["may", 5], ["mai", 5], ["मई", 5],
    ["june", 6], ["jun", 6], ["जून", 6],
    ["july", 7], ["jul", 7], ["जुलाई", 7],
    ["august", 8], ["agast", 8], ["aug", 8], ["अगस्त", 8],
    ["september", 9], ["sitambar", 9], ["sept", 9], ["sep", 9],
    ["सितंबर", 9], ["सितम्बर", 9],
    ["october", 10], ["aktubar", 10], ["aktubur", 10], ["oct", 10],
    ["अक्टूबर", 10],
    ["november", 11], ["navambar", 11], ["nov", 11], ["नवंबर", 11],
    ["नवम्बर", 11],
    ["december", 12], ["disambar", 12], ["dec", 12], ["दिसंबर", 12],
    ["दिसम्बर", 12],
  ];

  const WEEKDAYS = [
    ["sunday", 0], ["ravivar", 0], ["ravivaar", 0], ["itwar", 0], ["रविवार", 0],
    ["monday", 1], ["somvar", 1], ["somvaar", 1], ["सोमवार", 1],
    ["tuesday", 2], ["mangalvar", 2], ["mangalvaar", 2], ["मंगलवार", 2],
    ["wednesday", 3], ["budhvar", 3], ["budhvaar", 3], ["बुधवार", 3],
    ["thursday", 4], ["guruvar", 4], ["guruvaar", 4], ["veervar", 4], ["बृहस्पतिवार", 4],
    ["friday", 5], ["shukravar", 5], ["shukravaar", 5], ["शुक्रवार", 5],
    ["saturday", 6], ["shanivar", 6], ["shanivaar", 6], ["शनिवार", 6],
  ];

  function hasDevanagari(text) {
    return /[\u0900-\u097f]/.test(text);
  }

  function wordHit(text, word) {
    return hasDevanagari(word)
      ? text.includes(word)
      : new RegExp(`\\b${word}\\b`).test(text);
  }

  function findWord(text, table) {
    const ordered = [...table].sort((a, b) => b[0].length - a[0].length);
    for (const [word, value] of ordered) if (wordHit(text, word)) return value;
    return null;
  }

  function isoOf(year, month, day) {
    if (!(year >= 1900 && year <= 2100)) return null;
    if (!(month >= 1 && month <= 12)) return null;
    if (!(day >= 1 && day <= 31)) return null;
    const date = new Date(Date.UTC(year, month - 1, day));
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }
    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  /**
   * "bees november", "20 November 2026", "november 20th", "20/11/2026",
   * "pichhle mangalvaar", "kal", "24 ko" → ISO date, or null.
   * `base` supplies the month/year for a day-only answer (for example the
   * admission date when the discharge day is spoken on its own).
   */
  function parseSpokenDate(raw, options) {
    const opts = options || {};
    const today = opts.today instanceof Date ? opts.today : new Date();
    const base = opts.base instanceof Date ? opts.base : today;
    let text = normalizeDigits(raw).toLowerCase().trim();
    if (!text) return null;

    const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) return isoOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));

    const numeric = text.replace(/[,]/g, " ").match(/(\d{1,4})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})/);
    if (numeric) {
      let year = Number(numeric[3]);
      if (year < 100) year += 2000;
      const day = Number(numeric[1]);
      const month = Number(numeric[2]);
      if (day > 12 && month <= 12) return isoOf(year, month, day);
      if (month > 12 && day <= 12) return isoOf(year, day, month);
      return isoOf(year, month, day);
    }

    const month = findWord(text, MONTHS);
    const weekday = findWord(text, WEEKDAYS);
    const relative = /(?:pichhle|pichle|previous|last)\s+(\w+)/.test(text);

    if (/^(?:aaj|today)\b/.test(text)) {
      return isoOf(today.getFullYear(), today.getMonth() + 1, today.getDate());
    }
    if (/(?:^|\s)(?:kal|yesterday)(?:\s|$)/.test(text)) {
      const day = new Date(today.getTime());
      day.setDate(day.getDate() - 1);
      return isoOf(day.getFullYear(), day.getMonth() + 1, day.getDate());
    }
    if (/(?:pichhle hafte|pichle hafte|last week)/.test(text)) {
      const day = new Date(today.getTime());
      day.setDate(day.getDate() - 7);
      return isoOf(day.getFullYear(), day.getMonth() + 1, day.getDate());
    }
    if (weekday != null && relative) {
      const day = new Date(today.getTime());
      let diff = (day.getDay() - weekday + 7) % 7;
      if (diff === 0) diff = 7;
      day.setDate(day.getDate() - diff);
      return isoOf(day.getFullYear(), day.getMonth() + 1, day.getDate());
    }

    let year = null;
    const yearMatch = text.match(/\b(19|20)\d{2}\b/);
    if (yearMatch) {
      year = Number(yearMatch[0]);
      text = text.replace(yearMatch[0], " ");
    }

    let day = null;
    const dayMatch = text.match(/(\d{1,2})(?:st|nd|rd|th)?/);
    if (dayMatch) day = Number(dayMatch[1]);
    if (day == null) {
      for (const token of text.split(/[^0-9a-z\u0900-\u097f]+/)) {
        const value = SMALL[token];
        if (value && value >= 1 && value <= 31) {
          day = value;
          break;
        }
      }
    }
    if (day == null) return null;

    if (month != null) {
      if (year != null) return isoOf(year, month, day);
      let guess = today.getFullYear();
      const candidate = Date.UTC(guess, month - 1, day);
      const limit = today.getTime() + 45 * 86400000;
      if (candidate > limit) guess -= 1;
      return isoOf(guess, month, day);
    }

    // Day on its own: borrow the month from the base date. A smaller day than
    // the base means the month rolled over (for example discharge after
    // admission on the 28th, spoken as "2 tareekh").
    let monthIndex = base.getMonth();
    let guessYear = base.getFullYear();
    if (day + 3 < base.getDate()) {
      monthIndex += 1;
      if (monthIndex > 11) {
        monthIndex = 0;
        guessYear += 1;
      }
    }
    return isoOf(guessYear, monthIndex + 1, day);
  }

  /* ------------------------------------------------------------------ *
   * Field extraction from the spoken story
   * ------------------------------------------------------------------ */

  const RELATIVES =
    "papa|pita|pitaji|father|dad|maa|ma|mummy|mother|mom|pati|husband|biwi|wife|beta|beti|son|daughter|patient|पिता|पापा|माता|माँ|पत्नी|पति|बेटा|बेटी";
  const FACILITY =
    "(?:[Hh]ospital|[Nn]ursing [Hh]ome|[Cc]linic|[Mm]edical [Cc]ent(?:re|er)|[Hh]aspatal|अस्पताल|हॉस्पिटल)";
  const NOT_NAMES = new Set([
    "city", "care", "hospital", "nursing", "home", "clinic", "medical",
    "centre", "center", "the", "and",
  ]);

  function cleanName(value) {
    const words = value
      .split(/\s+/)
      .filter(Boolean)
      .filter((word) => !NOT_NAMES.has(word.toLowerCase()));
    return words.join(" ").trim();
  }

  function extractFieldsFromStory(rawText) {
    const text = tidy(rawText);
    const out = {};
    if (!text) return out;

    // Patient name: "mere papa Ravi Kumar ...", "my father Ravi Kumar".
    const nameMatch = text.match(
      new RegExp(`(?:${RELATIVES})\\s+(?:ka\\s+naam\\s+|naam\\s+)?((?:[A-Z][a-z'’.-]+)(?:\\s+[A-Z][a-z'’.-]+){0,2})`),
    );
    if (nameMatch) {
      const name = cleanName(nameMatch[1]);
      if (name.split(/\s+/).length <= 3 && name.length >= 2) {
        out.patient_name = name;
      }
    }

    // Hospital: up to three capitalised words before "hospital".
    const hospitalMatch = text.match(
      new RegExp(`((?:[A-Z][A-Za-z'’&.-]+\\s+){0,4})${FACILITY}`),
    );
    if (hospitalMatch) {
      let candidate = hospitalMatch[0].trim();
      if (out.patient_name) {
        candidate = candidate
          .replace(new RegExp(`^${out.patient_name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"), "")
          .trim();
      }
      const words = candidate.split(/\s+/).filter(Boolean);
      if (words.length && words.length <= 5) {
        out.hospital = titleCase(words.join(" ")).slice(0, 160);
      }
    } else {
      const devanagari = text.match(/([\u0900-\u097f]+(?:\s+[\u0900-\u097f]+){0,3})\s*अस्पताल/);
      if (devanagari) out.hospital = `${devanagari[1].trim()} अस्पताल`;
    }

    // Dates: first two "day + month" mentions, then a day linked to discharge.
    const datePattern = new RegExp(
      `(\\d{1,2}|${Object.keys(SMALL).filter((k) => SMALL[k] <= 31).join("|")})\\s+(?:st|nd|rd|th\\s+)?(${MONTHS.map(([name]) => name).join("|")})`,
      "gi",
    );
    const dates = [];
    let match;
    while ((match = datePattern.exec(text)) !== null && dates.length < 3) {
      const parsed = parseSpokenDate(match[0]);
      if (parsed && !dates.includes(parsed)) dates.push(parsed);
    }
    if (dates[0]) out.admission_date = dates[0];
    const dischargeHint = text.match(/(\d{1,2})\s*(?:ko|th|tareekh|taareekh)?\s*(?:discharge|छुट्टी|chhutti)/i);
    if (dischargeHint) {
      const base = dates[0] ? new Date(`${dates[0]}T00:00:00Z`) : new Date();
      const parsed = parseSpokenDate(dischargeHint[0], { base });
      if (parsed) out.discharge_date = parsed;
    } else if (dates[1]) {
      out.discharge_date = dates[1];
    }

    // Amounts: explicit currency, then a long digit run, then spoken words.
    const amountCandidates = [];
    const currency = text.match(/(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,2})?)/i);
    if (currency) amountCandidates.push(currency[1]);
    const longNumber = text.match(/\b(\d{4,7})(?:\.\d{1,2})?\b/);
    if (longNumber) amountCandidates.push(longNumber[1]);
    // Digits and words can be mixed: "48 hazaar 500", "बिल 48 हज़ार 500".
    const numeralWord =
      "\\d+|ek|do|teen|char|chaar|paanch|panch|chhe|che|saat|aath|nau|das|bees|tees|chalis|pachaas|saath|sattar|assi|nabbe|hundred|thousand|hazaar|hajar|hazar|lakh|lac|dedh|dhai|sawa|हज़ार|हजार|लाख|सौ";
    const spoken = text.match(
      new RegExp(`((?:(?:${numeralWord})\\s+){1,5}(?:${numeralWord}))`, "i"),
    );
    if (spoken) amountCandidates.push(spoken[1]);

    let total = null;
    for (const candidate of amountCandidates) {
      const value = parseIndianNumber(candidate);
      if (value && value >= 100) {
        total = value;
        break;
      }
    }
    if (total) {
      out.total_bill_rupees = total.toFixed(2);
      if (/(?:khud|paid|pay kiya|bhara|bharpai|भरा|खुद)/i.test(text)) {
        out.paid_rupees = out.total_bill_rupees;
      }
    }

    return out;
  }

  /* ------------------------------------------------------------------ *
   * Conversation states
   * ------------------------------------------------------------------ */

  const ORDER = [
    "WELCOME", "STORY", "PATIENT_NAME", "HOSPITAL", "ADMISSION_DATE",
    "DISCHARGE_DATE", "POLICY_NUMBER", "UIN", "BILL_TOTAL", "PAID_AMOUNT",
    "DOCUMENTS", "PROCESS", "REVIEW", "APPROVE", "DONE",
  ];

  const STEPS = [
    "STORY", "PATIENT_NAME", "HOSPITAL", "ADMISSION_DATE", "DISCHARGE_DATE",
    "POLICY_NUMBER", "UIN", "BILL_TOTAL", "PAID_AMOUNT", "DOCUMENTS",
  ];

  const SKIP_WORDS =
    /^(?:skip|pata nahi|nahi pata|pata nahin|don'?t know|dont know|unknown|chhod|chodo|chhod do|छोड़ो|पता नहीं|नहीं पता|baad mein|बाद में)$/i;

  /** True when the claimant means "leave this one", even mid-sentence. */
  function looksLikeSkip(text) {
    const value = tidy(text)
      .toLowerCase()
      .replace(/[.?!,]+$/g, "");
    if (SKIP_WORDS.test(value) || DONE_UPLOADING.test(value)) return true;
    return /(?:pata nahi|nahi pata|pata nahin|don'?t know|do not know|not sure|skip this|chhod do|chodo|that'?s all|no more|\bbas\b|पता नहीं|नहीं पता)/i.test(
      value,
    );
  }

  const DONE_UPLOADING =
    /^(?:bas|bus|bas itna|that'?s all|thats all|no more|nahi|nahin|aur nahi|khatam|ho gaya|done|nothing else|बस|और नहीं|खत्म)$/i;

  const YES = /^(?:haan|han|ha|yes|yeah|yep|confirm|confirmed|theek hai|thik hai|sahi hai|kar do|ok|okay|prepare|हाँ|हां|ठीक है|सही है)$/i;

  const NO = /^(?:nahi|nahin|no|nope|cancel|mat karo|रुको|नहीं)$/i;

  const STATES = {
    WELCOME: {
      title: "Language",
      next: "STORY",
      prompt: {
        hi: "नमस्ते! मैं ClaimSathi हूँ। आपके इंश्योरेंस रीइंबर्समेंट क्लेम की तैयारी में मदद करूँगा। हिंदी में बात करें या English में?",
        en: "Hello! I'm ClaimSathi. I'll help you prepare your insurance reimbursement claim. Shall we speak in Hindi or English?",
      },
    },

    STORY: {
      title: "Your story",
      field: "intake_text",
      next: "PATIENT_NAME",
      prompt: {
        hi: "बताइए क्या हुआ? जैसे — मेरे पिताजी City Care Hospital में भर्ती थे, और हमने बिल खुद भरा।",
        en: "Tell me what happened. For example — my father was admitted to City Care Hospital, and we paid the bill ourselves.",
      },
      parse: (text) => {
        const value = tidy(text).slice(0, 4000);
        return value.length >= 3 ? value : null;
      },
    },

    PATIENT_NAME: {
      title: "Patient name",
      field: "patient_name",
      next: "HOSPITAL",
      required: true,
      prompt: {
        hi: "पेशेंट का नाम क्या है, जैसे पॉलिसी में लिखा है?",
        en: "What is the patient's name, as written on the policy?",
      },
      parse: (text) => {
        let value = tidy(text)
          .replace(/^(?:mera|meri|patient ka|patient|naam hai|naam)\s+/i, "")
          .replace(/\s+(?:hai|hain|ha|ji)\.?$/i, "")
          .replace(/[.?!,]+$/g, "")
          .trim();
        if (!value || value.length < 2) return null;
        if (SKIP_WORDS.test(value)) return null;
        if (value.split(/\s+/).length > 6) return null;
        return titleCase(value).slice(0, 160);
      },
      confirm: (value) => ({
        hi: `नाम ${value} — सही है?`,
        en: `Name is ${value} — is that right?`,
      }),
    },

    HOSPITAL: {
      title: "Hospital",
      field: "hospital",
      next: "ADMISSION_DATE",
      required: true,
      prompt: {
        hi: "कौन से हॉस्पिटल में भर्ती थे?",
        en: "Which hospital were they admitted to?",
      },
      parse: (text) => {
        let value = tidy(text)
          .replace(/\s+(?:mein|me|में)\s*.*$/i, "")
          .replace(/\s+(?:tha|the|thi|hain|hai)\.?$/i, "")
          .replace(/[.?!,]+$/g, "")
          .trim();
        if (!value || value.length < 2) return null;
        if (SKIP_WORDS.test(value)) return null;
        if (value.split(/\s+/).length > 8) return null;
        return titleCase(value).slice(0, 160);
      },
      confirm: (value) => ({
        hi: `हॉस्पिटल ${value}.`,
        en: `Hospital is ${value}.`,
      }),
    },

    ADMISSION_DATE: {
      title: "Admission date",
      field: "admission_date",
      next: "DISCHARGE_DATE",
      required: true,
      prompt: {
        hi: "हॉस्पिटल में कब भर्ती हुए? तारीख बताइए।",
        en: "When were they admitted? Please tell me the date.",
      },
      parse: (text) => parseSpokenDate(text),
      confirm: (value) => ({ hi: `भर्ती की तारीख ${value}.`, en: `Admission date ${value}.` }),
    },

    DISCHARGE_DATE: {
      title: "Discharge date",
      field: "discharge_date",
      next: "POLICY_NUMBER",
      required: true,
      prompt: {
        hi: "और डिस्चार्ज कब हुआ?",
        en: "And when were they discharged?",
      },
      parse: (text, flow) => {
        const admission = flow.fields.admission_date;
        const base = admission ? new Date(`${admission}T00:00:00Z`) : null;
        return parseSpokenDate(text, { base: base || undefined });
      },
      confirm: (value) => ({ hi: `डिस्चार्ज ${value}.`, en: `Discharge date ${value}.` }),
    },

    POLICY_NUMBER: {
      title: "Policy number",
      field: "policy_number",
      next: "UIN",
      prompt: {
        hi: "पॉलिसी शेड्यूल में पॉलिसी नंबर क्या लिखा है? अगर नहीं पता तो “पता नहीं” कह दीजिए।",
        en: "What's the policy number on your policy schedule? Say “I don't know” if it isn't handy.",
      },
      parse: (text) => parseCode(text, 4),
      confirm: (value) => ({ hi: `पॉलिसी नंबर ${value}.`, en: `Policy number ${value}.` }),
    },

    UIN: {
      title: "Policy UIN",
      field: "uin",
      next: "BILL_TOTAL",
      prompt: {
        hi: "पॉलिसी पर कोई UIN दिख रहा है? यह प्रोडक्ट कोड होता है। न दिखे तो छोड़ दीजिए।",
        en: "Do you see a UIN on the policy? It's a product code. Skip it if it isn't visible.",
      },
      parse: (text) => parseCode(text, 6),
      confirm: (value) => ({ hi: `UIN ${value}.`, en: `UIN ${value}.` }),
    },

    BILL_TOTAL: {
      title: "Bill total",
      field: "total_bill_rupees",
      next: "PAID_AMOUNT",
      required: true,
      prompt: {
        hi: "हॉस्पिटल का कुल बिल कितना था? रुपयों में बताइए।",
        en: "What was the total hospital bill in rupees?",
      },
      parse: (text) => {
        const value = parseIndianNumber(text);
        return value ? value.toFixed(2) : null;
      },
      confirm: (value) => ({ hi: `बिल टोटल ₹${value}.`, en: `Bill total ₹${value}.` }),
    },

    PAID_AMOUNT: {
      title: "Amount paid",
      field: "paid_rupees",
      next: "DOCUMENTS",
      required: true,
      prompt: {
        hi: "आपने खुद कितना भरा? अगर पूरा बिल भरा है तो “पूरा” कह दीजिए।",
        en: "How much did you pay yourself? Say “the full amount” if you paid it all.",
      },
      parse: (text, flow) => {
        if (/^(?:pura|poora|full|sab|pura bill|whole)$/i.test(tidy(text))) {
          return flow.fields.total_bill_rupees || null;
        }
        const value = parseIndianNumber(text);
        return value ? value.toFixed(2) : null;
      },
      confirm: (value) => ({ hi: `आपने ₹${value} भरे.`, en: `You paid ₹${value}.` }),
    },

    DOCUMENTS: {
      title: "Documents",
      next: "PROCESS",
      prompt: {
        hi: "अब डॉक्यूमेंट जोड़ते हैं। हॉस्पिटल बिल की फोटो लें या फाइल चुनें। तैयार हैं?",
        en: "Let's add documents. Take a photo of the hospital bill or choose a file. Ready?",
      },
      afterUpload: {
        hi: "मिल गया! और कोई डॉक्यूमेंट है? डिस्चार्ज समरी, पेमेंट रसीद, पॉलिसी शेड्यूल? नहीं है तो “बस” कह दीजिए।",
        en: "Got it! Any more documents? Discharge summary, payment receipt, policy schedule? Say “that's all” when you're done.",
      },
    },

    PROCESS: {
      title: "Checking documents",
      next: "REVIEW",
      prompt: {
        hi: "सब डिटेल्स चेक कर रहा हूँ, एक मिनट…",
        en: "Checking everything, one moment…",
      },
    },

    REVIEW: { title: "Review", next: "APPROVE" },

    APPROVE: {
      title: "Approve",
      next: "DONE",
      prompt: {
        hi: "क्या आप कन्फर्म करते हैं कि ये सब सही है? मैं क्लेम पैकेज तैयार कर दूँ?",
        en: "Do you confirm these details are correct? Shall I prepare the claim package?",
      },
    },

    DONE: { title: "Done" },
  };

  function parseCode(text, minimum) {
    const cleaned = tidy(text)
      .toUpperCase()
      .replace(/^(?:POLICY NUMBER|POLICY NO\.?|POLICY|UIN|PRODUCT CODE)\s*(?:IS|HAI)?\s*/i, "")
      .trim();
    if (!cleaned || SKIP_WORDS.test(cleaned) || looksLikeSkip(cleaned)) return null;
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length > 4) return null;
    const candidates = [
      (cleaned.match(/[A-Z0-9][A-Z0-9/-]{3,39}/) || [""])[0],
      tokens.join(""),
      tokens.join("-"),
    ];
    const valid = candidates
      .map((candidate) => candidate.replace(/[^A-Z0-9/-]/g, ""))
      .filter((candidate) => candidate.length >= minimum && candidate.length <= 40)
      // A spoken word like "pura" or "haan" must not become a policy number.
      .filter((candidate) => /\d/.test(candidate) || candidate.length >= 6);
    if (!valid.length) return null;
    return valid.sort((a, b) => b.length - a.length)[0];
  }

  /* ------------------------------------------------------------------ *
   * Browser speech helpers
   * ------------------------------------------------------------------ */

  function speechRecognition() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function localeFor(lang) {
    return lang === "en" ? "en-IN" : "hi-IN";
  }

  function pickVoice(lang) {
    if (!window.speechSynthesis || !window.speechSynthesis.getVoices) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const wanted = lang === "en" ? /^en(-|_)?(IN|GB|US)?/i : /^hi(-|_)?IN?/i;
    return voices.find((voice) => wanted.test(voice.lang)) || null;
  }

  function speakText(text, lang) {
    return new Promise((resolve) => {
      if (!window.speechSynthesis || !text) return resolve(false);
      let settled = false;
      let timer = null;
      const finish = (spoken) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(spoken);
      };
      // A browser with no matching voice, or blocked audio, may never fire
      // onend. The conversation must still move on, so cap the wait.
      timer = setTimeout(() => finish(false), Math.min(20000, 1500 + text.length * 60));
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = localeFor(lang);
        utterance.rate = 0.98;
        const voice = pickVoice(lang);
        if (voice) utterance.voice = voice;
        utterance.onend = () => finish(true);
        utterance.onerror = () => finish(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        finish(false);
      }
    });
  }

  /* ------------------------------------------------------------------ *
   * Flow
   * ------------------------------------------------------------------ */

  class Flow {
    constructor(hooks) {
      this.hooks = hooks || {};
      this.lang = "hi";
      this.state = "WELCOME";
      this.fields = {};
      this.started = false;
      this.listening = false;
      this.recognition = null;
      this.consentWarned = false;
      this.unsupportedWarned = false;
      this.skipped = new Set();
      this.turn = 0;
    }

    /* ---- public controls ------------------------------------------- */

    start(initialFields) {
      if (this.started) return;
      this.started = true;
      this.fields = { ...(initialFields || {}) };
      this.state = "WELCOME";
      this._enter();
    }

    stop() {
      this._stopListening();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    }

    toggleListening() {
      if (this.listening) {
        this._stopListening();
        return;
      }
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this._listen();
    }

    repeat() {
      if (!this.started) return;
      this._speakCurrent(null);
    }

    skip() {
      if (!this.started) return;
      if (this.state === "DOCUMENTS") return this._advanceWith("DOCUMENTS");
      if (this.state === "WELCOME") {
        this._setLanguage("hi");
        this.state = "STORY";
        return this._enter();
      }
      if (this.state !== "APPROVE" && this.state !== "DONE") {
        return this._skipField();
      }
    }

    submitTyped(text) {
      const value = tidy(text);
      if (!value) return;
      this._handleInput(value);
    }

    /* ---- hooks called by app.js ------------------------------------ */

    documentsUploaded() {
      if (this.state !== "DOCUMENTS") return;
      const prompt = STATES.DOCUMENTS.afterUpload;
      this._say(this._pick(prompt));
      this._listen();
    }

    processFailed(message) {
      this._say(
        this.lang === "hi"
          ? `चेक पूरा नहीं हो पाया। ${message || "फॉर्म में देखकर फिर कोशिश करें।"}`
          : `The check could not finish. ${message || "Check the form and try again."}`,
      );
    }

    async reviewResult(claim) {
      const review = claim || {};
      this.state = "REVIEW";
      this._step();
      const documents = (review.documents || []).length;
      const bill = review.confirmed?.total_bill_rupees;
      if (review.status === "READY_FOR_REVIEW") {
        const text =
          this.lang === "hi"
            ? `${documents} डॉक्यूमेंट तैयार हैं${bill ? `, बिल टोटल ₹${bill}` : ""}. यह कवरेज का फैसला नहीं है। मैं पैकेज तैयार कर दूँ?`
            : `${documents} document${documents === 1 ? "" : "s"} are ready${bill ? `, bill total ₹${bill}` : ""}. This is not a coverage decision. Shall I prepare the package?`;
        await this._sayGuarded(text);
        this.state = "APPROVE";
        this._step();
        this._listen();
        return;
      }
      const missing = (review.questions || [])
        .map((item) => item.question)
        .filter(Boolean)
        .slice(0, 3);
      const text =
        this.lang === "hi"
          ? `अभी कुछ चीज़ें अधूरी हैं. ${missing.length ? missing.join(" ") : "डॉक्यूमेंट और डिटेल्स एक बार फॉर्म में देख लीजिए।"}`
          : `A few things are still open. ${missing.length ? missing.join(" ") : "Please check the documents and details in the form."}`;
      await this._sayGuarded(text);
      this.state = this._firstEmptyState();
      this._enter();
    }

    async approvalComplete(claim) {
      this.state = "DONE";
      this._step();
      const text =
        this.lang === "hi"
          ? "आपका क्लेम पैकेज तैयार है। डाउनलोड लिंक नीचे दिए हैं। याद रखें — फाइनल फैसला इंश्योरर ही लेता है। क्या कोई और क्लेम बनाना है?"
          : "Your claim package is ready. The download links are below. Remember — only the insurer makes the final decision. Would you like to prepare another claim?";
      void claim;
      this._say(text);
      this._listen();
    }

    stepLabel() {
      const index = STEPS.indexOf(this.state);
      if (index >= 0) {
        return `Step ${index + 1} of ${STEPS.length} · ${STATES[this.state].title}`;
      }
      if (["PROCESS", "REVIEW", "APPROVE"].includes(this.state)) {
        return `Step ${STEPS.length} of ${STEPS.length} · Review`;
      }
      if (this.state === "DONE") return "Complete";
      return `Step 1 of ${STEPS.length} · Language`;
    }

    /* ---- internals ------------------------------------------------- */

    _pick(prompt) {
      return prompt[this.lang] || prompt.hi;
    }

    _step() {
      if (typeof this.hooks.onStep === "function") this.hooks.onStep(this.stepLabel());
    }

    _say(text) {
      if (!text) return Promise.resolve(false);
      if (typeof this.hooks.onMessage === "function") {
        this.hooks.onMessage({ role: "app", text });
      }
      if (typeof this.hooks.onSentence === "function") this.hooks.onSentence(text);
      return speakText(text, this.lang);
    }

    async _sayGuarded(text) {
      let message = text;
      if (typeof this.hooks.guardSpeech === "function") {
        try {
          message = await this.hooks.guardSpeech(text);
        } catch {
          message = null;
        }
      }
      if (!message) {
        return this._say(
          this.lang === "hi"
            ? "यह सारांश समीक्षा के लिए रोका गया है। नीचे लिखे नतीजे देखें।"
            : "This summary is held for review. Please read the result below.",
        );
      }
      return this._say(message);
    }

    _turn() {
      this.turn += 1;
      return this.turn;
    }

    _enter(prefix) {
      // Skip questions whose answer is already known (typed earlier, spoken in
      // the story, or carried over from an existing claim).
      let guard = 0;
      while (guard < ORDER.length) {
        guard += 1;
        const config = STATES[this.state];
        if (!config || !config.field || !this.fields[config.field] || !config.next) break;
        this.state = config.next;
      }

      const config = STATES[this.state] || {};
      this._step();

      if (this.state === "PROCESS") {
        const turn = this._turn();
        this._say(this._pick(config.prompt)).then(() => {
          if (turn !== this.turn) return;
          if (typeof this.hooks.onAction === "function") this.hooks.onAction("PROCESS");
        });
        return;
      }
      if (this.state === "DONE") return;
      this._speakCurrent(prefix);
    }

    _speakCurrent(prefix) {
      const config = STATES[this.state];
      if (!config || !config.prompt) return;
      const prompt = [prefix, this._pick(config.prompt)]
        .filter((part) => typeof part === "string" && part.trim())
        .join(" ");
      const turn = this._turn();
      this._say(prompt).then(() => {
        if (turn !== this.turn) return;
        if (this.state === "DOCUMENTS" && typeof this.hooks.onAction === "function") {
          this.hooks.onAction("OPEN_FILE_PICKER");
          return;
        }
        this._listen();
      });
    }

    _handleInput(text) {
      if (typeof this.hooks.onMessage === "function") {
        this.hooks.onMessage({ role: "user", text });
      }

      if (this.state === "WELCOME") {
        const wantsEnglish = /\benglish\b|अंग्रेज़ी|अंग्रेजी|angrezi/i.test(text);
        const wantsHindi = /\bhindi\b|हिन्दी|हिंदी|hinglish/i.test(text);
        this._setLanguage(wantsEnglish && !wantsHindi ? "en" : "hi");
        this.state = "STORY";
        return this._enter();
      }

      if (this.state === "STORY") {
        const extracted = extractFieldsFromStory(text);
        this._setField("intake_text", tidy(text).slice(0, 4000));
        const found = [];
        for (const [field, value] of Object.entries(extracted)) {
          if (!this.fields[field]) {
            this._setField(field, value);
            found.push(field);
          }
        }
        if (found.length) {
          this._say(
            this.lang === "hi"
              ? "ठीक है, मैंने ये डिटेल्स नोट कर लीं। आप नीचे फॉर्म में बदल भी सकते हैं।"
              : "Okay, I noted those details. You can change them in the form below.",
          );
        }
        this.state = "PATIENT_NAME";
        return this._enter();
      }

      if (this.state === "DOCUMENTS") {
        if (DONE_UPLOADING.test(tidy(text))) return this._advanceWith("DOCUMENTS");
        if (YES.test(tidy(text))) {
          if (typeof this.hooks.onAction === "function") this.hooks.onAction("OPEN_FILE_PICKER");
          return;
        }
        this._say(
          this.lang === "hi"
            ? "फाइल जोड़ने के लिए नीचे “Add documents” दबाइए, या “बस” कहिए जब हो जाए।"
            : "Use “Add documents” below to attach a file, or say “that's all” when you're done.",
        );
        return this._listen();
      }

      if (this.state === "APPROVE") {
        const value = tidy(text);
        if (YES.test(value)) {
          this._say(this.lang === "hi" ? "ठीक है, पैकेज तैयार कर रहा हूँ।" : "Fine, preparing the package.");
          if (typeof this.hooks.onAction === "function") this.hooks.onAction("APPROVE");
          return;
        }
        if (NO.test(value)) {
          this._say(
            this.lang === "hi"
              ? "ठीक है, मैंने पैकेज नहीं बनाया। नीचे फॉर्म में बदलाव करके दोबारा जाँच लीजिए।"
              : "Understood, no package was prepared. Change the details below, then check again.",
          );
          return;
        }
        this._say(
          this.lang === "hi"
            ? "“हाँ” कहिए तैयार करने के लिए, या “नहीं” अगर कुछ बदलना है।"
            : "Say “yes” to prepare the package, or “no” if something needs changing.",
        );
        return this._listen();
      }

      if (this.state === "DONE") {
        if (YES.test(tidy(text)) && typeof this.hooks.onAction === "function") {
          this.hooks.onAction("NEW_CLAIM");
          return;
        }
        this._say(
          this.lang === "hi" ? "ठीक है। आपका पैकेज तैयार है।" : "Okay. Your package is ready.",
        );
        return;
      }

      if (this.state === "PROCESS" || this.state === "REVIEW") return;

      return this._handleFieldInput(text);
    }

    _handleFieldInput(text) {
      const config = STATES[this.state];
      if (!config || !config.field) return;

      if (looksLikeSkip(text)) return this._skipField();

      let value = null;
      try {
        value = config.parse ? config.parse(text, this) : tidy(text);
      } catch {
        value = null;
      }

      if (!value) {
        this._say(this._retryPrompt());
        return this._listen();
      }

      const confirmation =
        typeof config.confirm === "function" ? this._pickLanguage(config.confirm(value)) : null;
      this._setField(config.field, value, true);
      this.state = config.next;
      this._enter(confirmation);
    }

    _pickLanguage(pair) {
      return pair[this.lang] || pair.hi;
    }

    _retryPrompt() {
      const retry = {
        PATIENT_NAME: {
          hi: "नाम समझ नहीं आया। सिर्फ नाम बोलिए, या “Type instead” दबाइए।",
          en: "I didn't catch the name. Please say just the name, or use “Type instead”.",
        },
        HOSPITAL: {
          hi: "हॉस्पिटल का नाम फिर से बोलिए।",
          en: "Please say the hospital name again.",
        },
        ADMISSION_DATE: {
          hi: "तारीख समझ नहीं आई। जैसे “20 नवंबर” बोलिए।",
          en: "I couldn't read that date. Try something like “20 November”.",
        },
        DISCHARGE_DATE: {
          hi: "डिस्चार्ज की तारीख फिर से बोलिए, जैसे “24 नवंबर”।",
          en: "Please say the discharge date again, for example “24 November”.",
        },
        BILL_TOTAL: {
          hi: "रकम समझ नहीं आई। जैसे “अड़तालीस हज़ार पाँच सौ” बोलिए।",
          en: "I couldn't read that amount. Try something like “forty eight thousand five hundred”.",
        },
        PAID_AMOUNT: {
          hi: "भरी हुई रकम फिर से बोलिए, या “पूरा” कहिए।",
          en: "Please say the amount you paid again, or say “the full amount”.",
        },
        POLICY_NUMBER: {
          hi: "पॉलिसी नंबर फिर से बोलिए, या “पता नहीं” कहिए।",
          en: "Please say the policy number again, or say “I don't know”.",
        },
        UIN: {
          hi: "UIN फिर से बोलिए, या “पता नहीं” कहिए।",
          en: "Please say the UIN again, or say “I don't know”.",
        },
      };
      const pair = retry[this.state] || {
        hi: "फिर से बोलिए।",
        en: "Please say that again.",
      };
      return this._pickLanguage(pair);
    }

    _skipField() {
      const config = STATES[this.state];
      if (!config) return;
      if (this.state === "DOCUMENTS") return this._advanceWith("DOCUMENTS");
      if (config.next && !config.required) {
        if (config.field) this.skipped.add(config.field);
        this._say(
          this.lang === "hi"
            ? "ठीक है, इसे बाद में भर सकते हैं।"
            : "Okay, we can fill that in later.",
        );
        this.state = config.next;
        return this._enter();
      }
      this._say(
        this.lang === "hi"
          ? "यह जानकारी क्लेम के लिए ज़रूरी है। बोलिए, या “Type instead” से लिख दीजिए।"
          : "That detail is needed for the claim. Please say it, or use “Type instead”.",
      );
      this._listen();
    }

    _advanceWith(stateKey) {
      const config = STATES[stateKey];
      const next = config?.next;
      if (next) {
        this.state = next;
        return this._enter();
      }
      this.state = "PROCESS";
      return this._enter();
    }

    _setLanguage(lang) {
      this.lang = lang === "en" ? "en" : "hi";
      if (typeof this.hooks.onLanguage === "function") this.hooks.onLanguage(this.lang);
    }

    _setField(field, value, persist) {
      this.fields[field] = value;
      if (persist !== false && typeof this.hooks.onField === "function") {
        this.hooks.onField(field, value);
      }
    }

    _firstEmptyState() {
      for (const key of STEPS) {
        const config = STATES[key];
        if (!config.field) continue;
        if (this.skipped.has(config.field)) continue;
        if (!this.fields[config.field]) return key;
      }
      // Everything else is either answered or deliberately skipped, so the
      // next useful action is adding documents rather than re-asking.
      return "DOCUMENTS";
    }

    /* ---- listening ------------------------------------------------- */

    _listen() {
      // Cancelling the previous utterance resolves its promise, which asks for
      // a listen of its own. Never replace a listener that is already running,
      // or the claimant's sentence in progress is thrown away.
      if (this.listening) return;
      if (typeof this.hooks.canListen === "function" && !this.hooks.canListen()) {
        if (!this.consentWarned && typeof this.hooks.onNeedsConsent === "function") {
          this.consentWarned = true;
          this.hooks.onNeedsConsent();
        }
        return;
      }
      const Recognition = speechRecognition();
      if (!Recognition) {
        if (!this.unsupportedWarned && typeof this.hooks.onUnsupported === "function") {
          this.unsupportedWarned = true;
          this.hooks.onUnsupported();
        }
        return;
      }
      this._stopListening();
      try {
        const recognition = new Recognition();
        recognition.lang = localeFor(this.lang);
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        let finalText = "";

        recognition.onstart = () => {
          this.listening = true;
          if (typeof this.hooks.onListening === "function") this.hooks.onListening(true);
        };
        recognition.onresult = (event) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const result = event.results[i];
            if (result.isFinal) finalText += result[0].transcript;
            else interim += result[0].transcript;
          }
          if (typeof this.hooks.onTranscript === "function") {
            this.hooks.onTranscript(interim || finalText, Boolean(finalText));
          }
        };
        recognition.onerror = (event) => {
          const code = event?.error || "";
          if (code !== "aborted" && code !== "no-speech" && typeof this.hooks.onError === "function") {
            this.hooks.onError(
              this.lang === "hi"
                ? "आवाज़ नहीं पकड़ पाया। माइक दबाकर फिर बोलिए, या “Type instead” लिखिए।"
                : "I couldn't hear that. Tap the microphone and try again, or use “Type instead”.",
            );
          }
        };
        recognition.onend = () => {
          this.listening = false;
          if (typeof this.hooks.onListening === "function") this.hooks.onListening(false);
          if (typeof this.hooks.onTranscript === "function") this.hooks.onTranscript("", false);
          const heard = finalText.trim();
          finalText = "";
          this.recognition = null;
          if (heard) this._handleInput(heard);
        };
        this.recognition = recognition;
        recognition.start();
        this.listening = true;
        if (typeof this.hooks.onListening === "function") this.hooks.onListening(true);
      } catch {
        this.listening = false;
        if (typeof this.hooks.onListening === "function") this.hooks.onListening(false);
      }
    }

    _stopListening() {
      if (this.recognition) {
        try {
          this.recognition.onend = null;
          this.recognition.stop();
        } catch {
          /* stopping an already-stopped recogniser is fine */
        }
        this.recognition = null;
      }
      if (this.listening) {
        this.listening = false;
        if (typeof this.hooks.onListening === "function") this.hooks.onListening(false);
      }
    }
  }

  window.ClaimSathiVoice = {
    Flow,
    states: ORDER,
    steps: STEPS,
    parseIndianNumber,
    parseSpokenDate,
    extractFieldsFromStory,
  };
})();
