// التحميل المتوازي للملفات (par)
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
import { status } from './media.js';

const UAPar = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const PARTS = 4;

const LOOSE_HOSTS = ['dl365s.com', 'akwam.ss', 'akwam.to'];

const MB = 1048576;


const isCertError = (error) => /UNABLE_TO_VERIFY|SELF_SIGNED|CERT_|certificate|unable to verify/i.test(String(error?.code || '') + ' ' + String(error?.message || ''));


const connect = (url, { method = 'GET', headers = {}, timeout = 30000 } = {}) => new Promise((resolve, reject) => {
  let target;
  try { target = new URL(url); } catch (error) { reject(error); return; }
  const lib = target.protocol === 'http:' ? httpRequest : httpsRequest;
  const attempt = (strict) => {
    const req = lib(target, { method, headers, rejectUnauthorized: strict }, (res) => {
      clearTimeout(timer);
      resolve({ req, res });
    });
    const timer = setTimeout(() => req.destroy(new Error('timeout')), timeout);
    req.on('error', (error) => {
      clearTimeout(timer);
      if (strict && isCertError(error) && LOOSE_HOSTS.some((host) => target.hostname.endsWith(host))) {
        attempt(false);
        return;
      }
      reject(error);
    });
    req.end();
  };
  attempt(true);
});


export const probeUrl = async (url, headers = {}) => {
  try {
    const { req, res } = await connect(url, { headers: { 'user-agent': UAPar, ...(headers || {}), range: 'bytes=0-0' }, timeout: 20000 });
    const status = res.statusCode || 0;
    const range = String(res.headers['content-range'] || '');
    const total = Number(range.split('/')[1] || res.headers['content-length'] || 0);
    res.resume();
    req.destroy();
    return { ok: status === 206 || status === 200, status, total };
  } catch (error) {
    return { ok: false, status: 0, total: 0, error: String(error?.code || error?.message || error) };
  }
};


export async function downloadToFilePar(url, { maxBytes = 2048 * MB, ext = 'bin', headers = {}, label = 'file' } = {}) {
  let total = 0;
  let path = null;
  let lastLog = 0;
  let hardHit = false;
  const started = Date.now();
  const active = new Set();
  const log = (msg) => console.log(`[dl] ${label} ${msg}`);
  const tick = () => {
    if (total - lastLog >= 25 * MB) {
      lastLog = total;
      log(`progress ${Math.round(total / MB)}MB`);
    }
  };
  const stop = (error) => {
    for (const req of active) {
      try { req.destroy(error); } catch {}
    }
  };
  const hard = setTimeout(() => {
    hardHit = true;
    stop(new Error('hard timeout'));
  }, 20 * 60 * 1000);

  const pull = async (target, start, end) => {
    const range = start === null ? {} : { range: `bytes=${start}-${end}` };
    const { req, res } = await connect(url, { headers: { 'user-agent': UAPar, ...(headers || {}), ...range }, timeout: 45000 });
    active.add(req);
    const status = res.statusCode || 0;
    if (status !== 200 && status !== 206) {
      active.delete(req);
      req.destroy();
      throw new Error(`HTTP ${status}`);
    }
    let idle = setTimeout(() => stop(new Error('idle timeout')), 60000);
    try {
      await pipeline(res, async function* (source) {
        for await (const chunk of source) {
          total += chunk.length;
          tick();
          clearTimeout(idle);
          idle = setTimeout(() => stop(new Error('idle timeout')), 60000);
          yield chunk;
        }
      }, createWriteStream(target, start === null ? {} : { flags: 'r+', start }));
    } finally {
      clearTimeout(idle);
      active.delete(req);
    }
  };

  try {
    const probe = await connect(url, { headers: { 'user-agent': UAPar, ...(headers || {}), range: 'bytes=0-0' }, timeout: 30000 });
    const status = probe.res.statusCode || 0;
    const range = String(probe.res.headers['content-range'] || '');
    const size = Number(range.split('/')[1] || 0);
    const supports = status === 206 && size > 0;
    probe.res.resume();
    probe.req.destroy();
    if (size > maxBytes) throw new Error(`حجمه ${Math.ceil(size / MB)} ميجا`);
    if (!supports) {
      log('range unsupported, single connection');
      path = join(tmpdir(), `newwa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
      await pull(path, null, null);
      if (!total) throw new Error('الملف نزل فاضي');
      log(`done ${Math.round(total / MB)}MB single in ${Math.round((Date.now() - started) / 1000)}s`);
      return { path, size: total };
    }
    const room = await statfs(tmpdir());
    if (Number(room.bavail) * Number(room.bsize) < size + 268435456) throw new Error('مفيش مساحة كفاية');
    path = join(tmpdir(), `newwa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
    const handle = await openFile(path, 'w');
    await handle.truncate(size);
    await handle.close();
    const span = Math.ceil(size / PARTS);
    log(`range ok ${Math.round(size / MB)}MB, ${PARTS} parts`);
    try {
      await Promise.all(Array.from({ length: PARTS }, (_, i) => {
        const start = i * span;
        const end = Math.min(size - 1, start + span - 1);
        return start <= end ? pull(path, start, end) : null;
      }));
    } catch (parallelError) {
      log(`parallel failed: ${String(parallelError?.message || parallelError).slice(0, 80)}`);
      stop(new Error('reset'));
      total = 0;
      lastLog = 0;
      await unlink(path).catch(() => {});
      path = join(tmpdir(), `newwa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`);
      await pull(path, null, null);
      if (!total) throw new Error('الملف نزل فاضي');
      log(`done ${Math.round(total / MB)}MB single in ${Math.round((Date.now() - started) / 1000)}s`);
      return { path, size: total };
    }
    if (total < size * 0.999) throw new Error('التحميل ناقص');
    log(`done ${Math.round(total / MB)}MB in ${Math.round((Date.now() - started) / 1000)}s (${(total / MB / ((Date.now() - started) / 1000)).toFixed(2)} MB/s)`);
    return { path, size: total };
  } catch (error) {
    if (path) await unlink(path).catch(() => {});
    if (/hard timeout/.test(String(error?.message))) throw new Error('التحميل أخد أكتر من 20 دقيقة واتوقف');
    if (/idle timeout|aborted|timeout/i.test(String(error?.message))) throw new Error('السيرفر بطيء جدًا أو وقف — جرب جودة أصغر أو سيرفر تاني');
    throw error;
  } finally {
    clearTimeout(hard);
    stop(new Error('done'));
  }
}
