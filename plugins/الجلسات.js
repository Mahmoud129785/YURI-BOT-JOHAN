const handler = async (m, ctx) => {
  const subs = globalThis.__newwaSubs;
  const arg = String(m.text || '').trim().replace(/\D/g, '');

  if (m.command === 'ايقاف-جلسة') {
    if (!arg) return ctx.reply('اكتب رقم الجلسة: .ايقاف-جلسة 201012345678');
    if (!subs) return ctx.reply('مدير الجلسات مش شغال.');
    const stopped = subs.stop(arg);
    return ctx.reply(stopped ? `قفلت جلسة ${arg}.` : `مفيش جلسة شغالة للرقم ${arg}.`);
  }

  if (!subs) return ctx.reply('مدير الجلسات مش شغال.');
  const list = subs.list();
  const main = globalThis.__newwaMainUser || '';
  const lines = [];
  lines.push(`الجلسة الرئيسية: ${main || 'شغالة'}`);
  lines.push('');
  if (!list.length) {
    lines.push('مفيش جلسات فرعية شغالة.');
  } else {
    lines.push(`جلسات فرعية (${list.length}):`);
    for (const item of list) {
      const state = item.status === 'online' ? 'متصلة' : item.status === 'connecting' ? 'بتتصل' : item.status === 'reconnecting' ? 'بتعيد الاتصال' : item.status === 'logged-out' ? 'خارج الخدمة' : item.status;
      const since = item.since ? ` — من ${Math.max(1, Math.round((Date.now() - item.since) / 60000))} دقيقة` : '';
      lines.push(`• ${item.number} — ${state}${since}`);
    }
  }
  lines.push('');
  lines.push('لإيقاف واحدة: .ايقاف-جلسة <الرقم>');
  return ctx.reply(lines.join('\n'));
};

handler.command = ['الجلسات', 'ايقاف-جلسة'];
handler.ownerOnly = true;
handler.help = ['الجلسات — الجلسات الفرعية الشغالة', 'ايقاف-جلسة <رقم> — يقفل جلسة فرعية'];
handler.tags = ['owner'];

export default handler;
