
const API = 'https://api.vexeldev.bond/api/ai-tools/video';
const TIMEOUT = 300000;

const handler = async (m, ctx) => {
  let text = String(m.text || '').trim();
  if (!text) {
    return ctx.reply('اكتب وصف الفيديو بعد الأمر.\nمثال: .توليد-فيديو 1 5 قطة ماشية على السطح');
  }

  let engine = 1;
  let duration = 5;
  const engineMatch = text.match(/^([12])\s+/);
  if (engineMatch) {
    engine = Number(engineMatch[1]);
    text = text.slice(engineMatch[0].length).trim();
  }
  const durationMatch = text.match(/^(\d{1,2})\s+/);
  if (durationMatch) {
    const value = Number(durationMatch[1]);
    const max = engine === 2 ? 12 : 15;
    if (value >= 5 && value <= max) {
      duration = value;
      text = text.slice(durationMatch[0].length).trim();
    }
  }
  if (!text) return ctx.reply('اكتب وصف الفيديو بعد الأمر.');

  await ctx.reply(`الفيديو بيتعمل (محرك ${engine}، ${duration} ثانية). ممكن ياخد لحد 5 دقايق، استنى.`);
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt: text, engine, duration }),
      signal: AbortSignal.timeout(TIMEOUT)
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`السيرفر رد بـ ${res.status} ${String(detail).slice(0, 120)}`);
    }
    const buffer = Buffer.from(await res.arrayBuffer());
    if (!buffer.length) throw new Error('رد فاضي من السيرفر');
    return await ctx.video(buffer, {
      caption: `${text.slice(0, 120)}\nمحرك ${engine} - ${duration} ثانية`
    });
  } catch (error) {
    const message = String(error?.message || error);
    const reason = /timeout|aborted/i.test(message) ? 'السيرفر اتأخر أكتر من 5 دقايق.' : message.slice(0, 160);
    return ctx.reply(`فشل توليد الفيديو: ${reason}`);
  }
};

handler.command = ['توليد-فيديو'];
handler.help = ['توليد-فيديو [1|2] [مدة] <الوصف> — توليد فيديو'];
handler.tags = ['tools'];

export default handler;
