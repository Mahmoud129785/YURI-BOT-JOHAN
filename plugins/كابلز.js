
const SOURCE = 'https://raw.githubusercontent.com/KazukoGans/database/main/anime/ppcouple.json';

const handler = async (m, ctx) => {
  try {
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(15000) });
    const list = await res.json().catch(() => null);
    if (!Array.isArray(list) || !list.length) throw new Error('القايمة فاضية');
    const item = list[Math.floor(Math.random() * list.length)];
    const url = item.cowo || item.cewe || item.male || item.female || item.url;
    if (!url) throw new Error('مفيش صورة');
    return await ctx.image({ url });
  } catch (error) {
    return ctx.reply(`مش قادر أجيب صورة دلوقتي: ${String(error?.message || error).slice(0, 80)}`);
  }
};

handler.command = ['كابلز'];
handler.help = ['كابلز — صورة كابل'];
handler.tags = ['image'];

export default handler;
