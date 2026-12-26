
const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const handler = async (m, ctx) => {
  const url = String(m.text || '').trim();
  if (!url) return ctx.reply('اكتب لينك صحيح.');
  try {
    const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(25000) });
    if (!res.ok) throw new Error(`فشل في تحميل الرابط: ${res.status}`);
    const body = await res.text();
    if (!body || !body.trim()) return ctx.reply('المحتوى فاضي أو مش ممكن يتعرض.');
    return await ctx.document(Buffer.from(body, 'utf8'), {
      fileName: 'content.html',
      mimetype: 'text/html',
      caption: 'النص اتكتب جوه الملف واتبعت كملف HTML.'
    });
  } catch (error) {
    return ctx.reply(`خطأ: ${String(error?.message || error).slice(0, 120)}`);
  }
};

handler.command = ['حلل'];
handler.help = ['حلل — لينك، والبوت يبعته كملف HTML'];
handler.tags = ['tools'];

export default handler;
