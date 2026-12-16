import { db } from "../db/connection.js";

// Replies and suggested next steps stay on the store server. Never pass account
// records or delivery information to a language model.
const guide = {
  missing: [
    "Did the purchase email never arrive, or did you lose a key you previously received? Check the checkout address before raising a ticket. Don’t pay again for a missing delivery.",
    "Pehli mail nahi aayi ya pehle mili hui key kho gayi? Ticket se pehle checkout email check karo. Missing delivery ke liye dobara pay mat karo.",
    ["mail", "lost", "activation", "transfer"],
  ],
  mail: [
    "Before raising a ticket, please check the delivery email you entered at checkout, including its spelling. Search Spam and Promotions for “Velo”. Gifts go to the recipient. If you paid, don’t pay again.",
    "Ticket raise karne se pehle checkout email ki spelling ek baar check karo. Spam aur Promotions mein “Velo” search karo. Gift ki key recipient ko jaati hai. Payment ho gayi hai toh dobara pay mat karo.",
    ["delivery", "typo", "checked", "giftMail"],
  ],
  typo: [
    "Please double-check the checkout email on your receipt before raising a ticket. If it’s wrong, contact support privately with your payment ID and the correct email. Only support can verify and correct the delivery address. Don’t buy another key.",
    "Ticket raise karne se pehle receipt par checkout email dobara check karo. Galat hai toh support ko private email mein payment ID aur sahi address bhejo. Verification ke baad hi address change ho sakta hai. Dobara pay mat karo.",
    ["contact", "delivery"],
  ],
  checked: [
    "If the checkout address is correct and the email is still missing, send the payment ID and order email privately to support. Ask them to check delivery. You don’t need to buy a replacement for an undelivered order.",
    "Checkout email sahi hai aur Spam mein bhi mail nahi mili? Support ko private email mein payment ID aur order email bhejkar delivery check karwao. Iske liye replacement mat khareedo.",
    ["contact", "delivery", "typo"],
  ],
  giftMail: [
    "A gift goes to the recipient’s inbox. Check the recipient address in the gift order before raising a ticket. Ask them to search Spam and Promotions. The delivery check here works only for the recipient’s signed-in address.",
    "Gift recipient ke inbox mein jaata hai. Ticket se pehle recipient ka email aur Spam folder check karao. Delivery check recipient ke Google account se hi chalega.",
    ["typo", "checked", "delivery"],
  ],
  payment: [
    "If you were charged, don’t retry checkout. Check the payment status and the delivery address on the receipt. For a duplicate or unresolved debit, send the payment reference privately to support.",
    "Paise kat gaye hain toh dobara pay mat karo. Receipt mein payment status aur delivery email check karo. Double charge ya pending debit ke liye support ko payment reference privately bhejo.",
    ["delivery", "mail", "contact", "refund"],
  ],
  activation: [
    "Copy the complete key from your latest delivery email and use the activation email shown there. A Google sign-in doesn’t activate Velo. If the key was replaced, only the new key works. Don’t paste it here.",
    "Latest delivery mail se poori key copy karo aur usi mail wala activation email use karo. Google login se Velo activate nahi hota. Replacement ke baad sirf nayi key chalegi. Yahan key mat bhejna.",
    ["transfer", "lost", "mail", "contact"],
  ],
  transfer: [
    "One license works on one computer. To move it, choose Missing license → New device. Use your full key, registered email and email code there. It costs ₹69. The old key stops working after the replacement is sent.",
    "Ek license ek computer par chalta hai. Missing license mein device transfer chuno. Wahan poori key, registered email aur email code chahiye. ₹69 mein nayi key bhejne ke baad purani key band ho jaati hai.",
    ["replacement", "otp", "contact"],
  ],
  lost: [
    "If you previously received the key, search your mailbox for “Velo” first. A ₹69 replacement needs your registered email, the last four characters and an email code in Missing license. The old key is disabled after the new one is sent. If you never received it, choose Missing email.",
    "Pehle inbox mein “Velo” search karo. Pehle mili key kho gayi hai toh Missing license mein registered email, last 4 characters aur email code se ₹69 ka replacement milega. Nayi key bhejne par purani band hogi. Pehli mail hi nahi aayi toh Missing email chuno.",
    ["replacement", "noProof", "mail"],
  ],
  noProof: [
    "If you don’t have the last four characters or access to the registered inbox, contact an admin for private verification. On Discord, join the server and ask for help in bug reports. Keep your key and payment details out of public channels.",
    "Last 4 characters ya registered inbox ka access nahi hai toh admin se private verification ke liye baat karo. Discord join karke bug reports mein help maango. Public channel mein key ya payment details mat daalna.",
    ["contact", "discord"],
  ],
  otp: [
    "The code goes to the registered license email. Check the spelling and Spam, then request a fresh code if it has been ten minutes. Enter it only in Missing license. Never share it in chat.",
    "Code registered license email par aata hai. Spelling aur Spam check karo. 10 minute baad naya code request karo. Code sirf Missing license mein daalo, chat mein nahi.",
    ["replacement", "noProof", "contact"],
  ],
  download: [
    "In My account, use your activation email and full key to get a fresh link. Choose AE 2019–2022 for AE 2020 or AE 2023–2027 for newer versions. Google sign-in alone doesn’t unlock the ZIP.",
    "My account mein activation email aur poori key se fresh link lo. AE 2020 ke liye 2019–2022 ZIP aur newer versions ke liye 2023–2027 ZIP chuno. Sirf Google sign-in se ZIP unlock nahi hoti.",
    ["account", "install", "activation"],
  ],
  install: [
    "Close After Effects. Extract the ZIP for your AE version and follow its setup guide. Restart AE and open Window → Extensions → Keshav Velo Tools. Still missing? Tell support your AE version and OS.",
    "After Effects band karo, matching ZIP extract karke uski setup guide follow karo. AE restart karke Window → Extensions → Keshav Velo Tools kholo. Panel na dikhe toh support ko AE version aur OS batao.",
    ["tutorial", "download", "contact"],
  ],
  refund: [
    "After email delivery, sales are final subject to applicable law. Support can review duplicate charges, failed payments or missing deliveries. Confirm the checkout email before raising a ticket.",
    "License email deliver hone ke baad sale final hai, applicable law ke subject mein. Double charge ya missing delivery ke liye checkout email check karke support se baat karo.",
    ["policy", "payment", "contact"],
  ],
  gift: [
    "Choose Gift at checkout. Check the recipient’s address before paying. That’s where the key will go.",
    "Checkout par Gift chuno. Payment se pehle recipient ka email check karo. Key usi par jaayegi.",
    ["sendGift", "giftMail"],
  ],
  updates: [
    "Choose product emails in My account. You can turn them off there or unsubscribe from an update email.",
    "My account mein product emails on ya off kar sakte ho. Update mail mein bhi unsubscribe link milega.",
    ["account"],
  ],
  price: [
    "Choose India or International at checkout to see the current price. Apply a coupon if you have one and check the final amount before paying.",
    "Checkout mein India ya International select karo. Coupon hai toh apply karke payment se pehle final amount check kar lo.",
    ["shop", "gift"],
  ],
  tools: [
    "Choose a demo chapter or try the tool in the interactive preview. Auto captions need a connected transcription key. Features vary by AE version.",
    "Demo ka chapter chuno ya interactive panel mein tool try karo. Auto captions ke liye transcription key connect karni hogi. Features AE version par depend karte hain.",
    ["features", "install"],
  ],
  contact: [
    "For private help, email support with a short description. For an order issue, double-check the checkout email before raising a ticket. Never send your full license key, password or OTP.",
    "Private help ke liye support ko issue ka short description email karo. Order ke liye ticket se pehle checkout email check karo. Full key, password ya OTP kabhi share mat karo.",
    ["contact", "discord"],
  ],
  clarify: [
    "What went wrong? Tell me what you were trying to do and the error you saw, without sharing any private details.",
    "Kis step par dikkat aayi? Error ka short description batao. Private details yahan mat bhejna.",
    ["mail", "payment", "activation", "install", "contact"],
  ],
};

const rules = [
  [
    "checked",
    /(?:mail|address).{0,9}(?:is correct|sahi hai|सही है)|(?:confirmed|verified) (?:the )?(?:e?mail|address)/,
  ],

  [
    "typo",
    /typo|misspell|(?:wrong|incorrect|mistak|galat|glt|galt|bad|invalid|change|update|correct my|different|spelling).{0,35}(?:mail|address)|(?:mail|address).{0,35}(?:wrong|incorrect|mistak|galat|glt|galt|change|invalid|different|spelling)/,
  ],
  [
    "noProof",
    /last (?:4|four)|four characters|inbox access|lost access|access.{0,12}(?:mail|inbox)|mail.{0,15}access/,
  ],
  ["otp", /ओटीपी|\botp\b|verification code|email code|confirmation code|one time code/],
  ["giftMail", /gift.{0,28}(mail|receive|nahi|nhi|missing|deliver)|recipient/],
  ["refund", /refund|cancel my order|paisa wapas|return policy|रिफंड/],
  ["payment", /twice|duplicate|double charg|charged (?:2|two)/],
  [
    "transfer",
    /device|already (?:used|activated|logged|login)|new (?:pc|computer|laptop)|shift|transfer|second pc|दूसरे|डिवाइस/,
  ],
  ["lost", /\b(?:lost|forgot|misplaced|deleted|kho|gum|gumm)\b|खो (?:गई|गया)/],
  [
    "activation",
    /(?:wrong|incorrect|invalid|galat|glt).{0,10}(?:key|licen[cs]e)|(?:key|license).{0,12}(?:galat|glt|invalid|incorrect|wrong)|activation|activate|not working|nahi chal|काम नहीं|नहीं चल/,
  ],
  ["checked", /checked.{0,20}(?:spam|inbox|email)|spam.{0,15}(?:empty|check|nahi|nothing)|still missing/],
  ["updates", /subscribe|newsletter|product updates|launch emails/],
  [
    "mail",
    /mail|inbox|spam|not (?:received|delivered|arrived)|never got|haven.?t (?:got|received)|didn.?t (?:get|receive)|did not (?:get|receive)|no key|where.{0,12}(?:license|key)|license nahi (?:aay|ay)|haven.?t received|license नहीं (?:आ|मिल)|nahi mil|key nahi (?:aay|ay)|नहीं मिली|नहीं मिला/,
  ],
  ["payment", /payment|charged|debit|paise|paisa|kat gay|razorpay|pending|\bupi\b|पैसे|पेमेंट/],
  ["install", /install|setup|\bcep\b|not showing|panel missing|compatib|20(?:19|2[0-7])/],
  ["download", /download|zip|expired link/],
  ["gift", /gift/],
  ["missing", /licen[cs]e|missing key/],
  ["price", /price|buy|cost|coupon|discount|kitna/],
  [
    "tools",
    /tool|features|srt|graph|liquid glass|caption|carousel|overlay|audio cleaner|beat marker|bg remover/,
  ],
  ["contact", /contact|support|ticket|human|discord|agent|customer care/],
];

export function guideReply(question, previous, language) {
  const q = question
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\b(?:emial|e-mail|e mail|emaill|emal|maiil|mial|male id)\b/g, "email")
    .replace(/\b(?:licence|liscense|lisence|licnse|licens|licance|lisense)\b/g, "license")
    .replace(/\b(?:pymnt|payement|paymnt|pament|paymet)\b/g, "payment")
    .replace(/\b(?:incrrect|incorect|wrng|worng|glat)\b/g, "wrong")
    .replace(/\b(?:nhi|nhe|nahin|nai|ni)\b/g, "nahi")
    .replace(/चाबी|लाइसेंस की/g, "key")
    .replace(/लाइसेंस|लाइसन्स/g, "license")
    .replace(/गलत/g, "wrong")
    .replace(/ई?मेल/g, "email");
  const hinglish =
    language === "hi" ||
    /[\u0900-\u097f]/.test(question) ||
    /\b(?:bhai|galat|glt|galt|hai|nahi|aayi|aaya|kya|kaise|karo|kho|mila|mili|paise|gaya|hua|kiya|karu|batao|dal diya)\b/.test(
      q,
    );
  const delivery = ["mail", "giftMail", "checked", "typo", "delivery", "payment", "missing"].includes(
    previous,
  );
  let topic;
  if (
    delivery &&
    /^(?:yes|haan|ha|done|checked|checked spam|still nothing|still no|sahi hai|kar liya|nahi mili|abhi bhi nahi|still waiting|already checked)[.!? ]*$/.test(
      q,
    )
  )
    topic = "checked";
  else if (delivery && /^(?:wrong|galat|glt|incorrect|misspelled)(?: hai| tha)?[.!? ]*$/.test(q))
    topic = "typo";
  else if (previous && /still (?:not working|stuck)|same (?:issue|error)|phir bhi|abhi bhi problem/.test(q))
    topic = "contact";
  else topic = rules.find(([, pattern]) => pattern.test(q))?.[0] || "clarify";
  const [english, hindi, actions] = guide[topic];
  return { topic, answer: hinglish ? hindi : english, language: hinglish ? "hi" : "en", actions };
}

// Explicitly requested by the signed-in recipient. No email, ID or key from
// the form is used for lookup. A sending status isn't proof of inbox receipt.
export function deliveryReply(sub, language) {
  const latest = db
    .prepare(
      "SELECT d.state FROM members m JOIN users u ON u.email=m.email " +
        "JOIN purchases p ON p.user_id=u.id LEFT JOIN delivery_status d " +
        "ON d.payment_provider=p.payment_provider AND d.payment_id=p.payment_id " +
        "WHERE m.sub=? AND p.status='paid' ORDER BY p.id DESC LIMIT 1",
    )
    .get(sub);
  const status = {
    sent: [
      "Your latest paid order was marked sent. Search Spam and Promotions for “Velo”.",
      "Latest paid order ki email bheji gayi hai. Spam aur Promotions mein “Velo” search karo.",
    ],
    pending: [
      "Your latest paid order is awaiting email delivery. Check again shortly.",
      "Latest paid order ki email pending hai. Thodi der mein dobara check karo.",
    ],
    failed: [
      "Email delivery failed for your latest paid order. Contact support privately with the payment ID.",
      "Latest paid order ki mail send nahi hui. Support ko privately payment ID bhejo.",
    ],
    review: [
      "Your latest paid order needs a manual review. Contact support privately.",
      "Latest paid order ko manual review chahiye. Support se privately baat karo.",
    ],
  };
  const state =
    status[latest?.state] ||
    (latest
      ? [
          "I found a paid order but can’t confirm email delivery.",
          "Paid order mila lekin email ka status confirm nahi hua.",
        ]
      : [
          "I couldn’t match a paid order to this Google email. Gifts use the recipient’s address.",
          "Is Google email se paid order match nahi hua. Gift recipient ke email par jaata hai.",
        ]);
  const answer =
    language === "hi"
      ? state[1] + " Ticket se pehle checkout email check karo. Dobara pay mat karo."
      : state[0] + " Before raising a ticket, check the checkout email. Don’t pay again.";
  return { topic: "delivery", answer, language, actions: ["typo", "checked", "contact"] };
}
