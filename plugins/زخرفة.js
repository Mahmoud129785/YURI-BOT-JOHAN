import { isPlain, setPlain } from '../lib/kit.js';

const state = () => (isPlain() ? 'مقفول' : 'شغال');

const handler = async (m, ctx) => {
  if (m.command === 'زخرفة-تبديل') {
    const plain = setPlain(!isPlain());
    console.log('[decor] toggle plain=' + plain);
    return ctx.reply(plain
      ? 'التزيين اتقفل. الرسائل بقت بدون زخرفة، واسم البوت وسطر MADE BY بقوا حروف عادية. بيرجع بنفس الأمر.'
      : 'التزيين رجع شغال زي الأول. بيقفل بنفس الأمر.');
  }
  return ctx.choices({
    title: 'التزيين',
    body: `التزيين دلوقتي: ${state()}`,
    options: [{
      id: '.زخرفة-تبديل',
      label: isPlain() ? 'رجّع التزيين' : 'اقفل التزيين',
      description: 'الاختيار بيتحفظ ويفضل بعد الريستارت'
    }]
  });
};

handler.command = ['زخرفة', 'زخرفة-تبديل'];
handler.ownerOnly = true;
handler.hidden = true;
handler.help = ['زخرفة — تشغيل/إيقاف زخرفة الرسائل (للمالك فقط)'];
handler.tags = ['owner'];

export default handler;
