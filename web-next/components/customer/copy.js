/* Words on the customer's phone.  Plain, short, and no product or engineering terms.
   Marathi and Hindi need review by a native speaker before a pilot. */
export const LANGS = [['en', 'English'], ['hi', 'हिंदी'], ['mr', 'मराठी']];

export const T = {
  en: {
    hello: 'Hello', choose: 'Who are you paying?', pay: 'Pay', paying: 'Paying', back: 'Back', onCall: 'You are on a call', sharing: 'Your screen is being shared',
    checking: 'Checking this payment', checkingSub: 'This takes a moment. Your money has not moved.', paused: 'Your payment is paused', question: 'Question', of: 'of',
    type: 'Type your answer', send: 'Send', speak: 'Tap to speak', listening: 'Listening', sure: 'Did I hear that right?', yesSend: 'Yes, send', again: 'Say it again',
    unheard: 'I could not hear that. Try again, or tap an answer.', blocked: 'The microphone is off. Tap or type your answer instead.', hidden: 'Message hidden. Never share your OTP, PIN or card number, not even here.',
    quick: ['Yes', 'No', 'I am not sure'], success: 'Payment sent', to: 'to', held: 'Payment on hold', blockedTitle: 'Payment blocked', released: 'Payment sent', safe: 'Your money is still in your account.',
    why: 'Why', cancel: 'Cancel this payment', release: 'I have checked. Pay anyway', sureRelease: 'Pay this person now? You cannot undo it.', yesPay: 'Yes, pay', keep: 'Keep on hold',
    told: 'was told', toldSub: 'Demo only. No message was sent.', report: 'Report this scam', another: 'Start again', readAloud: 'Read aloud', soundOff: 'Sound off', call: 'Cybercrime helpline: 1930',
  },
  hi: {
    hello: 'नमस्ते', choose: 'आप किसे पैसे भेज रहे हैं?', pay: 'भेजें', paying: 'भुगतान', back: 'वापस', onCall: 'आप कॉल पर हैं', sharing: 'आपकी स्क्रीन शेयर हो रही है',
    checking: 'भुगतान की जाँच हो रही है', checkingSub: 'थोड़ा रुकिए। आपके पैसे अभी नहीं गए हैं।', paused: 'आपका भुगतान रुका हुआ है', question: 'सवाल', of: '/',
    type: 'अपना जवाब लिखें', send: 'भेजें', speak: 'बोलने के लिए दबाएँ', listening: 'सुन रहे हैं', sure: 'क्या मैंने सही सुना?', yesSend: 'हाँ, भेजें', again: 'फिर से बोलें',
    unheard: 'सुनाई नहीं दिया। फिर बोलें या जवाब चुनें।', blocked: 'माइक बंद है। जवाब चुनें या लिखें।', hidden: 'संदेश छिपा दिया गया। अपना OTP, PIN या कार्ड नंबर किसी को न बताएँ, यहाँ भी नहीं।',
    quick: ['हाँ', 'नहीं', 'पता नहीं'], success: 'पैसे भेज दिए गए', to: 'को', held: 'भुगतान रोका गया है', blockedTitle: 'भुगतान बंद किया गया', released: 'पैसे भेज दिए गए', safe: 'आपके पैसे आपके खाते में ही हैं।',
    why: 'कारण', cancel: 'यह भुगतान रद्द करें', release: 'मैंने जाँच लिया है। फिर भी भेजें', sureRelease: 'अभी पैसे भेजें? यह वापस नहीं होगा।', yesPay: 'हाँ, भेजें', keep: 'रोककर रखें',
    told: 'को बताया गया', toldSub: 'केवल डेमो। कोई संदेश नहीं भेजा गया।', report: 'ठगी की शिकायत करें', another: 'फिर से शुरू करें', readAloud: 'पढ़कर सुनाएँ', soundOff: 'आवाज़ बंद', call: 'साइबर अपराध हेल्पलाइन: 1930',
  },
  mr: {
    hello: 'नमस्कार', choose: 'तुम्ही कोणाला पैसे पाठवत आहात?', pay: 'पाठवा', paying: 'पेमेंट', back: 'मागे', onCall: 'तुम्ही कॉलवर आहात', sharing: 'तुमची स्क्रीन शेअर होत आहे',
    checking: 'पेमेंट तपासत आहोत', checkingSub: 'थोडं थांबा. तुमचे पैसे अजून गेलेले नाहीत.', paused: 'तुमचं पेमेंट थांबवलं आहे', question: 'प्रश्न', of: '/',
    type: 'तुमचं उत्तर लिहा', send: 'पाठवा', speak: 'बोलण्यासाठी दाबा', listening: 'ऐकत आहोत', sure: 'मी बरोबर ऐकलं का?', yesSend: 'हो, पाठवा', again: 'पुन्हा बोला',
    unheard: 'ऐकू आलं नाही. पुन्हा बोला किंवा उत्तर निवडा.', blocked: 'माइक बंद आहे. उत्तर निवडा किंवा लिहा.', hidden: 'संदेश लपवला. तुमचा OTP, PIN किंवा कार्ड नंबर कोणालाही सांगू नका, इथेही नाही.',
    quick: ['हो', 'नाही', 'माहीत नाही'], success: 'पैसे पाठवले', to: 'यांना', held: 'पेमेंट रोखलं आहे', blockedTitle: 'पेमेंट बंद केलं', released: 'पैसे पाठवले', safe: 'तुमचे पैसे तुमच्या खात्यातच आहेत.',
    why: 'कारण', cancel: 'हे पेमेंट रद्द करा', release: 'मी तपासलं आहे. तरीही पाठवा', sureRelease: 'आता पैसे पाठवायचे? हे परत घेता येणार नाही.', yesPay: 'हो, पाठवा', keep: 'रोखून ठेवा',
    told: 'यांना कळवलं', toldSub: 'फक्त डेमो. कोणताही संदेश पाठवला नाही.', report: 'फसवणुकीची तक्रार करा', another: 'पुन्हा सुरू करा', readAloud: 'वाचून दाखवा', soundOff: 'आवाज बंद', call: 'सायबर गुन्हे हेल्पलाइन: 1930',
  },
};

/* Example answers so a visitor can play each story through without inventing one. */
export const REPLIES = {
  digital_arrest: {
    en: ['Yes, a police officer is on the call and telling me to hurry', 'They told me not to tell anyone; it is for police verification'],
    hi: ['हाँ, पुलिस वाले कॉल पर हैं, जल्दी करने को कह रहे हैं', 'उन्होंने कहा किसी को मत बताना'],
    mr: ['हो, पोलीस कॉलवर आहेत, लवकर करा म्हणत आहेत', 'त्यांनी सांगितलं कोणालाही सांगू नका'],
  },
  kyc_refund: {
    en: ['Yes, they asked me to share my screen for a refund', 'They asked for an OTP and told me not to tell anyone'],
    hi: ['हाँ, उन्होंने रिफंड के लिए स्क्रीन शेयर करने को कहा', 'उन्होंने OTP माँगा और कहा किसी को मत बताना'],
    mr: ['हो, त्यांनी रिफंडसाठी स्क्रीन शेअर करायला सांगितलं', 'त्यांनी OTP मागितला आणि कोणालाही सांगू नका म्हणाले'],
  },
  son_new_account: {
    en: ["No, no one is on a call; this is my son's new account", 'Yes, I know him; he is my son', 'Yes, I am sure'],
    hi: ['नहीं, कोई कॉल पर नहीं है, यह मेरे बेटे का नया खाता है', 'हाँ, मैं उन्हें जानती हूँ, वह मेरा बेटा है', 'हाँ, मुझे यकीन है'],
    mr: ['नाही, कॉलवर कोणी नाही, हे माझ्या मुलाचं नवीन खातं आहे', 'हो, मी त्याला ओळखते, तो माझा मुलगा आहे', 'हो, मला खात्री आहे'],
  },
};
