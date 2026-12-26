

const API = 'https://api.vexeldev.bond/api/ai-chat/chat';
const MAX_CHARS = 3000;
const MODEL = { id: 'deepseek', label: 'DeepSeek', vision: false };

async function askRoute(prompt, image = null, session = 'user') {
  if (image) {
    const form = new FormData();
    form.append('model', MODEL.id);
    form.append('prompt', prompt);
    form.append('session', session);
    form.append('image', new Blob([image.buffer], { type: image.mimetype || 'image/jpeg' }), 'image.jpg');
    const res = await fetch(API, { method: 'POST', body: form });
    return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
  }
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL.id, prompt, session })
  });
  return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
}

async function imageOf(m, ctx) {
  if (!m) return null;
  const isImage = (type) => type === 'imageMessage';
  try {
    if (m.isMedia && isImage(m.mediaType)) {
      const buffer = await ctx.download();
      if (buffer) return { buffer, mimetype: m.mediaMimetype || 'image/jpeg' };
    }
    if (m.quoted?.isMedia && isImage(m.quoted.mediaType)) {
      const buffer = await ctx.download(m.quoted);
      if (buffer) return { buffer, mimetype: m.quoted.mediaMimetype || 'image/jpeg' };
    }
  } catch {}
  return null;
}

async function sendSmart(ctx, text, title = 'رسالة') {
  const body = String(text || '').trim();
  if (!body) return null;
  if (body.length <= MAX_CHARS) return ctx.reply(body);
  return ctx.document(Buffer.from(body, 'utf8'), {
    fileName: `${title.replace(/[^\w\u0600-\u06FF]/g, '_')}_${Date.now()}.txt`,
    mimetype: 'text/plain',
    caption: `${title}\nالحجم: ${body.length} حرف`
  });
}

function failText(data) {
  if (data?.error === 'no_vision') return `النموذج ${MODEL.label} مش بيدعم الصور.`;
  if (data?.error === 'unknown_model') return 'اسم النموذج مش معروف.';
  const msg = data?.error || data?.message || 'خطأ غير معروف';
  return `خطأ من المصدر: ${String(msg).slice(0, 200)}`;
}

async function runModel(ctx, prompt) {
  const question = String(prompt || '').trim();
  const image = MODEL.vision ? await imageOf(ctx.msg || ctx.raw || null, ctx) : null;
  if (!question && !image) return ctx.reply('اكتب سؤالك.');
  const finalPrompt = question || 'وصف الصورة';
  let data;
  try {
    data = await askRoute(finalPrompt, image, String(ctx.msg?.sender?.jid || 'user'));
  } catch (error) {
    return ctx.reply(`تعذر الوصول للنموذج: ${error?.message || error}`);
  }
  if (!data || data.success !== true) return ctx.reply(failText(data));
  return sendSmart(ctx, data.reply, MODEL.label);
}

const handler = async (m, ctx) => runModel(ctx, m.text);

handler.command = ['deepseek'];
handler.help = ['deepseek — اسأل DeepSeek'];
handler.tags = ['ai'];

export default handler;
