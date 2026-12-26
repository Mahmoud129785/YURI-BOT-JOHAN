import { FloatingButtons as ButtonV2 } from '../lib/buttons.js';
import { decorateReply, menuImage } from '../lib/decor.js';
import { brandName } from '../lib/kit.js';

const TEXT = 'البـــوت شــغّــال وجاهـــز\nحــول الـــأزرار اللـــي تحــت';

const handler = async (m, ctx) => {
  const body = decorateReply(TEXT, 'البوت');
  try {
    await new ButtonV2(ctx.conn)
      .setTitle('البوت')
      .setSubtitle(brandName())
      .setBody(body)
      .setFooter('')
      .setThumbnailOnly(menuImage())
      .addButton('menu', '.اوامر')
      .addButton('dev', '.المطور')
      .send(m.chat, { quoted: m });
    return true;
  } catch (error) {
    console.error('[بوت] buttons failed:', error?.message);
    return ctx.reply(`${body}\n\n*⌗╏.اوامر*\n*⌗╏.المطور*`);
  }
};

handler.command = ['بوت'];
handler.noAck = true;
handler.help = ['بوت — نوت البوت'];
handler.tags = ['main'];

export default handler;
