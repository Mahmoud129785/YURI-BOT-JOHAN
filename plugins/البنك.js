const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

const vaultKey = (chat, who) => `bank:${chat}:${who}`;

const debtKey = (chat, who) => `debt:${chat}:${who}`;

const loanKey = (chat, who) => `loan:${chat}:${who}`;

const LOAN_COOLDOWN = 24 * 60 * 60 * 1000;

const accountKey = (pn) => `acct:${pn}`;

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

const vaultOf = (ctx, chat, who) => Number(ctx.db.get(vaultKey(chat, who), 0)) || 0;

const debtOf = (ctx, chat, who) => Number(ctx.db.get(debtKey(chat, who), 0)) || 0;

function xpNeeded(level) {
  return Math.floor(100 * Math.pow(1.2, Math.max(1, level) - 1));
}

function levelInfo(points) {
  let level = 1;
  let rest = Math.max(0, Math.floor(points));
  while (level < 999 && rest >= xpNeeded(level)) {
    rest -= xpNeeded(level);
    level += 1;
  }
  return { level, rest, need: xpNeeded(level) };
}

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


const handler = async (m, ctx) => {

  const chat = m.chat;
  const who = accountOf(ctx, m);
  if (!who) return ctx.reply('مش قادر أحدد حسابك.');
  const wallet = walletOf(ctx, chat, who);
  const vault = vaultOf(ctx, chat, who);
  const debt = debtOf(ctx, chat, who);
  const loanAt = Number(ctx.db.get(loanKey(chat, who), 0)) || 0;
  const wait = LOAN_COOLDOWN - (Date.now() - loanAt);
  const { level } = levelInfo(wallet + vault);
  const lines = [
    `الرصيد: ${num(wallet + vault)} نقطة`,
    `المحفظة: ${num(wallet)}`,
    `الخزنة: ${num(vault)}`,
    `المستوى: ${level}`,
    debt > 0 ? `عليك قرض: ${num(debt)}` : 'مفيش قرض عليك',
    wait > 0 ? `القرض الجاي بعد ${left(loanAt + LOAN_COOLDOWN)}` : 'تقدر تاخد قرض دلوقتي'
  ];
  return ctx.reply(lines.join('\n'));
};

handler.command = ['البنك', 'بنك'];
handler.help = ['البنك — الرصيد والخزنة والقرض'];
handler.tags = ['bank'];

export default handler;
const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
