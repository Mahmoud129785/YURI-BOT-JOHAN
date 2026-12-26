
const ANSWERS = ['أيوه', 'يمكن', 'غالباً أيوه', 'غالباً لأ', 'لأ', 'مستحيل'];

const handler = async (m, ctx) => {
  const question = String(m.text || '').trim();
  if (!question) return ctx.reply('اكتب السؤال: .هل البوت بيحبني');
  const answer = ANSWERS[Math.floor(Math.random() * ANSWERS.length)];
  return ctx.reply(`${question}\n${answer}`);
};

handler.command = ['هل'];
handler.help = ['هل <سؤال> — جواب عشوائي'];
handler.tags = ['fun'];

export default handler;
