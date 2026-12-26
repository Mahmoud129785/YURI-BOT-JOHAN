
const LIST = 'https://raw.githubusercontent.com/ArugaZ/grabbed-results/main/random/anime/neko.txt';

const handler = async (m, ctx) => {
  try {
    const res = await fetch('https://raw.githubusercontent.com/ArugaZ/grabbed-results/main/random/anime/neko.txt', { signal: AbortSignal.timeout(15000) });
    const text = await res.text();
    const list = text.split(/\s+/).filter((line) => /^https?:\/\//.test(line));
    if (!list.length) throw new Error('القايمة فاضية');
    const url = list[Math.floor(Math.random() * list.length)];
    return await ctx.image({ url });
  } catch (error) {
    return ctx.reply(`مش قادر أجيب صورة دلوقتي: ${String(error?.message || error).slice(0, 80)}`);
  }
};

handler.command = ['كيوت'];
handler.help = ['كيوت — صورة عشوائية'];
handler.tags = ['image'];

export default handler;
