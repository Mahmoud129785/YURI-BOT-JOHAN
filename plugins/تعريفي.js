
import { createHash } from 'node:crypto';

const handler = async (m, ctx) => {
  const who = m.sender?.lid || m.sender || '';
  const id = createHash('md5').update(String(who)).digest('hex');
  return ctx.reply(`رقمك التعريفي: ${id}`);
};

handler.command = ['تعريفي'];
handler.help = ['تعريفي — رقمك التعريفي'];
handler.tags = ['tools'];

export default handler;
