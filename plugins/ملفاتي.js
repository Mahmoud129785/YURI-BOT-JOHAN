
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

const PLUGINS = '/data/workspace/newwa/plugins';
const MAX_LINES = 40;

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
      ctx.log?.debug?.('[ملفاتي] lid resolve failed', error?.message || error);
    }
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || '');
  if (owner && numbers.has(owner)) return true;
  return Boolean(m.isOwner || ctx.isOwner || sender.isOwner);
}

const handler = async (m, ctx) => {
  if (!(await isDeveloper(m, ctx))) return ctx.reply('الأمر ده للمطور بس.');
  const filter = String(m.text || '').trim();
  const files = (await readdir(PLUGINS)).filter((file) => file.endsWith('.js'));
  const rows = [];
  let total = 0;
  for (const file of files) {
    if (filter && !file.includes(filter)) continue;
    const info = await stat(join(PLUGINS, file)).catch(() => null);
    const size = info ? info.size : 0;
    total += size;
    rows.push([file, size]);
  }
  rows.sort((a, b) => b[1] - a[1]);
  const shown = rows.slice(0, MAX_LINES).map(([file, size]) => `${file} — ${(size / 1024).toFixed(1)} كيلو`);
  const head = filter
    ? `بلوجنات فيها «${filter}»: ${rows.length}`
    : `البلوجنات: ${rows.length} ملف، الحجم الكلي ${(total / 1024 / 1024).toFixed(2)} ميجا`;
  return ctx.reply([head, ...shown, rows.length > MAX_LINES ? `... وفيه ${rows.length - MAX_LINES} كمان` : ''].filter(Boolean).join('\n'));
};

handler.command = ['ملفاتي'];
handler.help = ['ملفاتي [كلمة] — قايمة البلوجنات (للمطور)'];
handler.tags = ['tools'];

export default handler;
