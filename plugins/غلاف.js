
import { getBinaryNodeChild } from '@whiskeysockets/baileys';

let __lib = null;
const J = new Proxy({}, { get: (_, k) => __lib.tools[k] });

function typedNumber(text) {
  const bare = String(text || '').replace(/@\d+/g, ' ').replace(/[^0-9]/g, '');
  return bare.length >= 6 ? bare : '';
}

async function toPhone(conn, jid) {
  const c = J.clean(jid);
  if (!c) return { jid: '', lid: false };
  const pn = await J.resolve(conn, c);
  if (!J.isLid(pn)) {
    const user = J.userOf(pn);
    if (/^\d{6,}$/.test(user)) return { jid: user + '@s.whatsapp.net', lid: false };
  }
  return { jid: J.isLid(c) ? c : '', lid: J.isLid(c) };
}

async function pickTarget(m, conn, text) {
  const typed = typedNumber(text);
  if (typed) return { jid: typed + '@s.whatsapp.net', lid: false };
  const mentions = Array.isArray(m.mentionedJids) ? m.mentionedJids : [];
  if (mentions.length) return await toPhone(conn, mentions[0]);
  const quoted = m.quoted ? m.quoted.senderJid : '';
  if (quoted) return await toPhone(conn, quoted);
  return await toPhone(conn, m.sender || '');
}

function profileQuery(jid) {
  return {
    tag: 'iq',
    attrs: { to: 's.whatsapp.net', xmlns: 'w:biz', type: 'get' },
    content: [
      {
        tag: 'business_profile',
        attrs: { v: '244' },
        content: [{ tag: 'profile', attrs: { jid } }]
      }
    ]
  };
}

async function readCover(conn, jid) {
  const result = await conn.query(profileQuery(jid));
  const business = getBinaryNodeChild(result, 'business_profile');
  const profile = getBinaryNodeChild(business, 'profile');
  const cover = getBinaryNodeChild(profile, 'cover_photo');
  if (!cover || !cover.content) return null;
  const url = cover.content.toString();
  if (!url) return null;
  return { id: cover.attrs ? cover.attrs.id : '', url };
}

const handler = async (m, ctx) => {
  __lib = ctx;
  try {
    const target = await pickTarget(m, ctx.conn, m.text || '');
    if (!target.jid) return ctx.reply('مقدرتش أحدد الشخص، منشنه أو رد على رسالته أو اكتب رقمه.');
    let cover = null;
    try {
      cover = await readCover(ctx.conn, target.jid);
    } catch (error) {
      ctx.log?.warn?.('[غلاف] query', error?.message || error);
    }
    if (!cover) {
      return ctx.reply(target.lid
        ? 'مقدرتش أحدد الشخص، منشنه أو رد على رسالته أو اكتب رقمه.'
        : `الحساب ${J.userOf(target.jid)} ما عنده صورة غلاف.`);
    }
    return await ctx.image({ url: cover.url }, {
      caption: `صورة الغلاف\nالايدي: ${cover.id || '-'}\nدي صورة واتساب بزنس.`
    });
  } catch (error) {
    return ctx.reply('حصلت مشكلة وإحنا بنجيب صورة الغلاف.');
  }
};

handler.command = ['غلاف'];
handler.help = ['غلاف [رقم أو منشن أو رد] — صورة غلاف واتساب بزنس'];
handler.tags = ['tools'];

export default handler;
