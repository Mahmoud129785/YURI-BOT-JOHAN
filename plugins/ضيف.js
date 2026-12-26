
import { copyFile, mkdir, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const PLUGINS = '/data/workspace/newwa/plugins';
const BACKUPS = '/data/backups/plugins';
const MAX_BYTES = 200 * 1024;
const MAX_PER_MINUTE = 5;
const recent = new Map();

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
      const pn = await ctx.lid?.resolve?.(lid);
      const digits = digitsOf(pn);
      if (digits) numbers.add(digits);
    } catch (error) {
      ctx.log?.debug?.('[ضيف] lid resolve failed', error?.message || error);
    }
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || ctx.settings?.OWNER_NUMBER || ctx.settings?.OWNER || '');
  const resolved = lid ? digitsOf(await ctx.lid?.resolve?.(lid).catch(() => null)) : '';
  if (owner && numbers.has(owner)) return { ok: true, who: owner };
  return { ok: Boolean(m.isOwner || ctx.isOwner || sender.isOwner), who: resolved || digitsOf(m.sender) || 'unknown' };
}

function safeName(raw) {
  const name = String(raw || '').trim().replace(/\.js$/i, '');
  if (!name) return { ok: false, reason: 'اكتب الاسم بعد الأمر.' };
  if (name.startsWith('.') || name.includes('/') || name.includes('\\') || name.includes('..')) {
    return { ok: false, reason: 'الاسم فيه رموز ممنوعة (نقطة في الأول، /، \\، ..).' };
  }
  if (/[\u0000-\u001f]/.test(name)) return { ok: false, reason: 'الاسم فيه رموز غير مسموحة.' };
  const file = resolve(PLUGINS, name + '.js');
  if (!file.startsWith(resolve(PLUGINS) + '/')) return { ok: false, reason: 'المسار خارج مجلد البلجنات.' };
  return { ok: true, name, file };
}

function rateLimited(who) {
  const now = Date.now();
  const hits = (recent.get(who) || []).filter((t) => now - t < 60000);
  if (hits.length >= MAX_PER_MINUTE) {
    recent.set(who, hits);
    return true;
  }
  hits.push(now);
  recent.set(who, hits);
  return false;
}

async function syntaxCheck(file) {
  try {
    await run(process.execPath, ['--check', file], { timeout: 20000 });
    return { ok: true };
  } catch (error) {
    const text = String(error?.stderr || error?.message || error).trim();
    const lines = text.split('\n');
    const where = lines[0].replace('/data/workspace/newwa/', '');
    const why = lines.find((line) => /Error/.test(line)) || '';
    return { ok: false, reason: [where, why].filter(Boolean).join('\n') };
  }
}

async function restore(file, backup) {
  if (backup) await copyFile(backup, file);
  else if (existsSync(file)) await unlink(file);
}

const SAFE_PACKAGE = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;

function missingPackages(text) {
  const found = new Set();
  for (const match of String(text || '').matchAll(/Cannot find (?:package|module) '([^']+)'/g)) {
    let name = String(match[1] || '').trim();
    if (name.startsWith('node:')) continue;
    if (name.startsWith('@')) {
      const parts = name.split('/');
      if (parts.length < 2) continue;
      name = `${parts[0]}/${parts[1]}`;
    } else {
      name = name.split('/')[0];
    }
    if (!name || name.length > 80 || !SAFE_PACKAGE.test(name)) continue;
    found.add(name);
  }
  return [...found];
}

async function installPackages(packages) {
  const safe = packages.filter((name) => SAFE_PACKAGE.test(name) && !name.includes('..'));
  if (!safe.length) return { ok: false, reason: 'مفيش أسماء مكتبات صالحة للتثبيت.' };
  const attempt = async (extra) => run('npm', ['install', '--no-audit', '--no-fund', ...extra, ...safe], {
    cwd: '/data/workspace/newwa',
    timeout: 180000,
    maxBuffer: 4 * 1024 * 1024
  });
  try {
    const result = await attempt([]);
    return { ok: true, output: String(result.stdout || '').trim().slice(-300), packages: safe };
  } catch (first) {
    const firstText = String(first?.stderr || first?.message || first);

    if (/ERESOLVE|peer dep/i.test(firstText)) {
      try {
        const retry = await attempt(['--legacy-peer-deps']);
        return { ok: true, output: String(retry.stdout || '').trim().slice(-300), packages: safe, note: 'legacy-peer-deps' };
      } catch (second) {
        const detail = String(second?.stderr || second?.message || second).trim().split('\n').filter((line) => /npm error|ERR/i.test(line)).slice(-3).join(' ');
        return { ok: false, reason: detail.slice(0, 300), packages: safe };
      }
    }
    const detail = firstText.trim().split('\n').filter((line) => /npm error|ERR/i.test(line)).slice(-3).join(' ');
    return { ok: false, reason: detail.slice(0, 300), packages: safe };
  }
}

const handler = async (m, ctx) => {
  const dev = await isDeveloper(m, ctx);
  if (!dev.ok) return ctx.reply('الأمر ده للمطور بس.');

  const firstWord = String(m.text || '').trim().split(/\s+/)[0];
  const pendingKey = `add:pending:${dev.who}`;
  const pending = ctx.db?.get?.(pendingKey) || null;
  if (firstWord === 'تثبيت' || firstWord === 'الغاء') {
    if (!pending) return ctx.reply('مفيش بلجن مستني تثبيت.');
    ctx.db.delete(pendingKey);
    if (firstWord === 'الغاء') {
      return ctx.reply(`تمام، مش هثبت حاجة. البلجن plugins/${pending.name}.js مش هيتحمل لحد ما المكتبات (${pending.packages.join(', ')}) تتحمل.`);
    }
    const installed = await installPackages(pending.packages || []);
    if (!installed.ok) {
      return ctx.reply(`تثبيت المكتبات فشل: ${installed.reason}\nالبلجن لسه مش متحمل.`);
    }
    let reloaded = false;
    let reloadError = null;
    try {
      const result = await ctx.reload?.();
      reloaded = Boolean(result?.reloaded);
    } catch (error) {
      reloadError = String(error?.message || error).slice(0, 200);
    }
    if (reloadError) return ctx.reply(`اتثبتت المكتبات (${installed.packages.join(', ')}) بس التحميل فشل: ${reloadError}`);
    return ctx.reply(`اتثبتت المكتبات (${installed.packages.join(', ')}) والبلجن plugins/${pending.name}.js ${reloaded ? 'شغال' : 'اتحفظ ومحتاج ريستارت'}.`);
  }

  const parsed = safeName(m.text);
  if (!parsed.ok) return ctx.reply(parsed.reason);
  const { name, file } = parsed;

  const code = String(m.quoted?.text || '');
  if (!code.trim()) return ctx.reply('اعمل ريد على رسالة فيها كود البلجن.');

  const bytes = Buffer.byteLength(code, 'utf8');
  if (bytes > MAX_BYTES) return ctx.reply(`الكود أكبر من 200 كيلو (${bytes} بايت).`);

  const who = dev.who;
  const owner = Boolean(m.sender?.isOwner || ctx.permissions?.isOwner?.(m.sender));
  if (!owner && rateLimited(who)) return ctx.reply(`أكتر من ${MAX_PER_MINUTE} إضافة في الدقيقة، استنى شوية.`);

  const existed = existsSync(file);
  let backup = null;
  if (existed) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backup = join(BACKUPS, `${name}.${stamp}.js`);
    try {
      await mkdir(BACKUPS, { recursive: true });
      await copyFile(file, backup);
    } catch (error) {
      return ctx.reply(`مقدرتش أخد نسخة احتياطية من الملف القديم ومستبدلتوش: ${String(error?.message || error).slice(0, 120)}`);
    }
  }

  await writeFile(file, code, 'utf8');

  const check = await syntaxCheck(file);
  if (!check.ok) {
    await restore(file, backup);
    return ctx.reply(`الكود فيه خطأ نحوي ومحفظش حاجة:\n${check.reason}`);
  }

  let reloaded = false;
  let reloadError = null;
  let freshList = null;
  try {
    if (typeof ctx.reload === 'function') {
      const result = await ctx.reload();
      reloaded = Boolean(result?.reloaded);
      freshList = result?.list || null;
    }
  } catch (error) {
    reloadError = String(error?.message || error).slice(0, 400);
    const missing = missingPackages(reloadError);
    if (missing.length) {

      try {
        ctx.db?.set?.(pendingKey, { name, packages: missing, existed, backup });
        ctx.db?.flush?.();
      } catch {}
      const options = [
        { id: '.ضيف تثبيت', label: 'ثبّت' },
        { id: '.ضيف الغاء', label: 'لا' }
      ];
      return ctx.choices({
        title: 'مكتبات ناقصة',
        body: `البلجن plugins/${name}.js محتاج مكتبات مش موجودة:\n${missing.map((pkg) => `• ${pkg}`).join('\n')}\n\nأثبتها على السيرفر؟`,
        options
      });
    }
    await restore(file, backup);
    try {
      if (typeof ctx.reload === 'function') await ctx.reload();
    } catch (inner) {
      reloadError += ' | الرجوع فشل كمان';
    }
  }

  const entry = reloadError ? null : (freshList || ctx.plugins || []).find((plugin) => plugin.file === `${name}.js`);
  if (!reloadError && !entry) {
    await restore(file, backup);
    try {
      if (typeof ctx.reload === 'function') await ctx.reload();
    } catch (inner) {
      reloadError = 'الرجوع فشل كمان';
    }
    return ctx.reply('البلجن اتحفظ بس اللودر ما حمّلوش، رجعت الملف القديم.');
  }

  const commands = entry ? entry.command.map((value) => String(value)) : [];
  const hash = createHash('sha256').update(code, 'utf8').digest('hex');
  ctx.log?.info?.(`[ضيف] by=${who} file=plugins/${name}.js size=${bytes} sha256=${hash} replaced=${existed} backup=${backup || '-'} ok=${!reloadError}`);

  const lines = [
    `الملف: plugins/${name}.js`,
    `الحجم: ${bytes} بايت`,
    `الأوامر: ${commands.length ? commands.map((c) => `.${c}`).join('، ') : 'مفيش'}`,
    reloadError ? `فشل: ${reloadError}` : reloaded ? 'شغال' : 'اتحفظ بس التحميل محتاج ريستارت'
  ];
  if (backup) lines.push(`نسخة قديمة: ${backup}`);
  return ctx.reply(lines.join('\n'));
};

handler.command = ['ضيف'];
handler.help = ['ضيف <الاسم> — يضيف بلوجن من كود مردود عليه (للمطور)'];
handler.tags = ['tools'];

export default handler;
