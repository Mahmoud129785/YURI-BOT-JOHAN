// العلامة التجارية: اسم البوت والحقوق (brand)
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

const FILE = new URL('../session/brand.json', import.meta.url);

const DIR = new URL('../session/', import.meta.url);

export let cache = { stamp: -1, data: null };


export const read = () => {
  try {
    const stamp = statSync(FILE).mtimeMs;
    if (stamp === cache.stamp && cache.data) return cache.data;
    const raw = JSON.parse(readFileSync(FILE, 'utf8'));
    cache = { stamp, data: raw && typeof raw === 'object' ? raw : null };
    return cache.data;
  } catch {
    return cache.data;
  }
};


export const brand = () => {
  const stored = read() || {};
  return {
    name: String(stored.name || SETTINGS_NAME || ''),
    plainName: String(stored.plainName || stored.plain || SETTINGS_PLAIN || 'YURI BOT'),
    credits: String(stored.credits || SETTINGS_CREDITS || '')
  };
};


export const setBrand = (patch = {}) => {
  const next = { ...brand(), ...patch };
  try {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(FILE, JSON.stringify({ name: next.name, plainName: next.plainName, credits: next.credits, at: new Date().toISOString() }, null, 2));
    cache = { stamp: -1, data: next };
  } catch (error) {
    console.log('[brand] save failed', String(error?.message || error).slice(0, 80));
  }
  return next;
};


export const brandName = () => brand().name;

export const brandCredits = () => brand().credits;

export const brandPlainName = () => brand().plainName;
