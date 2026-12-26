
import { createHash } from 'crypto';

const REG = /\|?(.*)([.|] *?)([0-9]*)$/i;

const pnOf = async (ctx, value) => {
  const raw = String(value || '');
  if (!raw) return '';
  const sync = ctx.tools?.toPn?.(raw) || raw;
  if (!ctx.tools?.isLid?.(String(sync))) return String(sync);
  const resolved = await ctx.tools?.resolve?.(ctx.conn, raw).catch(() => null);
  return String(resolved && !ctx.tools?.isLid?.(String(resolved)) ? resolved : sync);
};

const handler = async (m, ctx) => {
  const who = m.sender || null;
  if (!who) return ctx.reply('مش قادر أحدد عضويتك.');
  const key = `reg:${who}`;
  const existing = ctx.db.get(key, null);
  if (existing && existing.registered) {
    return ctx.reply(`انت مسجل بالفعل باسم ${existing.name} وسن ${existing.age}.`);
  }
  const text = String(m.text || '').trim();
  if (!text || !REG.test(text)) {
    const name = m.sender?.name || 'اسمك';
    return ctx.reply(`التنسيق مش صح.\nمثال: .تسجيل ${name}.16`);
  }
  const [, rawName, , rawAge] = text.match(REG);
  const name = String(rawName || '').trim();
  if (!name) return ctx.reply('الاسم مينفعش يكون فاضي.');
  if (!rawAge) return ctx.reply('السن مينفعش يكون فاضي.');
  if (name.length >= 45) return ctx.reply('الاسم طويل أوي.');
  const age = parseInt(rawAge, 10);
  if (!Number.isFinite(age)) return ctx.reply('السن لازم يكون رقم.');
  if (age > 100) return ctx.reply('السن كبير أوي.');
  if (age < 5) return ctx.reply('السن صغير أوي.');

  ctx.db.set(key, { name, age, registered: true, regTime: Date.now() });
  const id = createHash('md5').update(who).digest('hex');
  return ctx.reply([
    'اتسجلت بنجاح.',
    `الاسم: ${name}`,
    `السن: ${age}`,
    `رقمك: ${String(await pnOf(ctx, who)).split('@')[0]}`,
    `الايدي: ${id}`
  ].join('\n'));
};

handler.command = ['تسجيل', 'ريج', 'سجلني'];
handler.help = ['تسجيل <الاسم.السن> — تسجيل العضو'];
handler.tags = ['tools'];

export default handler;
