
const pnOf = async (ctx, value) => {
  const raw = String(value || '');
  if (!raw) return '';
  const sync = ctx.tools?.toPn?.(raw) || raw;
  if (!ctx.tools?.isLid?.(String(sync))) return String(sync);
  const resolved = await ctx.tools?.resolve?.(ctx.conn, raw).catch(() => null);
  return String(resolved && !ctx.tools?.isLid?.(String(resolved)) ? resolved : sync);
};

const EPHEMERAL_ALLOWED = [60, 300, 3600, 43200, 86400, 604800, 7776000];

const handler = async (m, ctx) => {
  const chat = m.chat?.jid || m.chat || '';

  const mode = String(ctx.args?.[0] || '').trim().toLowerCase();
  if (mode === 'مؤقت') {
    if (!(m.isOwner || m.isAdmin)) return ctx.reply('الأمر ده للمشرفين بس.');
    const where = String(ctx.args?.[1] || '').trim().toLowerCase();
    const secs = Number(ctx.args?.[2] || 0);
    if (['ايقاف', 'قفل', 'off'].includes(where)) {
      try { await ctx.conn.sendMessage(chat, { disappearingMessagesInChat: 0 }); return ctx.reply('الرسائل المؤقتة: مقفولة.'); }
      catch (e) { return ctx.reply(`مقدرتش أقفلها: ${String(e?.message || e).slice(0, 80)}`); }
    }
    if (['جروب', 'group'].includes(where)) {
      if (!EPHEMERAL_ALLOWED.includes(secs)) return ctx.reply(`اختار مدة من دول: ${EPHEMERAL_ALLOWED.join(' / ')} ثانية.`);
      try { await ctx.conn.sendMessage(chat, { disappearingMessagesInChat: secs }); return ctx.reply(`الرسائل المؤقتة في الجروب: ${secs} ثانية.`); }
      catch (e) { return ctx.reply(`مقدرتش أظبطها: ${String(e?.message || e).slice(0, 80)}`); }
    }
    if (['خاص', 'private'].includes(where)) {
      const duration = secs > 0 ? secs : 5;
      try { await ctx.conn.relayMessage(chat, { protocolMessage: { type: 3, afterReadDuration: duration } }, {}); return ctx.reply(`إعداد المؤقت في الشات: ${duration} ثانية.`); }
      catch (e) { return ctx.reply(`مقدرتش أظبطه: ${String(e?.message || e).slice(0, 80)}`); }
    }
    return ctx.reply('استخدم: .جروبي مؤقت جروب <ثواني> أو .جروبي مؤقت خاص <ثواني> أو .جروبي مؤقت ايقاف');
  }
  if (!String(chat).endsWith('@g.us')) return ctx.reply('الأمر ده في الجروبات بس.');
  const metadata = m.chat?.metadata || (await ctx.conn.groupMetadata(chat).catch(() => null));
  if (!metadata) return ctx.reply('مش قادر أجيب معلومات الجروب.');
  const participants = metadata.participants || [];
  const admins = participants.filter((person) => person.admin);

  const handleOf = (person) => {
    const pn = person?.jid || person?.phoneNumber || person?.pn || null;
    if (pn) return String(pn);
    const id = String(person?.id || '');
    if (id.endsWith('@s.whatsapp.net')) return id;
    return id;
  };
  const rawHandles = admins.slice(0, 10).map((person) => handleOf(person)).filter(Boolean);
  const shown = await Promise.all(rawHandles.map((handle) => pnOf(ctx, handle)));
  const lines = [
    `الاسم: ${metadata.subject || '—'}`,
    `الأعضاء: ${participants.length}`,
    `المشرفين: ${admins.length}`,
    ...shown.map((handle, index) => `${index + 1}. @${String(handle).split('@')[0]}`)
  ];
  return ctx.reply(lines.join('\n'), shown.length ? { mentions: shown } : {});
};

handler.command = ['جروبي'];
handler.help = ['جروبي — معلومات الجروب'];
handler.tags = ['tools'];
handler.groupOnly = true;

export default handler;
