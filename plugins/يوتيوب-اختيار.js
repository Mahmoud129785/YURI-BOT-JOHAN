import { mediaLib } from '../lib/media.js';

const { ytInner, collectVideos, TTL, json } = mediaLib;

import { join } from 'node:path';
import { rmSync, createWriteStream } from 'node:fs';
import { unlink, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import * as cheerio from 'cheerio';

async function ytInfo(videoId) {
  try {
    const data = await ytInner('search', { query: videoId });
    const hit = collectVideos(data, []).find((video) => video.videoId === videoId);
    if (hit?.title) return hit;
  } catch {}
  const data = await json(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://youtu.be/${videoId}`)}&format=json`, {}, 15000);
  if (!data?.title) throw new Error('الفيديو مش موجود.');
  return { videoId, title: data.title, author: data.author_name, thumbnail: data.thumbnail_url, duration: null };
}

const QUALITIES = [
  { name: '144', label: '144p', kind: 'video', format: 'mp4', videoQuality: '144', vCodec: 'h264' },
  { name: '240', label: '240p', kind: 'video', format: 'mp4', videoQuality: '240', vCodec: 'h264' },
  { name: '360', label: '360p', kind: 'video', format: 'mp4', videoQuality: '360', vCodec: 'h264' },
  { name: '480', label: '480p', kind: 'video', format: 'mp4', videoQuality: '480', vCodec: 'h264' },
  { name: '720', label: '720p', kind: 'video', format: 'mp4', videoQuality: '720', vCodec: 'h264' },
  { name: '1080', label: '1080p', kind: 'video', format: 'mp4', videoQuality: '1080', vCodec: 'h264' },
  { name: 'mp3-128', label: 'صوت 128', kind: 'audio', format: 'mp3', videoQuality: '720', vCodec: 'h264', audioBitrate: '128' },
  { name: 'mp3-256', label: 'صوت 256', kind: 'audio', format: 'mp3', videoQuality: '720', vCodec: 'h264', audioBitrate: '256' },
  { name: 'mp3-320', label: 'صوت 320', kind: 'audio', format: 'mp3', videoQuality: '720', vCodec: 'h264', audioBitrate: '320' }
];

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {
  const { getSession, sessionId, setSession } = ctx.media;
  const index = Number(String(m.text || '').trim()) - 1;
  const session = getSession(sessionId(m));
  if (!session || session.kind !== 'youtube-search' || !session.items?.[index]) {
    return ctx.reply('الجلسة خلصت. اعمل بحث جديد: .يوتيوب <كلمة>');
  }
  const video = session.items[index];
  try {
    const info = await ytInfo(video.videoId);
    setSession(sessionId(m), { kind: 'youtube', videoId: video.videoId, title: info.title || video.title });
    return ctx.choices({
            title: short(info.title || video.title, 60),
      body: 'اختار الجودة:',
      options: QUALITIES.map((quality) => ({ id: `.يوتيوب-جودة ${quality.name}`, label: quality.label }))
    });
  } catch (error) {
    return ctx.reply(`فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['يوتيوب-اختيار'];
handler.help = ['يوتيوب-اختيار <رقم> — تختار فيديو من نتايج البحث'];
handler.tags = ['download'];

export default handler;
