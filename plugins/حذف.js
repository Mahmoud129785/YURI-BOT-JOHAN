
import { copyFile, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

const PLUGINS = '/data/workspace/newwa/plugins';
const BACKUP = '/root/newwa-backups/deleted-plugins';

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
    } catch {}
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || process.env.OWNER_NUMBER || '');
  if (owner && numbers.has(owner)) return true;
  return Boolean(m.isOwner || ctx.isOwner || sender.isOwner);
}

function distance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

async function listPlugins() {
  const files = await readdir(PLUGINS);
  return files.filter((f) => f.endsWith('.js')).map((f) => basename(f, '.js')).sort();
}

function commandsOf(source) {
  const match = source.match(/handler\.command\s*=\s*(\[[^\]]*\]|\/[^\n]+?\/([a-z]*))/);
  if (!match) return [];
  if (match[1].startsWith('[')) return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]);
  const body = match[1].replace(/^\/\^?/, '').replace(/\/[a-z]*$/, '');
  return body.split('|').map((s) => s.replace(/[()\\^$]/g, '').trim()).filter(Boolean);
}

async function removeFromSections(commands) {
  const files = (await readdir(PLUGINS)).filter((f) => /^ق\d+\.js$/.test(f));
  let removed = 0;
  for (const file of files) {
    const path = join(PLUGINS, file);
    const source = await readFile(path, 'utf8');
    let next = source;
    for (const command of commands) {
      const pair = new RegExp(`\\s*\\[\\s*"${command.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"\\s*,\\s*"[^"]*"\\s*\\],?`, 'g');
      const before = next;
      next = next.replace(pair, '');
      if (next !== before) removed += 1;
    }
    if (next !== source) {
      next = next.replace(/,\s*\n(\s*)\]/g, '\n$1]');
      await writeFile(path, next, 'utf8');
    }
  }
  return removed;
}

const handler = async (m, ctx) => {
  if (!(await isDeveloper(m, ctx))) return ctx.reply('الأمر ده للمطور بس.');

  const parts = String(m.text || '').trim().replace(/^\./, '').split(/\s+/).filter(Boolean);

  if (!parts.length) {
    const all = await listPlugins();
    return ctx.reply(`بلوجنز البوت (${all.length}):\n${all.join(' | ')}`);
  }

  if (parts[0] === 'رجوع' || parts[0] === 'استرجاع') {
    const target = (parts[1] || '').replace(/\.js$/i, '').trim();
    if (!target) return ctx.reply('اكتب: .ح رجوع <اسم البلوجن>');
    const files = (await readdir(BACKUP).catch(() => [])).filter((f) => f.startsWith(`${target}-`) && f.endsWith('.js')).sort();
    if (!files.length) return ctx.reply(`مفيش نسخة محفوظة للبلوجن "${target}".`);
    const latest = files[files.length - 1];
    await copyFile(join(BACKUP, latest), join(PLUGINS, `${target}.js`));
    try { await ctx.reload?.(); } catch {}
    return ctx.reply(`تم رجوع البلوجن "${target}" من النسخة ${latest}.`);
  }

  const name = parts[0].replace(/\.js$/i, '').trim();
  const confirmed = parts.includes('تأكيد') || parts.includes('confirm');
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return ctx.reply('الاسم فيه رموز ممنوعة.');
  }

  const file = resolve(PLUGINS, `${name}.js`);
  if (!file.startsWith(resolve(PLUGINS) + '/')) return ctx.reply('المسار خارج مجلد البلوجنات.');
  if (!existsSync(file)) {
    const all = await listPlugins();
    const near = all.map((n) => ({ n, d: distance(name, n) })).sort((a, b) => a.d - b.d).slice(0, 3).map((x) => x.n);
    return ctx.reply(`مفيش بلوجن اسمه "${name}".\nأقرب أسماء: ${near.join(' | ')}`);
  }

  const isSection = /^ق\d+$/.test(name);
  if (!confirmed) {
    return ctx.reply(`هتحذف البلوجن "${name}"${isSection ? ' (بلوجن قسم!)' : ''}.\nللتأكيد اكتب: .ح ${name} تأكيد`);
  }

  const source = await readFile(file, 'utf8');
  const commands = commandsOf(source);

  await mkdir(BACKUP, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '');
  const backup = join(BACKUP, `${name}-${stamp}.js`);
  await copyFile(file, backup);
  await unlink(file);

  const removedRows = await removeFromSections(commands);
  try { await ctx.reload?.(); } catch {}

  return ctx.reply(`تم حذف البلوجن "${name}".\nنسخة: ${backup}\nأوامره: ${commands.join(', ') || 'بدون'}\nسطره اللي اتشال من الأقسام: ${removedRows}\nللرجوع: .ح رجوع ${name}`);
};

handler.command = ['ح'];
handler.help = ['ح <اسم البلوجن> — حذف بلوجن (للمطور)'];
handler.tags = ['owner'];

export default handler;
