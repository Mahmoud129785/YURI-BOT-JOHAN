import { mediaLib } from '../lib/media.js';

const { SESSIONS, ytInner, collectVideos } = mediaLib;

import { join } from 'node:path';
import { rmSync, createWriteStream } from 'node:fs';
import { unlink, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import * as cheerio from 'cheerio';

async function ytSearch(query, limit = 8) {
  const data = await ytInner('search', { query: String(query) });
  const seen = new Set();
  return collectVideos(data, []).filter((video) => (seen.has(video.videoId) ? false : seen.add(video.videoId))).slice(0, limit);
}

const sessionId = (m) => `${m.chat?.jid || ''}:${m.sender?.lid || m.sender || ''}`;

const setSession = (id, data) => SESSIONS.set(id, { ...data, at: Date.now() });


const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};
const handler = async (m, ctx) => {

  const query = String(m.text || '').trim();
  if (!query) return ctx.reply('اكتب كلمة البحث: .بحث-يوتيوب <كلمة>');
  try {
    const results = await ytSearch(query, 8);
    if (!results.length) return ctx.reply('مفيش نتايج للبحث ده.');
    setSession(sessionId(m), { kind: 'youtube-search', items: results });
    return ctx.choices({
            title: `نتايج: ${short(query, 40)}`,
      body: 'اختار فيديو:',
      options: results.map((video, index) => ({ id: `.يوتيوب-اختيار ${index + 1}`, label: short(video.title, 50) }))
    });
  } catch (error) {
    return ctx.reply(`البحث فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['بحث-يوتيوب'];
handler.help = ['بحث-يوتيوب <كلمة> — بحث في يوتيوب'];
handler.tags = ['search'];

export default handler;
