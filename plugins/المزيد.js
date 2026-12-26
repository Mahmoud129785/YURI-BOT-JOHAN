
const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  if (!text) {
    return ctx.reply('اكتب النص وبعده | والجزء اللي عايز تخبيه.\nمثال: .المزيد الجزء الظاهر | الجزء المخفي');
  }
  const [visible, hidden] = text.split('|');
  if (!hidden) return ctx.reply('لازم تحط | بين الجزء الظاهر والجزء المخفي.');
  const more = String.fromCharCode(8206).repeat(4001);
  return ctx.send({ text: `${visible.trim()}\n${more}\n${hidden.trim()}` });
};

handler.command = ['المزيد', 'قراءةالمزيد'];
handler.help = ['المزيد — يخفي جزء من الرسالة'];
handler.tags = ['tools'];

export default handler;
