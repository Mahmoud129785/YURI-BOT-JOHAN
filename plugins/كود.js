

import { readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { resolve, basename, extname, sep, relative, isAbsolute } from 'node:path';

const ROOT = process.cwd();
const ROOT_REAL = (() => { try { return realpathSync(ROOT); } catch { return ROOT; } })();
const ALLOWED_DIRS = new Set(['plugins', 'lib']);
const BLOCKED_SEGMENTS = new Set(['session', 'sessions', 'data', '.git', 'node_modules', 'auth']);
const BLOCKED_FILES = new Set(['.env', '.env.local', '.npmrc', '.scrapeops_key', 'newwa.json', 'package-lock.json']);

const SECRET_LINE = /(api[_-]?key|secret|token|passw(or)?d|bearer|authorization|private[_-]?key|access[_-]?key|client[_-]?secret|sk-[A-Za-z0-9]{10,}|ghp_[A-Za-z0-9]{10,}|xox[bap]-|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,})/i;

const MAX_META_CHARS = 3000;
const MAX_PLAIN_CHARS = 3500;
const LANG = { '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.json': 'json', '.md': 'markdown', '.css': 'css', '.html': 'html', '.txt': 'text' };

function resolveSafe(input) {
  const name = String(input || '').trim();
  if (!name) return { error: 'اكتب مسار الملف.\nمثال: .كود plugins/menu.js' };
  if (name.includes('\0')) return { error: 'مسار غير صالح.' };
  if (name.includes('..')) return { error: 'المسار فيه .. ومش مسموح.' };
  if (isAbsolute(name)) return { error: 'اكتب مسار نسبي جوه المشروع (مثال: plugins/menu.js).' };

  const target = resolve(ROOT, name);
  const rel = relative(ROOT, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return { error: 'المسار خارج المشروع.' };

  const segments = rel.split(sep);
  if (segments.some((part) => BLOCKED_SEGMENTS.has(part.toLowerCase()))) return { error: 'المجلد ده ممنوع (session / data / node_modules).' };
  if (BLOCKED_FILES.has(segments[segments.length - 1].toLowerCase())) return { error: 'الملف ده ممنوع.' };
  if (segments.length < 2 || !ALLOWED_DIRS.has(segments[0].toLowerCase())) return { error: 'المسموح بس ملفات plugins/ وlib/.' };

  if (!existsSync(target) || !statSync(target).isFile()) return { error: 'الملف مش موجود جوه المشروع.' };

  let real = target;
  try { real = realpathSync(target); } catch { return { error: 'مش قادر أقرا الملف.' }; }
  const realRel = relative(ROOT_REAL, real);
  if (!realRel || realRel.startsWith('..') || isAbsolute(realRel)) return { error: 'المسار بيخرج بره المشروع.' };
  const realSegments = realRel.split(sep);
  if (!ALLOWED_DIRS.has(realSegments[0].toLowerCase())) return { error: 'المسار الحقيقي بره مجلدات المصدر.' };
  if (realSegments.some((part) => BLOCKED_SEGMENTS.has(part.toLowerCase()))) return { error: 'المسار الحقيقي جوه مجلد ممنوع.' };

  return { target, rel: realRel };
}

const handler = async (m, ctx) => {
  const { MetaRich } = ctx.tools;
  const isOwner = Boolean(m.senderObj?.isOwner || m.isOwner || ctx.isOwner);
  if (!isOwner) return ctx.reply('الأمر ده للمطور بس.');

  const safe = resolveSafe(m.text);
  if (safe.error) return ctx.reply(safe.error);

  let code = '';
  try { code = readFileSync(safe.target, 'utf8'); } catch { return ctx.reply('مش قادر أقرا الملف.'); }

  let hidden = 0;
  const lines = code.split('\n').map((line) => {
    if (SECRET_LINE.test(line)) { hidden += 1; return '// [سطر محجوب: فيه مفتاح/توكن]'; }
    return line;
  });
  const shownCode = lines.join('\n');

  const title = basename(safe.target);
  const lineCount = lines.length;
  const lang = LANG[extname(safe.target).toLowerCase()] || 'text';
  const note = hidden ? `\n\n> محجوب ${hidden} سطر فيه مفتاح/توكن.` : '';

  if (shownCode.length <= MAX_META_CHARS) {
    try {
      const rich = new MetaRich();
      rich.text(`*${title}* — ${lineCount} سطر`);
      rich.code(lang, shownCode);
      await ctx.meta.send(rich, { quoted: m });
      if (hidden) await ctx.send({ text: `> محجوب ${hidden} سطر فيه مفتاح/توكن.` }, { quoted: false });
      return;
    } catch (error) {
      ctx.log?.debug?.('code meta failed', error?.message || error);
    }
  }

  const body = shownCode.slice(0, MAX_PLAIN_CHARS);
  const more = shownCode.length > MAX_PLAIN_CHARS ? `\n\n(أول ${MAX_PLAIN_CHARS} حرف من ${shownCode.length})` : '';
  await ctx.send({ text: `*${title}* — ${lineCount} سطر\n\`\`\`${lang}\n${body}\n\`\`\`${more}${note}` }, { quoted: m });
};

handler.command = ['كود', 'code', 'سورس'];
handler.help = ['كود <ملف> — يعرض كود الملف كرسالة ميتا'];
handler.tags = ['owner'];

export default handler;
