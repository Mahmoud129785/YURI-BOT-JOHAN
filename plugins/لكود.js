
const handler = async (m, ctx) => {
  const code = String(m.text || '').trim();
  if (!code) return ctx.reply('ابعت الكود بعد الأمر: .لكود console.log(1)');
  try {
    const res = await fetch('https://carbonara.solopov.dev/api/cook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, language: 'auto', theme: 'seti' }),
      signal: AbortSignal.timeout(30000)
    });
    if (!res.ok) throw new Error(`الخدمة ردت بـ ${res.status}`);
    const image = Buffer.from(await res.arrayBuffer());
    return ctx.image(image);
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 90)}`);
  }
};

handler.command = ['لكود'];
handler.help = ['لكود <كود> — صورة كود'];
handler.tags = ['tools'];

export default handler;
