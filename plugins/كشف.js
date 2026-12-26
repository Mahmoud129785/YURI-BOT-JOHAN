
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const PLUGINS = '/data/workspace/newwa/plugins';
const MAX_RESULTS = 15;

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
      ctx.log?.debug?.('[كشف] lid resolve failed', error?.message || error);
    }
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || '');
  if (owner && numbers.has(owner)) return true;
  return Boolean(m.isOwner || ctx.isOwner || sender.isOwner);
}

const handler = async (m, ctx) => {
  if (!(await isDeveloper(m, ctx))) return ctx.reply('الأمر ده للمطور بس.');
  const needle = String(m.text || '').trim();
  if (needle.length < 2) return ctx.reply('اكتب كلمة البحث (حرفين على الأقل).');
  const files = (await readdir(PLUGINS)).filter((file) => file.endsWith('.js'));
  const hits = [];
  for (const file of files) {
    if (hits.length >= MAX_RESULTS) break;
    let text = '';
    try {
      text = await readFile(join(PLUGINS, file), 'utf8');
    } catch (error) {
      continue;
    }
    if (!text.includes(needle)) continue;
    const lines = text.split('\n');
    const index = lines.findIndex((line) => line.includes(needle));
    hits.push(`${file}:${index + 1} — ${lines[index].trim().slice(0, 80)}`);
  }
  if (!hits.length) return ctx.reply(`مفيش نتائج لـ «${needle}» في ${files.length} ملف.`);
  return ctx.reply(`نتائج «${needle}» (${hits.length}):\n${hits.join('\n')}`);
};

handler.command = ['كشف'];
handler.help = ['كشف <كلمة> — بحث في كود البلوجنات (للمطور)'];
handler.tags = ['tools'];

export default handler;
