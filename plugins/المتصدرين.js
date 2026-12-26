import { toolsLib } from '../lib/kit.js';

const { PN, lidToPn, pnToLid, knownLids, dbRef } = toolsLib;

import { downloadMediaMessage, generateWAMessageFromContent, getContentType, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { Builder, fetchBuffer, resizeBuffer, PREFIXES } from '../lib/kit.js';
import sharp from 'sharp';
import crypto from 'node:crypto';
import https from 'node:https';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const isStr = v => typeof v === 'string' && v.length > 0

const userOf = jid => (isStr(jid) ? jid.split('@')[0].split(':')[0] : '')

const isLid = jid => isStr(jid) && /@lid$/.test(jid)

function clean(jid) {
  if (!isStr(jid)) return jid
  const t = jid.trim()
  const at = t.indexOf('@')
  if (at < 0) return t
  const user = t.slice(0, at).split(':')[0]
  let server = t.slice(at + 1)
  if (server === 'c.us') server = 's.whatsapp.net'
  return `${user}@${server}`
}

function learn(lid, pn) {
  const l = userOf(lid), p = userOf(pn)
  if (!l || !p || l === p || !/^\d+$/.test(p) || !/^\d+$/.test(l)) return false
  knownLids.add(l)
  if (lidToPn.get(l) === p) return false
  lidToPn.set(l, p); pnToLid.set(p, l)
  if (dbRef) { try { dbRef.lids[l] = p } catch { } }
  return true
}

function toPn(jid) {
  const c = clean(jid)
  if (!isLid(c)) return c
  const pn = lidToPn.get(userOf(c))
  return pn ? pn + PN : c
}

async function resolve(conn, jid) {
  const c = clean(jid)
  if (!isLid(c)) return c
  const hit = toPn(c)
  if (!isLid(hit)) return hit
  try {
    const repo = conn?.signalRepository?.lidMapping
    if (repo?.getPNForLID) {
      const pn = await repo.getPNForLID(c)
      if (pn) { learn(c, pn); const r = toPn(c); if (!isLid(r)) return r }
    }
  } catch { }
  return c
}

async function groupParticipants(m, ctx = {}) {
  let meta = ctx.groupMetadata || m?.metadata || m?.chat?.metadata || null;
  if (!meta || !Array.isArray(meta.participants)) {
    try { meta = await ctx.conn?.groupMetadata?.(m?.chat || m?.chatId || m?.jid); } catch { meta = null; }
  }
  const list = Array.isArray(meta?.participants) ? meta.participants : [];
  const out = [];
  for (const person of list) {
    const raw = person?.id || person?.lid || person?.phoneNumber || person?.jid || '';
    if (!raw) continue;
    let jid = String(raw);
    if (jid.endsWith('@lid') && typeof ctx.lid?.resolve === 'function') {
      try {
        const pn = await ctx.lid.resolve(jid);
        if (pn) jid = String(pn).includes('@') ? String(pn) : `${String(pn).replace(/\D/g, '')}@s.whatsapp.net`;
      } catch {}
    }
    out.push(jid);
  }
  try { console.log(`[members] count=${out.length} src=${ctx.groupMetadata ? 'ctx' : (m?.metadata ? 'm' : 'sock')} lid=${out.filter((x) => String(x).endsWith('@lid')).length}`); } catch {}
  return out;
}

const walletKey = (chat, who) => `points:${chat}:${who}`;

const vaultKey = (chat, who) => `bank:${chat}:${who}`;

const walletOf = (ctx, chat, who) => Number(ctx.db.get(walletKey(chat, who), 0)) || 0;

const vaultOf = (ctx, chat, who) => Number(ctx.db.get(vaultKey(chat, who), 0)) || 0;

const num = (value) => Number(value || 0).toLocaleString('en-US');


const pnOf = async (ctx, value) => {
  const raw = String(value || '');
  if (!raw) return '';
  const sync = ctx.tools?.toPn?.(raw) || raw;
  if (!ctx.tools?.isLid?.(String(sync))) return String(sync);
  const resolved = await ctx.tools?.resolve?.(ctx.conn, raw).catch(() => null);
  return String(resolved && !ctx.tools?.isLid?.(String(resolved)) ? resolved : sync);
};

const handler = async (m, ctx) => {


  const chat = m.chat?.jid || '';
  const participants = await groupParticipants(m, ctx);
  if (!participants.length) return ctx.reply('مش قادر أشوف أعضاء الجروب.');
  const limit = Math.min(Math.max(Number(String(m.text || '').trim()) || 10, 3), 20);
  const rows = participants
    .map((who) => ({ who, points: walletOf(ctx, chat, who) + vaultOf(ctx, chat, who) }))
    .filter((row) => row.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit);
  if (!rows.length) return ctx.reply('مفيش حد عنده نقط لسه.');
  const shown = await Promise.all(rows.map((row) => pnOf(ctx, row.who)));
  const lines = ['المتصدرين:'];
  rows.forEach((row, index) => lines.push(`${index + 1}. @${String(shown[index]).split('@')[0]}: ${num(row.points)} نقطة`));
  return ctx.reply(lines.join('\n'), { mentions: rows.map((row) => row.who) });
};

handler.command = ['المتصدرين'];
handler.help = ['المتصدرين [العدد] — ترتيب النقط'];
handler.tags = ['tools'];
handler.groupOnly = true;

export default handler;
