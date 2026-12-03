// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Server-owned, source-grounded draft only. Delivery requires a separate guard.
function draftClaimAnswer(question, claim = {}) {
  const query = String(question || "").normalize("NFKC").toLocaleLowerCase("en-IN");
  const locale = claim.locale === "hi" ? "hi"
    : claim.locale === "hinglish" ? "hinglish"
      : /[\u0900-\u097f]/u.test(query) ? "hi"
      : /\b(mera|meri|kitna|kaunsa|kyun|kya)\b/.test(query) ? "hinglish" : "en";
  const t = (en, hi, hinglish) => locale === "hi" ? hi : locale === "hinglish" ? hinglish : en;
  const paiseToRupees = (raw) => {
    if (!/^-?\d+$/.test(String(raw ?? ""))) return null;
    const amount = BigInt(raw), n = amount < 0n ? -amount : amount;
    return (amount < 0n ? "-" : "") + "₹" + (n / 100n) + "." + String(n % 100n).padStart(2, "0");
  };
  if (/kitna|claim amount|how much|payable|claim ban|कितना|राशि|रकम|भुगतान/.test(query)) {
    const amount = String(claim?.confirmed?.total_bill_rupees || "");
    const shown = /^\d+(?:\.\d{1,2})?$/.test(amount) ? "₹" + amount :
      t("not confirmed", "अभी पुष्टि नहीं हुई", "abhi confirm nahi");
    return t(
      "The confirmed bill total is " + shown + ". This is not a payable estimate or a coverage decision.",
      "पुष्टि की गई बिल राशि " + shown + " है। यह भुगतान का अनुमान या बीमा कवरेज का निर्णय नहीं है।",
      "Confirmed bill total " + shown + " hai. Ye payable estimate nahi hai; insurer ka final decision pending hai."
    );
  }
  if (/missing|document|paper|kaunsa|कौन|दस्तावेज|कागज|कागज़/.test(query)) {
    const missing = (claim?.questions || []).map((r) => r.question).filter(Boolean);
    if (!missing.length) return t(
      "No missing item is recorded. Please review the original documents.",
      "फिलहाल कोई अनुपलब्ध जानकारी दर्ज नहीं है। मूल दस्तावेज़ जाँचें।",
      "Abhi missing item record nahi hai. Original documents review karein."
    );
    return t("Please confirm: ", "कृपया इन बातों की पुष्टि करें: ", "In baaton ki pushti chahiye: ")
      + missing.join(" ");
  }
  if (/deduction|settlement|कटौती|काटा|kyun|why|निपटान/.test(query)) {
    const data = claim?.reconciliation;
    if (!data) return t(
      "The settlement has not been reconciled. Add supporting source documents.",
      "निपटान की राशि का मिलान अभी नहीं हुआ है। संबंधित दस्तावेज़ जोड़ें।",
      "Settlement documents ki reconciliation abhi nahi hui. Source documents add karein."
    );
    const amount = paiseToRupees(data.unexplained_paise) ||
      t("unknown", "उपलब्ध नहीं", "unknown");
    return t(
      "Unexplained arithmetic difference: " + amount +
        ". No wrongful denial is inferred; request an itemized explanation.",
      "बिना स्पष्टीकरण का गणितीय अंतर " + amount +
        " है। इससे गलत अस्वीकृति का निष्कर्ष नहीं निकलता; मदवार विवरण माँगें।",
      "Unexplained arithmetic difference " + amount +
        " hai. Isse galat denial nahi maana gaya; itemized explanation maangein."
    );
  }
  if (/room|rent|कमरा|किराया/.test(query)) return t(
    "The room-rent limit needs verification against the current policy schedule and endorsements.",
    "कमरे के किराए की सीमा की वर्तमान पॉलिसी शेड्यूल और संशोधनों से पुष्टि करनी होगी।",
    "Room rent limit ko current policy schedule aur endorsements se verify karna zaroori hai."
  );
  if (/expense|item|खर्च|बिल/.test(query)) {
    const items = claim?.workflow_preview?.expense_mappings || [];
    if (items.length) {
      const suffix = t("Terminology only; coverage not assessed.",
        "यह केवल श्रेणी की पहचान है, कवरेज का निर्णय नहीं।",
        "Sirf terminology match hai; coverage decide nahi hua.");
      const unknown = t("category needs confirmation", "श्रेणी की पुष्टि चाहिए",
        "category confirm karni hai");
      return items.map((item) => String(item.source_phrase || "") + ": " +
        (item.normalized_label || unknown) + ". " + suffix).join(" ");
    }
  }
  return t(
    "The confirmed record does not answer that question. Ask a reviewer or provide supporting evidence.",
    "पुष्टि किए गए रिकॉर्ड में इस प्रश्न का उत्तर नहीं है। समीक्षक से पूछें या संबंधित प्रमाण दें।",
    "Confirmed source se jawab nahi mila. Kripya relevant document ya human reviewer se confirm karein."
  );
}
module.exports = { draftClaimAnswer };
