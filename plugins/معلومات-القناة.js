
const clean = (value) => String(value ?? '').replace(/\*/g, '').replace(/\s*\n\s*/g, ' ').trim();

const handler = async (m, ctx) => {
  const arg = String(m.text || '').trim();
  if (!arg) return ctx.reply('اكتب لينك القناة صح.\nمثال: .معلومات-القناة https://whatsapp.com/channel/xxxx');
  const match = arg.match(/whatsapp\.com\/channel\/([\w-]+)/);
  if (!match) return ctx.reply('حصلت مشكلة، اتأكد إن اللينك صح.');
  try {
    const raw = await ctx.conn.newsletterMetadata('invite', match[1]);
    const tm = raw?.thread_metadata || {};
    if (!raw || !raw.id) return ctx.reply('معرفناش نجيب بيانات القناة، اتأكد من اللينك أو جرب بعدين.');
    const desc = clean(tm.description?.text ?? tm.description);
    const meta = {
      id: raw.id,
      name: clean(tm.name?.text ?? tm.name ?? raw.name),
      subscribers: Number(tm.subscribers_count ?? raw.subscribers ?? 0),
      creation: Number(tm.creation_time ?? raw.creation_time ?? 0),
      description: desc.length > 400 ? desc.slice(0, 400) + '…' : desc,
      preview: tm.preview?.direct_path || (typeof raw.preview === 'string' ? raw.preview : '')
    };
    const caption = [
      'معلومات القناة',
      `الايدي: ${meta.id}`,
      `الاسم: ${meta.name}`,
      `المشتركين: ${meta.subscribers ? meta.subscribers.toLocaleString('en-US') : 'غير معروف'}`,
      `تاريخ الإنشاء: ${meta.creation ? new Date(meta.creation * 1000).toLocaleString('en-US') : 'غير معروف'}`,
      `الوصف: ${meta.description || 'مفيش وصف.'}`
    ].join('\n');
    if (meta.preview) return await ctx.image({ url: 'https://pps.whatsapp.net' + meta.preview }, { caption });
    return ctx.reply(caption);
  } catch (error) {
    return ctx.reply('حصلت مشكلة، يمكن اللينك مش صح.');
  }
};

handler.command = ['معلومات-القناة', 'معلومات-القناه'];
handler.help = ['معلومات-القناة <لينك> — بيانات قناة واتساب'];
handler.tags = ['tools'];

export default handler;
