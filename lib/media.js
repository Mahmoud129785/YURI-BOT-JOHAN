// الوسائط: يوتيوب، سبوتيفاي، نداءات API، السيشنات (media)
import fs, { mkdirSync, readFileSync, statSync, writeFileSync, renameSync, unlinkSync, readFileSync as __plainRead, statSync as __plainStat, writeFileSync as __plainWrite, readFileSync as __readRightsFile, rmSync, createWriteStream } from 'node:fs';
import path, { resolve, extname, join } from 'node:path';
import { mkdir, readFile, readdir, stat, writeFile, unlink, statfs, open as openFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { pathToFileURL, fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import https, { request as httpsRequest } from 'node:https';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import os, { tmpdir } from 'node:os';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { performance } from 'node:perf_hooks';
import { BOT_NAME as SETTINGS_NAME, BOT_NAME_PLAIN as SETTINGS_PLAIN, COPYRIGHT as SETTINGS_CREDITS } from '../settings.js';
import { areJidsSameUser, jidDecode, generateWAMessageFromContent, prepareWAMessageMedia, downloadMediaMessage, getContentType, normalizeMessageContent, getInteractiveResponse, downloadContentFromMessage, generateForwardMessageContent } from '@whiskeysockets/baileys';
import sharp from 'sharp';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { API, LABELS, UA, clean, patterns, t } from './tools.js';
import { cache } from './brand.js';

const debugLog = process.env.BOT_DEBUG === '1' ? (...args) => console.log(...args) : () => {};

export const UAMedia = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const CNV = 'https://cnv.cx';

const CNV_ORIGIN = 'https://iframe.y2meta-uk.com';

const SPOT = 'https://spotsaver.net';

const APIMedia = 'https://api.vexeldev.bond';

const YT_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';

const YT_CTX = { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'en', gl: 'US' } };

const YT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';


export const MAX_BYTES = 100 * 1024 * 1024;

export const MAX_AUDIO_BYTES = 40 * 1024 * 1024;

export const MAX_IMAGE_BYTES = 16 * 1024 * 1024;


export const cleanMedia = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();

export const short = (value, size = 60) => {
  const text = cleanMedia(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};

export const num = (value) => (value == null || value === '' ? '—' : Number(value).toLocaleString('en-US'));

export const isLink = (value) => /^https?:\/\//i.test(cleanMedia(value));


export async function json(url, options = {}, ms = 45000) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  try {
    const request = {
      ...options,
      signal: control.signal,
      headers: { 'user-agent': UAMedia, accept: 'application/json', ...(options.headers || {}) }
    };
    let res = await fetch(url, request);
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      res = await fetch(url, request);
    }
    const data = await res.json().catch(() => null);
    if (!data) throw new Error(`الرد جه غريب (${res.status})`);
    if (data.success === false) throw new Error(cleanMedia(data.error) || 'الطلب فشل');
    return data;
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('المصدر اتأخر، جرب تاني');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}


const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;


export function ytIdFrom(input) {
  const text = cleanMedia(input);
  if (!text) return null;
  if (VIDEO_ID.test(text)) return text;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([A-Za-z0-9_-]{11})/,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([A-Za-z0-9_-]{11})/
  ];
  for (const pattern of patterns) {
    const hit = text.match(pattern);
    if (hit) return hit[1];
  }
  return null;
}


function collectVideos(node, out) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectVideos(item, out);
    return out;
  }
  if (node.videoRenderer && node.videoRenderer.videoId) {
    const video = node.videoRenderer;
    out.push({
      videoId: video.videoId,
      title: (video.title?.runs?.[0]?.text) || null,
      duration: (video.lengthText?.simpleText) || null,
      author: (video.ownerText?.runs?.[0]?.text) || '',
      thumbnail: video.thumbnail?.thumbnails?.slice(-1)?.[0]?.url || null
    });
    return out;
  }
  for (const key of Object.keys(node)) collectVideos(node[key], out);
  return out;
}


async function ytInner(endpoint, body) {
  return json(`https://www.youtube.com/youtubei/v1/${endpoint}?key=${YT_KEY}&prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://www.youtube.com', 'user-agent': YT_UA },
    body: JSON.stringify({ context: YT_CTX, ...body })
  }, 20000);
}


export async function ytSearch(query, limit = 8) {
  const data = await ytInner('search', { query: String(query) });
  const seen = new Set();
  return collectVideos(data, []).filter((video) => (seen.has(video.videoId) ? false : seen.add(video.videoId))).slice(0, limit);
}


export async function ytInfo(videoId) {
  try {
    const data = await ytInner('search', { query: videoId });
    const hit = collectVideos(data, []).find((video) => video.videoId === videoId);
    if (hit?.title) return hit;
  } catch {}
  const data = await json(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://youtu.be/${videoId}`)}&format=json`, {}, 15000);
  if (!data?.title) throw new Error('الفيديو مش موجود.');
  return { videoId, title: data.title, author: data.author_name, thumbnail: data.thumbnail_url, duration: null };
}


export const QUALITIES = [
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


export async function ytConvert(videoId, qualityName) {
  const quality = QUALITIES.find((item) => item.name === String(qualityName || '').toLowerCase());
  if (!quality) throw new Error('الجودة دي مش موجودة.');
  const key = await json(`${CNV}/v2/sanity/key?id=${encodeURIComponent(videoId)}`, {
    headers: { origin: CNV_ORIGIN, referer: `${CNV_ORIGIN}/` }
  }, 20000);
  if (!key?.key) throw new Error('الملف مش جاهز دلوقتي.');
  const body = new URLSearchParams({
    link: `https://youtu.be/${videoId}`,
    format: quality.format,
    videoQuality: quality.videoQuality,
    vCodec: quality.vCodec,
    filenameStyle: 'pretty'
  });
  if (quality.audioBitrate) body.append('audioBitrate', quality.audioBitrate);
  const data = await json(`${CNV}/v2/converter`, {
    method: 'POST',
    headers: {
      key: key.key,
      origin: CNV_ORIGIN,
      referer: `${CNV_ORIGIN}/`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: body.toString()
  }, 60000);
  if (!data?.url) throw new Error('الملف مش جاهز دلوقتي، جرب جودة تانية.');
  return { quality, url: data.url, filename: data.filename || null, size: Number(data.size) || null };
}


function tracksOf(data) {
  const out = [];
  const seen = new Set();
  const walk = (node, depth) => {
    if (!node || depth > 5) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const title = node.title || node.name || node.trackName;
    const id = node.id || node.videoId || node.youtubeId;
    if (title && id && !seen.has(String(id))) {
      seen.add(String(id));
      out.push({
        id: String(id),
        title: cleanMedia(title),
        artist: cleanMedia(node.artist || node.artistName || ''),
        duration: Number(node.duration || 0) || 0,
        cover: node.thumbnail || node.cover || node.image || null,
        videoId: node.videoId || null,
        candidates: Array.isArray(node.candidateIds) ? node.candidateIds : []
      });
    }
    for (const key of Object.keys(node)) {
      if (['tracks', 'items', 'data', 'results', 'songs', 'list', 'response'].includes(key)) walk(node[key], depth + 1);
    }
  };
  walk(data, 0);
  return out;
}


const spotHeaders = { referer: `${SPOT}/results/` };


export async function spotSearch(query, limit = 8) {
  const data = await json(`${SPOT}/api/spotify/?q=${encodeURIComponent(query)}`, { headers: spotHeaders }, 30000);
  return tracksOf(data).slice(0, limit);
}


export async function spotFromUrl(url) {
  const data = await json(`${SPOT}/api/spotify/?url=${encodeURIComponent(url)}`, { headers: spotHeaders }, 30000);
  return tracksOf(data);
}



async function probeAudioSize(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok || !res.body) return 0;
  const reader = res.body.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value ? value.length : 0;
    if (total > 8 * 1024 * 1024) {
      try { await reader.cancel(); } catch {}
      break;
    }
  }
  return total;
}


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


export async function spotDownload(track) {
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
  await Promise.race([Promise.allSettled(tasks), new Promise((resolve) => setTimeout(resolve, 20000))]);
  closed = true;
  await new Promise((resolve) => setTimeout(resolve, 1500));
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
    if (!chosen) chosen = files.slice().sort((a, b) => Math.abs(a.seconds - target) - Math.abs(b.seconds - target))[0];
  } else {
    chosen = files.slice().sort((a, b) => b.seconds - a.seconds)[0];
  }

  for (const file of files) if (file.path !== chosen.path) await unlink(file.path).catch(() => {});

  const short = target > 0 && chosen.seconds > 0 && chosen.seconds < target * 0.6;
  debugLog(`[spot] candidates=${ids.length} files=${files.length} durations=${files.map((file) => Math.round(file.seconds)).join('/')} target=${Math.round(target)} chosen=${Math.round(chosen.seconds)} short=${short}`);
  return { url: chosen.url, path: chosen.path, size: chosen.size, seconds: chosen.seconds, short, title: track.title, artist: track.artist, cover: track.cover };
}


export const SEARCH_PLATFORMS = ['youtube', 'ytmusic', 'instagram', 'x', 'capcut', 'dailymotion', 'pinterest', 'spotify', 'soundcloud', 'bandcamp', 'twitch', 'bluesky'];

export const DOWNLOAD_PLATFORMS = ['tiktok', 'threads', 'likee', 'telegram', 'tumblr', 'kick'];

export const PLATFORMS = [...SEARCH_PLATFORMS, ...DOWNLOAD_PLATFORMS];


export const LABELSMedia = {
  youtube: 'يوتيوب', ytmusic: 'يوتيوب ميوزك', instagram: 'انستجرام', x: 'اكس', capcut: 'كاب كات',
  dailymotion: 'ديلي موشن', pinterest: 'بينترست', spotify: 'سبوتيفاي', soundcloud: 'ساوند كلاود',
  bandcamp: 'باند كامب', twitch: 'تويتش', bluesky: 'بلو سكاي', tiktok: 'تيك توك', threads: 'ثريدز',
  likee: 'لايكي', telegram: 'تليجرام', tumblr: 'تامبلر', kick: 'كيك'
};


export const labelOf = (key) => LABELSMedia[String(key || '').toLowerCase()] || key;


export async function apiAll(params) {
  return json(`${APIMedia}/api/download/all?${new URLSearchParams(params)}`, {}, 60000);
}


export function pickFormat(formats) {
  const all = Array.isArray(formats) ? formats.filter((item) => item && item.url) : [];
  const direct = all.filter((item) => !/m3u8/i.test(item.ext || ''));
  const list = direct.length ? direct : all;
  return list.find((item) => item.kind === 'video' || item.kind === 'file')
    || list.find((item) => item.kind === 'image' || item.kind === 'photo')
    || list.find((item) => item.kind === 'audio')
    || list[0]
    || null;
}


export function kindOf(format) {
  if (format?.kind) return format.kind;
  return /^(mp3|m4a|opus|ogg|wav|aac)$/i.test(format?.ext || '') ? 'audio' : 'video';
}


const SESSIONS = new Map();

const TTL = 60 * 60 * 1000;

const SESSION_FILE = fileURLToPath(new URL('../data/search-sessions.json', import.meta.url));

function saveSessions() {
  try {
    const data = {};
    for (const [key, value] of SESSIONS) data[key] = value;
    writeFileSync(SESSION_FILE, JSON.stringify(data));
  } catch {}
}

function loadSessions() {
  try {
    const data = JSON.parse(readFileSync(SESSION_FILE, 'utf8'));
    const now = Date.now();
    for (const [key, value] of Object.entries(data || {})) {
      if (!value || typeof value !== 'object') continue;
      if (now - Number(value.at || 0) > TTL) continue;
      SESSIONS.set(key, value);
    }
  } catch {}
}

loadSessions();


export const sessionId = (m) => {
  const chat = typeof m?.chat === 'string' ? m.chat : (m?.chat?.jid || '');
  return `${chat}:${m?.sender?.lid || m?.sender || ''}`;
};

export const setSession = (id, data) => {
  SESSIONS.set(id, { ...data, at: Date.now() });
  saveSessions();
};

export function getSession(id) {
  const found = SESSIONS.get(id);
  if (!found) return null;
  if (Date.now() - found.at > TTL) {
    SESSIONS.delete(id);
    saveSessions();
    return null;
  }
  return found;
}


export const REFERER = 'https://iframe.y2meta-uk.com/';


export function refererFor(url) {
  return /yt-dl\.click|dlsrv\.online|y2meta/.test(String(url)) ? REFERER : undefined;
}


export async function fetchMedia(url, maxBytes = MAX_IMAGE_BYTES) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(60000),
    headers: {
      'user-agent': UAMedia,
      accept: '*/*',
      ...(refererFor(url) ? { referer: REFERER } : {})
    }
  });
  if (!res.ok) throw new Error(`الملف مش راضي ينزل (${res.status})`);
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error('الملف أكبر من الحد المسموح.');
  const chunks = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('الملف أكبر من الحد المسموح.');
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) throw new Error('الملف نزل فاضي.');
  return buffer;
}


export async function downloadToFile(url, { maxBytes = MAX_BYTES, ext = 'bin' } = {}) {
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
        'user-agent': UAMedia,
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
    debugLog(`[media] start rss=${Math.round(process.memoryUsage().rss / 1048576)}MB declared=${declared} cap=${Math.round(maxBytes / 1048576)}MB`);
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
    debugLog(`[media] rss=${Math.round(process.memoryUsage().rss / 1048576)}MB size=${Math.round(total / 1024)}KB ext=${ext}`);
    return { path, size: total };
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    if (error?.name === 'AbortError') throw new Error('التحميل اتأخر واتقفل، جرب تاني.');
    throw error;
  } finally {
    clearTimeout(idle);
  }
}


const HLS_URL = /\.m3u8(?:[?#]|$)/i;

function isPlaylistFile(filePath) {
  try {
    const head = readFileSync(filePath).subarray(0, 16).toString('utf8');
    return /^\s*#EXTM3U/i.test(head);
  } catch (_) {
    return false;
  }
}

function remuxToMp4(url, maxBytes) {
  const out = join(tmpdir(), `newwa-hls-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.mp4`);
  const attempt = (args) => new Promise((done) => {
    execFile('ffmpeg', args, { timeout: 240000, maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
      done({ ok: !error, err: String(stderr || (error && error.message) || '').slice(-300) });
    });
  });
  return (async () => {
    let result = await attempt(['-y', '-loglevel', 'error', '-user_agent', UAMedia, '-i', url, '-c', 'copy', '-movflags', '+faststart', out]);
    if (!result.ok) {
      result = await attempt(['-y', '-loglevel', 'error', '-user_agent', UAMedia, '-i', url, '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-movflags', '+faststart', out]);
    }
    let size = 0;
    try { size = statSync(out).size; } catch (_) { size = 0; }
    if (!result.ok || !size) {
      await unlink(out).catch(() => {});
      throw new Error('الفيديو ده بييجي بصيغة HLS ومقدرتش أحوله لملف mp4. جرب لينك تاني.');
    }
    if (size > maxBytes) {
      await unlink(out).catch(() => {});
      throw new Error(`الملف أكبر من الحد (${Math.ceil(size / 1048576)}MB).`);
    }
    debugLog(`[media] hls remux size=${Math.round(size / 1024)}KB`);
    return { path: out, size };
  })();
}


export async function sendMedia(ctx, chat, { url, kind, caption, filename }) {
  const startedAt = Date.now();
  let downloadedMs = 0;
  const name = short(filename || 'ملف', 60);
  const photo = kind === 'image' || kind === 'photo';
  const sound = kind === 'audio';
  const maxBytes = photo ? MAX_IMAGE_BYTES : sound ? MAX_AUDIO_BYTES : MAX_BYTES;
  const ext = photo ? 'jpg' : sound ? 'mp3' : 'mp4';
  const remote = String(url || '');
  const hls = !photo && !sound && HLS_URL.test(remote);
  let file = hls ? await remuxToMp4(remote, maxBytes) : await downloadToFile(url, { maxBytes, ext });
  if (!hls && !photo && !sound && isPlaylistFile(file.path)) {
    await unlink(file.path).catch(() => {});
    file = await remuxToMp4(remote, maxBytes);
  }
  downloadedMs = Date.now() - startedAt;
  debugLog(`[media] download=${downloadedMs}ms size=${Math.round((file.size || 0) / 1024)}KB kind=${kind}`);
  try {
    const sendStart = Date.now();
    if (photo) return await ctx.conn.sendMessage(chat, { image: { url: file.path }, caption });
    if (sound) return await ctx.conn.sendMessage(chat, { audio: { url: file.path }, mimetype: 'audio/mpeg', fileName: `${name}.mp3`, caption });
    return await ctx.conn.sendMessage(chat, { video: { url: file.path }, mimetype: 'video/mp4', fileName: `${name}.mp4`, caption });
  } finally {
    debugLog(`[media] sendTotal=${Date.now() - startedAt}ms download=${downloadedMs}ms kind=${kind}`);
    await unlink(file.path).catch(() => {});
  }
}


const UA_ephoto = 'Mozilla/5.0 (Windows NT 10.0 Win64 x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/105.0.0.0 Safari/537.36';


function cookiesOf(response) {
  const list = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  return list.map((cookie) => String(cookie).split(';')[0]).join('; ');
}


export async function ephoto(url, textInput) {
  const initial = await fetch(url, { headers: { 'user-agent': UA_ephoto }, signal: AbortSignal.timeout(30000) });
  if (!initial.ok) throw new Error(`الموقع رد بـ ${initial.status}`);
  const html = await initial.text();
  const cookies = cookiesOf(initial);

  const $ = cheerio.load(html);
  const token = $('input[name=token]').val();
  const buildServer = $('input[name=build_server]').val();
  const buildServerId = $('input[name=build_server_id]').val();
  if (!token || !buildServer) throw new Error('مفيش توكن من الموقع');

  const form = new FormData();

  const radio = $('input[type=radio]:checked').first().length ? $('input[type=radio]:checked').first() : $('input[type=radio]').first();
  if (radio.length) form.append(radio.attr('name'), radio.attr('value'));
  form.append('text[]', textInput);
  form.append('token', token);
  form.append('build_server', buildServer);
  form.append('build_server_id', buildServerId);

  const post = await fetch(url, {
    method: 'POST',
    body: form,
    headers: { 'user-agent': UA_ephoto, accept: '*/*', cookie: cookies },
    signal: AbortSignal.timeout(45000)
  });
  const postHtml = await post.text();
  const $$ = cheerio.load(postHtml);
  const raw = $$('input[name=form_value_input]').val();
  if (!raw) throw new Error('الموقع مردش بالبيانات المطلوبة');

  const formValueInput = JSON.parse(raw);
  formValueInput['text[]'] = formValueInput.text;
  delete formValueInput.text;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(formValueInput)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    } else if (value && typeof value === 'object') {
      for (const [innerKey, innerValue] of Object.entries(value)) params.append(`${key}[${innerKey}]`, innerValue);
    } else if (value !== undefined && value !== null) {
      params.append(key, value);
    }
  }

  const final = await fetch('https://en.ephoto360.com/effect/create-image', {
    method: 'POST',
    headers: {
      'user-agent': UA_ephoto,
      'content-type': 'application/x-www-form-urlencoded',
      cookie: cookies
    },
    body: params.toString(),
    signal: AbortSignal.timeout(60000)
  });
  const data = await final.json().catch(() => null);
  if (!data || !data.image) throw new Error('مفيش صورة في الرد');
  return buildServer + data.image;
}


const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'

const PROFILE = process.env.TT_PROFILE_DIR || join(tmpdir(), 'kaneki-tt-profile-' + (typeof process.getuid === 'function' ? process.getuid() : 'x'))

const IDLE_MS = Number(process.env.TT_IDLE_MS || 90000)

const MIN_GAP_MS = Number(process.env.TT_MIN_GAP_MS || 2500)


const PROXY = process.env.TT_PROXY || ''

const ARGS = [
  '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
  '--disable-blink-features=AutomationControlled', '--disable-gpu', '--disable-extensions',
  '--blink-settings=imagesEnabled=false', '--js-flags=--max-old-space-size=256',
  '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding'
]


const CACHE_TTL = 10 * 60 * 1000

const cacheMedia = new Map()

let browser = null

let queue = Promise.resolve()

let lastSearchAt = 0

let blockFails = 0

let blockedUntil = 0


export class TikTokBusy extends Error {
  constructor(message = 'tiktok is not answering right now') { super(message); this.name = 'TikTokBusy' }
}


async function launchOnce() {
  const { chromium } = await import('playwright-core')
  const args = PROXY ? [...ARGS, '--proxy-server=' + PROXY, '--proxy-bypass-list=<-loopback>'] : ARGS
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    executablePath: CHROME, headless: true, viewport: { width: 1024, height: 768 },
    locale: 'en-US', args
  })
  const page = await ctx.newPage()
  await page.goto('https://www.tiktok.com/', { waitUntil: 'domcontentloaded', timeout: 45000 })
  await page.waitForTimeout(2200)
  const ua = await page.evaluate(() => navigator.userAgent)
  const state = { ctx, page, ua, cookies: [], timer: null }
  state.cookies = await ctx.cookies('https://www.tiktok.com')
  return state
}


async function launch() {
  try {
    return await launchOnce()
  } catch (e) {

    if (/SingletonLock|ProcessSingleton/.test(String(e.message))) {
      const { rmSync } = await import('fs')
      for (const f of ['SingletonLock', 'SingletonSocket', 'SingletonCookie']) {
        try { rmSync(PROFILE + '/' + f, { force: true }) } catch (err) {}
      }
      return await launchOnce()
    }
    throw e
  }
}


async function getBrowser() {
  if (!browser) browser = await launch()
  clearTimeout(browser.timer)
  browser.timer = setTimeout(() => { closeBrowser().catch(() => {}) }, IDLE_MS)
  browser.timer.unref?.()
  return browser
}


async function closeBrowser() {
  const b = browser
  browser = null
  if (!b) return
  clearTimeout(b.timer)
  await b.ctx.close().catch(() => {})
}


async function searchInPage(kw) {
  const p = new URLSearchParams({
    keyword: kw, count: '12', offset: '0', aid: '1988', app_language: 'en',
    app_name: 'tiktok_web', channel: 'tiktok_web', cookie_enabled: 'true',
    device_platform: 'web_pc', from_page: 'search', region: 'US', language: 'en'
  })
  const r = await fetch('/api/search/general/full/?' + p.toString(), { headers: { accept: 'application/json' } })
  const t = await r.text()
  if (!t) return { status: r.status, empty: true }
  try { return { status: r.status, json: JSON.parse(t) } } catch (e) { return { status: r.status, bad: true } }
}


function mapItems(json) {
  return (json?.data || []).filter(x => x.type === 1 && x.item).map(x => {
    const it = x.item
    const author = it.author?.uniqueId || it.author?.nickname || 'unknown'
    return {
      id: it.id,
      title: (it.desc || '').trim() || 'TikTok Video',
      author,
      cover: it.video?.cover,
      play: it.video?.playAddr || it.video?.downloadAddr,
      plays: it.stats?.playCount || 0,
      duration: it.video?.duration || 0,
      url: it.author?.uniqueId ? `https://www.tiktok.com/@${it.author.uniqueId}/video/${it.id}` : `https://www.tiktok.com/video/${it.id}`
    }
  }).filter(v => v.play)
}


async function doSearch(keyword) {
  const wait = lastSearchAt + MIN_GAP_MS - Date.now()
  if (wait > 0) await new Promise(r => setTimeout(r, wait))
  const b = await getBrowser()
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await b.page.evaluate(searchInPage, keyword)
      const items = res.json ? mapItems(res.json) : []
      if (items.length) {
        lastSearchAt = Date.now()
        blockFails = 0
        b.cookies = await b.ctx.cookies('https://www.tiktok.com')
        return items
      }
    } catch (e) {
      if (attempt === 1) throw e
    }
    await new Promise(r => setTimeout(r, 1200))
  }

  blockFails++
  blockedUntil = Date.now() + Math.min(60000 * Math.pow(2, blockFails - 1), 600000)
  throw new TikTokBusy()
}


export async function search(keyword, opts = {}) {
  const kw = String(keyword || '').trim().slice(0, 120)
  if (!kw) return []
  const hit = cacheMedia.get(kw.toLowerCase())
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.items
  if (Date.now() < blockedUntil) throw new TikTokBusy()
  const run = () => doSearch(kw)
  const p = queue.then(run, run)
  queue = p.then(() => {}, () => {})
  const items = await p
  if (items.length) cacheMedia.set(kw.toLowerCase(), { at: Date.now(), items })
  return items
}


function parseProxy(raw) {
  try {
    const u = new URL(raw.includes('://') ? raw : 'http://' + raw)
    return { protocol: u.protocol.replace(':', ''), host: u.hostname, port: Number(u.port || 80), auth: u.username ? { username: decodeURIComponent(u.username), password: decodeURIComponent(u.password) } : undefined }
  } catch (e) { return undefined }
}


export async function fetchVideo(url, opts = {}) {
  if (!url) throw new Error('no video url')
  const axios = (await import('axios')).default
  const b = await getBrowser()
  const cookie = b.cookies.map(c => `${c.name}=${c.value}`).join('; ')
  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    proxy: PROXY ? parseProxy(PROXY) : undefined,
    timeout: opts.timeout || 90000,
    maxContentLength: 200 * 1024 * 1024,
    headers: { 'user-agent': b.ua, referer: 'https://www.tiktok.com/', cookie, accept: '*/*' },
    validateStatus: () => true
  })
  if (res.status !== 200 && res.status !== 206) throw new Error('video download failed (' + res.status + ')')
  const buffer = Buffer.from(res.data)
  if (buffer.length < 10000) throw new Error('video download failed (empty)')
  const mime = String(res.headers['content-type'] || 'video/mp4').split(';')[0]
  return { buffer, mime }
}


export function status() {
  return { open: !!browser, cached: cacheMedia.size, blockedForMs: Math.max(0, blockedUntil - Date.now()), blockFails }
}




export const mediaLib = { UA: UAMedia, CNV, CNV_ORIGIN, SPOT, API: APIMedia, YT_KEY, YT_CTX, YT_UA, MAX_BYTES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, clean: cleanMedia, short, num, isLink, json, VIDEO_ID, ytIdFrom, collectVideos, ytInner, ytSearch, ytInfo, QUALITIES, ytConvert, tracksOf, spotHeaders, spotSearch, spotFromUrl, probeAudioSize, findMp3, durationOf, spotDownload, SEARCH_PLATFORMS, DOWNLOAD_PLATFORMS, PLATFORMS, LABELS: LABELSMedia, labelOf, apiAll, pickFormat, kindOf, SESSIONS, TTL, sessionId, setSession, getSession, REFERER, refererFor, fetchMedia, downloadToFile, sendMedia, UA_ephoto, cookiesOf, ephoto, CHROME, PROFILE, IDLE_MS, MIN_GAP_MS, PROXY, ARGS, CACHE_TTL, cache: cacheMedia, browser, queue, lastSearchAt, blockFails, blockedUntil, TikTokBusy, launchOnce, launch, getBrowser, closeBrowser, searchInPage, mapItems, doSearch, search, parseProxy, fetchVideo, status };
