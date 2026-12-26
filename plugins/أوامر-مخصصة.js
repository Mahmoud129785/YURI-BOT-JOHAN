

import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';

const API = 'https://api.vexeldev.bond';
const DIVL = '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*';
const MAX_ACTIONS = 20;

const TYPES = Object.create(null);
const def = (type, group, label, aliases, run) => { TYPES[type] = { type, group, label, aliases, run }; };

const txt = (a) => String(a?.value ?? '').trim();
const send = (m, ctx, content, extra = {}) => ctx.send(content, { quoted: m, ...extra });
const say = (m, ctx, text) => send(m, ctx, { text: String(text ?? '') });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cut = (s, n = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

async function fetchBuf(url, opts = {}) {
  if (!url) throw new Error('مفيش لينك');
  const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 90000, maxContentLength: 120 * 1024 * 1024, headers: { 'user-agent': 'Mozilla/5.0' }, ...opts });
  return Buffer.from(res.data);
}
async function api(pathname, params = {}) {
  const res = await axios.get(API + pathname, { params, timeout: 120000 });
  return res.data;
}
async function mediaBuf(m, a) {
  const v = txt(a);
  if (v) return fetchBuf(v);
  try { if (m.quoted?.download) { const b = await m.quoted.download(); if (b?.length) return b } } catch {}
  try { if (typeof m.download === 'function') { const b = await m.download(); if (b?.length) return b } } catch {}
  throw new Error('ابعت لينك أو رد على ميديا');
}
const meta = (m, ctx) => ctx.conn.groupMetadata(m.chat).catch(() => null);
const isGroup = (m) => Boolean(m.isGroup);
function needGroup(m) { if (!isGroup(m)) throw new Error('الفعل ده للجروبات بس') }
async function botAdmin(m, ctx) {
  if (ctx.isBotAdmin !== undefined) return Boolean(ctx.isBotAdmin);
  const md = await meta(m, ctx);
  const me = String(ctx.conn.user?.id || '').split(':')[0].split('@')[0];
  return (md?.participants || []).some((p) => String(p.id || '').includes(me) && (p.admin === 'admin' || p.admin === 'superadmin'));
}
function targets(m, a) {
  const v = txt(a);
  if (m.mentionedJid?.length) return m.mentionedJid;
  if (m.quoted?.sender) return [m.quoted.sender];
  if (v) return [v.includes('@') ? v : `${v.replace(/\D/g, '')}@s.whatsapp.net`];
  return [];
}
const arNum = (s) => String(s).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

def('text', 'نص', 'نص عادي', ['نص', 'رسالة', 'كلام'], async (m, ctx, a) => say(m, ctx, txt(a)));
def('text_deco', 'نص', 'نص بزخرفة', ['زخرفة', 'نص-مزخرف'], async (m, ctx, a) => say(m, ctx, `${DIVL}\n*${txt(a)}*\n${DIVL}`));
def('text_bold', 'نص', 'نص عريض', ['عريض'], async (m, ctx, a) => say(m, ctx, `*${txt(a)}*`));
def('text_mono', 'نص', 'نص بكود', ['كود-نص'], async (m, ctx, a) => say(m, ctx, '```' + txt(a) + '```'));
def('text_repeat', 'نص', 'تكرار نص', ['تكرار'], async (m, ctx, a) => {
  const n = Math.min(Number(arNum(txt(a).split('|')[0])) || 3, 20);
  const body = txt(a).split('|').slice(1).join('|').trim() || txt(a);
  return say(m, ctx, Array.from({ length: n }, () => body).join('\n'));
});
def('text_random', 'نص', 'اختيار عشوائي', ['عشوائي'], async (m, ctx, a) => {
  const items = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (!items.length) throw new Error('اكتب الخيارات مفصولة بـ |');
  return say(m, ctx, items[Math.floor(Math.random() * items.length)]);
});
def('typing', 'نص', 'مؤشر الكتابة', ['كتابة'], async (m, ctx, a) => {
  const ms = Math.min(Number(arNum(txt(a))) || 2000, 15000);
  try { await ctx.conn.sendPresenceUpdate('composing', m.chat) } catch {}
  await wait(ms);
  try { await ctx.conn.sendPresenceUpdate('paused', m.chat) } catch {}
});
def('delay', 'نص', 'تأخير بالثواني', ['تأخير', 'انتظار'], async (m, ctx, a) => {
  const s = Math.min(Number(arNum(txt(a))) || 1, 30);
  await wait(s * 1000);
});
def('react', 'نص', 'رياكشن', ['رياكشن'], async (m, ctx, a) => {
  const emoji = txt(a) || '❤️';
  await ctx.conn.sendMessage(m.chat, { react: { text: emoji, key: m.key } });
});
def('reply_quoted', 'نص', 'رد على الرسالة', ['رد'], async (m, ctx, a) => send(m, ctx, { text: txt(a) }));
def('edit', 'نص', 'تعديل رسالة البوت', ['تعديل'], async (m, ctx, a) => {
  const key = ctx.lastSent?.(m.chat);
  if (!key) throw new Error('مفيش رسالة سابقة للبوت في الشات ده');
  await ctx.conn.sendMessage(m.chat, { text: txt(a), edit: key });
});
def('delete', 'نص', 'حذف رسالة', ['حذف'], async (m, ctx) => {
  const key = m.quoted?.key || m.key;
  await ctx.conn.sendMessage(m.chat, { delete: key });
});
def('forward', 'نص', 'فوروارد', ['فوروارد'], async (m, ctx, a) => {
  const to = txt(a) || m.chat;
  const src = m.quoted?.message || m.message;
  if (!src) throw new Error('رد على الرسالة اللي عايز تبعتها');
  await ctx.conn.sendMessage(to, { forward: { key: m.quoted?.key || m.key, message: src } });
});
def('mention_user', 'نص', 'منشن شخص', ['منشن'], async (m, ctx, a) => {
  const list = targets(m, a);
  if (!list.length) throw new Error('رد على حد أو اكتب رقمه');
  return ctx.conn.sendMessage(m.chat, { text: txt(a) || 'منشن', mentions: list }, { quoted: m });
});
def('mention_all', 'نص', 'منشن الكل', ['منشن-الكل'], async (m, ctx, a) => {
  needGroup(m);
  const md = await meta(m, ctx);
  const ids = (md?.participants || []).map((p) => p.id || p.jid).filter(Boolean);
  return ctx.conn.sendMessage(m.chat, { text: txt(a) || 'تنبيه للجميع', mentions: ids }, { quoted: m });
});
def('contact_card', 'نص', 'كارت تواصل', ['كارت'], async (m, ctx, a) => {
  const [name, phone] = txt(a).split('|').map((s) => s.trim());
  if (!phone) throw new Error('اكتب: الاسم | الرقم');
  return ctx.conn.sendMessage(m.chat, { contacts: { displayName: name || phone, contacts: [{ vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${name || phone}\nTEL;type=CELL;waid=${phone.replace(/\D/g, '')}:+${phone.replace(/\D/g, '')}\nEND:VCARD` }] } }, { quoted: m });
});
def('location', 'نص', 'موقع', ['موقع'], async (m, ctx, a) => {
  const [lat, lon] = txt(a).split(/[|,\s]+/).map(Number);
  if (!lat || !lon) throw new Error('اكتب: خط العرض | خط الطول');
  return ctx.conn.sendMessage(m.chat, { location: { degreesLatitude: lat, degreesLongitude: lon } }, { quoted: m });
});
def('poll', 'نص', 'استفتاء', ['استفتاء'], async (m, ctx, a) => {
  const parts = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3) throw new Error('اكتب: السؤال | خيار1 | خيار2');
  return ctx.conn.sendMessage(m.chat, { poll: { name: parts[0], values: parts.slice(1, 12), selectableCount: 1 } }, { quoted: m });
});
def('pin', 'نص', 'تثبيت رسالة', ['تثبيت'], async (m, ctx) => {
  needGroup(m);
  if (!m.quoted?.key) throw new Error('رد على الرسالة اللي عايز تثبتها');
  await ctx.conn.sendMessage(m.chat, { pin: m.quoted.key, type: 1, time: 86400 });
});

const media = (type, group, label, aliases, kind, extra = {}) => def(type, group, label, aliases, async (m, ctx, a) => {
  const buf = await mediaBuf(m, a);
  const caption = kind === 'image' || kind === 'video' ? (extra.captionFromValue && txt(a)?.startsWith('http') ? '' : '') : '';
  return ctx.conn.sendMessage(m.chat, { [kind]: buf, caption, ...extra.fields }, { quoted: m });
});
media('image_url', 'وسائط', 'صورة من لينك/رد', ['صورة', 'صورة-لينك'], 'image');
media('image_reply', 'وسائط', 'صورة من رد', ['صورة-رد'], 'image');
media('video_url', 'وسائط', 'فيديو من لينك/رد', ['فيديو'], 'video');
media('video_reply', 'وسائط', 'فيديو من رد', ['فيديو-رد'], 'video');
media('audio_url', 'وسائط', 'صوت من لينك/رد', ['صوت'], 'audio', { fields: { mimetype: 'audio/mp4' } });
media('audio_reply', 'وسائط', 'صوت من رد', ['صوت-رد'], 'audio', { fields: { mimetype: 'audio/mp4' } });
media('voice_url', 'وسائط', 'فويس من لينك/رد', ['فويس'], 'audio', { fields: { ptt: true, mimetype: 'audio/ogg; codecs=opus' } });
media('voice_reply', 'وسائط', 'فويس من رد', ['فويس-رد'], 'audio', { fields: { ptt: true, mimetype: 'audio/ogg; codecs=opus' } });
media('sticker_url', 'وسائط', 'ستيكر من لينك/رد', ['ستيكر'], 'sticker');
media('sticker_reply', 'وسائط', 'ستيكر من رد', ['ستيكر-رد'], 'sticker');
media('file_url', 'وسائط', 'ملف من لينك/رد', ['ملف'], 'document', { fields: { fileName: 'file', mimetype: 'application/octet-stream' } });
media('file_reply', 'وسائط', 'ملف من رد', ['ملف-رد'], 'document', { fields: { fileName: 'file', mimetype: 'application/octet-stream' } });
media('gif_url', 'وسائط', 'جيف', ['جيف'], 'video', { fields: { gifPlayback: true } });
def('view_once_image', 'وسائط', 'صورة مرة واحدة', ['صورة-مرة'], async (m, ctx, a) => {
  const buf = await mediaBuf(m, a);
  return ctx.conn.sendMessage(m.chat, { image: buf, viewOnce: true }, { quoted: m });
});
def('view_once_video', 'وسائط', 'فيديو مرة واحدة', ['فيديو-مرة'], async (m, ctx, a) => {
  const buf = await mediaBuf(m, a);
  return ctx.conn.sendMessage(m.chat, { video: buf, viewOnce: true }, { quoted: m });
});

const buttonAction = (type, label, aliases, style) => def(type, 'أزرار', label, aliases, async (m, ctx, a) => {
  const parts = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) throw new Error('اكتب: النص | خيار1 | خيار2');
  const body = parts[0];
  const options = parts.slice(1, 11).map((label2, i) => ({ id: `${label2}`, label: label2 }));
  return ctx.buttons({ header: { title: 'اختيارات' }, body, footer: '', options });
});
buttonAction('buttons_reply', 'أزرار ردود', ['ازرار', 'أزرار'], 'reply');
buttonAction('buttons_select', 'قائمة منسدلة', ['قائمة'], 'single_select');
buttonAction('buttons_floating', 'أزرار عائمة', ['ازرار-عائمة'], 'floating');
def('list_msg', 'أزرار', 'قائمة أقسام', ['قائمة-اقسام'], async (m, ctx, a) => {
  const parts = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) throw new Error('اكتب: العنوان | خيار1 | خيار2');
  return ctx.buttons({ header: { title: parts[0] }, body: parts[0], options: parts.slice(1, 11).map((l) => ({ id: l, label: l })) });
});

def('ai_chat', 'ذكاء', 'رد بالذكاء', ['ذكاء', 'ai'], async (m, ctx, a) => {
  const data = await api('/api/ai-tools/duck-chat', { prompt: txt(a) || 'اهلا', model: 'gpt-5.4-mini', wantImage: false });
  const reply = data?.reply || data?.result || data?.text;
  if (!reply) throw new Error('الذكاء مرجعش رد');
  return say(m, ctx, cut(reply, 3500));
});
def('ai_image', 'ذكاء', 'توليد صورة', ['توليد-صورة'], async (m, ctx, a) => {
  const prompt = txt(a);
  if (!prompt) throw new Error('اكتب وصف الصورة');
  const data = await api('/api/ai-tools/image', { prompt, model: 'flux' });
  const url = data?.url || data?.image || data?.result?.url || (typeof data === 'string' ? data : null);
  if (!url) throw new Error('مفيش صورة راجعة');
  const buf = await fetchBuf(url);
  return ctx.conn.sendMessage(m.chat, { image: buf, caption: cut(prompt, 120) }, { quoted: m });
});
def('ai_translate', 'ذكاء', 'ترجمة بالذكاء', ['ترجمة'], async (m, ctx, a) => {
  const raw = txt(a);
  const [to, ...rest] = raw.includes('|') ? raw.split('|') : ['انجليزي', raw];
  const text = rest.join('|').trim() || raw;
  const data = await api('/api/ai-tools/duck-chat', { prompt: `ترجم النص ده لـ${to.trim()} من غير أي شرح، النص: ${text}`, model: 'gpt-5.4-mini' });
  return say(m, ctx, cut(data?.reply || data?.text || '', 3000));
});
def('ai_summary', 'ذكاء', 'تلخيص', ['تلخيص'], async (m, ctx, a) => {
  const data = await api('/api/ai-tools/duck-chat', { prompt: `لخص النص ده في نقاط قصيرة: ${txt(a)}`, model: 'gpt-5.4-mini' });
  return say(m, ctx, cut(data?.reply || data?.text || '', 3000));
});
def('ai_tts', 'ذكاء', 'صوت من نص', ['نطق'], async (m, ctx, a) => {
  const text = txt(a);
  if (!text) throw new Error('اكتب النص');
  const data = await api('/api/voices/all', { text, voice: 'ar', kind: 'tts' });
  const url = data?.url || data?.audio || data?.result?.url;
  if (!url) throw new Error('مفيش صوت راجع');
  const buf = await fetchBuf(url);
  return ctx.conn.sendMessage(m.chat, { audio: buf, ptt: true, mimetype: 'audio/ogg; codecs=opus' }, { quoted: m });
});

const dl = (type, label, aliases, platform, kind) => def(type, 'تحميل', label, aliases, async (m, ctx, a) => {
  const url = txt(a);
  if (!url) throw new Error('اكتب اللينك');
  const data = platform === 'yt'
    ? await api('/api/download/yt', { url, quality: kind === 'audio' ? 'audio' : 'video' })
    : await api('/api/download/all', { url, platform, video: kind === 'video' });
  const pick = (o) => o?.url || o?.download || o?.link || (Array.isArray(o) ? o[0]?.url : null);
  const mediaUrl = pick(data) || pick(data?.result) || pick(data?.data) || data?.video || data?.audio;
  if (!mediaUrl) throw new Error('مفيش لينك تحميل راجع');
  const buf = await fetchBuf(mediaUrl);
  if (kind === 'audio') return ctx.conn.sendMessage(m.chat, { audio: buf, mimetype: 'audio/mp4' }, { quoted: m });
  return ctx.conn.sendMessage(m.chat, { video: buf, caption: cut(data?.title || '', 120) }, { quoted: m });
});
dl('yt_audio', 'يوتيوب صوت', ['يوتيوب-صوت'], 'yt', 'audio');
dl('yt_video', 'يوتيوب فيديو', ['يوتيوب-فيديو'], 'yt', 'video');
dl('tiktok_video', 'تيك توك فيديو', ['تيك'], 'tiktok', 'video');
dl('tiktok_audio', 'تيك توك صوت', ['تيك-صوت'], 'tiktok', 'audio');
dl('insta_video', 'انستجرام', ['انستا'], 'instagram', 'video');
dl('fb_video', 'فيسبوك', ['فيس'], 'facebook', 'video');
dl('twitter_video', 'تويتر', ['اكس-فيديو'], 'twitter', 'video');
dl('spotify_track', 'سبوتيفاي', ['سبوتيفاي'], 'spotify', 'audio');
dl('soundcloud_track', 'ساوند كلاود', ['ساوند'], 'soundcloud', 'audio');
dl('threads_video', 'ثريدز', ['ثريدز'], 'threads', 'video');
dl('pinterest_image', 'بينترست', ['بينترست'], 'pinterest', 'video');
dl('any_download', 'تحميل تلقائي', ['تحميل'], 'auto', 'video');

def('group_info', 'جروب', 'معلومات الجروب', ['معلومات-جروب'], async (m, ctx) => {
  needGroup(m);
  const md = await meta(m, ctx);
  const admins = (md?.participants || []).filter((p) => p.admin).length;
  return say(m, ctx, `الاسم: ${md?.subject || '-'}\nالأعضاء: ${(md?.participants || []).length}\nالمشرفين: ${admins}\nالوصف: ${cut(md?.desc || 'مفيش', 150)}`);
});
def('group_link', 'جروب', 'لينك الجروب', ['لينك-جروب'], async (m, ctx) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  const code = await ctx.conn.groupInviteCode(m.chat);
  return say(m, ctx, `https://chat.whatsapp.com/${code}`);
});
def('group_name', 'جروب', 'تغيير اسم الجروب', ['اسم-جروب'], async (m, ctx, a) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  await ctx.conn.groupUpdateSubject(m.chat, cut(txt(a), 60));
  return say(m, ctx, 'تم تغيير اسم الجروب');
});
def('group_desc', 'جروب', 'تغيير وصف الجروب', ['وصف-جروب'], async (m, ctx, a) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  await ctx.conn.groupUpdateDescription(m.chat, txt(a));
  return say(m, ctx, 'تم تغيير الوصف');
});
def('group_pic', 'جروب', 'صورة الجروب', ['صورة-جروب'], async (m, ctx, a) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  const buf = await mediaBuf(m, a);
  await ctx.conn.updateProfilePicture(m.chat, buf);
  return say(m, ctx, 'تم تغيير صورة الجروب');
});
def('group_close', 'جروب', 'قفل الجروب', ['قفل'], async (m, ctx) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  await ctx.conn.groupSettingUpdate(m.chat, 'announcement');
  return say(m, ctx, 'تم قفل الجروب');
});
def('group_open', 'جروب', 'فتح الجروب', ['فتح'], async (m, ctx) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  await ctx.conn.groupSettingUpdate(m.chat, 'not_announcement');
  return say(m, ctx, 'تم فتح الجروب');
});
const participantAction = (type, label, aliases, action, okText) => def(type, 'جروب', label, aliases, async (m, ctx, a) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  const list = targets(m, a);
  if (!list.length) throw new Error('رد على العضو أو اكتب رقمه');
  await ctx.conn.groupParticipantsUpdate(m.chat, list, action);
  return say(m, ctx, okText);
});
participantAction('group_kick', 'طرد عضو', ['طرد'], 'remove', 'تم الطرد');
participantAction('group_promote', 'ترقية مشرف', ['ترقية'], 'promote', 'تمت الترقية');
participantAction('group_demote', 'تنزيل مشرف', ['تنزيل'], 'demote', 'تم التنزيل');
def('group_admins', 'جروب', 'قائمة المشرفين', ['مشرفين'], async (m, ctx) => {
  needGroup(m);
  const md = await meta(m, ctx);
  const list = (md?.participants || []).filter((p) => p.admin).map((p) => `• ${p.id || p.jid}`).slice(0, 30);
  return say(m, ctx, `المشرفين (${list.length}):\n${list.join('\n')}`);
});
def('group_members', 'جروب', 'عدد الأعضاء', ['اعضاء'], async (m, ctx) => {
  needGroup(m);
  const md = await meta(m, ctx);
  return say(m, ctx, `الأعضاء: ${(md?.participants || []).length}`);
});
def('group_invite_reset', 'جروب', 'تجديد لينك الجروب', ['تجديد-لينك'], async (m, ctx) => {
  needGroup(m);
  if (!(await botAdmin(m, ctx))) throw new Error('لازم البوت يكون مشرف');
  const code = await ctx.conn.groupRevokeInvite(m.chat);
  return say(m, ctx, `https://chat.whatsapp.com/${code}`);
});

const STORIES = () => path.join(process.cwd(), 'data', 'stories.json');
const readStories = () => { try { return JSON.parse(fs.readFileSync(STORIES(), 'utf8')) || {} } catch { return {} } };
const writeStories = (d) => { try { fs.mkdirSync(path.dirname(STORIES()), { recursive: true }); fs.writeFileSync(STORIES(), JSON.stringify(d, null, 2)) } catch {} };
def('story_publish', 'ستوري', 'نشر ستوري', ['ستوري'], async (m, ctx, a) => {
  const md = m.isGroup ? await meta(m, ctx) : null;
  const list = (md?.participants || []).map((p) => p.id || p.jid).filter(Boolean);
  const caption = txt(a) || 'تحديث';
  let buf = null;
  try { buf = await mediaBuf(m, a) } catch {}
  const sent = buf
    ? await ctx.conn.sendMessage('status@broadcast', { image: buf, caption }, { statusJidList: list })
    : await ctx.conn.sendMessage('status@broadcast', { text: caption }, { statusJidList: list });
  const store = readStories();
  store[m.chat] = store[m.chat] || [];
  store[m.chat].push({ id: sent?.key?.id || null, at: Date.now() });
  writeStories(store);
  return say(m, ctx, 'تم نشر الستوري');
});
def('story_delete', 'ستوري', 'حذف الستوري', ['حذف-ستوري'], async (m, ctx) => {
  const store = readStories();
  const items = store[m.chat] || [];
  const last = items[items.length - 1];
  if (!last?.id) throw new Error('مفيش ستوري منشورة من البوت في الشات ده');
  await ctx.conn.sendMessage('status@broadcast', { delete: { remoteJid: 'status@broadcast', fromMe: true, id: last.id } });
  store[m.chat] = items.slice(0, -1);
  writeStories(store);
  return say(m, ctx, 'تم حذف الستوري');
});

def('time', 'أدوات', 'الوقت', ['وقت'], async (m, ctx) => say(m, ctx, new Date().toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo' })));
def('date', 'أدوات', 'التاريخ', ['تاريخ'], async (m, ctx) => say(m, ctx, new Date().toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })));
def('day', 'أدوات', 'اليوم', ['يوم'], async (m, ctx) => say(m, ctx, new Date().toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', weekday: 'long' })));
def('ping', 'أدوات', 'سرعة البوت', ['سرعة'], async (m, ctx) => { const t = Date.now(); await say(m, ctx, 'بنج'); return say(m, ctx, `${Date.now() - t} مللي ثانية`) });
def('uptime', 'أدوات', 'مدة التشغيل', ['مدة'], async (m, ctx) => say(m, ctx, `${Math.floor(process.uptime() / 60)} دقيقة`));
def('math', 'أدوات', 'حساب', ['حساب'], async (m, ctx, a) => {
  const expr = txt(a).replace(/[^0-9+\-*/().%^ ]/g, '');
  if (!expr) throw new Error('اكتب عملية حسابية');
  const value = Function(`"use strict";return (${expr.replace(/\^/g, '**')})`)();
  return say(m, ctx, `${expr} = ${value}`);
});
def('random_number', 'أدوات', 'رقم عشوائي', ['رقم-عشوائي'], async (m, ctx, a) => {
  const [lo, hi] = txt(a).split(/[|,\s]+/).map(Number);
  const min = Number.isFinite(lo) ? lo : 1, max = Number.isFinite(hi) ? hi : (Number.isFinite(lo) ? lo : 100);
  return say(m, ctx, String(Math.floor(Math.random() * (Math.abs(max - min) + 1)) + Math.min(min, max)));
});
def('dice', 'أدوات', 'زهر', ['زهر'], async (m, ctx) => say(m, ctx, String(1 + Math.floor(Math.random() * 6))));
def('coin', 'أدوات', 'عملة', ['عملة'], async (m, ctx) => say(m, ctx, Math.random() < 0.5 ? 'صورة' : 'كتابة'));
def('choose', 'أدوات', 'اختار من خيارات', ['اختار'], async (m, ctx, a) => {
  const items = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (!items.length) throw new Error('اكتب الخيارات مفصولة بـ |');
  return say(m, ctx, items[Math.floor(Math.random() * items.length)]);
});
def('uuid', 'أدوات', 'UUID', ['uuid'], async (m, ctx) => say(m, ctx, crypto.randomUUID()));
def('password_gen', 'أدوات', 'باسورد عشوائي', ['باسورد'], async (m, ctx, a) => {
  const n = Math.min(Number(arNum(txt(a))) || 16, 40);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  return say(m, ctx, Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join(''));
});
def('base64_encode', 'أدوات', 'تشفير Base64', ['base64'], async (m, ctx, a) => say(m, ctx, Buffer.from(txt(a)).toString('base64')));
def('base64_decode', 'أدوات', 'فك Base64', ['فك-base64'], async (m, ctx, a) => say(m, ctx, Buffer.from(txt(a), 'base64').toString('utf8')));
def('url_encode', 'أدوات', 'تشفير رابط', ['تشفير-رابط'], async (m, ctx, a) => say(m, ctx, encodeURIComponent(txt(a))));
def('url_decode', 'أدوات', 'فك تشفير رابط', ['فك-رابط'], async (m, ctx, a) => say(m, ctx, decodeURIComponent(txt(a))));
def('hash', 'أدوات', 'هاش SHA256', ['هاش'], async (m, ctx, a) => {
  const { createHash } = await import('node:crypto');
  return say(m, ctx, createHash('sha256').update(txt(a)).digest('hex'));
});
def('json_pretty', 'أدوات', 'تنسيق JSON', ['json'], async (m, ctx, a) => say(m, ctx, '```' + JSON.stringify(JSON.parse(txt(a)), null, 2) + '```'));
def('qr', 'أدوات', 'QR', ['qr'], async (m, ctx, a) => {
  const data = encodeURIComponent(txt(a) || 'https://chat.whatsapp.com');
  const buf = await fetchBuf(`https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${data}`);
  return ctx.conn.sendMessage(m.chat, { image: buf, caption: cut(txt(a), 100) }, { quoted: m });
});
def('shortlink', 'أدوات', 'اختصار لينك', ['اختصار'], async (m, ctx, a) => {
  const res = await axios.get('https://is.gd/create.php', { params: { format: 'simple', url: txt(a) }, timeout: 20000 });
  return say(m, ctx, String(res.data || '').trim());
});
def('currency', 'أدوات', 'تحويل عملة', ['عملة-تحويل'], async (m, ctx, a) => {
  const [amount, from = 'USD', to = 'EGP'] = txt(a).split(/[|,\s]+/);
  const value = Number(arNum(amount));
  if (!Number.isFinite(value)) throw new Error('اكتب: المبلغ | من | إلى');
  const res = await axios.get(`https://open.er-api.com/v6/latest/${from.toUpperCase()}`, { timeout: 20000 });
  const rate = res.data?.rates?.[to.toUpperCase()];
  if (!rate) throw new Error('عملة غير معروفة');
  return say(m, ctx, `${value} ${from.toUpperCase()} = ${(value * rate).toFixed(2)} ${to.toUpperCase()}`);
});
def('weather', 'أدوات', 'الجو', ['جو'], async (m, ctx, a) => {
  const city = txt(a) || 'Cairo';
  const res = await axios.get(`https://wttr.in/${encodeURIComponent(city)}?format=3&lang=ar`, { timeout: 20000 });
  return say(m, ctx, cut(res.data, 200));
});
def('web_search', 'أدوات', 'بحث', ['بحث'], async (m, ctx, a) => {
  const data = await api('/api/ai-tools/duck-chat', { prompt: `ابحث باختصار عن: ${txt(a)} — رد في ٥ سطور بحد أقصى`, model: 'gpt-5.4-mini' });
  return say(m, ctx, cut(data?.reply || data?.text || '', 2500));
});
def('bot_info', 'أدوات', 'معلومات البوت', ['معلومات-بوت'], async (m, ctx) => say(m, ctx, `البوت شغال ✅\nالرقم: ${String(ctx.conn.user?.id || '').split(':')[0]}\nالوقت: ${new Date().toISOString().slice(0, 19)}`));

function typeGroups() {
  const groups = new Map();
  for (const t of Object.values(TYPES)) {
    if (!groups.has(t.group)) groups.set(t.group, []);
    groups.get(t.group).push(t);
  }
  return groups;
}

const norm = (v) => String(v || '').trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[ىی]/g, 'ي').replace(/\s+/g, '-');

function resolveType(name) {
  const key = norm(name);
  if (TYPES[key]) return key;
  for (const t of Object.values(TYPES)) {
    if (t.aliases.some((al) => norm(al) === key) || norm(t.label) === key) return t.type;
  }
  return null;
}

function parseDefinition(body) {
  const lines = String(body || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw new Error('اكتب الاسم وسطر فعل واحد على الأقل');
  let name = lines.shift().replace(/^الاسم\s*[:：]\s*/, '').trim();
  name = name.replace(/^[.\/!#]/, '').replace(/\s+/g, '-');
  if (!name) throw new Error('اكتب اسم الأمر');
  const actions = [];
  for (const line of lines) {
    const m = line.match(/^([^:：]+)[:：]\s*([\s\S]*)$/);
    if (!m) throw new Error(`سطر مش مفهوم: ${line}`);
    const type = resolveType(m[1]);
    if (!type) throw new Error(`نوع مش معروف: ${m[1]}`);
    actions.push({ type, value: m[2].trim() });
    if (actions.length > MAX_ACTIONS) throw new Error(`الحد الأقصى ${MAX_ACTIONS} فعل للأمر`);
  }
  if (!actions.length) throw new Error('لازم فعل واحد على الأقل');
  return { name, actions };
}

async function runActions(m, ctx, actions) {
  const list = Array.isArray(actions) ? actions.slice(0, MAX_ACTIONS) : [];
  const errors = [];
  for (const action of list) {
    const handler = TYPES[action.type];
    if (!handler) { errors.push(`${action.type}: نوع مش معروف`); continue }
    try { await handler.run(m, ctx, action) } catch (error) { errors.push(`${action.type}: ${cut(error?.message || error, 120)}`) }
  }
  if (errors.length) { try { await say(m, ctx, `فيه أفعال وقعت:\n${errors.map((e) => `> ${e}`).join('\n')}`) } catch {} }
  return { ran: list.length, errors };
}

def('video_note', 'وسائط', 'فيديو دايرة', ['فيديو-دايرة'], async (m, ctx, a) => {
  const buf = await mediaBuf(m, a);
  return ctx.conn.sendMessage(m.chat, { video: buf, ptv: true }, { quoted: m });
});
def('owner_contact', 'أدوات', 'كارت المطور', ['كارت-المطور'], async (m, ctx) => {
  const phone = String(process.env.OWNER_NUMBER || '201064519768').replace(/\D/g, '');
  return ctx.conn.sendMessage(m.chat, { contacts: { displayName: 'المطور', contacts: [{ vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:المطور\nTEL;type=CELL;waid=${phone}:+${phone}\nEND:VCARD` }] } }, { quoted: m });
});
def('channel_link', 'أدوات', 'رابط القناة', ['قناة'], async (m, ctx) => {
  const link = ctx.brand?.get?.('channelLink') || ctx.channel?.link || 'مفيش رابط قناة';
  return say(m, ctx, link);
});
def('profile_pic_get', 'أدوات', 'صورة بروفايل', ['بروفايل'], async (m, ctx, a) => {
  const [target] = targets(m, a);
  const jid = target || m.sender;
  const url = await ctx.conn.profilePictureUrl(jid, 'image').catch(() => null);
  if (!url) throw new Error('مفيش صورة بروفايل ظاهرة');
  const buf = await fetchBuf(url);
  return ctx.conn.sendMessage(m.chat, { image: buf }, { quoted: m });
});
def('text_to_file', 'أدوات', 'نص كملف', ['نص-ملف'], async (m, ctx, a) => {
  const buf = Buffer.from(txt(a), 'utf8');
  return ctx.conn.sendMessage(m.chat, { document: buf, fileName: 'text.txt', mimetype: 'text/plain' }, { quoted: m });
});
def('tag_admins', 'نص', 'منشن المشرفين', ['منشن-مشرفين'], async (m, ctx, a) => {
  needGroup(m);
  const md = await meta(m, ctx);
  const ids = (md?.participants || []).filter((p) => p.admin).map((p) => p.id || p.jid).filter(Boolean);
  return ctx.conn.sendMessage(m.chat, { text: txt(a) || 'تنبيه للمشرفين', mentions: ids }, { quoted: m });
});
def('poll_multi', 'نص', 'استفتاء متعدد', ['استفتاء-متعدد'], async (m, ctx, a) => {
  const parts = txt(a).split('|').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 3) throw new Error('اكتب: السؤال | خيار1 | خيار2');
  return ctx.conn.sendMessage(m.chat, { poll: { name: parts[0], values: parts.slice(1, 12), selectableCount: Math.max(1, parts.length - 1) } }, { quoted: m });
});
def('ip_info', 'أدوات', 'معلومات IP', ['ip'], async (m, ctx, a) => {
  const res = await axios.get(`https://ipapi.co/${encodeURIComponent(txt(a) || '')}/json/`, { timeout: 20000 });
  const d = res.data || {};
  return say(m, ctx, `${d.ip || '-'} — ${d.city || ''} ${d.country_name || ''}\n${d.org || ''}`);
});
def('domain_age', 'أدوات', 'عمر دومين', ['دومين'], async (m, ctx, a) => {
  const domain = txt(a).replace(/^https?:\/\//, '').split('/')[0];
  const res = await axios.get(`https://rdap.org/domain/${domain}`, { timeout: 20000, validateStatus: () => true });
  const events = res.data?.events || [];
  const reg = events.find((e) => e.eventAction === 'registration')?.eventDate;
  if (!reg) throw new Error('مفيش بيانات للدومين ده');
  return say(m, ctx, `${domain}\nمسجل: ${String(reg).slice(0, 10)}`);
});
def('server_status', 'أدوات', 'حالة السيرفر', ['حالة'], async (m, ctx) => {
  const { execSync } = await import('node:child_process');
  const svc = (() => { try { return execSync('systemctl is-active newwa-bot', { timeout: 5000 }).toString().trim() } catch (e) { return String(e.stdout || e.message).trim() } })();
  const load = (() => { try { return execSync('uptime -p', { timeout: 5000 }).toString().trim() } catch { return '-' } })();
  return say(m, ctx, `الخدمة: ${svc}\n${load}\nالذاكرة: ${Math.round(process.memoryUsage().rss / 1048576)} ميجا`);
});
def('logs_tail', 'أدوات', 'آخر اللوج', ['لوج'], async (m, ctx, a) => {
  const { execSync } = await import('node:child_process');
  const n = Math.min(Number(arNum(txt(a))) || 10, 40);
  const out = (() => { try { return execSync(`journalctl -u newwa-bot -n ${n} --no-pager`, { timeout: 10000 }).toString() } catch (e) { return String(e.stdout || e.message) } })();
  return say(m, ctx, '```' + cut(out, 2500) + '```');
});

const FILE = () => path.join(process.cwd(), 'data', 'custom-commands.json');
const BACKUP = () => path.join(process.cwd(), 'data', 'backups');
let cache = null;
let cacheMtime = 0;

const clean = (name) => String(name || '').trim().replace(/^[.\/!#]/, '').replace(/\s+/g, '-');

function migrate(raw) {
  const commands = {};
  for (const [name, entry] of Object.entries(raw || {})) {
    if (entry && Array.isArray(entry.actions)) commands[name] = entry;
    else if (entry && typeof entry.reply === 'string') commands[name] = { actions: [{ type: 'text', value: entry.reply }], by: entry.by || null, at: entry.at || Date.now() };
    else if (typeof entry === 'string') commands[name] = { actions: [{ type: 'text', value: entry }], by: null, at: Date.now() };
  }
  return commands;
}

function loadCustom() {
  try {
    const stat = fs.statSync(FILE());
    if (cache && stat.mtimeMs === cacheMtime) return cache;
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf8')) || {};
    const source = raw && raw.commands && typeof raw.commands === 'object' ? raw.commands : raw;
    cache = migrate(source);
    cacheMtime = stat.mtimeMs;
    return cache;
  } catch { cache = {}; cacheMtime = 0; return cache }
}

function backup() {
  try {
    if (!fs.existsSync(FILE())) return;
    fs.mkdirSync(BACKUP(), { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(FILE(), path.join(BACKUP(), `custom-commands-${stamp}.json`));
    const files = fs.readdirSync(BACKUP()).filter((f) => f.startsWith('custom-commands-')).sort();
    for (const old of files.slice(0, Math.max(0, files.length - 20))) {
      try { fs.unlinkSync(path.join(BACKUP(), old)) } catch {}
    }
  } catch {}
}

function save(commands) {
  backup();
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  const payload = { version: 2, updatedAt: new Date().toISOString(), commands };
  fs.writeFileSync(FILE(), JSON.stringify(payload, null, 2));
  cache = commands;
  try { cacheMtime = fs.statSync(FILE()).mtimeMs } catch { cacheMtime = 0 }
}

const limit = (actions) => {
  if (actions.length > MAX_ACTIONS) throw new Error(`الحد الأقصى ${MAX_ACTIONS} فعل للأمر`);
  return actions;
};

function addCustom(name, actions, by = null) {
  const key = clean(name);
  if (!key) throw new Error('اكتب اسم الأمر');
  const list = limit(Array.isArray(actions) ? actions : [{ type: 'text', value: String(actions || '') }]);
  if (!list.length) throw new Error('لازم فعل واحد على الأقل');
  const data = loadCustom();
  if (data[key]) throw new Error(`الأمر "${key}" موجود بالفعل — استخدم التعديل`);
  data[key] = { actions: list, by, at: Date.now() };
  save(data);
  return { key, count: list.length };
}

function editCustom(name, actions, by = null) {
  const key = clean(name);
  const data = loadCustom();
  if (!data[key]) throw new Error(`الأمر "${key}" مش موجود`);
  const list = limit(Array.isArray(actions) ? actions : [{ type: 'text', value: String(actions || '') }]);
  if (!list.length) throw new Error('لازم فعل واحد على الأقل');
  data[key] = { ...data[key], actions: list, by: by || data[key].by, at: Date.now() };
  save(data);
  return { key, count: list.length };
}

function removeCustom(name) {
  const key = clean(name);
  const data = loadCustom();
  if (!data[key]) throw new Error(`الأمر "${key}" مش موجود`);
  delete data[key];
  save(data);
  return key;
}

function listCustom() {
  return Object.entries(loadCustom()).map(([name, entry]) => ({ name, actions: entry.actions || [], count: (entry.actions || []).length }));
}

function buildActions(body) {
  const text = String(body || '').trim();
  if (!text) throw new Error('اكتب الاسم وسطر فعل واحد على الأقل');
  const old = text.match(/^([^\n|]+)\|([\s\S]+)$/);
  if (old) return { name: clean(old[1]), actions: [{ type: 'text', value: old[2].trim() }] };
  return parseDefinition(text);
}

const isOwner = (m, ctx) => Boolean(m.senderObj?.isOwner || m.isOwner || ctx.isOwner);

function bodyAfterCommand(m) {
  const raw = String(m.body || '');
  const stripped = raw.replace(/^\s*\S+\s+\S+\s*/, '');
  if (stripped && stripped !== raw) return stripped;
  return String(m.text || '');
}

const handler = async (m, ctx) => {
  if (!isOwner(m, ctx)) return ctx.reply('الأمر ده للمطور بس.');
  const name = m.command;

  try {
    if (name === 'امر-اضف' || name === 'امر-عدل') {
      const body = bodyAfterCommand(m);
      if (!body) return ctx.reply(`الصيغة:\n${DIVL}\n> .امر-اضف\n> الاسم: صباح\n> نص: صباح الخير 🌸\n> صورة: https://...\n${DIVL}\nأو القديمة: .امر-اضف الاسم | الرد`);
      const built = buildActions(body);
      const result = name === 'امر-اضف'
        ? addCustom(built.name, built.actions, m.sender)
        : editCustom(built.name, built.actions, m.sender);
      return ctx.reply(`تمام، الأمر ".${result.key}" ${name === 'امر-اضف' ? 'اتضاف' : 'اتعدل'} بـ ${result.count} فعل.`);
    }

    if (name === 'امر-امسح') {
      const key = String(m.text || '').trim();
      if (!key) return ctx.reply('اكتب اسم الأمر: .امر-امسح الاسم');
      return ctx.reply(`تمام، الأمر ".${removeCustom(key)}" اتمسح.`);
    }

    if (name === 'انواع') {
      const wanted = String(m.text || '').trim();
      if (!wanted) {
        const groups = new Map();
        for (const t of Object.values(TYPES)) groups.set(t.group, (groups.get(t.group) || 0) + 1);
        return ctx.buttons({
          header: { title: 'أنواع الأفعال' },
          body: `المتاح: ${Object.keys(TYPES).length} فعل في ${groups.size} مجموعات.\nاختار مجموعة تشوف أفعالها.`,
          footer: '.انواع <المجموعة>',
          options: [...groups.entries()].slice(0, 12).map(([g, n]) => ({ id: `.انواع ${g}`, label: `${g} (${n})` }))
        });
      }
      const list = Object.values(TYPES).filter((t) => t.group === wanted || t.type === wanted);
      if (!list.length) return ctx.reply(`مفيش مجموعة بالاسم ده: ${wanted}`);
      const lines = list.slice(0, 60).map((t) => `> ${t.type} — ${t.label}`);
      return ctx.reply(`${DIVL}\n*${wanted} (${list.length})*\n${lines.join('\n')}\n${DIVL}`);
    }

    const items = listCustom();
    if (!items.length) return ctx.reply('مفيش أوامر مخصصة.');
    return ctx.reply(`${DIVL}\n*الأوامر المخصصة (${items.length})*\n` + items.map((i) => `> .${i.name} — ${i.count} فعل`).join('\n') + `\n${DIVL}`);
  } catch (error) {
    return ctx.reply(String(error?.message || error));
  }
};

handler.before = async (m, ctx) => {
  const name = m.command;
  if (!name) return false;
  if (!m.commandObj?.prefix) return false;
  const entry = listCustom().find((i) => i.name === name);
  if (!entry) return false;
  await runActions(m, ctx, entry.actions);
  return true;
};

handler.command = ['امر-اضف', 'امر-عدل', 'امر-امسح', 'امر-قائمه', 'انواع'];
handler.help = ['امر-اضف — أمر مخصص بأفعال (متعدد الأسطر)', 'انواع — كل أنواع الأفعال'];
handler.tags = ['owner'];

export { addCustom, editCustom, removeCustom, listCustom, loadCustom, TYPES, runActions, parseDefinition, resolveType, MAX_ACTIONS };
export default handler;
