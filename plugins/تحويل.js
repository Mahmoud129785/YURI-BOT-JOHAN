const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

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

function toAccount(ctx, m, jid) {
  if (!jid) return null;
  const raw = String(jid);
  if (raw.endsWith('@lid')) return raw;
  const participants = (ctx?.groupMetadata?.participants || m?.metadata?.participants || m?.chat?.metadata?.participants || []).map((p) => p?.id || p?.lid).filter(Boolean);
  for (const person of participants) {
    const pn = person.jid || person.phoneNumber || (String(person.id || '').endsWith('@s.whatsapp.net') ? person.id : null);
    if (pn && digits(pn) === digits(raw) && person.lid) return String(person.lid);
  }
  const lid = mappedLid(ctx, raw);
  if (lid) return String(lid);
  for (const person of participants) {
    if (person.id && digits(person.id) === digits(raw)) return String(person.id);
  }
  return `${digits(raw)}@s.whatsapp.net`;
}

function targetOf(ctx, m) {
  const raw = m?.quoted?.senderJid || (m?.mentionedJids && m.mentionedJids[0]) || null;
  return toAccount(ctx, m, raw);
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

const setWallet = (ctx, chat, who, value) => ctx.db.set(walletKey(chat, who), Math.max(0, Math.floor(value)));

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
  if (!once(ctx, m, 'transfer')) return true;

  const target = targetOf(ctx, m);
  if (!target) return ctx.reply('اعمل منشن للعضو أو رد على رسالته.');
  if (target === who) return ctx.reply('مش هتحوّل لنفسك.');

  const wallet = walletOf(ctx, chat, who);
  const amount = amountFrom(m.text, wallet);
  if (!amount) return ctx.reply('اكتب المبلغ: .تحويل 500 @عضو');
  if (wallet < amount) return ctx.reply(`معاك ${num(wallet)} نقطة بس.`);

  setWallet(ctx, chat, who, wallet - amount);
  setWallet(ctx, chat, target, walletOf(ctx, chat, target) + amount);
  return ctx.reply(`حوّلت ${num(amount)} نقطة. رصيدك بقى ${num(wallet - amount)}.`);
};

handler.command = ['تحويل'];
handler.help = ['تحويل <مبلغ> @عضو — تحويل نقاط'];
handler.tags = ['bank'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
