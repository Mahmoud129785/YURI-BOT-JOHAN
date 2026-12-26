import { exec } from 'node:child_process';
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NOTICE = new URL('../session/restart-notice.json', import.meta.url);
const busyCheck = () => new Promise((resolve) => {
  try {
    const files = readdirSync(tmpdir()).filter((name) => name.startsWith('newwa-') && name.endsWith('.mp4'));
    if (!files.length) return resolve(false);
    const total = () => files.reduce((sum, name) => sum + (existsSync(join(tmpdir(), name)) ? statSync(join(tmpdir(), name)).size : 0), 0);
    const before = total();
    setTimeout(() => resolve(total() > before), 2500);
  } catch {
    resolve(false);
  }
});

const handler = async (m, ctx) => {
  if (await busyCheck()) return ctx.reply('فيه تحميل شغال دلوقتي، مش هعمل ريستارت غير لما يخلص.');
  try {
    writeFileSync(NOTICE, JSON.stringify({ chat: m.chat?.jid || m.chat || '', at: Date.now() }));
  } catch (error) {
    console.log('[restart] notice save failed', String(error?.message || error).slice(0, 80));
  }
  await ctx.reply('تمام، بعمل ريستارت دلوقتي وهقولك أول ما أرجع.');
  setTimeout(() => {
    exec('sudo -n /bin/systemctl restart newwa-bot', (error) => {
      if (error) console.log('[restart] failed', String(error.message).slice(0, 120));
    });
  }, 1500);
  return true;
};

handler.command = ['ريستارت', 'اعادة-تشغيل'];
handler.ownerOnly = true;
handler.help = ['ريستارت — إعادة تشغيل البوت (للمالك فقط)'];
handler.tags = ['owner'];

export default handler;
