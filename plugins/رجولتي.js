import { toolsLib } from '../lib/kit.js';

const { lidToPn } = toolsLib;

const numberIn = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');

const groupPeople = (ctx, m) => (ctx?.groupMetadata?.participants || m?.metadata?.participants || m?.chatInfo?.metadata?.participants || []);

function pnOf(ctx, m, who) {
  const raw = String(who || '');
  if (!raw) return null;
  if (raw.endsWith('@s.whatsapp.net')) return raw;
  const lid = numberIn(raw);
  if (!lid) return null;
  const direct = lidToPn.get(lid);
  if (direct) return `${direct}@s.whatsapp.net`;
  const saved = ctx?.db?.get(`acct:${lid}`, null);
  if (saved && String(saved).includes('@s.whatsapp.net')) return String(saved);
  for (const person of groupPeople(ctx, m)) {
    const personLid = numberIn(person?.lid || (String(person?.id || '').endsWith('@lid') ? person.id : ''));
    if (personLid !== lid) continue;
    const pn = numberIn(person?.jid || person?.phoneNumber || (String(person?.id || '').endsWith('@s.whatsapp.net') ? person.id : ''));
    if (pn) return `${pn}@s.whatsapp.net`;
  }
  return null;
}

function nameOf(ctx, m, who) {
  const lid = numberIn(who);
  for (const person of groupPeople(ctx, m)) {
    const personLid = numberIn(person?.lid || (String(person?.id || '').endsWith('@lid') ? person.id : ''));
    if (personLid !== lid) continue;
    return person?.name || person?.notify || person?.pushName || null;
  }
  return null;
}

const mentionOf = (ctx, m, who) => {
  const pn = pnOf(ctx, m, who);
  if (pn) return { label: `@${numberIn(pn)}`, jid: pn };
  const name = nameOf(ctx, m, who);
  if (name) return { label: `@${name}`, jid: null };
  return { label: 'عضو', jid: null };
};


const handler = async (m, ctx) => {
  const who = m.mentionedJids?.[0] || m.quoted?.senderJid || null;
  const picked = mentionOf(ctx, m, who);
  const target = who ? picked.label : 'انت';
  const percent = Math.floor(Math.random() * 101);
  return ctx.reply(`نسبة الرجولة: ${target} ${percent}% من 100%.`, who ? { mentions: [picked.jid].filter(Boolean) } : {});
};

handler.command = ['رجولتي'];
handler.help = ['رجولتي — نسبة الرجولة'];
handler.tags = ['fun'];

export default handler;
