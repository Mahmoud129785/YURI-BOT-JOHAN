

import PhoneNum from 'awesome-phonenumber';

let __lib = null;
const J = new Proxy({}, { get: (_, k) => __lib.tools[k] });

const regionNames = new Intl.DisplayNames(['ar'], { type: 'region' });
const FALLBACK_IMAGE = 'https://i.imgur.com/oZ1p6nD.png';

async function fetchWithRetry(url, retries = 3, delayMs = 2000) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (res.status === 429) throw new Error('عدد المحاولات عدّى الحد');
      if (!res.ok) throw new Error(`API error: ${res.status}`);
      return await res.json();
    } catch (error) {
      if (i < retries - 1) {
        await new Promise((r) => setTimeout(r, delayMs));
      } else {
        return { message: 'مفيش بيانات وصلت.', image: FALLBACK_IMAGE };
      }
    }
  }
  return { message: 'مفيش بيانات وصلت.', image: FALLBACK_IMAGE };
}

const pnOf = async (ctx, value, m) => {
  const raw = String(value || '');
  if (!raw) return '';
  const sync = ctx.tools?.toPn?.(raw) || raw;
  if (!ctx.tools?.isLid?.(String(sync))) return String(sync);
  const resolved = await ctx.tools?.resolve?.(ctx.conn, raw).catch(() => null);
  if (resolved && !ctx.tools?.isLid?.(String(resolved))) return String(resolved);
  const chat = m?.chat?.jid || (typeof m?.chat === 'string' ? m.chat : m?.key?.remoteJid);
  if (chat && String(chat).endsWith('@g.us')) {
    try {
      const meta = m?.chat?.metadata || (await ctx.conn.groupMetadata(chat));
      const hit = (meta?.participants || []).find((p) =>
        [p?.id, p?.lid].filter(Boolean).map(String).includes(raw));
      const pn = hit?.jid || hit?.phoneNumber || hit?.pn;
      if (pn) {
        try { ctx.tools?.learn?.(raw, String(pn)); } catch {}
        return String(pn);
      }
    } catch {}
  }
  return String(sync);
};

const handler = async (m, ctx) => {
  __lib = ctx;
  const text = String(m.text || '').trim();
  const target = m.quoted?.senderPn || m.quoted?.participantPn || m.quoted?.senderJid || m.mentionedJids?.[0] || null;
  let num = target ? await pnOf(ctx, target, m) : text;
  if (!num) return ctx.reply('مثال: .بروفايل @العضو');
  const rawNumber = String(num).replace(/\D/g, '');
  if (!target) num = rawNumber + '@s.whatsapp.net';

  try {
    if (!J.isLid(num)) {
      const check = await ctx.conn.onWhatsApp(num).catch(() => null);
      if (!check || !check[0]?.exists) return ctx.reply('الحساب ده مش موجود على واتساب.');
    }
    const img = await ctx.conn.profilePictureUrl(num, 'image').catch(() => FALLBACK_IMAGE);
    const bio = await ctx.conn.fetchStatus(num).catch(() => ({}));
    const name = await ctx.conn.getName(num).catch(() => null);
    const business = (await ctx.conn.getBusinessProfile(num).catch(() => null)) || {};

    if (J.isLid(String(num))) {
      const uname = String(num).split('@')[0];
      const isBiz = Object.keys(business || {}).length > 0;
      const lines = [
        '𖤐『 ⚡ *مـعـلـومـات الـحـسـاب ☇* ⚡𖤐',
        '',
        `• 🏷️ *الـاسـم: ☇* ${name || '-'}`,
        `• 🆔 *الـيـوزر: ☇* ${uname}`,
        `• 📄 *الـحـالـة: ☇* ${bio?.status || '-'}`,
        `• ⚡ *نـوع الـحـسـاب: ☇* ${isBiz ? 'حساب أعمال 🏢' : 'عادي 👤'}`
      ];
      if (isBiz) {
        lines.push('');
        if (business.description) lines.push(`• 🏢 *الـوصـف: ☇* ${business.description}`);
        if (business.website) lines.push(`• 🌐 *الـمـوقـع: ☇* ${business.website}`);
        if (business.email) lines.push(`• ✉️ *الايـمـيـل: ☇* ${business.email}`);
        if (business.address) lines.push(`• 📍 *الـعـنـوان: ☇* ${business.address}`);
      }
      lines.push('', '✦ ────« 𝙀𝙉𝘿 »──── ✦');
      return ctx.image({ url: img }, { caption: lines.join('\n') });
    }

    let country = 'غير معروف';
    if (!J.isLid(num)) {
      try {
        country = regionNames.of(PhoneNum(`+${rawNumber}`).getRegionCode('international')) || country;
      } catch (error) {
        country = country;
      }
    }

    const params = new URLSearchParams({
      number: rawNumber,
      name: name || '-',
      bio: bio?.status || '-',
      business: String(Object.keys(business).length ? true : false),
      wid: business.wid || '-',
      website: business.website || '-',
      email: business.email || '-',
      category: business.category || '-',
      address: business.address || '-',
      description: business.description || '-',
      imgUrl: img
    });
    const json = await fetchWithRetry(`https://tyson-dev.vercel.app/api/whatsapp?${params.toString()}`);
    return ctx.image({ url: json.image || img }, { caption: String(json.message || 'مفيش بيانات وصلت.') });
  } catch (error) {
    return ctx.reply(`خطأ: ${String(error?.message || error).slice(0, 120)}`);
  }
};

handler.command = ['بروفايل', 'الحساب', 'حساب', 'واتس'];
handler.help = ['بروفايل @عضو — بيانات حساب واتساب'];
handler.tags = ['tools'];

export default handler;
