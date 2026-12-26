
const SRC = 'https://raw.githubusercontent.com/BrunoSobrino/TheMystic-Bot-MD/master/src/JSON/CristianoRonaldo.json';

const handler = async (m, ctx) => {
  try {
    const res = await fetch(SRC, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`المصدر رد بـ ${res.status}`);
    const list = await res.json().catch(() => null);
    if (!Array.isArray(list) || !list.length) throw new Error('مفيش صورة');
    const url = list[Math.floor(Math.random() * list.length)];
    return await ctx.image({ url });
  } catch (error) {
    return ctx.reply(`مش قادر أجيب صورة دلوقتي: ${String(error?.message || error).slice(0, 80)}`);
  }
};

handler.command = ['رونالدو'];
handler.help = ['رونالدو — رونالدو'];
handler.tags = ['image'];

export default handler;
