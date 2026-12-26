const NUMERIC = ['points', 'bank', 'debt', 'loan'];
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

function itemsOf(ctx, chat, who) {
  const raw = ctx.db.get(itemsKey(chat, who), null);
  return raw && typeof raw === 'object' ? { ...raw } : {};
}

const setItems = (ctx, chat, who, items) => ctx.db.set(itemsKey(chat, who), items);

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


const COOLDOWN = 30 * 60 * 1000;
const TABLE = [
  { item: 'حجر', from: 1, to: 3, chance: 40 },
  { item: 'خشب', from: 1, to: 3, chance: 25 },
  { item: 'خيط', from: 1, to: 2, chance: 20 },
  { item: 'حديد', from: 1, to: 2, chance: 12 },
  { item: 'ذهب', from: 1, to: 1, chance: 3 }
];

const pick = () => {
  const total = TABLE.reduce((sum, row) => sum + row.chance, 0);
  let roll = Math.floor(Math.random() * total);
  for (const row of TABLE) {
    if (roll < row.chance) return row;
    roll -= row.chance;
  }
  return TABLE[0];
};

const handler = async (m, ctx) => {

  const chat = m.chat;
  const who = accountOf(ctx, m);
  if (!who) return ctx.reply('مش قادر أحدد حسابك.');
  const key = `mining:${chat}:${who}`;
  const last = Number(ctx.db.get(key, 0)) || 0;
  if (Date.now() - last < COOLDOWN) {
    return ctx.reply(`عدّنت خلاص. تقدر تعدّن تاني بعد ${left(last + COOLDOWN)}.`);
  }

  const items = itemsOf(ctx, chat, who);
  const gains = {};
  const rounds = 2 + Math.floor(Math.random() * 2);
  for (let i = 0; i < rounds; i += 1) {
    const row = pick();
    const amount = row.from + Math.floor(Math.random() * (row.to - row.from + 1));
    gains[row.item] = (gains[row.item] || 0) + amount;
    items[row.item] = (items[row.item] || 0) + amount;
  }
  setItems(ctx, chat, who, items);
  ctx.db.set(key, Date.now());

  const lines = Object.entries(gains).map(([item, amount]) => `${item}: ${num(amount)}`);
  return ctx.reply(['عدّنت وطلّعت:', ...lines, 'تشوف حقيبتك بأمر .المتجر'].join('\n'));
};

handler.command = ['تعدين'];
handler.help = ['تعدين — عناصر كل 30 دقيقة'];
handler.tags = ['bank'];

export default handler;

const digits = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
const accountKey = (pn) => `acct:${pn}`;
const mappedLid = (ctx, jid) => {
  const number = digits(jid);
  return number ? ctx.db.get(accountKey(number), null) : null;
};
