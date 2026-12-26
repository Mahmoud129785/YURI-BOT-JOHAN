function handler(m, ctx) {
  const now = new Date();
  const time = now.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return ctx.reply(`الساعة الآن ${time} - ${date}`);
}
handler.command = ['الوقت'];
handler.help = ['الوقت'];
handler.tags = ['main'];
export default handler;