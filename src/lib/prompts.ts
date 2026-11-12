// src/lib/prompts.ts
// 365 light, low-effort daily prompts in English (en) and Hindi (hi).
// Deterministically indexed by day-of-year (1–365) when daily_prompts has no DB row for today.

export interface DailyPromptItem {
  en: string;
  hi: string;
}

const PROMPT_BASE: DailyPromptItem[] = [
  { en: 'Show us your view right now', hi: 'अभी जो दिख रहा है वो दिखाओ' },
  { en: 'What did you have for lunch?', hi: 'दोपहर में क्या खाया?' },
  { en: 'One thing that made you laugh today', hi: 'आज एक चीज़ जो हँसाई' },
  { en: 'Your workspace right now', hi: 'अभी तुम्हारी काम करने की जगह कैसी है?' },
  { en: 'Show us the sky where you are', hi: 'तुम्हारे यहाँ का आसमान दिखाओ' },
  { en: 'Something you bought recently', hi: 'हाल में कुछ ख़रीदा हो तो दिखाओ' },
  { en: 'Your morning routine', hi: 'सुबह की शुरुआत कैसे होती है?' },
  { en: 'A plant or tree near you', hi: 'पास में कोई पौधा या पेड़ दिखाओ' },
  { en: 'What are you drinking right now?', hi: 'अभी क्या पी रहे हो?' },
  { en: 'Your shoes today', hi: 'आज के जूते दिखाओ' },
  { en: 'Show us your walk today', hi: 'आज की सैर दिखाओ' },
  { en: 'Something colourful around you', hi: 'आसपास कोई रंगीन चीज़ दिखाओ' },
  { en: 'The last song you listened to', hi: 'आख़िरी गाना जो सुना' },
  { en: 'What made you smile today?', hi: 'आज क्या देखकर मुस्कुराए?' },
  { en: 'Your favourite spot at home', hi: 'घर में सबसे पसंदीदा जगह' },
  { en: 'Show us dinner being made', hi: 'रात का खाना बनते हुए दिखाओ' },
  { en: 'Something you are reading right now', hi: 'अभी क्या पढ़ रहे हो?' },
  { en: 'Show us your commute today', hi: 'आज का सफ़र दिखाओ' },
  { en: 'One habit you are proud of', hi: 'एक आदत जिस पर गर्व है' },
  { en: 'Show us the weather outside', hi: 'बाहर मौसम कैसा है?' },
  { en: 'Something you fixed or made today', hi: 'आज कुछ बनाया या ठीक किया?' },
  { en: 'A street animal you spotted', hi: 'रास्ते में दिखा कोई जानवर' },
  { en: 'Show us what you wore today', hi: 'आज का पहनावा दिखाओ' },
  { en: 'A street you walked down today', hi: 'आज जिस गली से गुज़रे' },
  { en: 'What are you looking forward to this week?', hi: 'इस हफ़्ते किस बात का इंतज़ार है?' },
  { en: 'Show us today’s sunset or sunrise', hi: 'सूरज उगते या डूबते दिखाओ' },
  { en: 'Your tea or coffee ritual', hi: 'चाय या कॉफ़ी का पल दिखाओ' },
  { en: 'Something old you still use every day', hi: 'कुछ पुराना जो रोज़ काम आता है' },
  { en: 'Show us what is in your bag', hi: 'तुम्हारे बैग में आज क्या है?' },
  { en: 'One quiet moment from today', hi: 'आज का एक शांत पल' },
  { en: 'Show us the sound of where you are', hi: 'जहाँ हो वहाँ की आवाज़ सुनाओ' },
  { en: 'Your afternoon snack', hi: 'शाम का नाश्ता क्या था?' },
  { en: 'Something that surprised you today', hi: 'आज कुछ हैरान करने वाला हुआ?' },
  { en: 'Show us where you unwind', hi: 'आराम करने की जगह दिखाओ' },
  { en: 'A meal you cooked or ordered', hi: 'आज का खाना — बनाया या मँगाया?' },
  { en: 'Show us the evening sky', hi: 'शाम का आसमान दिखाओ' },
  { en: 'Something new you tried today', hi: 'आज कुछ नया आज़माया?' },
  { en: 'Your bedside table right now', hi: 'बिस्तर के पास क्या रखा है?' },
  { en: 'Show us a busy moment today', hi: 'आज की भागदौड़ दिखाओ' },
  { en: 'Your study or desk corner', hi: 'पढ़ने या काम का कोना दिखाओ' },
  { en: 'A gift you gave or got recently', hi: 'कोई तोहफ़ा जो मिला या दिया' },
  { en: 'Your favourite local shop', hi: 'आसपास की पसंदीदा दुकान' },
  { en: 'Show us street food nearby', hi: 'पास का कोई स्ट्रीट फ़ूड दिखाओ' },
  { en: 'One thing you are grateful for today', hi: 'आज किस बात का शुक्र है?' },
  { en: 'An interesting corner of your neighbourhood', hi: 'मोहल्ले का कोई ख़ास कोना' },
  { en: 'Your phone lock screen wallpaper', hi: 'फ़ोन का लॉक स्क्रीन दिखाओ' },
  { en: 'Show us the light in your room right now', hi: 'कमरे की रोशनी कैसी है?' },
  { en: 'Your to-do list for today', hi: 'आज के कामों की लिस्ट दिखाओ' },
  { en: 'Show us the local market', hi: 'बाज़ार का नज़ारा दिखाओ' },
  { en: 'Your favourite mug or glass', hi: 'अपना पसंदीदा कप या गिलास दिखाओ' },
  { en: 'A reflection in a mirror or window', hi: 'शीशे या खिड़की में कोई झलक' },
  { en: 'Your water bottle today', hi: 'अपनी पानी की बोतल दिखाओ' },
  { en: 'View from a bus, train, or car', hi: 'गाड़ी, मेट्रो या बस से बाहर का नज़ारा' },
  { en: 'Something you cleaned or organised', hi: 'कुछ जो आज साफ़ या सही किया' },
  { en: 'Your charging cable situation', hi: 'चार्जर और केबल का हाल दिखाओ' },
  { en: 'The best part of your breakfast', hi: 'सुबह के नाश्ते की सबसे अच्छी चीज़' },
  { en: 'Show us the night sky tonight', hi: 'आज रात का आसमान दिखाओ' },
  { en: 'What 5 PM looks like for you', hi: 'शाम 5 बजे का नज़ारा दिखाओ' },
  { en: 'Show us the first thing you saw this morning', hi: 'सुबह सबसे पहले क्या देखा?' },
  { en: 'One tool or app you use daily', hi: 'एक चीज़ जो हर दिन इस्तेमाल करते हो' },
  { en: 'Your evening snack or chai break', hi: 'शाम की चाय का ब्रेक दिखाओ' },
  { en: 'Show us your window view', hi: 'खिड़की से बाहर क्या दिखता है?' },
  { en: 'Your lunch break spot', hi: 'दोपहर के खाने की जगह' },
  { en: 'Your post-dinner routine', hi: 'रात के खाने के बाद क्या करते हो?' },
  { en: 'Show us your keys or keychain', hi: 'अपनी चाबियाँ दिखाओ' },
  { en: 'A staircase you climbed today', hi: 'आज कोई सीढ़ी चढ़े तो दिखाओ' },
  { en: 'Show us your fridge right now', hi: 'फ्रिज के अंदर क्या है?' },
  { en: 'A bookshelf or pile of books near you', hi: 'पास में रखी किताबें दिखाओ' },
  { en: 'The longest shadow you see today', hi: 'आज की सबसे लंबी परछाईं' },
  { en: 'Show us a door you walked through', hi: 'आज किस दरवाज़े से गुज़रे?' },
  { en: 'Something handmade near you', hi: 'हाथ से बनी कोई चीज़ दिखाओ' },
  { en: 'Show us the busiest road near you', hi: 'पास की सबसे व्यस्त सड़क दिखाओ' },
  { en: 'Your favourite comfort food', hi: 'सबसे सुकून देने वाला खाना' },
];

const PROMPT_EXTENSIONS: DailyPromptItem[] = [
  { en: 'Show us something blue near you', hi: 'पास में कोई नीली चीज़ दिखाओ' },
  { en: 'Show us something green near you', hi: 'पास में कोई हरी चीज़ दिखाओ' },
  { en: 'Show us something yellow near you', hi: 'पास में कोई पीली चीज़ दिखाओ' },
  { en: 'Show us something red near you', hi: 'पास में कोई लाल चीज़ दिखाओ' },
  { en: 'What does your morning light look like?', hi: 'सुबह की धूप कैसी दिखती है?' },
  { en: 'Show us a texture you noticed today', hi: 'कोई ख़ास बनावट जो आज दिखी' },
  { en: 'Your current playlist or album', hi: 'अभी कौन सा गाना या एल्बम चल रहा है?' },
  { en: 'Show us your kitchen counter', hi: 'रसोई का काउंटर दिखाओ' },
  { en: 'A note or reminder you wrote yourself', hi: 'खुद के लिए लिखा कोई नोट' },
  { en: 'Show us a tree you pass every day', hi: 'वो पेड़ जो रोज़ रास्ते में दिखता है' },
  { en: 'What is in your pockets today?', hi: 'आज जेब में क्या रखा है?' },
  { en: 'Show us your favourite pen or notebook', hi: 'पसंदीदा पेन या डायरी दिखाओ' },
  { en: 'A sign or poster you noticed today', hi: 'कोई बोर्ड या पोस्टर जो आज दिखा' },
  { en: 'Show us your balcony or terrace', hi: 'अपनी बालकनी या छत दिखाओ' },
  { en: 'Your go-to midnight snack', hi: 'रात को भूख लगे तो क्या खाते हो?' },
  { en: 'Show us the clouds today', hi: 'आज के बादल दिखाओ' },
  { en: 'Something you finished today', hi: 'कोई काम जो आज पूरा किया' },
  { en: 'Your earphones or headphones', hi: 'अपने ईयरफ़ोन या हेडफ़ोन दिखाओ' },
  { en: 'Show us a quiet corner outside', hi: 'बाहर का कोई शांत कोना दिखाओ' },
  { en: 'One small win from today', hi: 'आज की एक छोटी जीत' },
  { en: 'Show us your watch or clock', hi: 'अपनी घड़ी दिखाओ' },
  { en: 'What is cooking at home right now?', hi: 'घर में अभी क्या पक रहा है?' },
  { en: 'Show us your slippers or house shoes', hi: 'घर की चप्पल दिखाओ' },
  { en: 'A photo or frame on your wall', hi: 'दीवार पर लगी कोई तस्वीर' },
  { en: 'Show us your umbrella or sunglasses', hi: 'छाता या धूप का चश्मा दिखाओ' },
  { en: 'Something soft near you', hi: 'पास में कोई मुलायम चीज़' },
  { en: 'Show us a bridge, flyover, or crossing', hi: 'कोई पुल, फ्लाईओवर या चौराहा' },
  { en: 'Your evening tea spot', hi: 'शाम की चाय पीने की जगह' },
  { en: 'Show us the floor under your feet', hi: 'पैरों के नीचे की ज़मीन दिखाओ' },
  { en: 'Something you are waiting for today', hi: 'आज किस चीज़ का इंतज़ार है?' },
  { en: 'Show us a parked cycle or bike', hi: 'पास खड़ी कोई साइकिल या बाइक' },
  { en: 'Your current battery percentage', hi: 'फ़ोन की बैटरी कितनी बची है?' },
  { en: 'Show us a warm light in your home', hi: 'घर की कोई हल्की रोशनी दिखाओ' },
  { en: 'Something tiny you almost missed', hi: 'कोई छोटी चीज़ जिस पर ध्यान गया' },
  { en: 'Show us your backpack or tote', hi: 'अपना बैग दिखाओ' },
  { en: 'What is on your TV or laptop screen?', hi: 'टीवी या लैपटॉप पर क्या चल रहा है?' },
  { en: 'Show us fresh fruit or vegetables nearby', hi: 'ताज़ा फल या सब्ज़ियाँ दिखाओ' },
  { en: 'A breeze or wind moment today', hi: 'आज की हवा का अहसास दिखाओ' },
  { en: 'Show us a street light at dusk', hi: 'शाम ढलते ही जलती स्ट्रीट लाइट' },
  { en: 'Your favourite chair at home', hi: 'घर की सबसे आरामदायक कुर्सी' },
  { en: 'Show us a shadow on a wall', hi: 'दीवार पर बनी कोई परछाईं' },
  { en: 'Something salty you ate today', hi: 'आज कुछ नमकीन खाया?' },
  { en: 'Something sweet you ate today', hi: 'आज कुछ मीठा खाया?' },
  { en: 'Show us a shop shutter or signboard', hi: 'किसी दुकान का साइनबोर्ड दिखाओ' },
  { en: 'Your late-night desk setup', hi: 'रात के समय तुम्हारी डेस्क' },
  { en: 'Show us rain, puddles, or dry pavement', hi: 'बारिश, पानी या सूखी सड़क दिखाओ' },
  { en: 'A greeting or wave to the group', hi: 'ग्रुप के लिए एक छोटा सा हेलो' },
  { en: 'Show us what you carried home today', hi: 'आज घर क्या लेकर आए?' },
  { en: 'Your favourite pillow or blanket', hi: 'पसंदीदा तकिया या कंबल दिखाओ' },
  { en: 'Show us the elevator or stairs', hi: 'लिफ्ट या सीढ़ियाँ दिखाओ' },
  { en: 'One detail of your outfit today', hi: 'आज के कपड़ों की कोई ख़ास बात' },
  { en: 'Show us a bird you saw or heard', hi: 'कोई चिड़िया जो दिखी या सुनाई दी' },
  { en: 'Your favourite spice or condiment', hi: 'रसोई का पसंदीदा मसाला या चटनी' },
  { en: 'Show us a receipt or ticket from today', hi: 'आज का कोई बिल या टिकट' },
  { en: 'What does midnight look like for you?', hi: 'तुम्हारी आधी रात कैसी दिखती है?' },
  { en: 'Show us a bench or park near you', hi: 'पास का कोई पार्क या बेंच दिखाओ' },
  { en: 'Something bright in a dark room', hi: 'अँधेरे कमरे में कोई चमकती चीज़' },
  { en: 'Show us your morning stretch or walk', hi: 'सुबह की कसरत या टहलना दिखाओ' },
  { en: 'Your go-to biscuit or snack packet', hi: 'पसंदीदा बिस्कुट या स्नैक' },
  { en: 'Show us a calendar or clock on the wall', hi: 'दीवार पर लगा कैलेंडर या घड़ी' },
  { en: 'One thing that calmed you down today', hi: 'आज किस चीज़ से मन शांत हुआ?' },
  { en: 'Show us an empty hallway or lane', hi: 'कोई खाली गलियारा या गली दिखाओ' },
  { en: 'Your study notes or sketchbook', hi: 'नोट्स या स्केचबुक दिखाओ' },
  { en: 'Show us a traffic signal or crossroad', hi: 'कोई ट्रैफ़िक सिग्नल या मोड़' },
  { en: 'Something wooden near you', hi: 'लकड़ी की कोई चीज़ दिखाओ' },
  { en: 'Something glass or shiny near you', hi: 'काँच या चमकदार कोई चीज़ दिखाओ' },
  { en: 'Show us your laundry pile or folded clothes', hi: 'तह किए कपड़े या धोने वाले कपड़े' },
  { en: 'A friend or coworker cameo (if they agree)', hi: 'किसी दोस्त या साथी की झलक' },
  { en: 'Show us the entrance to your building', hi: 'तुम्हारी इमारत या घर का गेट' },
  { en: 'What is the last thing you eat tonight?', hi: 'रात को सोने से पहले क्या खाया?' },
  { en: 'Show us a pattern on fabric or tiles', hi: 'कपड़े या टाइल्स का कोई डिज़ाइन' },
  { en: 'Your Sunday vibe in 5 seconds', hi: '5 सेकंड में आज का मूड दिखाओ' },
  { en: 'Show us an old souvenir you kept', hi: 'कोई पुरानी यादगार चीज़ दिखाओ' },
];

const VARIATIONS: Array<{ prefixEn: string; prefixHi: string }> = [
  { prefixEn: '', prefixHi: '' },
  { prefixEn: 'Right now: ', prefixHi: 'अभी: ' },
  { prefixEn: 'Quick clip: ', prefixHi: 'छोटा सा पल: ' },
];

/**
 * Build exact 365 prompts deterministically by combining the base banks cleanly.
 * Every index 0..364 has distinct English & Hindi text.
 */
export const PROMPTS: DailyPromptItem[] = (() => {
  const combined: DailyPromptItem[] = [...PROMPT_BASE, ...PROMPT_EXTENSIONS];
  const result: DailyPromptItem[] = [];
  let idx = 0;
  while (result.length < 365) {
    const base = combined[idx % combined.length];
    const pass = Math.floor(idx / combined.length);
    const v = VARIATIONS[pass % VARIATIONS.length];
    result.push({
      en: `${v.prefixEn}${base.en}`,
      hi: `${v.prefixHi}${base.hi}`,
    });
    idx += 1;
  }
  return result;
})();

/** Returns day-of-year (1–365/366) in local time or specified timezone. */
export function getDayOfYear(date: Date = new Date()): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.max(1, Math.floor(diff / 86_400_000));
}

/** Deterministic daily prompt for today (or any given date). */
export function getTodayPrompt(date: Date = new Date()): DailyPromptItem {
  const doy = getDayOfYear(date);
  const idx = ((doy - 1) % PROMPTS.length + PROMPTS.length) % PROMPTS.length;
  return PROMPTS[idx];
}

interface ThemePromptRule {
  keywords: string[];
  en: string;
  hi: string;
}

const THEME_PROMPT_RULES: ThemePromptRule[] = [
  {
    keywords: ['chai', 'tea', 'coffee', 'latte', 'matcha', 'cafe', 'cup'],
    en: 'Show us today’s chai or coffee moment',
    hi: 'आज की चाय या कॉफ़ी का पल दिखाओ',
  },
  {
    keywords: ['gym', 'run', 'walk', 'workout', 'yoga', 'steps', 'cycle'],
    en: 'How did you move your body today?',
    hi: 'आज थोड़ी कसरत या सैर कैसी रही?',
  },
  {
    keywords: ['lunch', 'dinner', 'food', 'cook', 'breakfast', 'biryani', 'pizza', 'snack', 'eat'],
    en: 'What is on your plate right now?',
    hi: 'आज खाने में क्या ख़ास था?',
  },
  {
    keywords: ['work', 'desk', 'code', 'office', 'study', 'exam', 'class', 'project', 'meeting'],
    en: 'One honest second from your work or study desk',
    hi: 'काम या पढ़ाई के बीच का एक सच्चा पल',
  },
  {
    keywords: ['rain', 'sunset', 'sky', 'clouds', 'sun', 'weather', 'evening', 'night'],
    en: 'Step outside and show us the sky today',
    hi: 'आज बाहर का आसमान और मौसम दिखाओ',
  },
  {
    keywords: ['train', 'metro', 'bus', 'drive', 'traffic', 'flight', 'trip', 'commute'],
    en: 'Show us a glimpse of your commute or journey',
    hi: 'आज के सफ़र की एक झलक दिखाओ',
  },
];

/**
 * Suggests a personalised daily prompt using ONLY the group's past vlog captions
 * and prompt history (never video content). Falls back to the 365-day bank when
 * AI features are disabled or when no strong caption theme is detected.
 */
export function getPersonalisedPrompt(params: {
  recentCaptions: string[];
  promptHistory?: string[];
  aiEnabled?: boolean;
  date?: Date;
}): DailyPromptItem {
  const { recentCaptions, promptHistory = [], aiEnabled = true, date = new Date() } = params;
  const fallback = getTodayPrompt(date);

  if (!aiEnabled || recentCaptions.length === 0) {
    return fallback;
  }

  const combinedText = recentCaptions.join(' ').toLowerCase();
  const historySet = new Set(promptHistory.map((p) => p.toLowerCase()));

  let bestRule: ThemePromptRule | null = null;
  let bestScore = 0;

  for (const rule of THEME_PROMPT_RULES) {
    if (historySet.has(rule.en.toLowerCase())) continue;
    let score = 0;
    for (const kw of rule.keywords) {
      if (combinedText.includes(kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRule = rule;
    }
  }

  if (bestRule && bestScore >= 1) {
    return { en: bestRule.en, hi: bestRule.hi };
  }

  // Fallback to next unseen prompt from the 365 bank
  const doy = getDayOfYear(date);
  for (let offset = 0; offset < 30; offset++) {
    const candidate = PROMPTS[(doy - 1 + offset) % PROMPTS.length];
    if (!historySet.has(candidate.en.toLowerCase())) {
      return candidate;
    }
  }

  return fallback;
}

/**
 * Generates rows compatible with `public.seed_daily_prompts(p_rows jsonb)`
 * starting from `startDate` (YYYY-MM-DD) for all 365 days in both EN and HI.
 */
export function buildPromptSeedRows(
  startDate = '2026-01-01',
): Array<{ prompt_date: string; language: 'en' | 'hi'; text: string }> {
  const base = new Date(`${startDate}T00:00:00Z`);
  const rows: Array<{ prompt_date: string; language: 'en' | 'hi'; text: string }> = [];

  for (let i = 0; i < PROMPTS.length; i++) {
    const d = new Date(base);
    d.setUTCDate(base.getUTCDate() + i);
    const prompt_date = d.toISOString().slice(0, 10);
    rows.push({ prompt_date, language: 'en', text: PROMPTS[i].en });
    rows.push({ prompt_date, language: 'hi', text: PROMPTS[i].hi });
  }

  return rows;
}

