

import { readdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join, relative, basename } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const ROOT = '/data/workspace/newwa';
const TMP = '/tmp';

const EXCLUDE_DIRS = new Set(['node_modules', '.git', 'cache', '.cache', '.npm', 'logs', 'tmp', 'backups', 'backup']);
const EXCLUDE_DIR_RE = /^session/i;
const EXCLUDE_FILES = [/^\.env/i, /\.log$/i, /\.bak$/i, /^database.*\.json$/i, /^auth_info/i, /creds\.json$/i, /^\.npmrc$/i, /\.pem$/i, /\.key$/i, /\.zip$/i, /\.tar$/i, /\.tgz$/i];
const MAX_SINGLE = 90 * 1024 * 1024;
const PART = 40 * 1024 * 1024;

const digitsOf = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');

async function isDeveloper(m, ctx) {
  const sender = m.senderObj || {};
  const numbers = new Set();
  for (const value of [sender.number, sender.jid, sender.pn, sender.lid, m.sender, m.senderNumber]) {
    const digits = digitsOf(value);
    if (digits) numbers.add(digits);
  }
  const lid = sender.lid || (String(m.sender || '').endsWith('@lid') ? m.sender : null);
  if (lid) {
    try {
      const digits = digitsOf(await ctx.lid?.resolve?.(lid));
      if (digits) numbers.add(digits);
    } catch (error) {
      ctx.log?.debug?.('[سكربتي] lid resolve failed', error?.message || error);
    }
  }
  const owner = digitsOf(ctx.settings?.DEVELOPER_NUMBER || process.env.OWNER_NUMBER || '');
  if (owner && numbers.has(owner)) return true;
  return Boolean(m.isOwner || ctx.isOwner || sender.isOwner);
}

export async function collectFiles(dir = ROOT, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.has(entry.name) || EXCLUDE_DIR_RE.test(entry.name)) continue;
      await collectFiles(full, out);
    } else if (entry.isFile()) {
      if (EXCLUDE_FILES.some((re) => re.test(entry.name))) continue;
      out.push(full);
    }
  }
  return out;
}

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let i = 0; i < 256; i += 1) {
      let c = i;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i += 1) crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function dosTime(date = new Date()) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() / 2) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
}

export async function buildZip(files, root = ROOT) {
  const chunks = [];
  const central = [];
  let offset = 0;
  const { time, day } = dosTime();
  for (const full of files) {
    const data = await readFile(full);
    const name = relative(root, full).split('\\').join('/');
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0);
    cen.writeUInt16LE(20, 4);
    cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0x0800, 8);
    cen.writeUInt16LE(method, 10);
    cen.writeUInt16LE(time, 12);
    cen.writeUInt16LE(day, 14);
    cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20);
    cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28);
    cen.writeUInt32LE(0, 38);
    cen.writeUInt32LE(offset, 42);
    central.push(cen, nameBuf);
    offset += local.length + nameBuf.length + body.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, eocd]);
}

const handler = async (m, ctx) => {
  if (!(await isDeveloper(m, ctx))) return ctx.reply('الأمر ده للمطور بس.');
  const sock = ctx.conn || ctx.sock;
  const files = await collectFiles();
  const buf = await buildZip(files);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  const name = `newwa-${stamp}.zip`;
  console.log(`[سكربتي] files=${files.length} bytes=${buf.length} name=${name}`);
  const caption = `⌗╏ ZIP — ${files.length} ملف — ${(buf.length / (1024 * 1024)).toFixed(1)}MB`;
  if (buf.length <= MAX_SINGLE) {
    await sock.sendMessage(m.chat, { document: buf, fileName: name, mimetype: 'application/zip', caption }, { quoted: m });
    return;
  }

  const parts = [];
  for (let start = 0; start < buf.length; start += PART) {
    const path = join(TMP, `${name}.part${parts.length + 1}`);
    await writeFile(path, buf.subarray(start, start + PART));
    parts.push(path);
  }
  try {
    for (let i = 0; i < parts.length; i += 1) {
      await sock.sendMessage(m.chat, {
        document: await readFile(parts[i]),
        fileName: `${name}.part${i + 1}`,
        mimetype: 'application/octet-stream',
        caption: i === 0 ? `${caption} — ${parts.length} أجزاء، اجمعهم بالترتيب` : undefined
      }, { quoted: m });
    }
  } finally {
    for (const path of parts) await unlink(path).catch(() => {});
  }
};

handler.command = ['سكربتي', 'سكربت'];
handler.help = ['سكربتي — zip للبروجكت الحالي (للمطور)'];
handler.tags = ['owner'];

export default handler;
