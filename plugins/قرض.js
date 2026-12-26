const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

const debtKey = (chat, who) => `debt:${chat}:${who}`;

const loanKey = (chat, who) => `loan:${chat}:${who}`;

const LOAN_LIMIT = 5000;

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

function once(ctx, m, action, ttlMs = 10 * 60 * 1000) {
  const id = m?.key?.id;
  if (!id) return true;
  const key = `done:${action}:${id}`;
  if (ctx.db.get(key, null)) return false;
  ctx.db.set(key, Date.now(), ttlMs);
  return true;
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

const toEnglishDigits = (value) => String(value || '').replace(/[\u0660-\u0669]/g, (d) => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));

function amountFrom(text, available) {
  const value = toEnglishDigits(String(text || '').trim()).split(/\s+/)[0] || '';
  if (!value) return null;
  if (/^(الكل|كل|all)$/i.test(value)) return Math.max(0, Math.floor(available));
  const number = Number(value.replace(/[^\d]/g, ''));
  if (!Number.isFinite(number) || number <= 0) return null;
  return Math.floor(number);
}


const handler = async (m, ctx) => {

  const chat = m.chat;
  const who = accountOf(ctx, m);
  if (!who) return ctx.reply('مش قادر أحدد حسابك.');
  if (!once(ctx, m, 'loan')) return true;

  const loanAt = Number(ctx.db.get(loanKey(chat, who), 0)) || 0;
  if (Date.now() - loanAt < LOAN_COOLDOWN) {
    return ctx.reply(`خدت قرض النهاردة. تقدر تاخد تاني بعد ${left(loanAt + LOAN_COOLDOWN)}.`);
  }
  const debt = debtOf(ctx, chat, who);
  if (debt > 0) return ctx.reply(`عليك قرض لسه ${num(debt)} نقطة. سدده الأول.`);

  const amount = amountFrom(m.text, LOAN_LIMIT);
  if (!amount) return ctx.reply(`اكتب المبلغ: .قرض 1000 (أقصى ${num(LOAN_LIMIT)})`);
  const value = Math.min(amount, LOAN_LIMIT);

  setWallet(ctx, chat, who, walletOf(ctx, chat, who) + value);
  ctx.db.set(`debt:${chat}:${who}`, value);
  ctx.db.set(loanKey(chat, who), Date.now());
  return ctx.reply(`اتمنحلك قرض ${num(value)} نقطة. رصيدك ${num(walletOf(ctx, chat, who))} وعليك ${num(value)}.`);
};

handler.command = ['قرض'];
handler.help = ['قرض <مبلغ> — قرض لحد 5000 مرة في اليوم'];
handler.tags = ['bank'];

export default handler;
const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
