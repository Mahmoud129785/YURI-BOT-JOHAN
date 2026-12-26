const NUMERIC = ['points', 'bank', 'debt', 'loan'];
const walletKey = (chat, who) => `points:${chat}:${who}`;

const itemsKey = (chat, who) => `inv:${chat}:${who}`;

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

const setWallet = (ctx, chat, who, value) => ctx.db.set(walletKey(chat, who), Math.max(0, Math.floor(value)));

function itemsOf(ctx, chat, who) {
  const raw = ctx.db.get(itemsKey(chat, who), null);
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

const setItems = (ctx, chat, who, items) => ctx.db.set(itemsKey(chat, who), items);

const toEnglishDigits = (value) => String(value || '').replace(/[\u0660-\u0669]/g, (d) => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));


const num = (value) => Number(value || 0).toLocaleString('en-US');
const PRICES = {
  'حجر': { buy: 60, sell: 30 },
  'خشب': { buy: 50, sell: 25 },
  'خيط': { buy: 90, sell: 45 },
  'حديد': { buy: 150, sell: 75 },
  'ذهب': { buy: 200, sell: 100 }
};

const list = () => [
  'الأسعار:',
  ...Object.entries(PRICES).map(([name, price]) => `${name}: شراء ${num(price.buy)} / بيع ${num(price.sell)}`),
  'الاستخدام: .المتجر شراء حديد 2 أو .المتجر بيع ذهب 5'
].join('\n');

const handler = async (m, ctx) => {

  const chat = m.chat;
  const who = accountOf(ctx, m);
  if (!who) return ctx.reply('مش قادر أحدد حسابك.');
  if (!once(ctx, m, 'shop')) return true;

  const parts = toEnglishDigits(String(m.text || '')).trim().split(/\s+/).filter(Boolean);
  const action = parts[0];
  const name = parts[1];
  const qty = Math.max(1, Math.floor(Number(parts[2] || 1)) || 1);
  if (!PRICES[name] || !['شراء', 'بيع'].includes(action)) return ctx.reply(list());

  const items = itemsOf(ctx, chat, who);
  const wallet = walletOf(ctx, chat, who);

  if (action === 'شراء') {
    const cost = PRICES[name].buy * qty;
    if (wallet < cost) return ctx.reply(`الشراء بيكلف ${num(cost)} نقطة ومعاك ${num(wallet)}.`);
    setWallet(ctx, chat, who, wallet - cost);
    items[name] = (items[name] || 0) + qty;
    setItems(ctx, chat, who, items);
    return ctx.reply(`اشتريت ${num(qty)} ${name} بـ ${num(cost)} نقطة. المحفظة ${num(wallet - cost)}.`);
  }

  const owned = Number(items[name] || 0);
  if (owned < qty) return ctx.reply(`معاك ${num(owned)} ${name} بس.`);
  const total = PRICES[name].sell * qty;
  items[name] = owned - qty;
  setItems(ctx, chat, who, items);
  setWallet(ctx, chat, who, wallet + total);
  return ctx.reply(`بعت ${num(qty)} ${name} بـ ${num(total)} نقطة. المحفظة ${num(wallet + total)}.`);
};

handler.command = ['المتجر', 'متجر'];
handler.help = ['المتجر — شراء وبيع العناصر'];
handler.tags = ['bank'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
