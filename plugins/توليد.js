
const API = 'https://api.vexeldev.bond/api/ai-tools/image';
const TIMEOUT = 120000;
const TTL = 10 * 60 * 1000;

const MODELS = {
  flux: { key: 'flux', name: 'Flux' },
  nano: { key: 'nano_banana', name: 'Nano Banana' },
  duck: { key: 'duck', name: 'Duck Image' }
};

const pending = new Map();
const pkey = (m) => `${m.chat}|${m.sender}`;

function pickModel(name) {
  const value = String(name || '').toLowerCase();
  if (value.endsWith('-flux')) return MODELS.flux;
  if (value.endsWith('-nano')) return MODELS.nano;
  if (value.endsWith('-duck')) return MODELS.duck;
  return null;
}

const handler = async (m, ctx) => {
  const model = pickModel(m.command);
  const key = pkey(m);

  if (model) {
    const record = pending.get(key);
    if (!record || Date.now() - record.at > TTL) {
      pending.delete(key);
      return ctx.reply(`انتهت صلاحية الطلب.\nابعت من جديد: ${m.usedPrefix}توليد <الوصف>`);
    }
    pending.delete(key);
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: record.prompt, model: model.key }),
        signal: AbortSignal.timeout(TIMEOUT)
      });
      const data = await res.json().catch(() => null);
      if (!data || data.success !== true || !data.image) {
        throw new Error((data && data.error) || `السيرفر رد بـ ${res.status}`);
      }
      const media = data.format === 'data-url'
        ? Buffer.from(String(data.image).split(',').pop(), 'base64')
        : { url: data.image };
      const prompt = record.prompt.length > 140 ? record.prompt.slice(0, 140) + '…' : record.prompt;
      const caption = [
        'تم توليد الصورة',
        `الموديل: ${model.name}`,
        `المصدر: ${data.source || model.name}`,
        `الوصف: ${prompt}`
      ].join('\n');
      return await ctx.image(media, { caption });
    } catch (error) {
      const message = String(error?.message || error);
      const reason = /timeout|aborted/i.test(message)
        ? 'السيرفر اتأخر في الرد، جرب تاني.'
        : /fetch failed|ENOTFOUND|EAI_AGAIN/i.test(message)
          ? 'مشكلة اتصال، جرب بعد شوية.'
          : message.slice(0, 200);
      return ctx.reply(`فشل توليد الصورة\n${reason}`);
    }
  }

  const prompt = String(m.text || '').trim();
  if (!prompt) {
    return ctx.reply(`اكتب وصف الصورة بعد الأمر.\nمثال: ${m.usedPrefix}توليد قطة على سطح في القاهرة وقت الغروب`);
  }
  pending.set(key, { prompt, at: Date.now() });
  setTimeout(() => {
    const record = pending.get(key);
    if (record && Date.now() - record.at >= TTL) pending.delete(key);
  }, TTL + 1000).unref?.();

  const preview = prompt.length > 120 ? prompt.slice(0, 120) + '…' : prompt;
  return ctx.choices({
        title: 'توليد صورة',
    body: `الوصف: ${preview}\n\nاختار الموديل.`,
    options: [
      { id: `${m.usedPrefix}توليد-flux`, label: 'Flux' },
      { id: `${m.usedPrefix}توليد-nano`, label: 'Nano Banana' },
      { id: `${m.usedPrefix}توليد-duck`, label: 'Duck Image' }
    ]
  });
};

handler.command = ['توليد', 'تخيل', 'توليد-صورة', 'توليد-flux', 'توليد-nano', 'توليد-duck'];
handler.help = ['توليد <الوصف> — توليد صورة'];
handler.tags = ['tools'];

export default handler;
