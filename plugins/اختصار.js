import { cleanMedia as clean } from '../lib/kit.js';
const isLink = (value) => /^https?:\/\//i.test(clean(value));


const handler = async (m, ctx) => {
  const link = String(m.text || '').trim().split(/\s+/).find(isLink);
  if (!link) return ctx.reply('ابعت اللينك: .اختصار <لينك>');
  try {
    const res = await fetch(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(link)}`, { signal: AbortSignal.timeout(15000) });
    const short = (await res.text()).trim();
    if (!/^https?:\/\//.test(short)) throw new Error('الخدمة مردتش برابط');
    return ctx.reply(`الرابط القصير: ${short}`);
  } catch (error) {
    return ctx.reply(`فشل: ${String(error?.message || error).slice(0, 90)}`);
  }
};

handler.command = ['اختصار'];
handler.help = ['اختصار <لينك> — رابط قصير'];
handler.tags = ['tools'];

export default handler;
