

import { unlink } from 'node:fs/promises';
const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {
  const index = Number(String(m.text || '').trim()) - 1;
  const session = getSession(sessionId(m));
  if (!session || session.kind !== 'spotify' || !session.items?.[index]) {
    return ctx.reply('الجلسة خلصت. اعمل بحث جديد: .سبوتيفاي <كلمة>');
  }
  const track = session.items[index];
  try {
    const file = await spotDownload(track);
    const caption = [short(track.title, 70), track.artist ? short(track.artist, 40) : '', file.short ? 'نسخة قصيرة من المصدر' : ''].filter(Boolean).join('\n');
    if (file.path) {
      try {
        await ctx.conn.sendMessage(m.chat, { audio: { url: file.path }, mimetype: 'audio/mpeg', fileName: `${track.title} - ${track.artist}.mp3`, caption });
      } finally {
        await unlink(file.path).catch(() => {});
      }
      return true;
    }
    await sendMedia(ctx, m.chat, {
      url: file.url,
      kind: 'audio',
      caption,
      filename: `${track.title} - ${track.artist}`
    });
    return true;
  } catch (error) {
    return ctx.reply(`التحميل فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['سبوتيفاي-اختيار'];
handler.help = ['سبوتيفاي-اختيار <رقم> — ينزّل الأغنية mp3'];
handler.tags = ['download'];

export default handler;

import { Readable, Transform } from 'node:stream';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { statfs } from 'node:fs/promises';

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const SPOT = 'https://spotsaver.net';

const MAX_BYTES = 100 * 1024 * 1024;

const MAX_AUDIO_BYTES = 40 * 1024 * 1024;

const MAX_IMAGE_BYTES = 16 * 1024 * 1024;

async function json(url, options = {}, ms = 45000) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  try {
    const request = {
      ...options,
      signal: control.signal,
      headers: { 'user-agent': UA, accept: 'application/json', ...(options.headers || {}) }
    };
    let res = await fetch(url, request);
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      res = await fetch(url, request);
    }
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(`الرد جه غريب (${res.status})`);
    if (data.success === false) throw new Error(clean(data.error) || 'الطلب فشل');
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('المصدر اتأخر، جرب تاني');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

const spotHeaders = { referer: `${SPOT}/results/` };

function findMp3(node) {
  if (!node) return null;
  if (typeof node === 'string') return /^https?:\/\/.+\.mp3/.test(node) ? node : null;
  if (typeof node !== 'object') return null;
  if (typeof node.url === 'string' && /\.mp3|tunnel/.test(node.url)) return node.url;
  if (typeof node.downloadUrl === 'string') return node.downloadUrl;
  if (typeof node.mediaUrl === 'string') return node.mediaUrl;
  for (const key of Object.keys(node)) {
    const hit = findMp3(node[key]);
    if (hit) return hit;
  }
  return null;
}

function durationOf(path) {
  return new Promise((resolve) => {
    execFile('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', path], { timeout: 15000 }, (error, stdout) => {
      if (error) return resolve(0);
      const value = Number(String(stdout || '').trim());
      return resolve(Number.isFinite(value) && value > 0 ? value : 0);
    });
  });
}

async function spotDownload(track) {
  const title = String(track.title || '').trim();
  const artist = String(track.artist || '').trim();
  const base = `${title} ${artist}`.trim();
  const queries = [
    { title, artist },
    { query: `${base} official audio` },
    { query: `${base} lyrics` },
    { query: `${base} audio` }
  ];

  const ids = [];
  const lookups = await Promise.allSettled(queries.map((payload) => json(`${SPOT}/api/get-id/`, {
    method: 'POST',
    headers: { ...spotHeaders, origin: SPOT, 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  }, 20000)));

  for (const lookup of lookups) {
    if (lookup.status !== 'fulfilled') continue;
    const found = lookup.value;
    for (const id of [found?.videoId, ...(found?.candidateIds || []), ...(track.candidates || [])]) {
      if (!id || ids.includes(String(id))) continue;
      ids.push(String(id));
      if (ids.length >= 6) break;
    }
    if (ids.length >= 6) break;
  }
  if (!ids.length) throw new Error('مفيش نسخة متاحة للأغنية دي.');

  const urls = (await Promise.allSettled(ids.map((videoId) => json(`${SPOT}/api/download/`, {
    method: 'POST',
    headers: { ...spotHeaders, origin: SPOT, 'content-type': 'application/json' },
    body: JSON.stringify({ videoId, candidateIds: [], format: 'mp3', title: `${title} - ${artist}`, licenseKey: null })
  }, 45000)))).map((result) => (result.status === 'fulfilled' ? findMp3(result.value) : null));

  const files = [];
  let closed = false;
  const tasks = urls.map(async (url) => {
    if (!url) return;
    try {
      const file = await downloadToFile(url, { maxBytes: MAX_AUDIO_BYTES, ext: 'mp3' });
      const seconds = await durationOf(file.path);
      if (closed) {
        await unlink(file.path).catch(() => {});
        return;
      }
      files.push({ url, path: file.path, size: file.size, seconds });
    } catch {}
  });
  await Promise.race([Promise.allSettled(tasks), new Promise((resolve) => setTimeout(resolve, 12000))]);
  closed = true;
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (!files.length) throw new Error('مفيش نسخة متاحة للأغنية دي.');

  const target = Number(track.duration) || 0;
  let chosen = null;
  if (target > 0) {
    const exact = files.filter((file) => file.seconds > 0 && Math.abs(file.seconds - target) <= 10)
      .sort((a, b) => Math.abs(a.seconds - target) - Math.abs(b.seconds - target));
    chosen = exact[0] || null;
    if (!chosen) {
      const under = files.filter((file) => file.seconds > 0 && file.seconds <= target * 1.2)
        .sort((a, b) => b.seconds - a.seconds);
      chosen = under[0] || null;
    }
    if (!chosen) {
      const usable = files.filter((file) => file.seconds > 0 && file.seconds <= target * 1.2);
      if (!usable.length) throw new Error('مفيش نسخة مناسبة للأغنية دي.');
      chosen = usable.sort((a, b) => b.seconds - a.seconds)[0];
    }
  } else {
    chosen = files.slice().sort((a, b) => b.seconds - a.seconds)[0];
  }

  for (const file of files) if (file.path !== chosen.path) await unlink(file.path).catch(() => {});

  const short = target > 0 && chosen.seconds > 0 && chosen.seconds < target * 0.6;
  console.log(`[spot] candidates=${ids.length} files=${files.length} durations=${files.map((file) => Math.round(file.seconds)).join('/')} target=${Math.round(target)} chosen=${Math.round(chosen.seconds)} short=${short}`);
  return { url: chosen.url, path: chosen.path, size: chosen.size, seconds: chosen.seconds, short, title: track.title, artist: track.artist, cover: track.cover };
}

const SESSIONS = (globalThis.__newwaSessions ||= new Map());

const TTL = 10 * 60 * 1000;

const sessionId = (m) => `${m.chat?.jid || ''}:${m.sender?.lid || m.sender || ''}`;

function getSession(id) {
  const found = SESSIONS.get(id);
  if (!found) return null;
  if (Date.now() - found.at > TTL) {
    SESSIONS.delete(id);
    return null;
  }
  return found;
}

const REFERER = 'https://iframe.y2meta-uk.com/';

function refererFor(url) {
  return /yt-dl\.click|dlsrv\.online|y2meta/.test(String(url)) ? REFERER : undefined;
}

async function downloadToFile(url, { maxBytes = MAX_BYTES, ext = 'bin' } = {}) {
  const control = new AbortController();
  let idle = setTimeout(() => control.abort(), 60000);
  const kick = () => {
    clearTimeout(idle);
    idle = setTimeout(() => control.abort(), 60000);
  };
  let path = null;
  try {
    const options = {
      signal: control.signal,
      headers: {
        'user-agent': UA,
        accept: '*/*',
        ...(refererFor(url) ? { referer: REFERER } : {})
      }
    };
    let res = await fetch(url, options);
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      res = await fetch(url, options);
    }
    if (!res.ok || !res.body) throw new Error(`الملف مش راضي ينزل (${res.status})`);
    const declared = Number(res.headers.get('content-length') || 0);
    console.log(`[media] start rss=${Math.round(process.memoryUsage().rss / 1048576)}MB declared=${declared} cap=${Math.round(maxBytes / 1048576)}MB`);
    if (declared > maxBytes) throw new Error(`الملف أكبر من الحد (${Math.ceil(declared / 1048576)}MB).`);
    const room = await statfs(tmpdir());
    const free = Number(room.bavail) * Number(room.bsize);
    if (free < maxBytes + 67108864) throw new Error('مفيش مساحة كفاية على السيرفر.');
    path = join(tmpdir(), `newwa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
    let total = 0;
    const meter = new Transform({
      transform(chunk, encoding, done) {
        total += chunk.length;
        if (total > maxBytes) return done(new Error('الملف أكبر من الحد المسموح.'));
        kick();
        done(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(res.body), meter, createWriteStream(path));
    if (!total) throw new Error('الملف نزل فاضي.');
    console.log(`[media] rss=${Math.round(process.memoryUsage().rss / 1048576)}MB size=${Math.round(total / 1024)}KB ext=${ext}`);
    return { path, size: total };
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    if (error?.name === 'AbortError') throw new Error('التحميل اتأخر واتقفل، جرب تاني.');
    throw error;
  } finally {
    clearTimeout(idle);
  }
}

async function sendMedia(ctx, chat, { url, kind, caption, filename }) {
  const name = short(filename || 'ملف', 60);
  const photo = kind === 'image' || kind === 'photo';
  const sound = kind === 'audio';
  const maxBytes = photo ? MAX_IMAGE_BYTES : sound ? MAX_AUDIO_BYTES : MAX_BYTES;
  const ext = photo ? 'jpg' : sound ? 'mp3' : 'mp4';
  const file = await downloadToFile(url, { maxBytes, ext });
  try {
    if (photo) return await ctx.conn.sendMessage(chat, { image: { url: file.path }, caption });
    if (sound) return await ctx.conn.sendMessage(chat, { audio: { url: file.path }, mimetype: 'audio/mpeg', fileName: `${name}.mp3`, caption });
    return await ctx.conn.sendMessage(chat, { video: { url: file.path }, mimetype: 'video/mp4', fileName: `${name}.mp4`, caption });
  } finally {
    await unlink(file.path).catch(() => {});
  }
}
