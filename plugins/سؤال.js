
import { readFile } from 'node:fs/promises';
const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

const debtKey = (chat, who) => `debt:${chat}:${who}`;

const DEBT_SHARE = 0.2;

function absorb(ctx, m) {
  const participants = (ctx?.groupMetadata?.participants || m?.metadata?.participants || []).filter(Boolean);
  for (const person of participants) {
    const raw = String(person?.id || person?.lid || '');
    const lid = person?.lid || (raw.endsWith('@lid') ? raw : null);
    const pn = person?.jid || person?.phoneNumber || (raw.endsWith('@s.whatsapp.net') ? raw : null);
    if (lid && pn) ctx.db.set(accountKey(digits(pn)), String(lid));
  }
}

function merge(ctx, chat, from, to) {
  if (!chat || !from || !to || from === to) return;
  for (const prefix of NUMERIC) {
    const source = `${prefix}:${chat}:${from}`;
    const target = `${prefix}:${chat}:${to}`;
    const value = ctx.db.get(source, null);
    if (value === null) continue;
    const current = ctx.db.get(target, null);
    if (prefix === 'loan') ctx.db.set(target, Math.max(Number(value) || 0, Number(current) || 0));
    else ctx.db.set(target, (Number(current) || 0) + (Number(value) || 0));
    ctx.db.delete(source);
  }
  const items = ctx.db.get(`inv:${chat}:${from}`, null);
  if (items && typeof items === 'object') {
    const current = ctx.db.get(`inv:${chat}:${to}`, null) || {};
    const out = { ...current };
    for (const [name, count] of Object.entries(items)) out[name] = (Number(out[name]) || 0) + (Number(count) || 0);
    ctx.db.set(`inv:${chat}:${to}`, out);
    ctx.db.delete(`inv:${chat}:${from}`);
  }
}

function accountOf(ctx, m) {
  absorb(ctx, m);

  const senderObj = m?.senderObj || {};
  const raw = typeof m?.sender === 'string' ? m.sender : (m?.sender?.jid || senderObj.jid || null);
  const lid = senderObj.lid || (m?.sender && typeof m?.sender === 'object' ? m.sender.lid : null) || (raw && String(raw).includes('@lid') ? raw : null);
  if (lid) return String(lid);
  const pn = senderObj.pn || senderObj.jid || raw || m?.senderNumber || null;
  if (!pn) return null;
  const chatJid = typeof m?.chat === 'string' ? m.chat : (m?.chat?.jid || null);
  const mapped = mappedLid(ctx, pn);
  if (!mapped) return String(pn);
  merge(ctx, chatJid, String(pn), mapped);
  return String(mapped);
}

const walletOf = (ctx, chat, who) => Number(ctx.db.get(walletKey(chat, who), 0)) || 0;

const debtOf = (ctx, chat, who) => Number(ctx.db.get(debtKey(chat, who), 0)) || 0;

const setWallet = (ctx, chat, who, value) => ctx.db.set(walletKey(chat, who), Math.max(0, Math.floor(value)));

const num = (value) => Number(value || 0).toLocaleString('en-US');

function grant(ctx, chat, who, amount) {
  const added = Math.max(0, Math.floor(amount));
  setWallet(ctx, chat, who, walletOf(ctx, chat, who) + added);
  const debt = debtOf(ctx, chat, who);
  if (debt <= 0) return { added, paid: 0, debt: 0, wallet: walletOf(ctx, chat, who) };
  const paid = Math.min(debt, Math.floor(added * DEBT_SHARE));
  if (paid > 0) {
    setWallet(ctx, chat, who, walletOf(ctx, chat, who) - paid);
    ctx.db.set(debtKey(chat, who), debt - paid);
  }
  return { added: added - paid, paid, debt: debt - paid, wallet: walletOf(ctx, chat, who) };
}

function rewardText(result) {
  if (!result.paid) return `رصيدك بقى ${num(result.wallet)} نقطة.`;
  const tail = result.debt > 0 ? `وفضل من القرض ${num(result.debt)}.` : 'والقرض اتسدد.';
  return `رصيدك بقى ${num(result.wallet)} نقطة، و${num(result.paid)} من المكافأة راحت للقرض. ${tail}`;
}


const LIST = [{"question":"من هم ابناء حكيم المسارات السته ؟","response":"اندر و اشورا"},{"question":"من الذي اخترع تقنية الايدو تنسي ؟","response":"توبيراما"},{"question":"كم مرة مات غوكو ؟","response":"ثمانية"},{"question":"ما اسم اخت جوي ؟","response":"سنيرتي"},{"question":"ما اسم عائلة شيكامارو ؟","response":"نارا"},{"question":"ما هوا اسم همستر لورا ؟","response":"همتارو"},{"question":"ما اسم ام روبين التي ماتت ؟","response":"الويفيا"},{"question":"من هو افضل شخص في العالم ؟","response":"انا"},{"question":"من هوا اليد اليمني لملك القراصنه ؟","response":"رايلي"},{"question":"ما هوا لقب ريوزاكي في ديث نوت ؟","response":"ال"},{"question":"كم مذكرة ظهرت في ديث نوت","response":"ثلاث مرات"},{"question":"من هو شبح الاتشيها ؟","response":"مادارا"},{"question":"اول شخص استخدم تنفس الشمس ؟","response":"يوريتشي"},{"question":"كيف مات ايتاتشي ؟","response":"بسبب المرض"},{"question":"عدد اعضاء الاكاتسكتي ؟","response":"عشر اعضاء"},{"question":"ماذا كان اسم اوبيتو عندما كان خفيا في الاكاتسكي ؟","response":"توبي"},{"question":"من هو والد ناروتو؟","response":"ميناتو"},{"question":"شخصية لُقبت بملك الشينوبي، من هي؟","response":"هاشيراما"},{"question":"ما اول شئ استرجعه هياكيمرا ؟","response":"الوجه"},{"question":"من هي اضعف شخصية في طاقم قبعة القش حسب تصريح الكاتب ؟","response":"يوسوب"},{"question":"ما اسم حاصد الارواح الذي كان برفقه ميسا في انمي ديث نوت ؟","response":"ريم"},{"question":"اصغر شخص ايقظ المانقيكو شارينغان ؟","response":"اوتشيها شيسوي"},{"question":"من صاحب مقولة ( السلام مستحيل طالما اننا نعيش في هذا العالم المشؤم ) ؟","response":"كيد"},{"question":"معني اسم كانيكي هو ؟","response":"الشجرة الذهبية"},{"question":"من الذي اخذ عين شيسوي ؟","response":"دانزو"},{"question":"من اول شخص علم غون وكيلوا استخدام النين ؟","response":"وينغ"},{"question":"من هي خطيئه الجشع ؟","response":"بان"},{"question":"من هو اول من سيطر علي الكيوبي ؟","response":"مادارا"},{"question":"ماذا يسمي زعيم دولة الريح ؟","response":"كازيكاجي"},{"question":"من الذي درب ناروتو علي الراسينغان ؟","response":"جيرايا"},{"question":"من الذي اخترع الراسينغان ؟","response":"الهوكاجي الرابع"},{"question":"من الذي ختم الكيوبي في ناروتو ؟","response":"الهوكاجي الرابع"},{"question":"من هو هاشيرا الماء ( تنفس الماء )","response":"غيو"},{"question":"من هو الشخص الذي اعطي روحه لغارا ؟","response":"تشيو"},{"question":"ما هو اسم التنفس الرئيسي لدي تانجيرو ؟","response":"تنفس الماء"},{"question":"ما اسم اخت تانيجرو ؟","response":"نيزوكو"},{"question":"ما هو لون عين نيزوكو ؟","response":"وردي"},{"question":"ماذا كان يعمل والد ايروين ؟","response":"مدرس"},{"question":"صبي يتيم يسمي ...بدون اي قدرات خارقه يحاول اثبات انه يستطيع ان يكون الاقوي في عالم كله سحر وقدرات خارقه","response":"استا"},{"question":"ما هو اسم والده ساشا ؟","response":"ليزا"},{"question":"الصلة بين ليفاي وكيني ؟","response":"خاله"},{"question":"ما هو مشروب ليفاي المفضل ؟","response":"الشاي"},{"question":"من عالج غون من مرضه ...؟","response":"الوكا"},{"question":"الوسيلة الوحيده للهروب من العمالقه هي ؟","response":"الخيول"},{"question":"اول ما ينام اعرف انه انتهي امرك ؟","response":"زينتسو"},{"question":"الهاشيرا الذي ظلم من الكاتب وكان واعد تانجيرو انه راح يدربوا ؟","response":"هاشيرا النار"},{"question":"تخلي عن حلمك ومت : من القائل ؟","response":"ليفاي"},{"question":"ما هو اسم عشيره كورابيكا ؟","response":"كورتا"},{"question":"من قتل خدم عائله الزولديك ؟","response":"هيسوكا"},{"question":"ملك شياطين ولد بعد 2000 سنه من اعاده بعثه ؟","response":"انوس"},{"question":"ماذا كان لون سيف تانجيرو ؟","response":"اسود"},{"question":"من اي جيل اصحاب القدرات هو ميدوريا ؟","response":"الجيل السادس"},{"question":"ما هو لقب ميدوريا ؟","response":"ديكو"},{"question":"اسم قائد الثيران السوداء ؟","response":"يامي"},{"question":"اسم قائد الفجر الذهبي ؟","response":"فانجس"},{"question":"من هو امبراطور السحر لمملكة كلوفر ؟","response":"يوليوس"},{"question":"ما هو سحر يونو ؟","response":"الرياح"},{"question":"ما هو سحر القائد يامي ؟","response":"الظلام"},{"question":"اسم نائب شنجي ؟","response":"ايزن"},{"question":"من القائد الذي لا يعرف اسم سيفه ؟","response":"زاراكي"},{"question":"من هو مدرب ايتشيغو ؟","response":"اوراهارا"},{"question":"صاحب مقولة : الناس كلهم اشرار هي ؟","response":"اينوي"},{"question":"من هو ابن غوكو المحب للعلم ؟","response":"غوهان"},{"question":"افضل صديق غوكو ؟","response":"كيريلين"},{"question":"كم تساوي الدقيقة في غرفه الزمن في انمي دراغون بول ؟","response":"ست ساعات"},{"question":"اكلة ناروتو المفضلة ؟","response":"الرامن"}];
const REWARD = 999;
const TIMEOUT = 60000;
const CHOICES = 4;
const LETTERS = ['أ', 'ا', 'ب', 'ج', 'د'];
const games = new Map();

const normalize = (value) => String(value || '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ة/g, 'ه')
  .replace(/ى/g, 'ي')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .toLowerCase();

const chatKeyOf = (m) => (typeof m?.chat === 'string' ? m.chat : (m?.chat?.jid || null));

const latinDigits = (value) => String(value || '')
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

const buttonsKey = (chat) => `quiz:buttons:${chat}`;
const buttonsOn = (ctx, chat) => String(ctx.db.get(buttonsKey(chat), 'on')).toLowerCase() !== 'off';

const NUMERIC_ANS = /^(?:[\d٠-٩]|نصف|ربع|ثلاث|اربع|أربع|خمس|ست|سبع|ثمان|تسع|عشر|مئة|ميه|الف)/;
const TIME_ANS = /(مرة|مرات|ساعة|ساعات|دقيقة|دقايق|يوم|ايام|أيام|شهر|شهور|سنة|سنين|عام|اعوام|أعوام|عضو|اعضاء|أعضاء|فصل|حلقة|حلقات)/;
const REASON_ANS = /^(بسبب|لان|لأن|عشان|من اجل|كي )/;

function answerKind(text) {
  const t = String(text || "").trim();
  if (TIME_ANS.test(t) || NUMERIC_ANS.test(t)) return "num";
  if (REASON_ANS.test(t)) return "reason";
  if (/^[؀-ۿ\s]{2,20}$/.test(t) && t.split(/\s+/).length <= 3) return "name";
  return "phrase";
}

function questionKind(question) {
  const q = String(question || "");
  if (/(كم|كام|عدد|متى|امتى|عمر)/.test(q)) return "num";
  if (/(ليه|لماذا|لمادا|بسبب|سبب)/.test(q)) return "reason";
  if (/(من هو|من هي|ما اسم|ما هوا|ما هو|اسم)/.test(q)) return "name";
  return "any";
}

function pickOptions(answer, list, question) {
  const target = answerKind(answer);
  const want = questionKind(question);
  const seen = new Set([normalize(answer)]);
  const scored = [];
  for (const item of list) {
    const text = String(item?.response || "").trim();
    const key = normalize(text);
    if (!text || text.length < 3 || seen.has(key)) continue;
    seen.add(key);
    const kind = answerKind(text);
    let score = 0;
    if (kind === target) score += 6;
    if (want !== "any" && kind === want) score += 4;
    if (want !== "any" && kind !== want && kind !== target) score -= 6;
    const ratio = Math.min(text.length, answer.length) / Math.max(text.length, answer.length);
    score += ratio * 3;
    scored.push({ text, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const pool = scored.slice(0, Math.max(CHOICES * 3, 8)).map((x) => x.text);
  const options = [answer];
  while (options.length < CHOICES && pool.length) {
    options.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const swap = options[i];
    options[i] = options[j];
    options[j] = swap;
  }
  return options;
}

function pickOf(text, game) {
  const raw = latinDigits(String(text || '')).trim();
  if (!raw) return -1;
  const value = normalize(raw);
  const direct = game.options.findIndex((option) => normalize(option) === value);
  if (direct >= 0) return direct;
  if (/^\d+$/.test(raw)) {
    const index = Number(raw) - 1;
    if (index >= 0 && index < game.options.length) return index;
  }
  const letter = LETTERS.indexOf(raw);
  if (letter >= 0 && letter < game.options.length) return letter;
  const latin = 'abcd'.indexOf(raw.toLowerCase());
  if (latin >= 0 && latin < game.options.length) return latin;
  return -1;
}

function boardText(ctx, question, game) {
  const { header, footer } = ctx.decor;
  return [
    header('سؤال', '❓'),
    '',
    `> *${question}*`,
    '',
    ...game.options.map((option, index) => `> *${index + 1}. ${option}*`),
    '',
    `> *الجائزة: ${num(REWARD)} نقطة*`,
    '> *اكتب رقم الاختيار أو الجواب نفسه — أو .استسلم*',
    '',
    footer()
  ].join('\n');
}

async function award(ctx, m, chat, game) {
  clearTimeout(game.timer);
  games.delete(chat);
  const who = accountOf(ctx, m);
  const result = grant(ctx, chat, who, REWARD);
  await ctx.reply(`إجابة صح: ${game.answer}. ${rewardText(result)}`);
  return true;
}

const handler = async (m, ctx) => {

  const chat = chatKeyOf(m);
  if (!chat) return ctx.reply('مش عارف أفتح سؤال في الشات ده.');
  const arg = String(m.text || '').trim().replace(/^[.!#\/]?\s*(?:سؤال)\s*/i, '').trim();

  const toggle = /^أزرار(?:\s+(on|off|فتح|قفل|شغل|اقفل|تشغيل|ايقاف|إيقاف))?$/i.exec(arg);
  if (toggle) {
    const choice = String(toggle[1] || '').toLowerCase();
    if (!choice) {
      const state = buttonsOn(ctx, chat) ? 'مفتوحة' : 'مقفولة';
      return ctx.reply([
        ctx.decor.header('سؤال', '❓'),
        '',
        `> *أزرار السؤال: ${state}*`,
        '> *للتغيير: .سؤال أزرار on أو .سؤال أزرار off*',
        '',
        ctx.decor.footer()
      ].join('\n'));
    }
    const on = ['on', 'فتح', 'شغل', 'تشغيل'].includes(choice);
    ctx.db.set(buttonsKey(chat), on ? 'on' : 'off');
    return ctx.reply([
      ctx.decor.header('سؤال', '❓'),
      '',
      `> *أزرار السؤال بقت ${on ? 'مفتوحة' : 'مقفولة'}.*`,
      '',
      ctx.decor.footer()
    ].join('\n'));
  }

  const answerArg = /^(?:جواب|اختيار|اختيارى|اختياري)\s*(.+)$/.exec(arg);
  if (answerArg) {
    const game = games.get(chat);
    if (!game) return ctx.reply('مفيش سؤال شغال دلوقتي. اكتب .سؤال تبدأ واحد.');
    const picked = pickOf(answerArg[1], game);
    if (picked === game.correct) return award(ctx, m, chat, game);
    return ctx.reply('مش الإجابة الصح، جرّب تاني.');
  }

  const previous = games.get(chat);
  if (previous) {
    clearTimeout(previous.timer);
    games.delete(chat);
  }
  const list = LIST;
  if (!Array.isArray(list) || !list.length) return ctx.reply('مفيش أسئلة جاهزة.');
  const item = list[Math.floor(Math.random() * list.length)];
  const answer = String(item.response || '').trim();
  const options = pickOptions(answer, list, item.question);
  const game = { answer, options, correct: options.indexOf(answer), timer: null };
  game.timer = setTimeout(() => games.delete(chat), TIMEOUT);
  games.set(chat, game);
  const text = boardText(ctx, item.question, game);

  if (buttonsOn(ctx, chat) && typeof ctx.choices === 'function') {
    try {
      await ctx.choices({
        title: 'سؤال',
        body: text,
        options: options.map((option, index) => ({
          id: `.سؤال جواب ${index + 1}`,
          label: `${index + 1}. ${option}`.slice(0, 24)
        }))
      });
      return;
    } catch {}
  }
  return ctx.reply(text);
};

handler.onMessage = async (m, ctx) => {
  const chat = chatKeyOf(m);
  const game = chat ? games.get(chat) : null;
  if (!game) return false;
  const text = String(m.text || m.response?.id || (typeof m.response === 'string' ? m.response : '') || '').trim();
  if (!text) return false;

  const byId = /(?:جواب|اختيار)\s*(\d+)/.exec(text);
  if (byId) {
    const index = Number(byId[1]) - 1;
    if (index < 0 || index >= game.options.length) return false;
    if (index === game.correct) return award(ctx, m, chat, game);
    await ctx.reply('غلط. جرّب تاني.');
    return true;
  }

  if (text === 'استسلم' || text === '.استسلم') {
    clearTimeout(game.timer);
    games.delete(chat);
    await ctx.reply(`الاستسلام. الجواب: ${game.answer}`);
    return true;
  }

  const picked = pickOf(text, game);
  if (picked < 0) return false;
  if (picked !== game.correct) {
    await ctx.reply("غلط. جرّب تاني.");
    return true;
  }
  return award(ctx, m, chat, game);
};

handler.command = ['سؤال'];
handler.help = ['سؤال — سؤال اختيار من متعدد بأزرار (الجواب بالرقم أو الحرف أو النص)'];
handler.tags = ['game'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
