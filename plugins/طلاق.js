const numberIn = (value) => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');

const groupPeople = (ctx, m) => (ctx?.groupMetadata?.participants || m?.metadata?.participants || m?.chatInfo?.metadata?.participants || []);

function pnOf(ctx, m, who) {
  const raw = String(who || '');
  if (!raw) return null;
  if (raw.endsWith('@s.whatsapp.net')) return raw;
  const lid = numberIn(raw);
  if (!lid) return null;
  const direct = lidToPn.get(lid);
  if (direct) return `${direct}@s.whatsapp.net`;
  const saved = ctx?.db?.get(`acct:${lid}`, null);
  if (saved && String(saved).includes('@s.whatsapp.net')) return String(saved);
  for (const person of groupPeople(ctx, m)) {
    const personLid = numberIn(person?.lid || (String(person?.id || '').endsWith('@lid') ? person.id : ''));
    if (personLid !== lid) continue;
    const pn = numberIn(person?.jid || person?.phoneNumber || (String(person?.id || '').endsWith('@s.whatsapp.net') ? person.id : ''));
    if (pn) return `${pn}@s.whatsapp.net`;
  }
  return null;
}

function nameOf(ctx, m, who) {
  const lid = numberIn(who);
  for (const person of groupPeople(ctx, m)) {
    const personLid = numberIn(person?.lid || (String(person?.id || '').endsWith('@lid') ? person.id : ''));
    if (personLid !== lid) continue;
    return person?.name || person?.notify || person?.pushName || null;
  }
  return null;
}

const mentionOf = (ctx, m, who) => {
  const pn = pnOf(ctx, m, who);
  if (pn) return { label: `@${numberIn(pn)}`, jid: pn };
  const name = nameOf(ctx, m, who);
  if (name) return { label: `@${name}`, jid: null };
  return { label: 'عضو', jid: null };
};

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


const handler = async (m, ctx) => {

  const people = await groupParticipants(m, ctx);
  if (people.length < 2) return ctx.reply('محتاج عضوين على الأقل في الجروب.');
  const first = people[Math.floor(Math.random() * people.length)];
  let second = people[Math.floor(Math.random() * people.length)];
  while (second === first) second = people[Math.floor(Math.random() * people.length)];
  return ctx.reply(
    `${mentionOf(ctx, m, first).label} و${mentionOf(ctx, m, second).label}: خلصت، كل واحد يروح لحاله.`,
    { mentions: [mentionOf(ctx, m, first).jid, mentionOf(ctx, m, second).jid].filter(Boolean) }
  );
};

handler.command = ['طلاق'];
handler.help = ['طلاق — عضوين عشوائيين'];
handler.tags = ['fun'];
handler.groupOnly = true;

export default handler;
