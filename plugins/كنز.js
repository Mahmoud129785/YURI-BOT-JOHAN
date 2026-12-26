const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

const debtKey = (chat, who) => `debt:${chat}:${who}`;

const DEBT_SHARE = 0.2;

function absorb(ctx, m) {
  const participants = (ctx?.groupMetadata?.participants || m?.metadata?.participants || m?.chat?.metadata?.participants || []).map((p) => p?.id || p?.lid).filter(Boolean);
  for (const person of participants) {
    const lid = person.lid || (String(person.id || '').endsWith('@lid') ? person.id : null);
    const pn = person.jid || person.phoneNumber || (String(person.id || '').endsWith('@s.whatsapp.net') ? person.id : null);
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

function clock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours) return `${hours} ساعة و${minutes} دقيقة`;
  if (minutes) return `${minutes} دقيقة`;
  return `${seconds} ثانية`;
}

const left = (until) => clock(until - Date.now());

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


const MIN = 500;
const MAX = 4000;
const COOLDOWN = 24 * 60 * 60 * 1000;

const handler = async (m, ctx) => {

  const chat = m.chat;
  const who = accountOf(ctx, m);
  if (!who) return ctx.reply('مش قادر أحدد حسابك.');
  const key = `treasure:${chat}:${who}`;
  const last = Number(ctx.db.get(key, 0)) || 0;
  if (Date.now() - last < COOLDOWN) {
    return ctx.reply(`فتحت الكنز النهاردة. تقدر تفتحه تاني بعد ${left(last + COOLDOWN)}.`);
  }
  const prize = MIN + Math.floor(Math.random() * (MAX - MIN + 1));
  ctx.db.set(key, Date.now());
  const result = grant(ctx, chat, who, prize);
  return ctx.reply([`الكنز فيه ${num(prize)} نقطة.`, rewardText(result)].join('\n'));
};

handler.command = ['كنز'];
handler.help = ['كنز — مكافأة عشوائية كل 24 ساعة'];
handler.tags = ['bank'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
