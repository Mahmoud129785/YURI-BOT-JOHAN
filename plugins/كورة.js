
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

const PLAYERS = [{"name":"محمد صلاح","url":"https://pomf2.lain.la/f/j76oo66j.jpg"},{"name":"كريستيانو رونالدو","url":"https://pomf2.lain.la/f/v6dripj4.jpg"},{"name":"ليونيل ميسي","url":"https://pomf2.lain.la/f/qj0yvg5r.jpg"},{"name":"كيليان مبابي","url":"https://pomf2.lain.la/f/mjjt30xz.jpg"},{"name":"نيمار","url":"https://pomf2.lain.la/f/gs8ym8pg.jpg"},{"name":"كيفين دي بروين","url":"https://pomf2.lain.la/f/dgtqtr5w.jpg"},{"name":"إيرلينغ هالاند","url":"https://pomf2.lain.la/f/xll13499.jpg"},{"name":"فينيسيوس جونيور","url":"https://pomf2.lain.la/f/5ukhgbt1.jpg"},{"name":"جود بيلينغهام","url":"https://pomf2.lain.la/f/dy7cgw38.jpg"},{"name":"كريم بنزيما","url":"https://pomf2.lain.la/f/9uwu8g5h.jpg"},{"name":"روبرت ليفاندوفسكي","url":"https://pomf2.lain.la/f/ey6eam79.jpg"},{"name":"لوكا مودريتش","url":"https://pomf2.lain.la/f/j9kobwrw.jpg"},{"name":"توني كروس","url":"https://pomf2.lain.la/f/46ktbomf.jpg"},{"name":"سيرجيو راموس","url":"https://pomf2.lain.la/f/bf9fjj92.jpg"},{"name":"مانويل نوير","url":"https://pomf2.lain.la/f/4ljdeonq.jpg"},{"name":"تيبو كورتوا","url":"https://pomf2.lain.la/f/96u4ud5g.jpg"},{"name":"فيرجيل فان دايك","url":"https://pomf2.lain.la/f/dz4o2iw7.jpg"},{"name":"أشرف حكيمي","url":"https://pomf2.lain.la/f/0v2m4est.jpg"},{"name":"رياض محرز","url":"https://pomf2.lain.la/f/o2ei21p3.jpg"},{"name":"ساديو ماني","url":"https://pomf2.lain.la/f/6ge71g1g.jpg"},{"name":"محمد النني","url":"https://pomf2.lain.la/f/9q8d9jt1.jpg"},{"name":"عمر مرموش","url":"https://pomf2.lain.la/f/i53wjq5z.jpg"},{"name":"محمود حسن تريزيجيه","url":"https://pomf2.lain.la/f/mwbujfjc.jpg"},{"name":"محمد أبو تريكة","url":"https://pomf2.lain.la/f/q6xyeco5.jpg"},{"name":"عصام الحضري","url":"https://pomf2.lain.la/f/zagdfb7c.jpg"},{"name":"أحمد حسن","url":"https://pomf2.lain.la/f/1ggr9svq.png"},{"name":"محمد زيدان","url":"https://pomf2.lain.la/f/8tqbgv75.jpg"},{"name":"حازم إمام","url":"https://pomf2.lain.la/f/lxavi6cj.png"},{"name":"شيكابالا","url":"https://pomf2.lain.la/f/7uszvxs8.jpg"},{"name":"محمد بركات","url":"https://pomf2.lain.la/f/av1xc4ex.jpg"},{"name":"وائل جمعة","url":"https://pomf2.lain.la/f/f6kffi7x.jpg"},{"name":"حسام غالي","url":"https://pomf2.lain.la/f/ant9abny.jpg"},{"name":"عبد الله السعيد","url":"https://pomf2.lain.la/f/dec2lxf8.jpg"},{"name":"إمام عاشور","url":"https://pomf2.lain.la/f/tdu1gpo1.jpg"},{"name":"محمد الشناوي","url":"https://pomf2.lain.la/f/1eozumo6.jpg"},{"name":"زين الدين زيدان","url":"https://pomf2.lain.la/f/6ilw3ltw.jpg"},{"name":"رونالدينيو","url":"https://pomf2.lain.la/f/e990m5kp.jpg"},{"name":"رونالدو","url":"https://pomf2.lain.la/f/czr57odu.jpg"},{"name":"ديفيد بيكهام","url":"https://pomf2.lain.la/f/1wufnz1k.jpg"},{"name":"تيري هنري","url":"https://pomf2.lain.la/f/odowhuv3.jpg"},{"name":"أندريس إنييستا","url":"https://pomf2.lain.la/f/nuws5as8.jpg"},{"name":"تشافي هيرنانديز","url":"https://pomf2.lain.la/f/p0rh853o.jpg"},{"name":"إيكر كاسياس","url":"https://pomf2.lain.la/f/g88vm73s.jpg"},{"name":"فرانشيسكو توتي","url":"https://pomf2.lain.la/f/179sy9fr.jpg"},{"name":"أندريا بيرلو","url":"https://pomf2.lain.la/f/zdmadpw0.jpg"},{"name":"باولو مالديني","url":"https://pomf2.lain.la/f/2ouprjmn.jpg"},{"name":"كافو","url":"https://pomf2.lain.la/f/0x4d1kgn.jpg"},{"name":"روبرتو كارلوس","url":"https://pomf2.lain.la/f/aim3bv21.jpg"},{"name":"ريفالدو","url":"https://pomf2.lain.la/f/0aufcp13.jpg"},{"name":"صامويل إيتو","url":"https://pomf2.lain.la/f/79s0xlpm.jpg"},{"name":"ديدييه دروغبا","url":"https://pomf2.lain.la/f/foolam7j.jpg"},{"name":"يايا توريه","url":"https://pomf2.lain.la/f/woh04c98.jpg"},{"name":"جورج ويا","url":"https://pomf2.lain.la/f/2ycqjgwf.jpg"},{"name":"رابح ماجر","url":"https://pomf2.lain.la/f/d16f89xk.png"},{"name":"بوكايو ساكا","url":"https://pomf2.lain.la/f/1hwpalfs.jpg"},{"name":"فيل فودين","url":"https://pomf2.lain.la/f/tputuvgq.jpg"},{"name":"ماركوس راشفورد","url":"https://pomf2.lain.la/f/hqj9omlw.jpg"},{"name":"برونو فيرنانديز","url":"https://pomf2.lain.la/f/s6uxuvl2.jpg"},{"name":"أنطوان غريزمان","url":"https://pomf2.lain.la/f/xoxb7vg1.jpg"},{"name":"بيدري","url":"https://pomf2.lain.la/f/islluiyv.jpg"},{"name":"لامين يامال","url":"https://pomf2.lain.la/f/w26kqamw.jpg"},{"name":"رودري","url":"https://pomf2.lain.la/f/ntgzt8ji.jpg"},{"name":"أنطونيو روديغر","url":"https://pomf2.lain.la/f/r0yqawsm.jpg"},{"name":"ألكسندر إيزاك","url":"https://pomf2.lain.la/f/b6j499im.jpg"},{"name":"فيكتور أوسيمين","url":"https://pomf2.lain.la/f/yffmahn9.jpg"},{"name":"خفيتشا كفاراتسخيليا","url":"https://pomf2.lain.la/f/9fpxjgzd.png"},{"name":"لاوتارو مارتينيز","url":"https://pomf2.lain.la/f/h8ff99mo.jpg"},{"name":"خوليان ألفاريز","url":"https://pomf2.lain.la/f/4rrwid54.jpg"},{"name":"دوشان فلاهوفيتش","url":"https://pomf2.lain.la/f/efj3933v.jpg"},{"name":"فلوريان فيرتز","url":"https://pomf2.lain.la/f/hggq1da2.jpg"},{"name":"جمال موسيالا","url":"https://pomf2.lain.la/f/6qaulyjb.jpg"},{"name":"هاري كين","url":"https://pomf2.lain.la/f/3y8ccalj.jpg"},{"name":"سون هيونغ مين","url":"https://pomf2.lain.la/f/rh5ljzzk.jpg"},{"name":"تاكيفوسا كوبو","url":"https://pomf2.lain.la/f/eoppbviu.jpg"},{"name":"بنزيما","url":"https://pomf2.lain.la/f/10lzg5yw.jpg"},{"name":"بلينجهام","url":"https://pomf2.lain.la/f/ua44jwke.jpg"},{"name":"فينيسيوس","url":"https://pomf2.lain.la/f/jbe5fhkd.jpg"},{"name":"ديبروين","url":"https://pomf2.lain.la/f/3us4hyxb.jpg"},{"name":"هالاند","url":"https://pomf2.lain.la/f/eh0xtedj.jpg"},{"name":"مبابي","url":"https://pomf2.lain.la/f/40mmm2ch.jpg"},{"name":"ميسي","url":"https://pomf2.lain.la/f/n4417k8t.jpg"},{"name":"سوكونا","url":"https://pomf2.lain.la/f/3a5v69go.jpg"}];
const IMAGES = new URL('../data/kora/', import.meta.url);
const REWARD = 2000;
const TIMEOUT = Number(process.env.KORA_TIMEOUT || 60000) || 60000;
const CHOICES = 4;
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

function pickOptions(answer, players) {
  const pool = [];
  const seen = new Set([normalize(answer)]);
  for (const player of players) {
    const text = String(player?.name || '').trim();
    const key = normalize(text);
    if (!text || seen.has(key)) continue;
    seen.add(key);
    pool.push(text);
  }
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
  return -1;
}

function boardText(ctx, game) {
  const { header, footer } = ctx.decor;
  return [
    header('كورة', '⚽'),
    '',
    '> *مين اللاعب ده؟*',
    '',
    ...game.options.map((option, index) => `> *${index + 1}. ${option}*`),
    '',
    `> *الجائزة: ${num(REWARD)} نقطة*`,
    '> *دوس على الزر، أو اكتب اسم اللاعب، أو «انسحب»*',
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

async function reveal(ctx, chat, game, reason) {
  clearTimeout(game.timer);
  games.delete(chat);
  await ctx.reply(`${reason} اللاعب: ${game.answer}.`);
  return true;
}

const handler = async (m, ctx) => {

  const chat = chatKeyOf(m);
  if (!chat) return ctx.reply('مش عارف أفتح لعبة في الشات ده.');
  const arg = String(m.text || '').trim().replace(/^[.!#\/]?\s*(?:كورة|كوره)\s*/i, '').trim();

  if (/^(انسحب|انسحاب|استسلم)$/.test(arg)) {
    const game = games.get(chat);
    if (!game) return ctx.reply('مفيش لعبة شغالة دلوقتي. اكتب .كورة تبدأ.');
    return reveal(ctx, chat, game, 'انسحبت.');
  }

  const answerArg = /^(?:جواب|اختيار)\s*(.+)$/.exec(arg);
  if (answerArg) {
    const game = games.get(chat);
    if (!game) return ctx.reply('مفيش لعبة شغالة دلوقتي. اكتب .كورة تبدأ.');
    const picked = pickOf(answerArg[1], game);
    if (picked === game.correct) return award(ctx, m, chat, game);
    return reveal(ctx, chat, game, 'غلط.');
  }

  const previous = games.get(chat);
  if (previous) {
    clearTimeout(previous.timer);
    games.delete(chat);
  }
  const players = PLAYERS;
  if (!Array.isArray(players) || players.length < CHOICES) return ctx.reply('مفيش لاعيبة جاهزين.');
  const player = players[Math.floor(Math.random() * players.length)];
  const answer = String(player.name || '').trim();
  const options = pickOptions(answer, players);
  const game = { answer, file: player.file, url: player.url, options, correct: options.indexOf(answer), timer: null };
  game.timer = setTimeout(() => {
    if (games.get(chat) !== game) return;
    games.delete(chat);
    ctx.reply(`الوقت خلص. اللاعب كان: ${game.answer}.`).catch(() => {});
  }, TIMEOUT);
  games.set(chat, game);

  const text = boardText(ctx, game);
  let image = null;
  if (player.url) {
    image = String(player.url);
  } else {
    try {
      image = await readFile(new URL(String(player.file || ''), IMAGES));
    } catch {
      image = null;
    }
  }

  if (typeof ctx.choices === 'function') {
    try {
      await ctx.choices({
        title: 'كورة',
        body: text,
        image,
        options: [
          ...options.map((option, index) => ({
            id: `.كورة جواب ${index + 1}`,
            label: `${index + 1}. ${option}`.slice(0, 24)
          })),
          { id: '.كورة انسحب', label: 'انسحب' }
        ]
      });
      return;
    } catch {}
  }
  if (image && typeof ctx.image === 'function') {
    return ctx.image(image, { caption: text });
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
    return reveal(ctx, chat, game, 'غلط.');
  }

  if (/^(انسحب|انسحاب|استسلم)$/.test(text) || /^\.?(كورة\s+)?انسحب$/.test(text)) {
    return reveal(ctx, chat, game, 'انسحبت.');
  }

  const picked = pickOf(text, game);
  if (picked < 0) return false;
  if (picked === game.correct) return award(ctx, m, chat, game);
  return reveal(ctx, chat, game, 'غلط.');
};

handler.command = ['كورة', 'كوره'];
handler.help = ['كورة — خمّن اللاعب من صورته (4 اختيارات أزرار)'];
handler.tags = ['game'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
