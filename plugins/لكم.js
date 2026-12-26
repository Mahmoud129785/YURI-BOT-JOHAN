import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { sendReaction, Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
import sharp from 'sharp';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const handler = async (m, ctx) => {

  return sendReaction(ctx, m, 'punch');
};
handler.command = ['لكم'];
handler.help = ['لكم — ملصق رياكشن'];
handler.tags = ['reaction'];

export default handler;
