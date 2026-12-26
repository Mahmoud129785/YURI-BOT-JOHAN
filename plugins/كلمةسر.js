
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()';

const handler = async (m, ctx) => {
  const length = Math.min(Math.max(Number(String(m.text || '').trim()) || 12, 8), 40);
  const password = Array.from({ length }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join('');
  return ctx.reply(`كلمة سر (${length} حرف):\n${password}`);
};

handler.command = ['كلمةسر'];
handler.help = ['كلمةسر [الطول] — كلمة سر عشوائية'];
handler.tags = ['tools'];

export default handler;
