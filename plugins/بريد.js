
const API = 'https://api.guerrillamail.com/ajax.php';
const sessions = new Map();

async function call(params) {
  const query = new URLSearchParams({ lang: 'en', ...params });
  const res = await fetch(`${API}?${query}`, { signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function cleanBody(full) {
  const raw = String(full?.mail_body || '');
  const text = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
  const head = [full?.mail_from ? `من: ${full.mail_from}` : '', full?.mail_subject ? `الموضوع: ${full.mail_subject}` : ''].filter(Boolean).join('\n');
  return [head, text].filter(Boolean).join('\n\n');
}

const handler = async (m, ctx) => {
  const chat = m.chat;

  if (m.command === 'وقف-بريد') {
    const session = sessions.get(chat);
    if (!session) return ctx.reply('مفيش بريد شغال.');
    clearInterval(session.interval);
    sessions.delete(chat);
    return ctx.reply('تم إيقاف مراقبة البريد.');
  }

  const current = sessions.get(chat);
  if (current) return ctx.reply(`بريدك النشط:\n${current.email}\n\nلإيقاف المراقبة: .وقف-بريد`);

  try {
    const created = await call({ f: 'get_email_address' });
    const email = String(created?.email_addr || '');
    const sid = String(created?.sid_token || '');
    if (!email || !sid) throw new Error('مفيش بريد متاح دلوقتي');

    const lastIds = new Set();
    const initial = await call({ f: 'check_email', seq: '0', sid_token: sid });
    for (const item of initial?.list || []) lastIds.add(String(item.mail_id));

    const interval = setInterval(async () => {
      try {
        if (!sessions.has(chat)) return clearInterval(interval);
        const inbox = await call({ f: 'check_email', seq: '0', sid_token: sid });
        for (const item of inbox?.list || []) {
          const id = String(item.mail_id);
          if (lastIds.has(id)) continue;
          lastIds.add(id);
          const full = await call({ f: 'fetch_email', email_id: id, sid_token: sid });
          const body = cleanBody(full);
          if (body) await ctx.send({ text: body.slice(0, 4000) }, { quoted: false });
        }
      } catch (error) {
        ctx.log?.debug?.('[بريد] poll', error?.message || error);
      }
    }, 10000);
    if (interval.unref) interval.unref();

    sessions.set(chat, { email, sid, lastIds, interval });
    return ctx.reply(`بريدك المؤقت:\n${email}\n\nهبعتلك محتوى الرسائل أول ما توصل.`);
  } catch (error) {
    return ctx.reply(`خطأ: ${String(error?.message || error).slice(0, 120)}`);
  }
};

handler.command = ['بريد', 'ايميل', 'tempmail', 'وقف-بريد'];
handler.help = ['بريد — بريد مؤقت | وقف-بريد لإيقافه'];
handler.tags = ['tools'];

export default handler;
