import { mediaLib } from '../lib/media.js';

const { json, SPOT, spotHeaders, tracksOf, SESSIONS } = mediaLib;

import { join } from 'node:path';
import { rmSync, createWriteStream } from 'node:fs';
import { unlink, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import * as cheerio from 'cheerio';

async function spotSearch(query, limit = 8) {
  const data = await json(`${SPOT}/api/spotify/?q=${encodeURIComponent(query)}`, { headers: spotHeaders }, 30000);
  return tracksOf(data).slice(0, limit);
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
  if (!query) return ctx.reply('اكتب كلمة البحث: .بحث-سبوتيفاي <كلمة>');
  try {
    const tracks = await spotSearch(query, 8);
    if (!tracks.length) return ctx.reply('مفيش نتايج للبحث ده.');
    setSession(sessionId(m), { kind: 'spotify', items: tracks });
    return ctx.choices({
            title: `نتايج: ${short(query, 40)}`,
      body: 'اختار الأغنية:',
      options: tracks.map((track, index) => ({
        id: `.سبوتيفاي-اختيار ${index + 1}`,
        label: short(`${track.title} — ${track.artist}`, 55)
      }))
    });
  } catch (error) {
    return ctx.reply(`البحث فشل: ${short(error?.message || error, 100)}`);
  }
};

handler.command = ['بحث-سبوتيفاي'];
handler.help = ['بحث-سبوتيفاي <كلمة> — بحث أغاني'];
handler.tags = ['search'];

export default handler;
