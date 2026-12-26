
import { copyFile, mkdir, unlink } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const PLUGINS = '/data/workspace/newwa/plugins';
const BACKUPS = '/data/backups/plugins';

const digitsOf = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');

async function isDeveloper(m, ctx) {
  const sender = m.senderObj || {};
  const numbers = new Set();
  for (const value of [sender.number, sender.jid, sender.pn, sender.lid, m.sender, m.senderNumber]) {
    const digits = digitsOf(value);
    if (digits) numbers.add(digits);
  }
  const lid = sender.lid || (String(m.sender || '').endsWith('@lid') ? m.sender : null);
  if (lid) {
    try {
      const digits = digitsOf(await ctx.lid?.resolve?.(lid));
      if (digits) numbers.add(digits);
    } catch (error) {
      ctx.log?.debug?.('[امسح] lid resolve failed', error?.message || error);
    }
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || '');
  if (owner && numbers.has(owner)) return true;
  return Boolean(m.isOwner || ctx.isOwner || sender.isOwner);
}

const handler = async (m, ctx) => {
  if (!(await isDeveloper(m, ctx))) return ctx.reply('الأمر ده للمطور بس.');
  const raw = String(m.text || '').trim().replace(/\.js$/i, '');
  if (!raw) return ctx.reply('اكتب اسم البلجن بعد الأمر.');
  if (raw.startsWith('.') || raw.includes('/') || raw.includes('\\') || raw.includes('..')) {
    return ctx.reply('الاسم فيه رموز ممنوعة.');
  }
  const file = resolve(PLUGINS, raw + '.js');
  if (!file.startsWith(resolve(PLUGINS) + '/')) return ctx.reply('المسار خارج مجلد البلجنات.');
  if (!existsSync(file)) return ctx.reply(`مفيش بلجن بالاسم ده: ${raw}`);
  if (raw === 'امسح' || raw === 'ضيف') return ctx.reply('الملف ده مش هيتحذف من هنا.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = join(BACKUPS, `${raw}.${stamp}.deleted.js`);
  try {
    await mkdir(BACKUPS, { recursive: true });
    await copyFile(file, backup);
  } catch (error) {
    return ctx.reply(`مقدرتش أخد نسخة احتياطية ومحذفتوش: ${String(error?.message || error).slice(0, 120)}`);
  }
  try {
    await unlink(file);
  } catch (error) {
    return ctx.reply(`مقدرتش أحذف الملف: ${String(error?.message || error).slice(0, 120)}`);
  }
  let reloaded = false;
  try {
    const result = await ctx.reload?.();
    reloaded = Boolean(result?.reloaded);
  } catch (error) {
    await copyFile(backup, file);
    return ctx.reply(`التحميل فشل بعد الحذف، رجعت الملف: ${String(error?.message || error).slice(0, 120)}`);
  }
  ctx.log?.info?.(`[امسح] by=${digitsOf(m.sender)} file=plugins/${raw}.js backup=${backup}`);
  return ctx.reply(`اتحذف: plugins/${raw}.js\nنسخة احتياطية: ${backup}\n${reloaded ? 'شغال' : 'محتاج ريستارت'}`);
};

handler.command = ['امسح', 'حذف-بلجن'];
handler.help = ['امسح <الاسم> — يحذف بلوجن (للمطور)'];
handler.tags = ['tools'];

export default handler;
