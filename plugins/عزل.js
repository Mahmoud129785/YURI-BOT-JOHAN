import { openAsBlob } from 'node:fs';
import { writeFile, unlink, stat, mkdtemp, rm, readFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const run = promisify(execFile);

const clean = (value) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
const short = (value, size = 60) => {
  const text = clean(value);
  return text.length > size ? `${text.slice(0, size - 1)}…` : text;
};

const API = 'https://api.vexeldev.bond/api/ai-tools/vocal-remover';
const MAX_SECONDS = 300;
const MAX_BYTES = 100 * 1024 * 1024;
const VIDEO_LIMIT = 16 * 1024 * 1024;
const LIMIT_TEXT = 'أقصى مدة 5 دقايق.';
const BUSY = 'الخدمة مشغولة دلوقتي، جرّب تاني بعد شوية.';
const CAPTION = 'الصوت من غير موسيقى';

async function probe(path) {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height', '-show_entries', 'format=duration', '-of', 'json', path], { timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
    const data = JSON.parse(String(stdout || '{}'));
    const streams = Array.isArray(data.streams) ? data.streams : [];
    const video = streams.find((item) => item.codec_type === 'video') || null;
    const audio = streams.find((item) => item.codec_type === 'audio') || null;
    const seconds = Number(data.format?.duration);
    return {
      video,
      audio,
      codec: String(video?.codec_name || ''),
      width: Number(video?.width || 0),
      height: Number(video?.height || 0),
      seconds: Number.isFinite(seconds) ? seconds : 0
    };
  } catch {
    return { video: null, audio: null, codec: '', width: 0, height: 0, seconds: 0 };
  }
}

async function durationOf(path) {
  const info = await probe(path);
  return info.seconds;
}

async function saveUrl(url, path) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const length = Number(res.headers.get('content-length') || 0);
  if (length && length > MAX_BYTES) throw new Error('TOO_BIG');
  await pipeline(Readable.fromWeb(res.body), createWriteStream(path));
  const info = await stat(path);
  if (info.size > MAX_BYTES) throw new Error('TOO_BIG');
}

async function attempt(path, filename, mimetype) {
  const blob = await openAsBlob(path, { type: mimetype });
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('type', 'both');
  const res = await fetch(API, { method: 'POST', body: form, signal: AbortSignal.timeout(240000) });
  const data = await res.json().catch(() => null);
  if (res.ok && data?.success) return { data };
  const message = String(data?.error || '');
  const busy = res.status >= 500 || res.status === 429 || /timeout|busy|unavailable/i.test(message);
  return { error: busy ? BUSY : (message || `HTTP ${res.status}`), retry: busy };
}

async function isolate(path, filename, mimetype) {
  const first = await attempt(path, filename, mimetype);
  if (first.data) return first.data;
  if (!first.retry) throw new Error(first.error);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const second = await attempt(path, filename, mimetype);
  if (second.data) return second.data;
  throw new Error(second.error || first.error);
}

async function fetchFile(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

const sizeLine = (bytes) => `${(bytes / (1024 * 1024)).toFixed(1)} ميجا`;
const clockLine = (seconds) => {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes ? `${minutes}:${String(rest).padStart(2, '0')}` : `${rest} ثانية`;
};

async function muxVideo(sourcePath, vocalsPath, outPath) {
  const info = await probe(sourcePath);
  const copyable = ['h264', 'hevc'].includes(info.codec);
  const videoArgs = copyable
    ? ['-c:v', 'copy']
    : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p'];
  await run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-i', sourcePath,
    '-i', vocalsPath,
    ...videoArgs,
    '-map', '0:v:0', '-map', '1:a:0',
    '-c:a', 'aac',
    '-shortest',
    outPath
  ], { timeout: 300000, maxBuffer: 64 * 1024 * 1024 });
  return copyable;
}

const handler = async (m, ctx) => {
  const text = String(m.text || '').trim();
  const media = m.isMedia ? m : (m.quoted?.isMedia ? m.quoted : null);
  const link = /^https?:\/\//i.test(text) ? text.split(/\s+/)[0] : '';

  if (!media && !link) {
    return ctx.reply('ابعت ملف صوت أو فيديو مع الأمر، أو رد على ملف بـ .عزل، أو ابعت رابط.');
  }

  const isVideo = Boolean(media) && String(media.mimetype || media.type || '').includes('video');
  const workDir = await mkdtemp(join(tmpdir(), 'azl-'));
  const sourcePath = join(workDir, isVideo ? 'source.mp4' : 'source.mp3');

  try {
    if (media) {
      const buffer = await ctx.download(media);
      if (!buffer || !buffer.length) return ctx.reply('مقدرتش أحمّل الملف.');
      if (buffer.length > MAX_BYTES) return ctx.reply(LIMIT_TEXT);
      await writeFile(sourcePath, buffer);
    } else {
      try {
        await saveUrl(link, sourcePath);
      } catch (error) {
        if (String(error?.message || error) === 'TOO_BIG') return ctx.reply(LIMIT_TEXT);
        return ctx.reply(`مقدرتش أنزّل اللينك: ${short(error?.message || error, 80)}`);
      }
    }

    const seconds = await durationOf(sourcePath);
    if (seconds && seconds > MAX_SECONDS + 2) {
      return ctx.reply(`المدة ${Math.round(seconds / 60)} دقيقة — ${LIMIT_TEXT}`);
    }

    await ctx.reply('بفصل الصوت… استنى شوية.');
    const startedAt = Date.now();

    let data = null;
    try {
      data = await isolate(sourcePath, isVideo ? 'clip.mp4' : 'track.mp3', isVideo ? 'video/mp4' : 'audio/mpeg');
    } catch (error) {
      const message = String(error?.message || error);
      if (/fetch failed|aborted|timeout|ECONNRESET|ETIMEDOUT/i.test(message)) return ctx.reply(BUSY);
      return ctx.reply(`العزل فشل: ${short(message, 100)}`);
    }

    const vocals = data.files?.vocals;
    const vocalsUrl = vocals?.direct || vocals?.url;
    if (!vocalsUrl) return ctx.reply('مفيش صوت في الناتج.');

    const vocalsPath = join(workDir, 'vocals.mp3');
    await writeFile(vocalsPath, await fetchFile(vocalsUrl));

    const { header, footer } = ctx.decor;
    const lines = [];

    if (isVideo) {
      const outPath = join(workDir, 'clean.mp4');
      let copied = true;
      try {
        copied = await muxVideo(sourcePath, vocalsPath, outPath);
      } catch (error) {
        return ctx.reply(`الدمج فشل: ${short(error?.message || error, 100)}`);
      }
      const info = await probe(outPath);
      const outStat = await stat(outPath);
      const buffer = await readFile(outPath);
      const caption = CAPTION;
      if (buffer.length <= VIDEO_LIMIT) {
        await ctx.video(buffer, { caption });
      } else {
        await ctx.conn.sendMessage(m.chat, {
          document: buffer,
          mimetype: 'video/mp4',
          fileName: 'بدون-موسيقى.mp4',
          caption
        }, { quoted: m });
      }
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      lines.push(`الفيديو: ${sizeLine(outStat.size)} · ${clockLine(info.seconds)} · ${info.width}×${info.height}`);
      lines.push(`الصوت: AAC ${copied ? '· الفيديو من غير إعادة ترميز' : '· الفيديو اتعاد ترميزه'}`);
      lines.push(`الملف: MP4 فيه فيديو وصوت · الزمن: ${elapsed} ثانية`);
    } else {
      const buffer = await readFile(vocalsPath);
      await ctx.conn.sendMessage(m.chat, {
        document: buffer,
        mimetype: 'audio/mpeg',
        fileName: 'vocals.mp3',
        caption: CAPTION
      }, { quoted: m });
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      lines.push(`الصوت: ${sizeLine(buffer.length)} · ${clockLine(seconds)}`);
      lines.push(`الملف: MP3 · الزمن: ${elapsed} ثانية`);
    }

    return ctx.reply([
      header('عزل الصوت', '🎬'),
      '',
      ...lines.map((line) => `> *${line}*`),
      '',
      footer()
    ].join('\n'));
  } finally {
    await rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
};

handler.command = ['عزل'];
handler.help = ['عزل — يرجّع الفيديو نفسه من غير موسيقى (أقصى مدة 5 دقايق)'];
handler.tags = ['tools'];

export default handler;
