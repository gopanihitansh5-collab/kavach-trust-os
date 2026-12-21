/* Scam Shield message analyzer (from the scam-shield repo).  Pure and local: no network, no model,
   nothing stored.  Links are inspected as text and never opened. */

import library from './library.js';
const copy = {
    en: {
        uncertainty: "Text alone cannot verify the sender. Check independently before acting.",
        risk: "Strong warning signs match a known scam mechanism; sender identity is not verified.",
        routine: "This resembles a routine notice or safety warning, but its sender is not verified.",
        verify: "Verify in your existing official app, at a branch, or using a number you already trust.",
        stop: "Pause. Do not use links or phone numbers from this message.",
        secrets: "Do not share OTP, PIN or passwords, or approve an unexpected payment.",
        loss: "If money was lost, contact your bank immediately and report financial cyber fraud on 1930.",
        disclaimer: "Second opinion, not a guarantee. Not financial or legal advice.",
        family: "Please help me verify this message through an official channel. I will not share codes or send money before checking.",
        general: "Unverified message",
        routineName: "Routine notice or safety warning",
        short: "A shortened URL hides the destination.",
        insecure: "A link uses insecure HTTP.",
        link: "Message links do not prove who sent it.",
        credential: "It asks for a private code or account credential.",
        qr: "It asks to scan a QR code or use a PIN to receive money.",
        remote: "It suggests a remote-access app in a financial/support context.",
        investment: "It promises guaranteed or doubled investment returns.",
        pattern: "The combination matches this known scam mechanism.",
        warning: "It resembles a warning against sharing secrets.",
        notice: "It resembles a routine notice without a detected demand for secrets or payment.",
    },
    hi: {
        uncertainty: "केवल संदेश से भेजने वाले की पहचान पता नहीं चलती. कार्रवाई से पहले अलग माध्यम से जांचें.",
        risk: "ज्ञात धोखे के मजबूत संकेत मिले हैं; भेजने वाले की पहचान सत्यापित नहीं है.",
        routine: "यह सामान्य सूचना या सुरक्षा चेतावनी जैसा है, लेकिन भेजने वाले की पहचान सत्यापित नहीं है.",
        verify: "अपने आधिकारिक ऐप, शाखा या पहले से भरोसेमंद नंबर से पुष्टि करें.",
        stop: "रुकें. इस संदेश के लिंक या फोन नंबर का इस्तेमाल न करें.",
        secrets: "OTP, PIN या पासवर्ड साझा न करें और अनजान भुगतान मंजूर न करें.",
        loss: "पैसे खोए हों तो तुरंत बैंक से संपर्क करें और वित्तीय साइबर धोखे की रिपोर्ट 1930 पर करें.",
        disclaimer: "दूसरी राय है, गारंटी नहीं. यह वित्तीय या कानूनी सलाह नहीं है.",
        family: "कृपया आधिकारिक माध्यम से यह संदेश जांचने में मेरी मदद करें. जांच से पहले मैं कोड साझा या भुगतान नहीं करूंगा.",
        general: "असत्यापित संदेश",
        routineName: "सामान्य सूचना या सुरक्षा चेतावनी",
        short: "छोटा लिंक असली गंतव्य छिपाता है.",
        insecure: "लिंक असुरक्षित HTTP इस्तेमाल करता है.",
        link: "संदेश का लिंक भेजने वाले की पहचान का प्रमाण नहीं है.",
        credential: "यह गुप्त कोड या खाते की जानकारी मांगता है.",
        qr: "यह पैसे पाने के लिए QR स्कैन करने या PIN डालने को कहता है.",
        remote: "वित्तीय या सपोर्ट संदर्भ में रिमोट एक्सेस ऐप सुझाया गया है.",
        investment: "निवेश में गारंटीड या दोगुने रिटर्न का वादा है.",
        pattern: "इन संकेतों का मेल एक ज्ञात धोखे जैसा है.",
        warning: "यह गुप्त जानकारी साझा न करने की चेतावनी जैसा है.",
        notice: "यह सामान्य सूचना जैसी है; गुप्त जानकारी या भुगतान की मांग नहीं मिली.",
    },
};
export function analyze(text, language = "en") {
    const input = parseRequest(text, language);
        const c = copy[language];
    const t = input.text
        .normalize("NFKC")
        .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F]/g, "")
        .replace(/<[^>]*>/g, " ")
        .toLowerCase();
    // Lexical checks only: never resolve, follow or fetch user-provided URLs.
    const urls = t.match(/(?:https?:\/\/|www\.)[^\s<>]+/g) ?? [];
    const has = (re) => re.test(t);
    const secret = has(/\b(otp|pin|cvv|password)\b|पासवर्ड|पिन|ओटीपी/);
    const warning = has(/do not share|never share|don't share|do not install|never scan|न (?:दें|बताएं)|साझा न|मत (?:बताना|बताओ|करो)|kabhi nahi maangta/);
    const ask = has(/\b(share|tell|send|submit|enter|provide|batao|bhejo|approve|accept)\b|भेजो|भेजें|डालें|बताओ|साझा करें|approve करें/);
    // Remove scoped negative instructions before looking for remaining positive
    // requests. A warning elsewhere must not suppress an attacker request.
    const requestText = t
        .replace(/(?:do not|never|don't)\s+(?:share|send|tell|enter|install|scan)[^.!?;]*(?:[.!?;]|$)/g, " ")
        .replace(/(?:otp|pin|पासवर्ड)[^.!?;]*(?:साझा न करें|न दें|mat batana|मत बताना)[^.!?;]*(?:[.!?;]|$)/g, " ");
    const activeAsk = /\b(share|tell|send|submit|enter|provide|batao|bhejo|approve|accept)\b|भेजो|भेजें|डालें|बताओ|साझा करें/.test(requestText);
    const directAsk = secret &&
        activeAsk &&
        (!warning ||
            /(?:share|tell|send|submit|enter|provide|batao|bhejo|भेजो|भेजें|डालें)\s+(?:your\s+|me\s+|अपना\s+)?(?:otp|pin|cvv|password|पासवर्ड)/.test(requestText));
    const broadSecretRequest = /(?:disclose|give me|send me|provide|bata do|बताओ|बताएं|भेजो|भेजें|enter|submit|share)[^.!?;]{0,65}(?:otp|pin|cvv|password|one[ -]time password|verification code|six[ -]digit|पिन|ओटीपी|पासवर्ड)|(?:otp|pin|password|code)[^.!?;]{0,30}(?:bata do|बताओ|भेजो)/.test(requestText);
    const unresolvedSecret = secret &&
        !warning &&
        /(?:disclose|give|provide|bata|बताओ|enter|share|send|submit)/.test(t);
    const payment = has(/\b(pay|payment|transfer|recharge|fee|deposit|paise bhejo)\b|फीस|पैसे भेज|भुगतान|रिचार्ज/);
    const urgency = has(/urgent|now|today|tonight|blocked|expire|arrest|disconnect|abhi|तुरंत|आज|बंद/);
    const features = {
        credential_request: directAsk || broadSecretRequest,
        qr_receive: has(/\bqr\b/) &&
            has(/receive|refund|पैसे पाने/) &&
            has(/scan|स्कैन/) &&
            !warning,
        remote_access: has(/anydesk|teamviewer|remote.access/) &&
            has(/install|refund|bank|support/) &&
            !warning,
        investment: has(/guaranteed returns|double your money|गारंटीड|पैसा दोगुना/) &&
            !warning,
        kyc: has(/kyc|केवाईसी/),
        prize: has(/lottery|prize|इनाम|लॉटरी/),
        job: has(/job|work.from.home|नौकरी/),
        loan: has(/loan|लोन/),
        parcel: has(/parcel|courier|redelivery|पार्सल|डिलीवरी/),
        police: has(/police|digital arrest|पुलिस|डिजिटल अरेस्ट/),
        utility: has(/electricity|disconnect|बिजली/),
        impersonation: has(/new number|naya number|नया नंबर/),
        refund: has(/refund|रिफंड/),
        collect: has(/collect request/),
        task: has(/telegram|task|टास्क|टेलीग्राम/),
        payment,
        urgency,
        url: urls.length > 0,
    };
    const matched = library.filter((p) => p.signals.every((s) => features[s]));
    const strong = features.credential_request ||
        features.qr_receive ||
        features.remote_access ||
        features.investment ||
        matched.some((p) => p.signals.length > 1);
    const urlRisk = urls.length > 0;
    // Message content is not authenticated positive evidence. The low-risk class
    // is limited to recognizable routine notices/warnings without conflicting asks.
    const routine = has(/no action required|has been credited|payment received|delivered|payment complete|कोई कार्रवाई|वेतन जमा|interview scheduled|loan statement ready/);
    const benign = (warning || routine) &&
        !strong &&
        !urlRisk &&
        !activeAsk &&
        !unresolvedSecret &&
        !broadSecretRequest &&
        !/\b(transfer|pay|recharge|deposit|install|scan)\b|पैसे भेज|भुगतान करें|रिचार्ज करें/.test(requestText) &&
        !(!warning && payment && !has(/payment received|payment complete/));
    const verdict = strong
        ? "likely_scam"
        : benign
            ? "probably_fine"
            : "suspicious";
    const p = matched.find((p) => p.signals.length > 1) ?? matched[0];
    const reasons = [];
    if (features.credential_request)
        reasons.push({ signal: "credential_request", text: c.credential });
    if (features.qr_receive)
        reasons.push({ signal: "qr_receive", text: c.qr });
    if (features.remote_access)
        reasons.push({ signal: "remote_access", text: c.remote });
    if (features.investment)
        reasons.push({ signal: "investment", text: c.investment });
    if (p && !reasons.length)
        reasons.push({ signal: p.id, text: c.pattern });
    if (urls.some((u) => /^http:\/\//.test(u)))
        reasons.push({ signal: "insecure_url", text: c.insecure });
    if (urls.some((u) => /\b(bit\.ly|tinyurl\.com|t\.co)\b/.test(u)))
        reasons.push({ signal: "shortened_url", text: c.short });
    if (urlRisk && !reasons.length)
        reasons.push({ signal: "unverified_url", text: c.link });
    if (!reasons.length)
        reasons.push({
            signal: benign ? "routine_notice" : "unknown_context",
            text: benign ? (warning ? c.warning : c.notice) : c.uncertainty,
        });
    return {
        verdict,
        confidence_note: strong ? c.risk : benign ? c.routine : c.uncertainty,
        pattern: {
            id: strong && p ? p.id : benign ? "routine_notice" : "unknown",
            name: strong && p ? p.name[language] : benign ? c.routineName : c.general,
        },
        reasons,
        do_now: strong ? [c.stop, c.verify, c.loss] : [c.verify],
        dont: [c.secrets],
        report_to: [
            {
                name: language === "hi"
                    ? "राष्ट्रीय साइबर अपराध पोर्टल"
                    : "National Cybercrime Reporting Portal",
                hint: language === "hi"
                    ? "वित्तीय धोखा: 1930"
                    : "Financial cyber fraud: 1930",
                url: "https://cybercrime.gov.in/",
            },
        ],
        family_message: c.family,
        language,
        disclaimer: c.disclaimer,
    };
}

export const MAX_TEXT = 5000;
function parseRequest(text, language) {
    const clean = typeof text === "string" ? text.trim() : "";
    if (!clean) throw new RangeError("Paste a message to check.");
    if (clean.length > MAX_TEXT) throw new RangeError("Messages can be at most 5,000 characters.");
    if (language !== "en" && language !== "hi") throw new RangeError("Language must be en or hi.");
    return { text: clean, language };
}
