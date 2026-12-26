import { join } from 'node:path';
import { rmSync, createWriteStream } from 'node:fs';
import { unlink, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import * as cheerio from 'cheerio';

const SEARCH_PLATFORMS = ['youtube', 'ytmusic', 'instagram', 'x', 'capcut', 'dailymotion', 'pinterest', 'spotify', 'soundcloud', 'bandcamp', 'twitch', 'bluesky'];

const DOWNLOAD_PLATFORMS = ['tiktok', 'threads', 'likee', 'telegram', 'tumblr', 'kick'];

const LABELS = {
  youtube: 'يوتيوب', ytmusic: 'يوتيوب ميوزك', instagram: 'انستجرام', x: 'اكس', capcut: 'كاب كات',
  dailymotion: 'ديلي موشن', pinterest: 'بينترست', spotify: 'سبوتيفاي', soundcloud: 'ساوند كلاود',
  bandcamp: 'باند كامب', twitch: 'تويتش', bluesky: 'بلو سكاي', tiktok: 'تيك توك', threads: 'ثريدز',
  likee: 'لايكي', telegram: 'تليجرام', tumblr: 'تامبلر', kick: 'كيك'
};

const labelOf = (key) => LABELS[String(key || '').toLowerCase()] || key;


const handler = async (m, ctx) => {

  const lines = [
    'منصات فيها بحث وتحميل:',
    SEARCH_PLATFORMS.map(labelOf).join('، '),
    '',
    'منصات تحميل بس:',
    DOWNLOAD_PLATFORMS.map(labelOf).join('، '),
    '',
    'الاستخدام: .تحميل <لينك> أو .بحث <اسم المنصة بالإنجليزي> <كلمة>'
  ];
  return ctx.reply(lines.join('\n'));
};

handler.command = ['منصات'];
handler.help = ['منصات — المنصات المتاحة للتحميل والبحث'];
handler.tags = ['download'];

export default handler;
