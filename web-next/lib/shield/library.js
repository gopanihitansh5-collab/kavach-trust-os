/* 15 scam families from the scam-shield pattern library. */
export default [
  {
    "id": "fake_kyc",
    "name": {
      "en": "Fake KYC update",
      "hi": "फर्जी KYC अपडेट"
    },
    "signals": [
      "kyc",
      "credential_request",
      "urgency"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "otp_theft",
    "name": {
      "en": "OTP or PIN theft",
      "hi": "OTP या PIN की चोरी"
    },
    "signals": [
      "credential_request"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "qr_receive",
    "name": {
      "en": "QR code to receive money",
      "hi": "पैसे पाने के लिए QR कोड"
    },
    "signals": [
      "qr_receive"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "remote_access",
    "name": {
      "en": "Remote-access trap",
      "hi": "रिमोट एक्सेस का जाल"
    },
    "signals": [
      "remote_access"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "lottery_fee",
    "name": {
      "en": "Prize or lottery fee",
      "hi": "इनाम या लॉटरी की फीस"
    },
    "signals": [
      "prize",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "job_fee",
    "name": {
      "en": "Job advance fee",
      "hi": "नौकरी की अग्रिम फीस"
    },
    "signals": [
      "job",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "loan_fee",
    "name": {
      "en": "Loan advance fee",
      "hi": "लोन की अग्रिम फीस"
    },
    "signals": [
      "loan",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "parcel_fee",
    "name": {
      "en": "Unexpected parcel fee",
      "hi": "अनजान पार्सल की फीस"
    },
    "signals": [
      "parcel",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "digital_arrest",
    "name": {
      "en": "Digital-arrest threat",
      "hi": "डिजिटल अरेस्ट की धमकी"
    },
    "signals": [
      "police",
      "payment",
      "urgency"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "utility_cut",
    "name": {
      "en": "Utility disconnection threat",
      "hi": "बिजली काटने की धमकी"
    },
    "signals": [
      "utility",
      "payment",
      "urgency"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "investment",
    "name": {
      "en": "Guaranteed investment return",
      "hi": "गारंटीड निवेश रिटर्न"
    },
    "signals": [
      "investment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "impersonation",
    "name": {
      "en": "Emergency impersonation",
      "hi": "आपातकाल में पहचान का धोखा"
    },
    "signals": [
      "impersonation",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "refund_collect",
    "name": {
      "en": "Refund collect-request trap",
      "hi": "रिफंड के नाम पर पेमेंट रिक्वेस्ट"
    },
    "signals": [
      "refund",
      "collect"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "phishing",
    "name": {
      "en": "Suspicious credential link",
      "hi": "जानकारी चुराने वाला लिंक"
    },
    "signals": [
      "credential_request",
      "url"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  },
  {
    "id": "task_scam",
    "name": {
      "en": "Paid task or recharge trap",
      "hi": "टास्क या रिचार्ज का जाल"
    },
    "signals": [
      "task",
      "payment"
    ],
    "source": "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=53372"
  }
];
