// Each row is English, Roman Hindi, Hindi and Tamil, in that order.
export const languages = ['en', 'hinglish', 'hi', 'ta']
const rows = {
  CUSTOMER_NOT_REACHABLE: [
    'We missed you at delivery. When can we try again?',
    'Delivery ke waqt aapse baat nahi hui. Dobara kab aayein?',
    'डिलीवरी के समय आपसे संपर्क नहीं हुआ। फिर कब आएँ?',
    'டெலிவரியின்போது உங்களைத் தொடர்புகொள்ள முடியவில்லை. மீண்டும் எப்போது வரலாம்?',
  ],
  FUTURE_DELIVERY_REQUESTED: [
    'You asked for a later delivery. Which day and time work for you?',
    'Aapne baad mein delivery maangi thi. Kis din aur kis waqt aayein?',
    'आपने बाद में डिलीवरी माँगी थी। किस दिन और समय आएँ?',
    'பின்னர் டெலிவரி செய்யச் சொன்னீர்கள். எந்த நாள், எந்த நேரம் வரலாம்?',
  ],
  ADDRESS_ISSUE: [
    'We couldn’t find your address. Please share your house number, street, landmark and 6-digit PIN.',
    'Pata nahi mila. House number, gali, landmark aur 6 digit ka PIN bhejein.',
    'पता नहीं मिला। मकान नंबर, गली, नज़दीकी पहचान और 6 अंकों का पिनकोड भेजें।',
    'முகவரியைக் கண்டறிய முடியவில்லை. வீட்டு எண், தெரு, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க அஞ்சல் குறியீட்டை அனுப்பவும்.',
  ],
  COD_NOT_READY: [
    'Cash wasn’t available at delivery. Would you like to switch to prepaid or schedule another attempt?',
    'Cash nahi tha. Online pay karna hai ya dobara delivery chahiye?',
    'नकद उपलब्ध नहीं था। ऑनलाइन भुगतान करेंगे या फिर से डिलीवरी चाहेंगे?',
    'பணம் தயாராக இல்லை. ஆன்லைனில் செலுத்த விரும்புகிறீர்களா அல்லது மீண்டும் டெலிவரி வேண்டுமா?',
  ],
  CUSTOMER_REFUSED: [
    'The order was marked refused. Would you like another delivery attempt or should we return it?',
    'Order refuse hua tha. Dobara delivery chahiye ya wapas bhejein?',
    'ऑर्डर लेने से मना किया गया था। फिर डिलीवरी करें या वापस भेजें?',
    'ஆர்டர் மறுக்கப்பட்டது. மீண்டும் டெலிவரி செய்யவா அல்லது திருப்பி அனுப்பவா?',
  ],
  when: [
    'Choose a day and slot (morning, afternoon or evening).',
    'Din aur slot batayein (subah, dopahar ya shaam).',
    'दिन और समय बताएँ (सुबह, दोपहर या शाम)।',
    'நாள் மற்றும் நேரத்தைத் தெரிவிக்கவும் (காலை, மதியம் அல்லது மாலை).',
  ],
  invalid: [
    'We can only deliver today through the next three days, excluding Sunday. Available dates',
    'Aaj se agle 3 din tak, Sunday ko chhod kar. Dates',
    'आज से अगले 3 दिन तक, रविवार छोड़कर। उपलब्ध तारीखें',
    'இன்று முதல் அடுத்த 3 நாட்கள் வரை, ஞாயிறு தவிர. தேதிகள்',
  ],
  pin: [
    'Please send a serviceable 6-digit PIN.',
    'Serviceable 6 digit PIN bhejein.',
    'कृपया सेवा क्षेत्र का 6 अंकों वाला पिनकोड भेजें।',
    'சேவை உள்ள 6 இலக்க அஞ்சல் குறியீட்டை அனுப்பவும்.',
  ],
  number: [
    'Please share your house or flat number and street.',
    'House ya flat number aur gali batayein.',
    'मकान या फ्लैट नंबर और गली बताएँ।',
    'வீட்டு எண் மற்றும் தெருவைத் தெரிவிக்கவும்.',
  ],
  landmark: [
    'What landmark is nearby?',
    'Paas mein kaunsa landmark hai?',
    'पास में कौन सी पहचान है?',
    'அருகிலுள்ள அடையாளம் என்ன?',
  ],
  morning: ['morning', 'subah', 'सुबह', 'காலை'],
  afternoon: ['afternoon', 'dopahar', 'दोपहर', 'மதியம்'],
  evening: ['evening', 'shaam', 'शाम', 'மாலை'],
  reattempt: ['Try delivery again on', 'Dobara delivery', 'फिर डिलीवरी', 'மீண்டும் டெலிவரி'],
  address_update: [
    'Update the delivery address to',
    'Naya delivery address',
    'नया डिलीवरी पता',
    'புதிய முகவரி',
  ],
  prepaid: [
    'Switch from cash to prepaid and request a payment link',
    'Online payment link ke liye prepaid karein',
    'प्रीपेड करके भुगतान लिंक मँगाएँ',
    'முன்பணம் செலுத்தும் முறைக்கு மாற்றி பணம் செலுத்தும் இணைப்பைக் கோரலாமா',
  ],
  rto: [
    'Return this order to the sender',
    'Order wapas bhejein',
    'ऑर्डर वापस भेजें',
    'ஆர்டரைத் திருப்பி அனுப்பவா',
  ],
  confirm: [
    'Reply Yes to confirm or send a correction.',
    'Confirm karne ke liye Haan likhein ya correction bhejein.',
    'पुष्टि के लिए हाँ लिखें या बदलाव बताएँ।',
    'உறுதிப்படுத்த ஆம் எனப் பதிலளிக்கவும் அல்லது திருத்தத்தை அனுப்பவும்.',
  ],
  ok_reattempt: [
    'Thank you. Delivery is scheduled for',
    'Shukriya. Delivery book ho gayi',
    'धन्यवाद। डिलीवरी तय हो गई',
    'நன்றி. டெலிவரி திட்டமிடப்பட்டது',
  ],
  ok_address_update: [
    'Thank you. Your delivery address has been updated.',
    'Shukriya. Pata update ho gaya.',
    'धन्यवाद। पता बदल दिया गया है।',
    'நன்றி. முகவரி புதுப்பிக்கப்பட்டது.',
  ],
  ok_prepaid: [
    'Switched to prepaid. Look for the payment link from Dellivery.',
    'Prepaid ho gaya. Dellivery ka payment link dekhein.',
    'प्रीपेड हो गया। डेलिवरी का भुगतान लिंक देखें।',
    'முன்பணம் செலுத்தும் முறைக்கு மாற்றப்பட்டது. Dellivery அனுப்பும் இணைப்பைப் பார்க்கவும்.',
  ],
  ok_rto: [
    'Return confirmed. Thank you for letting us know.',
    'Return confirm ho gaya. Shukriya.',
    'वापसी की पुष्टि हो गई। धन्यवाद।',
    'திருப்பி அனுப்புவது உறுதி செய்யப்பட்டது. நன்றி.',
  ],
  ok_opt_out: [
    'You’re opted out. We won’t message you again.',
    'Ab hum message nahi bhejenge.',
    'अब हम आपको संदेश नहीं भेजेंगे।',
    'இனி உங்களுக்கு செய்தி அனுப்ப மாட்டோம்.',
  ],
  close_politely: [
    'Sorry for the trouble. I’ll close this chat. Our support team can help if needed.',
    'Takleef ke liye maaf karein. Chat band kar raha hoon. Support se madad mil sakti hai.',
    'परेशानी के लिए क्षमा करें। बातचीत यहीं समाप्त करते हैं। ज़रूरत हो तो सहायता टीम से संपर्क करें।',
    'சிரமத்திற்கு மன்னிக்கவும். உரையாடலை முடிக்கிறேன். தேவைப்பட்டால் உதவிக் குழுவை அணுகவும்.',
  ],
  no_promise: [
    'I can’t offer a refund, discount or free shipping. Would you prefer another attempt or a return?',
    'Refund, discount ya free delivery nahi de sakte. Dobara delivery ya return?',
    'रिफंड, छूट या मुफ़्त डिलीवरी नहीं दे सकते। दोबारा डिलीवरी या वापसी?',
    'பணம் திரும்ப, தள்ளுபடி அல்லது இலவச டெலிவரி வழங்க முடியாது. மீண்டும் டெலிவரியா அல்லது திருப்பி அனுப்பவா?',
  ],
  redirect: [
    'I can only help with this delivery. Would you like a new slot, address change, prepaid payment or return?',
    'Sirf delivery mein madad kar sakta hoon. Naya slot, address, prepaid ya return?',
    'मैं केवल डिलीवरी में मदद कर सकता हूँ। नया समय, पता, प्रीपेड या वापसी?',
    'டெலிவரிக்கு மட்டுமே உதவ முடியும். நேரம், முகவரி, முன்பணம் அல்லது திருப்பி அனுப்ப வேண்டுமா?',
  ],
  reminder: [
    'Just checking in once. Do you still need help with your delivery?',
    'Ek reminder. Delivery mein madad chahiye?',
    'एक बार याद दिला रहे हैं। डिलीवरी में मदद चाहिए?',
    'ஒரு நினைவூட்டல். டெலிவரிக்கு உதவி வேண்டுமா?',
  ],
  elapsed: [
    'That time has already passed.',
    'Yeh waqt beet gaya hai.',
    'वह समय बीत चुका है।',
    'அந்த நேரம் கடந்துவிட்டது.',
  ],
  change: [
    'Your earlier request is still on file. Our team will check the change with dispatch.',
    'Pehli request abhi bhi darj hai. Team dispatch se badlav check karegi.',
    'पहला अनुरोध दर्ज है। हमारी टीम बदलाव के लिए डिस्पैच से जाँच करेगी।',
    'முந்தைய கோரிக்கை பதிவில் உள்ளது. மாற்றத்தை எங்கள் குழு சரிபார்க்கும்.',
  ],
  handoff: [
    'I’m passing this to our delivery team for review.',
    'Delivery team ko review ke liye bhej raha hoon.',
    'हमारी डिलीवरी टीम इसकी जाँच करेगी।',
    'எங்கள் டெலிவரி குழு இதைச் சரிபார்க்கும்.',
  ],
}
export const say = (c, key) => rows[key][languages.indexOf(c.lang)] ?? rows[key][0]
export const policies = {
  default: { tone: 'friendly', actions: ['reattempt', 'address_update', 'prepaid', 'rto'], languages },
  Wakefit: { tone: 'formal' },
  Plum: { tone: 'friendly' },
}
export const policy = (c) => ({ ...policies.default, ...policies[c.brand] })
