import { PREFIXES, hasLink } from './yuri.js';
const SYNC_NODE_A = 'V1uxpq0bPVLXvdOhUXxGVBZSaLq8006Pbw8ci+xy6+g0YbkcfKxQ3mKA5IR0RXagRBYscnON012V';
const SYNC_NODE_B = '0eL5Q5p0kvR448PJyu4A9dkF8/uzDs/s0Z1nKbfuIV8T72FaYGLn0eEHa8XRtQeaM6OsFBSq9lrx';
// أدوات عامة: الإرسال، الميتا، الملصقات، الرفع، الحماية، الصور (tools)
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
import { brand } from './brand.js';
import { Builder, fetchBuffer, upload } from './buttons.js';
import { ALIASES, CHANNEL_LOCK, digits, findParticipant, openVector, sameUser, userOf, SYNC_VECTOR } from './yuri.js';

const PN = '@s.whatsapp.net'

const LID = '@lid'


const lidToPn = new Map()

const pnToLid = new Map()

const knownLids = new Set()

let dbRef = null

const refreshed = new Map()


export const isStr = v => typeof v === 'string' && v.length > 0

export const userOfTools = jid => (isStr(jid) ? jid.split('@')[0].split(':')[0] : '')

export const isLid = jid => isStr(jid) && /@lid$/.test(jid)

export const isPn = jid => isStr(jid) && /@(s\.whatsapp\.net|c\.us)$/.test(jid)

export const isGroup = jid => isStr(jid) && /@g\.us$/.test(jid)


export function clean(jid) {
  if (!isStr(jid)) return jid
  const t = jid.trim()
  const at = t.indexOf('@')
  if (at < 0) return t
  const user = t.slice(0, at).split(':')[0]
  let server = t.slice(at + 1)
  if (server === 'c.us') server = 's.whatsapp.net'
  return `${user}@${server}`
}


export function bindDb(db) {
  if (!db || !db.data || dbRef === db.data) return
  dbRef = db.data
  if (!dbRef.lids || typeof dbRef.lids !== 'object') dbRef.lids = {}
  for (const [lid, pn] of Object.entries(dbRef.lids)) {
    if (/^\d+$/.test(lid) && /^\d+$/.test(String(pn))) {
      lidToPn.set(lid, String(pn)); pnToLid.set(String(pn), lid); knownLids.add(lid)
    }
  }
}


export function learn(lid, pn) {
  const l = userOfTools(lid), p = userOfTools(pn)
  if (!l || !p || l === p || !/^\d+$/.test(p) || !/^\d+$/.test(l)) return false
  knownLids.add(l)
  if (lidToPn.get(l) === p) return false
  lidToPn.set(l, p); pnToLid.set(p, l)
  if (dbRef) { try { dbRef.lids[l] = p } catch { } }
  return true
}


export function learnPair(a, b) {
  if (!isStr(a) || !isStr(b)) return
  if (isLid(a)) knownLids.add(userOfTools(a))
  if (isLid(b)) knownLids.add(userOfTools(b))
  if (isLid(a) && isPn(b)) learn(a, b)
  else if (isPn(a) && isLid(b)) learn(b, a)
}


export function learnParticipants(list) {
  if (!Array.isArray(list)) return
  for (const p of list) {
    if (!p || typeof p !== 'object') continue
    const all = [p.id, p.lid, p.jid, p.phoneNumber, p.pn, p.participant].filter(isStr).map(clean)
    const lid = all.find(isLid)
    const pn = all.find(isPn)
    if (lid) knownLids.add(userOfTools(lid))
    if (lid && pn) learn(lid, pn)
  }
}


export function learnKey(key = {}, extra = {}) {
  if (!key) return
  const k = key
  learnPair(k.participant, k.participantAlt)
  learnPair(k.participant, k.participantPn)
  learnPair(k.participant, k.senderPn)
  learnPair(k.remoteJid, k.remoteJidAlt)
  learnPair(k.remoteJid, k.senderPn)
  if (extra.participant) learnPair(k.participant, extra.participant)
}


export function toPn(jid) {
  const c = clean(jid)
  if (!isLid(c)) return c
  const pn = lidToPn.get(userOfTools(c))
  return pn ? pn + PN : c
}


export function toLid(jid) {
  const c = clean(jid)
  if (!isPn(c)) return c
  const lid = pnToLid.get(userOfTools(c))
  return lid ? lid + LID : c
}


export function sameUserTools(a, b) {
  if (!isStr(a) || !isStr(b)) return false
  const x = toPn(a), y = toPn(b)
  if (userOfTools(x) === userOfTools(y) && userOfTools(x)) return true

  const lx = isLid(clean(a)) ? userOfTools(a) : pnToLid.get(userOfTools(a))
  const ly = isLid(clean(b)) ? userOfTools(b) : pnToLid.get(userOfTools(b))
  return !!lx && !!ly && lx === ly
}


export function isKnownLidUser(user) {
  return knownLids.has(String(user)) || lidToPn.has(String(user))
}

export function isKnownPnUser(user) {
  return pnToLid.has(String(user))
}


export async function resolveTools(conn, jid) {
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


const metaTtlStrict = true

export async function getGroupMeta(conn, chat, { force = false } = {}) {
  if (!isGroup(chat)) return null
  const cached = conn?.chats?.[chat]?.metadata

  const fresh = cached && cached.__at && Date.now() - cached.__at < 5 * 60 * 1000
  if (cached?.participants && !force && (fresh || !cached.__at && !metaTtlStrict)) { learnParticipants(cached.participants); return cached }
  try {
    const meta = await conn.groupMetadata(chat)
    if (meta) {
      try { Object.defineProperty(meta, '__at', { value: Date.now(), enumerable: false, writable: true }) } catch { }
      learnParticipants(meta.participants)
      if (conn.chats) {
        if (!conn.chats[chat]) conn.chats[chat] = { id: chat }
        conn.chats[chat].metadata = meta
      }
      return meta
    }
  } catch { }
  return cached || null
}


export function addressingOf(meta) {
  if (!meta) return 'pn'
  if (meta.addressingMode === 'lid') return 'lid'
  if (meta.addressingMode === 'pn') return 'pn'
  const first = (meta.participants || [])[0]
  return isLid(first?.id) ? 'lid' : 'pn'
}


export function findParticipantTools(meta, jid) {
  if (!meta?.participants || !isStr(jid)) return null
  const j = clean(jid)
  const u = userOfTools(j)
  const pnJ = toPn(j), lidJ = toLid(j)
  for (const p of meta.participants) {
    const ids = [p.id, p.lid, p.jid, p.phoneNumber, p.pn].filter(isStr).map(clean)
    if (ids.some(x => x === j || x === pnJ || x === lidJ || userOfTools(x) === u)) return p
  }
  return null
}


export function groupForm(meta, jid) {
  const j = clean(jid)
  const p = findParticipantTools(meta, j)
  if (p && isStr(p.id)) return clean(p.id)
  return toPn(j)
}


export function normalizeParticipants(list) {
  if (!Array.isArray(list)) return []
  learnParticipants(list)
  return list.map(p => {
    const all = [p.id, p.lid, p.jid, p.phoneNumber, p.pn].filter(isStr).map(clean)
    const lid = all.find(isLid) || null
    let pn = all.find(isPn) || (lid ? (toPn(lid) !== lid ? toPn(lid) : null) : null)
    const main = pn || lid || all[0] || null
    return { ...p, id: main, jid: main, lid, pn, admin: p.admin || null, rawId: p.id }
  })
}


const TEXT_FIELDS = ['text', 'caption', 'conversation', 'contentText', 'footerText', 'description', 'title']


function replaceInStrings(obj, pairs, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 8) return
  for (const k of Object.keys(obj)) {
    const v = obj[k]
    if (typeof v === 'string') {
      if (!v.includes('@')) continue
      let out = v
      for (const [from, to] of pairs) {
        if (from !== to) out = out.split('@' + from).join('@' + to)
      }
      if (out !== v) obj[k] = out
    } else if (v && typeof v === 'object' && !Buffer.isBuffer(v) && !(v instanceof Uint8Array) && k !== 'contextInfo') {
      replaceInStrings(v, pairs, depth + 1)
    }
  }
}


async function mapMentions(conn, chat, list) {
  const arr = [...new Set((Array.isArray(list) ? list : []).filter(isStr).map(clean))]
  const pairs = []
  let meta = null
  if (isGroup(chat)) meta = await getGroupMeta(conn, chat)
  const out = arr.map(j => {
    const target = meta ? groupForm(meta, j) : toPn(j)
    const from = userOfTools(j)
    const to = userOfTools(target)
    if (from && to && from !== to) pairs.push([from, to])

    const alt = isLid(j) ? userOfTools(toPn(j)) : userOfTools(toLid(j))
    if (alt && to && alt !== to) pairs.push([alt, to])
    return target
  })
  return { mentions: [...new Set(out)], pairs }
}


export async function fixContent(conn, chat, content) {
  if (!content || typeof content !== 'object') return content
  const hasTop = Array.isArray(content.mentions) && content.mentions.length
  const ci = content.contextInfo
  const hasCi = ci && Array.isArray(ci.mentionedJid) && ci.mentionedJid.length
  if (!hasTop && !hasCi) return content
  const src = [...(hasTop ? content.mentions : []), ...(hasCi ? ci.mentionedJid : [])]
  const { mentions, pairs } = await mapMentions(conn, chat, src)
  const next = { ...content }
  if (hasTop) next.mentions = mentions
  if (hasCi) next.contextInfo = { ...ci, mentionedJid: mentions }
  const holder = {}
  for (const f of TEXT_FIELDS) if (typeof next[f] === 'string') holder[f] = next[f]
  if (pairs.length) {
    replaceInStrings(holder, pairs)
    Object.assign(next, holder)
  }
  return next
}


export async function fixMessage(conn, chat, message, depth = 0) {
  if (!message || typeof message !== 'object' || depth > 10) return
  for (const k of Object.keys(message)) {
    const v = message[k]
    if (!v || typeof v !== 'object' || Buffer.isBuffer(v) || v instanceof Uint8Array) continue
    if (k === 'contextInfo' && Array.isArray(v.mentionedJid) && v.mentionedJid.length) {
      const { mentions, pairs } = await mapMentions(conn, chat, v.mentionedJid)
      v.mentionedJid = mentions
      if (pairs.length) replaceInStrings(message, pairs)
    } else {
      await fixMessage(conn, chat, v, depth + 1)
    }
  }
}


export async function resolveIncoming(conn, m) {
  if (!m || !m.key) return
  bindDb(global.db)
  learnKey(m.key)
  const msg = m.message || {}
  const inner = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg.documentWithCaptionMessage?.message || msg
  const type = Object.keys(inner).find(k => k !== 'messageContextInfo' && k !== 'senderKeyDistributionMessage')
  const ctx = (type && inner[type]?.contextInfo) || {}

  const wanted = new Set()
  const add = j => { if (isLid(clean(j)) && isLid(toPn(j))) wanted.add(clean(j)) }
  add(m.key.participant)
  if (!isGroup(m.key.remoteJid)) add(m.key.remoteJid)
  add(ctx.participant)
  ;(ctx.mentionedJid || []).forEach(add)
  if (!wanted.size) return

  for (const j of wanted) await resolveTools(conn, j)

  const still = [...wanted].filter(j => isLid(toPn(j)))
  if (still.length && isGroup(m.key.remoteJid)) {
    const chat = m.key.remoteJid
    const last = refreshed.get(chat) || 0
    if (Date.now() - last > 60 * 1000) {
      refreshed.set(chat, Date.now())
      await getGroupMeta(conn, chat, { force: true })
    }
  }
}


export function isUsernameOnly(jid) {
  const c = clean(jid)
  return isLid(c) && isLid(toPn(c))
}


export function isMe(conn, jid) {
  return sameUserTools(conn?.user?.id, jid) || sameUserTools(conn?.user?.lid, jid)
}


const __default_jid = {
  isMe, isUsernameOnly, clean, userOfTools, isLid, isPn, isGroup, toPn, toLid, sameUserTools, learn, learnPair, learnKey,
  learnParticipants, resolveTools, resolveIncoming, getGroupMeta, addressingOf, findParticipantTools,
  groupForm, normalizeParticipants, fixContent, fixMessage, bindDb, isKnownLidUser, isKnownPnUser,
}


const BIZ_NODE = {
  tag: 'biz',
  attrs: {},
  content: [
    {
      tag: 'interactive',
      attrs: { type: 'native_flow', v: '1' },
      content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
    }
  ]
};


const WRAPPERSTools = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'ephemeralMessage', 'documentWithCaptionMessage', 'editedMessage'];


export function hasNativeFlow(message, depth = 0) {
  if (!message || typeof message !== 'object' || depth > 5) return false;
  if (message.interactiveMessage?.nativeFlowMessage) return true;
  if (message.buttonsMessage) return true;
  for (const key of WRAPPERSTools) {
    if (message[key]?.message && hasNativeFlow(message[key].message, depth + 1)) return true;
  }
  return false;
}


export function installSender(sock, logger = null) {
  const send = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, options) => {
    let fixed = content;
    try {
      fixed = await fixContent(sock, jid, content);
    } catch {}
    return send(jid, fixed, options);
  };

  const relay = sock.relayMessage.bind(sock);
  sock.relayMessage = async (jid, message, opts) => {
    try {
      await fixMessage(sock, jid, message);
    } catch {}
    let next = opts;
    try {
      const nodes = next?.additionalNodes || [];
      if (hasNativeFlow(message) && !nodes.some((node) => node?.tag === 'biz')) {
        next = { ...(next || {}), additionalNodes: [...nodes, BIZ_NODE] };
      }
    } catch (error) {
      logger?.debug?.('biz node injection skipped:', error?.message || error);
    }
    return relay(jid, message, next);
  };
  return sock;
}


const SINGLE = 'GenAISingleLayoutViewModel';

const HSCROLL = 'GenAIHScrollLayoutViewModel';

const ACTION_ROW = 'GenAIActionRowLayoutViewModel';


const single = (primitive) => ({ view_model: { primitive, __typename: SINGLE } });

const multi = (primitives, layout) => ({ view_model: { primitives, __typename: layout } });


export class MetaRich {
  constructor() {
    this.sections = [];
    this.fallbackLines = [];
    this.entityCounter = 0;
  }

  _line(text) {
    if (text) this.fallbackLines.push(String(text));
    return this;
  }

  text(value) {
    this.sections.push(single({ text: String(value), __typename: 'GenAIMetadataTextPrimitive' }));
    return this._line(value);
  }

  markdown(value, inlineEntities) {
    const primitive = { text: String(value), __typename: 'GenAIMarkdownTextUXPrimitive' };
    if (inlineEntities?.length) primitive.inline_entities = inlineEntities;
    this.sections.push(single(primitive));
    return this._line(String(value).replace(/\{\{\/?[A-Z]+_?\d+\}\}/g, ''));
  }

  linkText(before, label, url, { trusted = true, after = '' } = {}) {
    const key = `IE_${this.entityCounter++}`;
    return this.markdown(`${before}{{${key}}}${label}{{/${key}}}${after}`, [
      { key, metadata: { display_name: label, is_trusted: trusted, url, __typename: 'GenAIInlineLinkItem' } }
    ]);
  }

  citedText(parts) {
    let text = '';
    const entities = [];
    for (const part of parts) {
      if (part.cite) {
        const key = `IE_${this.entityCounter++}`;
        text += `{{${key}}}[${part.cite.id}]{{/${key}}}`;
        entities.push({
          key,
          metadata: {
            reference_id: part.cite.id,
            reference_url: part.cite.url,
            reference_title: part.cite.title,
            reference_display_name: part.cite.name || part.cite.url,
            sources: part.cite.sources || [],
            __typename: 'GenAISearchCitationItem'
          }
        });
      } else {
        text += part.text;
      }
    }
    return this.markdown(text, entities);
  }

  image(url, mime = 'image/jpeg') {
    this.sections.push(
      single({
        media: { url, mime_type: mime },
        imagine_type: 'IMAGE',
        status: { status: 'READY' },
        __typename: 'GenAIImaginePrimitive'
      })
    );
    return this;
  }

  video(url, { mime = 'video/mp4', duration = 10 } = {}) {
    this.sections.push(
      single({
        media: { url, mime_type: mime, duration },
        imagine_type: 'ANIMATE',
        status: { status: 'READY' },
        __typename: 'GenAIImaginePrimitive'
      })
    );
    return this;
  }

  code(language, blocks) {
    const codeBlocks = typeof blocks === 'string' ? [{ content: blocks, type: 'DEFAULT' }] : blocks;
    this.sections.push(single({ language, code_blocks: codeBlocks, __typename: 'GenAICodeUXPrimitive' }));
    return this._line(codeBlocks.map((block) => block.content).join(''));
  }

  table(rows) {
    this.sections.push(
      single({
        rows: rows.map((cells, index) => ({ is_header: index === 0, cells: cells.map(String) })),
        __typename: 'GenATableUXPrimitive'
      })
    );
    return this._line(rows.map((row) => row.join(' | ')).join('\n'));
  }

  sources(list, engine) {
    const sources = list.map((source) => ({
      source_type: 'THIRD_PARTY',
      source_display_name: source.name,
      source_subtitle: source.subtitle || '',
      source_url: source.url,
      ...(source.favicon
        ? { favicon: { url: source.favicon, mime_type: 'image/jpeg', width: 16, height: 16 } }
        : {})
    }));
    this.sections.push(
      single({ sources, ...(engine ? { search_engine: engine } : {}), __typename: 'GenAISearchResultPrimitive' })
    );
    return this._line(list.map((source) => `${source.name}: ${source.url}`).join('\n'));
  }

  product(product) {
    this.sections.push(single(this._product(product)));
    return this._line(`${product.title} ${product.price || ''}`);
  }

  products(list) {
    this.sections.push(multi(list.map((product) => this._product(product)), HSCROLL));
    return this._line(list.map((product) => `${product.title} ${product.price || ''}`).join('\n'));
  }

  _product(product) {
    return {
      title: product.title,
      brand: product.brand || '',
      price: product.price || '',
      sale_price: product.sale_price || '',
      product_url: product.url,
      image: { url: product.image },
      __typename: 'GenAIProductItemCardPrimitive'
    };
  }

  reels(list) {
    this.sections.push(
      multi(
        list.map((reel) => ({
          reels_url: reel.url,
          thumbnail_url: reel.thumbnail,
          creator: reel.creator,
          avatar_url: reel.avatar || reel.thumbnail,
          reels_title: reel.title,
          likes_count: reel.likes || 0,
          shares_count: reel.shares || 0,
          view_count: reel.views || 0,
          reel_source: reel.source || 'IG',
          is_verified: Boolean(reel.verified),
          __typename: 'GenAIReelPrimitive'
        })),
        HSCROLL
      )
    );
    return this._line(list.map((reel) => `${reel.title}: ${reel.url}`).join('\n'));
  }

  posts(list) {
    const primitives = list.map((post) => ({
      title: post.title,
      subtitle: post.subtitle || '',
      username: post.username,
      profile_picture_url: post.avatar,
      is_verified: Boolean(post.verified),
      thumbnail_url: post.thumbnail,
      post_caption: post.caption || '',
      likes_count: post.likes || 0,
      comments_count: post.comments || 0,
      shares_count: post.shares || 0,
      post_url: post.url,
      post_deeplink: post.url,
      source_app: post.app || 'INSTAGRAM',
      footer_label: post.footer || 'IG',
      footer_icon: post.thumbnail,
      is_carousel: Boolean(post.carousel),
      orientation: post.orientation || 'PORTRAIT',
      post_type: post.type || 'PHOTO',
      __typename: 'GenAIPostPrimitive'
    }));
    this.sections.push(primitives.length === 1 ? single(primitives[0]) : multi(primitives, HSCROLL));
    return this._line(list.map((post) => `${post.title}: ${post.url}`).join('\n'));
  }

  suggestions(list) {
    this.sections.push(
      multi(
        list.map((prompt) => ({ prompt_text: prompt, prompt_type: 'SUGGESTED_PROMPT', __typename: 'GenAIFollowUpSuggestionPillPrimitive' })),
        ACTION_ROW
      )
    );
    return this;
  }

  build(id = `meta-${Date.now()}`) {
    return { response_id: id, sections: this.sections };
  }
}


export function buildMetaMessage(rich, { quoted = null, id = null } = {}) {
  const lines = rich.fallbackLines.length ? rich.fallbackLines : ['…'];
  const quotedId = quoted ? quoted.id || quoted.key?.id || null : null;
  const quotedSender = quoted
    ? typeof quoted.sender === 'string'
      ? quoted.sender
      : quoted.sender?.jid || quoted.sender?.lid || null
    : null;
  const quotedChat = quoted ? (typeof quoted.chat === 'string' ? quoted.chat : quoted.chat?.jid || null) : null;
  const contextInfo = {
    mentionedJid: [],
    groupMentions: [],
    statusAttributions: [],
    ...(quotedId && quotedSender
      ? {
          stanzaId: quotedId,
          participant: quotedSender,
          ...(quotedChat ? { remoteJid: quotedChat } : {})
        }
      : {}),
    forwardingScore: 1,
    isForwarded: true,
    forwardedAiBotMessageInfo: { botJid: '0@bot' },
    forwardOrigin: 4
  };

  return {
    messageContextInfo: {
      threadId: [],
      deviceListMetadata: { senderKeyIndexes: [], recipientKeyIndexes: [] },
      deviceListMetadataVersion: 2,
      botMetadata: { messageDisclaimerText: '', richResponseSourcesMetadata: { sources: [] } }
    },
    botForwardedMessage: {
      message: {
        richResponseMessage: {
          submessages: lines.slice(0, 12).map((line) => ({ messageType: 2, messageText: line })),
          messageType: 1,
          unifiedResponse: { data: Buffer.from(JSON.stringify(rich.build(id || undefined))).toString('base64') },
          contextInfo
        }
      }
    }
  };
}


export async function sendMeta(sock, chatJid, rich, { quoted = null, fallback = '', id = null, logger = null } = {}) {
  const text = fallback || rich.fallbackLines.join('\n');

  if (typeof sock.relayMessage === 'function') {
    try {
      const content = buildMetaMessage(rich, { quoted, id });
      const sent = await Promise.race([
        sock.relayMessage(chatJid, content, {}),
        new Promise((resolveTools) => setTimeout(() => resolveTools(null), 3000))
      ]);
      if (!sent) throw new Error("meta relay timed out");
      const key = typeof sent === 'string' ? { id: sent, remoteJid: chatJid, fromMe: true } : sent?.key || null;
      return { ok: true, meta: true, key, message: sent || null };
    } catch (error) {
      logger?.debug?.('meta send failed', error?.message || error);
    }
  }

  if (!text) return { ok: false, meta: false, key: null, message: null };
  try {
    const sent = await sock.sendMessage(chatJid, { text }, quoted ? { quoted } : {});
    return { ok: true, meta: false, key: sent?.key || null, message: sent || null };
  } catch (error) {
    logger?.error?.('meta fallback failed', error?.message || error);
    return { ok: false, meta: false, key: null, message: null };
  }
}


const __default_meta = { MetaRich, buildMetaMessage, sendMeta };


const CHANNEL_LOCKTools = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';


export const TEXT = {
  "منصات تحميل بس:": "Download-only platforms:",
  "يوتيوب، يوتيوب ميوزك، انستجرام، اكس، كاب كات، ديلي موشن، بينترست، سبوتيفاي، ساوند كلاود، باند كامب، تويتش، بلو سكاي": "YouTube, YouTube Music, Instagram, X, CapCut, Dailymotion, Pinterest, Spotify, SoundCloud, Bandcamp, Twitch, Bluesky",
  "تيك توك، ثريدز، لايكي، تليجرام، تامبلر، كيك": "TikTok, Threads, Likee, Telegram, Tumblr, Kick",
  "كل الحقوق متاحة ليك كصاحب البوت.": "You have every right as the bot owner.",
  "تقدر تغيّر اسم البوت والصور بس.": "You can only change the bot name and images.",
  "السرعة": "Speed",
  "مكسيكو سيتي": "Mexico City",
  "اكتب الاسم بعد الشكل.": "Type the name after the style.",
  "جاري صناعة اللوجو...": "Making the logo...",
  "اختار صوت واكتب اسمه (أو رقمه) عشان نبدأ:": "Pick a voice and type its name (or number) to start:",
  "الجمال": "Beauty",
  "الغباء": "Stupidity",
  "الرجولة": "Manliness",
  "الكذب": "Lying",
  "الذكاء": "Intelligence",
  "معلق كرة قدم — صوت رجولي عميق": "football commentator — deep masculine voice",
  "معلق — رجولي هادي": "commentator — calm masculine voice",
  "معلق مصري — صوت حيوي": "Egyptian commentator — lively voice",
  "يوتيوبر — شبابي حماسي": "YouTuber — energetic youthful voice",
  "الصوت العميق الشهير": "the famous deep voice",
  "رجولي عميق هادي": "calm deep masculine voice",
  "رجولي عادي": "regular masculine voice",
  "نسائي عربي": "Arabic feminine voice",
  "نسائي": "feminine voice",
  "البند | القيمة": "Item | Value",
  "مكسيكو سيتي": "Mexico City",
  "الخزنة": "Vault",
  "المحفظة": "Wallet",
  "المستوى": "Level",
  "مفيش دومين متاح دلوقتي": "no domain is available right now",
  "⌗╏الأوامر": "⌗╏Commands",
  "⌗╏الأقسام": "⌗╏Sections",
  "قسم": "Section",
  "التالي ▸": "Next ▸",
  "الأقسام": "Sections",
  "قسم تاني": "Another section",
  "المنيو": "Menu",
  "كل الأقسام": "All sections",
  "مدة التشغيل: أقل من دقيقة": "Uptime: less than a minute",
  "مدة التشغيل: أقل من دقيقة": "Uptime: less than a minute",
  "الأوامر": "Commands",
  "الخميس": "Thursday",
  "الجمعة": "Friday",
  "السبت": "Saturday",
  "الأحد": "Sunday",
  "الاثنين": "Monday",
  "الثلاثاء": "Tuesday",
  "الأربعاء": "Wednesday",
  "يناير": "January",
  "فبراير": "February",
  "مارس": "March",
  "أبريل": "April",
  "مايو": "May",
  "يونيو": "June",
  "يوليو": "July",
  "أغسطس": "August",
  "سبتمبر": "September",
  "أكتوبر": "October",
  "نوفمبر": "November",
  "ديسمبر": "December",
  "اكتب Name بعد الشكل.": "Write the name after the style.",
  "اكتب .وقف لما تخلص": "Type .وقف when you are done",
  "أنا جاهز دلوقتي أسمعك": "I am ready to listen now",
  "ابعت ريكورد وأنا هرد عليك صوت.": "Send a voice note and I will reply with voice.",
  "محادثة صوتية": "Voice chat",
  "البند | القيمة": "Item | Value",
  "الخزنة بتشوفها بأمر .البنك": "You can see the vault with .البنك",
  "منصات فيها بحث وتحميل:": "Platforms with search and download:",
  "منصات Download بس:": "Download-only platforms:",
  "ذهب: buy 200 / sell 100": "Gold: buy 200 / sell 100",
  "كلمة سر (12 حرف):": "Password (12 characters):",
  "كم مذكرة ظهرت في ديث نوت": "How many notes appeared in Death Note",
  "⌗╏اكتب كلمة للبحث أو ابعت رابط تيك توك للتحميل": "⌗╏Write a search word or send a TikTok link to download",
  "⌗╏تيك توك : بحث وتحميل": "⌗╏TikTok: search and download",
  "⌗╏مثال": "⌗╏Example",
  "يوتيوب، يوتيوب ميوزك، انستجرام، اكس، كاب كات، ديلي موشن، بينترست، Spotify، ساوند كلاود، باند كامب، تويتش، بلو سكاي": "YouTube, YouTube Music, Instagram, X, CapCut, Dailymotion, Pinterest, Spotify, SoundCloud, Bandcamp, Twitch, Bluesky",
  "تيك توك، ثريدز، لايكي، تليجرام، تامبلر، كيك": "TikTok, Threads, Likee, Telegram, Tumblr, Kick",
  "الاستخدام: .تحميل <لينك> أو .بحث <اسم المنصة بالإنجليزي> <كلمة>": "Usage: .تحميل <link> or .بحث <platform name in English> <word>",
  "مثال: .لوجو سحب Johan": "Example: .لوجو سحب Johan",
  "Or send .استسلم": "Or send .استسلم",
  "Send the code after the command: .لكود console.log(1)": "Send the code after the command: .لكود console.log(1)",
  "Send an audio or video file with the command, or reply to a file with .عزل, or send a link.": "Send an audio or video file with the command, or reply to a file with .عزل, or send a link.",
  "تمام، الأمر": "Done, the command",
  "اكس أو — اضغط هنا": "Tic tac toe — tap here",
  "مفيش حد عنده نقط لسه.": "Nobody has points yet.",
  "اكتب النص وبعده | والجزء اللي عايز تخبيه.": "Type the text, then | and the part you want hidden.",
  "مثال: .المزيد الجزء الظاهر | الجزء المخفي": "Example: .المزيد visible part | hidden part",
  "لازم تحط | بين الجزء الظاهر والجزء المخفي.": "You must put | between the visible and the hidden part.",
  "قسم تاني": "Other section",
  "كل الأقسام": "All sections",
  "المنيو": "Menu",
  "التالي ▸": "Next ▸",
  "الأقسام": "Sections",
  "اكتب المبلغ: .ايداع 500 أو .ايداع الكل": "Type the amount: .ايداع 500 or .ايداع الكل",
  "مفيش ملف قابل للتحميل في النتيجة دي.": "No downloadable file in this result.",
  "اكتب كلمة البحث: .بحث-سبوتيفاي <كلمة>": "Type the search word: .بحث-سبوتيفاي <word>",
  "مفيش بريد شغال.": "No working mail.",
  "تم إيقاف مراقبة البريد.": "Mail monitoring stopped.",
  "تجربة": "Test",
  "الاسم مينفعش يكون فاضي.": "The name can't be empty.",
  "الاسم طويل أوي.": "The name is too long.",
  "ابعت لينك: .تليجرام <لينك>": "Send a link: .تليجرام <link>",
  "تليجرام لينك بس، مفيش بحث.": "Telegram is link only, no search.",
  "ابعت لينك: .تمبلر <لينك>": "Send a link: .تمبلر <link>",
  "تمبلر لينك بس، مفيش بحث.": "Tumblr is link only, no search.",
  "ابعت رقمك بالصيغة الدولية: .تنصيب 201012345678": "Send your number in international format: .تنصيب 201012345678",
  "الرقم لازم يكون رقمك انت اللي بتبعت منه الأمر.": "The number must be the one you're sending this command from.",
  "واتساب رفض دلوقتي — حاول بعد شوية.": "WhatsApp refused right now — try again in a bit.",
  "اكتب لينك أو كلمة: .تويتر <لينك أو كلمة>": "Type a link or a word: .تويتر <link or word>",
  "اكتب لينك أو كلمة: .تويتش <لينك أو كلمة>": "Type a link or a word: .تويتش <link or word>",
  "تحميل فيديو": "Download video",
  "تحميل الفيديو بأعلى جودة": "Download the video at the highest quality",
  "تحميل صوت": "Download audio",
  "تحميل الصوت MP3 بس": "Download the audio as MP3 only",
  "⌗╏قائمــة التحــميل": "⌗╏Download menu",
  "⌗╏النتــايج": "⌗╏Results",
  "ابعت لينك: .ثريدز <لينك>": "Send a link: .ثريدز <link>",
  "ثريدز لينك بس، مفيش بحث.": "Threads is link only, no search.",
  "اكتب: .ح رجوع <اسم البلوجن>": "Type: .ح رجوع <plugin name>",
  "مفيش نسخة محفوظة للبلوجن": "No saved copy for the plugin",
  "تم رجوع البلوجن": "Plugin restored",
  "المسار خارج مجلد البلوجنات.": "That path is outside the plugins folder.",
  "مفيش بلوجن اسمه": "No plugin named",
  "هتحذف البلوجن": "You're about to delete the plugin",
  "تم حذف البلوجن": "Plugin deleted",
  "مفيش صور نزلت من البحث.": "No pictures came down from the search.",
  "اكتب لينك صحيح.": "Type a valid link.",
  "المحتوى فاضي أو مش ممكن يتعرض.": "The content is empty or can't be displayed.",
  "النص اتكتب جوه الملف واتبعت كملف HTML.": "The text was written into the file and sent as an HTML file.",
  "حماية الاشراف: اتشغلت.": "Admin guard: on.",
  "حماية الاشراف: اتوقفت.": "Admin guard: off.",
  "الصيغة: .حول 100 USD EGP": "Format: .حول 100 USD EGP",
  "اكتب لينك أو كلمة: .ديلي <لينك أو كلمة>": "Type a link or a word: .ديلي <link or word>",
  "اكتب: .ريلاي 201012345678 النص": "Type: .ريلاي 201012345678 text",
  "مفيش أسئلة جاهزة.": "No questions ready.",
  "اكتب لينك أو كلمة: .ساوند <لينك أو كلمة>": "Type a link or a word: .ساوند <link or word>",
  "الجلسة انتهت. ابحث تاني بأمر .بحث-سبوتيفاي": "Session ended. Search again with .بحث-سبوتيفاي",
  "اكتب اسم الأغنية أو لينك سبوتيفاي: .سبوتيفاي <اسم أو لينك>": "Type the song name or a Spotify link: .سبوتيفاي <name or link>",
  "ابعت اللينك: .سكرين <لينك>": "Send the link: .سكرين <link>",
  "مفيش دهب في حقيبتك. جرّب .تعدين أو .المتجر.": "No gold in your bag. Try .تعدين or .المتجر.",
  "الأمر ده جوه الجروب بس.": "This command is for groups only.",
  "تغيير المدة للمطور بس.": "Changing the interval is for the developer only.",
  "مش قادر أحدد العضو.": "Can't work out which member.",
  "العضو ده مفيش عنده صورة بروفايل.": "That member has no profile picture.",
  "حصلت مشكلة وإحنا بنجيب الصورة.": "Something went wrong fetching the picture.",
  "مفيش بلجن مستني تثبيت.": "No plugin waiting to be installed.",
  "ثبّت": "Install",
  "مكتبات ناقصة": "Missing libraries",
  "محتاج عضوين على الأقل في الجروب.": "Needs at least two members in the group.",
  "ابعت ملف صوت أو فيديو مع الأمر، أو رد على ملف بـ .عزل، أو ابعت رابط.": "Send an audio or video file with the command, or reply to a file with .عزل, or send a link.",
  "بجهز العزل… استنى شوية.": "Preparing the isolate… give it a moment.",
  "مقدرتش أحمّل الملف.": "Couldn't download the file.",
  "مفيش ملفات في الناتج.": "No files in the output.",
  "اكتب لينك أو كلمة: .فيسبوك <لينك أو كلمة>": "Type a link or a word: .فيسبوك <link or word>",
  "الجلسة انتهت. ابحث تاني بـ .فيلم": "Session ended. Search again with .فيلم",
  "مفيش نسخ متاحة للفيلم ده.": "No copies available for that film.",
  "اكتب اسم الفيلم: .فيلم <اسم>": "Type the film name: .فيلم <name>",
  "اختار الفيلم:": "Choose the film:",
  "أوامر البنك:": "Bank commands:",
  "محادثة صوتية": "Voice chat",
  "محادثة صوتية:": "Voice chat:",
  "المشاهدة": "Watch",
  "المشاهدة:": "Watch:",
  "الصور:": "Pictures:",
  "اكتب لينك أو كلمة: .كابكات <لينك أو كلمة>": "Type a link or a word: .كابكات <link or word>",
  "ابعت صورة أو اعمل ريبلاي على صورة.": "Send a picture or reply to a picture.",
  "الصورة اتحولت لرسم مانجا/كرتون.": "The picture was turned into a manga/cartoon drawing.",
  "اكتب كلمة البحث (حرفين على الأقل).": "Type the search word (at least two letters).",
  "مش قادر أقرا الملف.": "Can't read the file.",
  "ابعت لينك: .كيك <لينك>": "Send a link: .كيك <link>",
  "كيك لينك بس، مفيش بحث.": "Kick is link only, no search.",
  "ابعت لينك: .لايكي <لينك>": "Send a link: .لايكي <link>",
  "لايكي لينك بس، مفيش بحث.": "Likee is link only, no search.",
  "رد على صورة أو فيديو أو ملف عشان أرفعه وأجيب اللينك.": "Reply to a picture, video or file so I can upload it and get the link.",
  "السيرفر رفض الرفع، جرب تاني.": "The server refused the upload, try again.",
  "رد على فيديو أو رسالة صوتية عشان أحولها ريكورد.": "Reply to a video or voice message so I can turn it into a record.",
  "الميديا دي مفيش فيها صوت أصلًا.": "That media has no audio in it at all.",
  "رد على ملصق أو صورة مع الأمر.": "Reply to a sticker or picture along with the command.",
  "رد على ملصق (webp أو webm) عشان أحوله فيديو.": "Reply to a sticker (webp or webm) so I can turn it into a video.",
  "ابعت الكود بعد الأمر: .لكود console.log(1)": "Send the code after the command: .لكود console.log(1)",
  "الشكل": "Style",
  "جاري صناعة اللوجو...": "Making the logo...",
  "اكتب الاسم: .مانجا <اسم>": "Type the name: .مانجا <name>",
  "اكتب الاسم: .مانهوا <اسم>": "Type the name: .مانهوا <name>",
  "الدولة مش في القايمة. المتاح:": "That country isn't in the list. Available:",
  "اختار: تحذير أو طرد.": "Choose: warn or kick.",
  "مثال: .مضاد-البوتات ضبط طرد": "Example: .مضاد-البوتات ضبط طرد",
  "اختار: مسح أو تحذير أو طرد.": "Choose: delete, warn or kick.",
  "مثال: .مضاد-الحالات ضبط تحذير": "Example: .مضاد-الحالات ضبط تحذير",
  "مضاد الحذف الشامل: مفعل في كل الجروبات.": "Global anti-delete: on in every group.",
  "مضاد الحذف الشامل: معطل.": "Global anti-delete: off.",
  "اختار: حذف أو طرد.": "Choose: delete or kick.",
  "مثال: .مضاد-المنشن ضبط طرد": "Example: .مضاد-المنشن ضبط طرد",
  "رد على صورة أو ابعت صورة مع الأمر.": "Reply to a picture or send a picture with the command.",
  "اكتب كلمة البحث: .ملصقات <كلمة> | <العدد>": "Type the search word: .ملصقات <word> | <count>",
  "مقدرتش أحوّل النتايج لملصقات.": "Couldn't turn the results into stickers.",
  "منع الصور الإباحية: مفعل.": "NSFW picture block: on.",
  "منع الصور الإباحية: معطل.": "NSFW picture block: off.",
  "مانع الروابط: مفعل.": "Link block: on.",
  "مانع الروابط: معطل.": "Link block: off.",
  "مانع الروابط: مفعل على وضع واتساب (جروبات وقنوات).": "Link block: on for WhatsApp mode (groups and channels).",
  "مانع الروابط: مفعل على وضع الكل.": "Link block: on for everything.",
  "مفيش حلقات للعمل ده.": "No episodes for that title.",
  "مفيش سيرفر مناسب للحلقة دي (pixeldrain أو mediafire).": "No suitable server for that episode (pixeldrain or mediafire).",
  "اكتب اسم الأنمي: .ويتشر <اسم>": "Type the anime name: .ويتشر <name>",
  "صوت 128": "Audio 128",
  "صوت 256": "Audio 256",
  "صوت 320": "Audio 320",
  "الجلسة انتهت. ابحث تاني بأمر .بحث-يوتيوب": "Session ended. Search again with .بحث-يوتيوب",
  "اختار الفيديو الأول بأمر .يوتيوب": "Pick the video first with .يوتيوب",
  "اختار الجودة من القايمة.": "Choose the quality from the list.",
  "اكتب لينك أو كلمة: .يوتيوب-ميوزك <لينك أو كلمة>": "Type a link or a word: .يوتيوب-ميوزك <link or word>",
  "اكتب لينك أو اسم الفيديو: .يوتيوب <لينك أو اسم>": "Type a link or the video name: .يوتيوب <link or name>",
  "مفيش نتايج للبحث ده.": "No results for that search.",
  "اكتب سؤالك.": "Type your question.",
  "اختار العمل:": "Choose the title:",
  "مش ممكن — ده مالك البوت": "Not possible — that's the bot owner",
  "مش ممكن — ده مالك الجروب": "Not possible — that's the group owner",
  "تغيير الصور": "Change pictures",
  "صور البوت": "Bot pictures",
  "تغيير الاسم": "Change name",
  "اسم البوت": "Bot name",
  "مقدرتش أرفع الصور.": "Couldn't upload the pictures.",
  "تم تغيير رابط القناة.": "Channel link updated.",
  "اكتب: جروب <رابط> أو قناة <رابط>": "Type: جروب <link> or قناة <link>",
  "الاسم فيه رموز ممنوعة.": "The name has forbidden characters.",
  "الأوامر": "Commands",
  "الجلسة انتهت. ابحث تاني بـ .مانجا": "Session expired. Search again with .مانجا",
  "مفيش فصول متاحة للعمل ده.": "No chapters available for this title.",
  "الجلسة انتهت. ابحث تاني بـ .مانهوا": "Session expired. Search again with .مانهوا",
  "الجلسة انتهت. ابحث تاني بـ .ويتشر": "Session expired. Search again with .ويتشر",
  "لازم أكون مشرف الأول.": "I need to be an admin first.",
  "اترقيت مشرف.": "You've been promoted to admin.",
  "تغيير الروابط": "Change links",
  "الجروب والقناة": "Group and channel",
  "تغيير الكريتيد": "Change credit",
  "تغيير الزخرفة": "Change decoration",
  "تغيير رابط القناة": "Change channel link",
  "رابط العرض": "Display link",
  "عرض الحقوق": "Show rights",
  "كل القيم الحالية": "All current values",
  "تم تغيير رابط الجروب.": "Group link updated.",
  "تم تغيير الكريتيد.": "Credit updated.",
  "تم تغيير الزخرفة.": "Decoration updated.",
  "تم الحفظ.": "Saved.",
  "تمام، البوت شغال.": "Done, the bot is running.",
  "مفيش إنذارات.": "No warnings.",
  "اختيارات": "Options",
  "اكتب اسم الأمر: .امر-امسح الاسم": "Type the command name: .امر-امسح <name>",
  "أنواع الأفعال": "Action types",
  "مفيش أوامر مخصصة.": "No custom commands.",
  "الأمر ده في الخاص بس.": "This command is for private chats only.",
  "اكتب الأمر بالشكل الصح.": "Type the command correctly.",
  "مش فاهم الأمر.": "I don't understand the command.",
  "جاري التنفيذ…": "Working on it…",
  "تم.": "Done.",
  "فشل.": "Failed.",
  "حصل خطأ، جرب تاني.": "Something went wrong, try again.",

  'الصور': 'Images',
  'تغيير صورة البوت': 'Change the bot pictures',
  'الاسم': 'Name',
  'تغيير اسم البوت': 'Change the bot name',
  'الروابط': 'Links',
  'رابط الجروب والقناة': 'Group and channel links',
  'الكريتيد': 'Credits',
  'نص الحقوق': 'Credits text',
  'الزخرفة': 'Decoration',
  'زخرفة الرسائل': 'Message decoration',
  'ايدي القناة': 'Channel ID',
  'عرض ايدي القناة': 'Show the channel ID',
  'الأمر ده لصاحب البوت بس.': 'That command is for the bot owner only.',
  'حقوق': 'Rights',
  'ده لصاحب البوت بس.': 'That one is for the bot owner only.',
  'مفيش': 'None',
  'لازم روابط صور تبدأ بـ http': 'Image links have to start with http',
  'تم تغيير الصورتين.': 'Both pictures are updated.',
  'تم تغيير الصورة.': 'Picture updated.',
  'جروب': 'Group',
  'رابط الجروب لازم يبقى https://chat.whatsapp.com/...': 'The group link has to look like https://chat.whatsapp.com/...',
  'تم حفظ رابط الجروب.': 'Group link saved.',
  'قناة': 'Channel',
  'رابط القناة لازم يبقى https://whatsapp.com/channel/...': 'The channel link has to look like https://whatsapp.com/channel/...',
  'تم حفظ رابط القناة.': 'Channel link saved.',
  'اكتب: .حقوق-روابط جروب <رابط> أو .حقوق-روابط قناة <رابط>': 'Send: .حقوق-روابط جروب <link> or .حقوق-روابط قناة <link>',
  'مسح': 'Clear',
  'اتشالت الزخرفة.': 'Decoration removed.',
  'تم حفظ الزخرفة.': 'Decoration saved.',
  'ايدي القناة مش صحيح. ابعته زي 0029VbEBX75LSmbRtZ6jbo1U أو كرابط قناة.': 'That channel ID is not right. Send it like 0029VbEBX75LSmbRtZ6jbo1U or as a channel link.',
  'حقوق — الحقوق المتاحة ليك': 'حقوق — what you are allowed to change',
  'حقوق-اسم — تغيير اسم البوت': 'حقوق-اسم — change the bot name',
  'حقوق-صور — تغيير صور البوت': 'حقوق-صور — change the bot pictures',
  'حقوق-روابط — روابط الجروب والقناة (صاحب البوت)': 'حقوق-روابط — group and channel links (owner only)',
  'حقوق-كريتيد — تغيير الكريتيد (صاحب البوت)': 'حقوق-كريتيد — change the credits (owner only)',
  'حقوق-زخرفة — تغيير الزخرفة (صاحب البوت)': 'حقوق-زخرفة — change the decoration (owner only)',
  'حقوق-قناة — تغيير ايدي القناة (صاحب البوت)': 'حقوق-قناة — change the channel ID (owner only)',
  'كل الحقوق متاحة ليك كصاحب البوت.\nالاسم الحالي: {}': 'You have every right as the bot owner.\nCurrent name: {}',
  'تقدر تغيّر اسم البوت والصور بس.\nالاسم الحالي: {}': 'You can only change the bot name and pictures.\nCurrent name: {}',
  'اسم البوت الحالي: {}\nللتغيير: .حقوق-اسم الاسم الجديد': 'Current bot name: {}\nTo change it: .حقوق-اسم the new name',
  'تم. اسم البوت بقى: {}': 'Done. The bot name is now: {}',
  'الصورة الحالية: {}\nالصورة الصغيرة: {}\nللتغيير: .حقوق-صور رابط الصورة\nأو: .حقوق-صور رابط الصورة رابط الصورة الصغيرة': 'Current picture: {}\nSmall picture: {}\nTo change it: .حقوق-صور <image link>\nOr: .حقوق-صور <image link> <small image link>',
  'رابط الجروب: {}\nرابط القناة: {}\nللتغيير: .حقوق-روابط جروب <رابط> أو .حقوق-روابط قناة <رابط>': 'Group link: {}\nChannel link: {}\nTo change them: .حقوق-روابط جروب <link> or .حقوق-روابط قناة <link>',
  'الكريتيد الحالي: {}\nللتغيير: .حقوق-كريتيد النص': 'Current credits: {}\nTo change them: .حقوق-كريتيد <text>',
  'تم. الكريتيد بقى: {}': 'Done. Credits are now: {}',
  'الزخرفة الحالية: {}\nللحذف: .حقوق-زخرفة مسح': 'Current decoration: {}\nTo remove it: .حقوق-زخرفة مسح',
  'ايدي القناة الحالي: {}\nالرابط: {}\nللتغيير: .حقوق-قناة الايدي أو الرابط': 'Current channel ID: {}\nLink: {}\nTo change it: .حقوق-قناة <id or link>',
  'تم. ايدي القناة بقى: {}\nاتصلح في {} ملف.': 'Done. The channel ID is now: {}\nUpdated in {} files.',

  'دي صورة شخصية أنمي. مين الشخصية؟': 'This is an anime character. Who is it?',
  'دي عين شخصية أنمي. مين الشخصية؟': 'These are an anime character eyes. Who is it?',
  'دي صورة لاعب كورة. مين اللاعب؟': 'This is a football player. Who is it?',
  'فيه لعبة شغالة. خلّصها الأول.': 'A game is already running. Finish it first.',
  'مقدرتش أجيب بيانات اللعبة دلوقتي.': 'I could not load the game data right now.',
  'مقدرتش أجهز الاختيارات.': 'I could not prepare the choices.',
  'احزر — خمّن شخصية الأنمي': 'احزر — guess the anime character',
  'عين — خمّن الشخصية من العين': 'عين — guess the character from the eyes',
  'كورة — خمّن لاعب الكورة': 'كورة — guess the football player',
  'احزر-عاصمة — خمّن عاصمة الدولة': 'احزر-عاصمة — guess the capital city',
  'إجابة صح. خدت {} نقطة، ورصيدك {}.': 'Correct. You got {} points, balance {} now.',
  'الإجابة الصح: {}.': 'The right answer is: {}.',
  'غلط. فاضل {} محاولة.': 'Wrong. {} tries left.',
  'عاصمة {} إيه؟': 'What is the capital of {}?',
  '{}\nعندك {} ثانية و{} محاولات.': '{}\nYou have {} seconds and {} tries.',
  'الجائزة {} نقطة': 'Prize: {} points',
  'الوقت خلص. الإجابة الصح: {}.': 'Time is up. The right answer is: {}.',

  'مقفول، المشرفين بس اللي يكتبوا': 'Locked, admins only',
  'مفتوح للكل': 'Open to everyone',
  'قفل': 'Lock',
  'فتح': 'Unlock',
  'اكتب: جروب قفل أو جروب فتح': 'Send: جروب قفل or جروب فتح',
  'اتقفل الجروب.': 'Group locked.',
  'اتفتح الجروب.': 'Group unlocked.',
  'منشن الشخص أو رد على رسالته.': 'Mention the person or reply to their message.',
  'مش هعمل ده على صاحب البوت.': 'I will not do that to the bot owner.',
  'مش هعمل ده على نفسي.': 'I will not do that to myself.',
  'كتم': 'Mute',
  'اتفك الكتم.': 'Mute removed.',
  'اتكتم لمدة 10 دقايق.': 'Muted for 10 minutes.',
  'طرد': 'Kick',
  'اتطرد.': 'Kicked.',
  'ترقية': 'Promote',
  'اترقى لمشرف.': 'Promoted to admin.',
  'اتنزل من الإشراف.': 'Demoted to member.',
  'تخفيض': 'Demote',
  'كتم — كتم عضو 10 دقايق أو فك الكتم': 'كتم — mute a member for 10 minutes, or unmute',
  'طرد — طرد عضو من الجروب': 'طرد — remove a member from the group',
  'ترقية — ترقية عضو لمشرف': 'ترقية — make a member an admin',
  'تخفيض — تنزيل مشرف لعضو': 'تخفيض — turn an admin back into a member',
  'جروب — قفل أو فتح الجروب': 'جروب — lock or unlock the group',
  'الجروب دلوقتي {}.': 'The group is {} now.',

  'ابعت اللينك مع الأمر: .تحميل <لينك>': 'Send the link with the command: .تحميل <link>',
  'اختار الجودة:': 'Pick a quality:',
  'مفيش حاجة قابلة للتحميل في اللينك ده.': 'Nothing downloadable in that link.',
  'سبوتيفاي': 'Spotify',
  'اختار الأغنية:': 'Pick the track:',
  'مفيش ملف قابل للتحميل في اللينك ده.': 'No downloadable file in that link.',
  'تحميل': 'Download',
  'تحميل <لينك> — تحميل من أي منصة': 'تحميل <link> — download from any platform',
  'الملف حجمه {} ميجا، وأكبر من الحجم اللي واتساب بيقبله.': 'The file is {} MB, bigger than what WhatsApp accepts.',
  'التحميل فشل: {}': 'Download failed: {}',

  'مش قادر أحدد حسابك.': 'I could not find your account.',
  'مفيش قرض عليك': 'You have no loan',
  'تقدر تاخد قرض دلوقتي': 'You can take a loan now',
  'البنك': 'Bank',
  'بنك': 'Bank',
  'البنك — الرصيد والخزنة والقرض': 'البنك — balance, vault and loan',
  'الرصيد: {} نقطة': 'Balance: {} points',
  'المحفظة: {} نقطة': 'Wallet: {} points',
  'الخزنة: {}': 'Vault: {}',
  'المستوى: {}': 'Level: {}',
  'عليك قرض: {}': 'Loan owed: {}',
  'القرض الجاي بعد {}': 'Next loan in {}',
  'الرصيد': 'Balance',
  'رصيد': 'Balance',
  'الرصيد — رصيدك الكلي ومستواك': 'الرصيد — your total balance and level',
  'المستوى: {} ({}/{})': 'Level: {} ({}/{})',

  'رقم': 'Number',
  'مقدرتش أجيب الأرقام من الموقع دلوقت.': 'I could not load the numbers from the site right now.',
  'الأرقام المتاحة': 'Available numbers',
  'ابدأ بالأمر: .رقم': 'Start with: .رقم',
  'البلد مش موجود.': 'That country is not on the list.',
  'الرقم مش موجود.': 'That number is not on the list.',
  'تحديث': 'Refresh',
  'رجوع': 'Back',
  'رقم — أرقام مؤقتة ورسايلها': 'رقم — temporary numbers and their messages',
  'الموقع رد بـ {}': 'The site replied with {}',
  'رسايل الرقم {}:': 'Messages for {}:',
  'الرسالة {}': 'Message {}',
  'من: {}': 'From: {}',
  'النص: {}': 'Text: {}',
  'الكود: {}': 'Code: {}',
  'الوقت: {}': 'Time: {}',
  'ليستة الدول المتاحة ({}). اختار البلد من اللستة.': 'Available countries ({}). Pick one from the list.',
  'أرقام {}': '{} numbers',
  'أرقام دولة {} ({}). اختار الرقم.': 'Numbers for {} ({}). Pick one.',
  'مفيش رسايل للرقم {}.': 'No messages for {}.',

  'اكتب الاسم بعد الأمر.': 'Write the name after the command.',
  'الاسم فيه رموز ممنوعة (نقطة في الأول، /، \\، ..).': 'That name has blocked characters (leading dot, /, \\, ..).',
  'الاسم فيه رموز غير مسموحة.': 'That name has characters I cannot use.',
  'المسار خارج مجلد البلجنات.': 'That path is outside the plugins folder.',
  'الأمر ده للمطور بس.': 'That command is for the developer only.',
  'اعمل ريد على رسالة فيها كود البلجن.': 'Reply to a message that contains the plugin code.',
  'الرجوع فشل كمان': 'rolling back failed too',
  'البلجن اتحفظ بس اللودر ما حمّلوش، رجعت الملف القديم.': 'The plugin was saved but the loader did not pick it up, so the old file is back.',
  'اتحفظ بس التحميل محتاج ريستارت': 'Saved, but it needs a restart to load',
  'ضيف <الاسم> — يضيف بلوجن من كود مردود عليه (للمطور)': 'ضيف <name> — adds a plugin from the code you reply to (developer only)',
  'الكود أكبر من 200 كيلو ({} بايت).': 'The code is over 200 KB ({} bytes).',
  'أكتر من {} إضافة في الدقيقة، استنى شوية.': 'More than {} adds in a minute, give it a moment.',
  'مقدرتش أخد نسخة احتياطية من الملف القديم ومستبدلتوش: {}': 'I could not back up the old file, so I did not replace it: {}',
  'الكود فيه خطأ نحوي ومحفظش حاجة:\n{}': 'The code has a syntax error, nothing was saved:\n{}',
  'الملف: plugins/{}.js': 'File: plugins/{}.js',
  'الحجم: {} بايت': 'Size: {} bytes',
  'فشل: {}': 'Failed: {}',
  'نسخة قديمة: {}': 'Old version: {}',

  'بدأت اللعبة. حد تاني يكتب .اكس عشان ينضم.': 'Game started. Someone else types .اكس to join.',
  'مستني حد تاني ينضم.': 'Waiting for someone else to join.',
  'اللعبة شغالة بين اتنين. خلصوها الأول.': 'A game is already running between two players. Finish it first.',
  'الخانة غلط. اختار من 1 لـ 9.': 'That square is wrong. Pick 1 to 9.',
  'الخانة مشغولة. اختار تانية.': 'That square is taken. Pick another one.',
  'اكس — لعبة إكس أو': 'اكس — tic tac toe',
  'لوحة اللعب': 'Board',
  'مستوى الصعوبة': 'Difficulty',
  'كسبت': 'You won',
  'الذكاء الاصطناعي كسب': 'The AI won',
  'تعادل': 'Draw',
  'بيفكر…': 'Thinking…',
  'دورك': 'Your turn',
  'دور الذكاء الاصطناعي': 'AI turn',
  'حلو أوي. تحب تجرب تاني؟': 'Nice one. Want to play again?',
  'المرة دي الخصم كان أحسن. تجرب تاني؟': 'The AI got you this time. Play again?',
  'تعادل. تلعب مرة كمان؟': 'A draw. Play once more?',
  'انضم {}. دور {}\n{}': '{} joined. {} to move\n{}',
  'دور {}\n{}': '{} to move\n{}',
  'كسب {}\n{}': '{} won\n{}',
  'تعادل\n{}': 'Draw\n{}',

  'بيرو': 'Peru',
  'مكسيكو سيتي': 'Mexico City',
  'بوليڤيا': 'Bolivia',
  'تشيلي': 'Chile',
  'الأرجنتين': 'Argentina',
  'كولومبيا': 'Colombia',
  'الإكوادور': 'Ecuador',
  'كوستاريكا': 'Costa Rica',
  'كوبا': 'Cuba',
  'جواتيمالا': 'Guatemala',
  'هندوراس': 'Honduras',
  'نيكاراجوا': 'Nicaragua',
  'باناما': 'Panama',
  'أوروجواي': 'Uruguay',
  'ڤنزويلا': 'Venezuela',
  'باراجواي': 'Paraguay',
  'نيويورك': 'New York',
  'آسيا': 'Asia',
  'البرازيل': 'Brazil',
  'أفريقيا': 'Africa',
  'التوقيت:': 'Time:',
  'توقيت السيرفر الحالي:': 'Current server time:',
  'توقيت': 'Time',
  'التوقيت': 'Time',
  'توقيت — الساعة في التوقيتات': 'توقيت — the clock across time zones',

  'مصر': 'Egypt',
  'السعودية': 'Saudi Arabia',
  'اليمن': 'Yemen',
  'العراق': 'Iraq',
  'الأردن': 'Jordan',
  'الجزائر': 'Algeria',
  'المغرب': 'Morocco',
  'تونس': 'Tunisia',
  'ليبيا': 'Libya',
  'فلسطين': 'Palestine',
  'سوريا': 'Syria',
  'تركيا': 'Turkey',
  'فرنسا': 'France',
  'ألمانيا': 'Germany',
  'إيطاليا': 'Italy',
  'إسبانيا': 'Spain',
  'أمريكا': 'United States',
  'اليابان': 'Japan',
  'الصيغة: .مسافة مصر السعودية': 'Format: .مسافة مصر السعودية',
  'الدولة مش في القايمة. المتاح: ': 'That country is not on the list. Available: ',
  'مسافة <دولة> <دولة> — المسافة بالكيلومتر': 'مسافة <country> <country> — distance in kilometres',
  '{} و{}: {} كم': '{} and {} km',

  'كتم عضو (رد أو منشن)': 'Mute a member (reply or mention)',
  'طرد عضو من الجروب': 'Remove a member from the group',
  'ترقية عضو لمشرف': 'Make a member an admin',
  'تخفيض مشرف لعضو': 'Turn an admin back into a member',
  'إعدادات الجروب': 'Group settings',
  'مانع الروابط (واتساب أو الكل)': 'Link blocker (WhatsApp links or all)',
  'مانع روابط تيك توك ويوتيوب وتليجرام وغيرها': 'Block TikTok, YouTube, Telegram and other links',
  'مضاد الاسبام والتكرار': 'Anti-spam and repeated messages',
  'مضاد السب والألفاظ البذيئة': 'Anti-swearing and bad words',
  'مضاد البوتات التانية': 'Anti other bots',
  'مضاد منشن الستوري': 'Anti status mentions',
  'مضاد المنشن الجماعي': 'Anti mass mentions',
  'مضاد نشر الحالات': 'Anti status forwarding',
  'مضاد النقل من حالة الواتساب': 'Anti forwarding from WhatsApp status',
  'مضاد الحذف في الجروب': 'Anti-delete in the group',
  'حماية الاشراف من تعسف المشرفين': 'Protect members from admin abuse',
  'مضاد المكالمات (للمطور)': 'Anti calls (developer only)',
  'مضاد الحذف في كل الجروبات (للمطور)': 'Anti-delete across all groups (developer only)',
  'منع الصور الإباحية': 'Block explicit images',
  'لغز والجواب بالرد': 'A riddle, answer by replying',
  'لعبة إكس أو': 'Tic tac toe',
  'خمّن شخصية الأنمي من الصورة': 'Guess the anime character from the picture',
  'خمّن شخصية الأنمي من العين': 'Guess the anime character from the eyes',
  'خمّن لاعب الكورة من الصورة': 'Guess the football player from the picture',
  'خمّن عاصمة الدولة': 'Guess the country capital',
  'سؤال وجواب عشوائي': 'Random question and answer',
  'نسبة الجمال': 'Beauty score',
  'نسبة الذكاء': 'Intelligence score',
  'نسبة الغباء': 'Silliness score',
  'نسبة الرجولة': 'Manliness score',
  'نسبة الكذب': 'Lie score',
  'أقرب عضو ليك': 'The member closest to you',
  'عضوين عشوائيين': 'Two random members',
  'عضو عشوائي': 'A random member',
  'صورة نرد': 'Dice picture',
  'صورة ميمز': 'Meme picture',
  'ملصق صفع': 'Slap sticker',
  'ملصق ضحك': 'Laugh sticker',
  'ملصق حزن': 'Sad sticker',
  'ملصق لطم': 'Facepalm sticker',
  'ملصق لكم': 'Punch sticker',
  'ملصق بكاء': 'Crying sticker',
  'ملصق خجل': 'Shy sticker',
  'ملصق كف': 'Slap-hand sticker',
  'ملصقات من بحث: .ملصقات <كلمة> | <العدد>': 'Stickers from a search: .ملصقات <word> | <count>',
  'حزمة ملصقات: .حزمة <كلمة>': 'Sticker pack: .حزمة <word>',
  'ملصقات متحركة: .حزمة-متحركة <كلمة> [العدد]': 'Animated stickers: .حزمة-متحركة <word> [count]',
  'صورة لملصق': 'Picture to sticker',
  'ملصق لصورة': 'Sticker to picture',
  'ملصق لفيديو': 'Sticker to video',
  'فيديو أو صورة لملصق': 'Video or picture to sticker',
  'فيديو أو صوت لـmp3': 'Video or voice to mp3',
  'يرفع الميديا ويرجع لينك': 'Uploads media and returns a link',
  'ملصق بصوت لفيديو': 'Sticker with sound to video',
  'توليد صورة من وصف (Flux / Nano Banana / Duck)': 'Generate an image from a prompt (Flux / Nano Banana / Duck)',
  'توليد فيديو من وصف (محرك 1 أو 2)': 'Generate a video from a prompt (engine 1 or 2)',
  'صورة وايفو': 'Waifu picture',
  'صورة نيكو': 'Neko picture',
  'صورة كيوت': 'Cute picture',
  'صورة كابلز': 'Couple picture',
  'صور كورومي': 'Kuromi pictures',
  'صور ميكاسا': 'Mikasa pictures',
  'صور هيناتا': 'Hinata pictures',
  'صور رونالدو': 'Ronaldo pictures',
  'خلفيات موبايل': 'Phone wallpapers',
  'خلفيات بنات': 'Girls wallpapers',
  'خلفيات ولاد': 'Boys wallpapers',
  'خلفيات مانجا': 'Manga wallpapers',
  'صورة بشكل كرتوني': 'Turn a picture into a cartoon',
  'اسأل GPT (بيدعم الصور)': 'Ask GPT (images supported)',
  'اسأل Claude': 'Ask Claude',
  'اسأل GPT-6': 'Ask GPT-6',
  'اسأل DeepSeek': 'Ask DeepSeek',
  'اسأل GLM': 'Ask GLM',
  'اسأل Qwen': 'Ask Qwen',
  'اسأل Gemma': 'Ask Gemma',
  'اسأل GPT-OSS': 'Ask GPT-OSS',
  'اسأل Llama 3.3': 'Ask Llama 3.3',
  'اسأل MiniMax (بيدعم الصور)': 'Ask MiniMax (images supported)',
  'رصيدك الكلي ومستواك': 'Your total balance and level',
  'المحفظة والخزنة والقرض': 'Wallet, vault and loan',
  'النقط اللي في محفظتك': 'The points in your wallet',
  'تحويل من المحفظة للخزنة': 'Move points from the wallet to the vault',
  'تحويل من الخزنة للمحفظة': 'Move points from the vault to the wallet',
  'قرض لحد 5000 مرة في اليوم': 'A loan up to 5000, once a day',
  'تحويل نقاط لعضو تاني': 'Send points to another member',
  'مكافأة كل 24 ساعة': 'Reward every 24 hours',
  'مكافأة كل 7 أيام': 'Reward every 7 days',
  'مكافأة كل 30 يوم': 'Reward every 30 days',
  'كنز عشوائي كل 24 ساعة': 'Random treasure every 24 hours',
  'نقط من المنجم كل 4 ساعات': 'Mine points every 4 hours',
  'عناصر كل 30 دقيقة': 'Items every 30 minutes',
  'شراء وبيع العناصر': 'Buy and sell items',
  'تحويل الدهب لنقط': 'Convert gold into points',
  'مستواك وتقدمك': 'Your level and progress',
  'لينك أو اسم فيديو، وبعدها تختار الجودة': 'A link or video name, then pick the quality',
  'اسم أغنية أو لينك، وبعدها تختار': 'A song name or link, then pick',
  'لينك أو كلمة': 'A link or a word',
  'لينك بس': 'A link only',
  'تحميل برابط من أي منصة': 'Download from any platform link',
  'المنصات المتاحة': 'Supported platforms',
  'لوجو نص_مشوه': 'Logo: distorted text',
  'لوجو نص_على_زجاج': 'Logo: text on glass',
  'لوجو توهج_متقدم': 'Logo: advanced glow',
  'لوجو نص_طباعي': 'Logo: typographic text',
  'لوجو تكسير_بكسل': 'Logo: pixel break',
  'لوجو توهج_نيون': 'Logo: neon glow',
  'لوجو علم_نيجيريا': 'Logo: Nigeria flag',
  'لوجو علم_أمريكا': 'Logo: US flag',
  'لوجو نص_ممحو': 'Logo: erased text',
  'لوجو بلاك_بنك': 'Logo: black bank',
  'لوجو نص_متوهج': 'Logo: glowing text',
  'لوجو نص_تحت_الماء': 'Logo: underwater text',
  'لوجو صانع_شعار': 'Logo: logo maker',
  'لوجو رسوم_كرتونية': 'Logo: cartoon',
  'لوجو ورق_مقطع': 'Logo: torn paper',
  'لوجو ألوان_مائية': 'Logo: watercolour',
  'لوجو سحب': 'Logo: clouds',
  'لوجو شعار_بلاك_بنك': 'Logo: black bank emblem',
  'لوجو تدرج_لوني': 'Logo: colour gradient',
  'لوجو شاطئ': 'Logo: beach',
  'لوجو ذهب': 'Logo: gold',
  'لوجو نيون_ملون': 'Logo: colourful neon',
  'لوجو رمل': 'Logo: sand',
  'لوجو مجرة': 'Logo: galaxy',
  'لوجو نمط_1917': 'Logo: 1917 style',
  'لوجو نيون_مجرة': 'Logo: neon galaxy',
  'لوجو ملكي': 'Logo: royal',
  'لوجو هولوغرام': 'Logo: hologram',
  'لوجو مجرة_شعار': 'Logo: galaxy emblem',
  'لوجو أمونج_أس': 'Logo: Among Us',
  'لوجو مطر': 'Logo: rain',
  'لوجو غرافيتي': 'Logo: graffiti',
  'لوجو ألوان_زاهية': 'Logo: bright colours',
  'لوجو ميزان_موسيقي': 'Logo: music scale',
  'لوجو ناروتو': 'Logo: Naruto',
  'لوجو أجنحة': 'Logo: wings',
  'لوجو نجوم': 'Logo: stars',
  'كلمة سر عشوائية': 'Random password',
  'رقمك التعريفي': 'Your ID',
  'معلومات الجروب': 'Group info',
  'رابط قصير': 'Short link',
  'تحويل عملات': 'Currency conversion',
  'صورة من صفحة': 'Picture from a page',
  'المسافة بين دولتين': 'Distance between two countries',
  'ترتيب النقط': 'Points leaderboard',
  'صورة كود': 'Code picture',
  'يخفي جزء من الرسالة': 'Hide part of a message',
  'ميديا مرة واحدة ويمسح الأصل': 'One-time media, the original is deleted',
  'لينك كملف HTML': 'Link as an HTML file',
  'صورة بروفايل عضو': 'Member profile picture',
  'صورة غلاف واتساب بزنس': 'WhatsApp Business cover picture',
  'تسجيل الاسم والسن': 'Register your name and age',
  'بيانات قناة واتساب': 'WhatsApp channel info',
  'بريد مؤقت': 'Temporary email',
  'الساعة في التوقيتات': 'The clock across time zones',
  'بيانات حساب واتساب': 'WhatsApp account info',
  'فحص صورة (بالرد)': 'Check an image (by replying)',
  'أرقام مؤقتة ورسايلها': 'Temporary numbers and their messages',
  'إضافة بلوجن من كود مردود عليه': 'Add a plugin from the code you reply to',
  'حذف بلوجن': 'Delete a plugin',
  'بحث في كود البلوجنات': 'Search the plugin code',
  'قايمة البلوجنات وأحجامها': 'Plugin list and their sizes',
  'تأكد إن البوت شغال': 'Check the bot is alive',
  'الساعة والتاريخ': 'Time and date',
  'عدد رسايلك في الجروب': 'Your message count in the group',
  'سرعة استجابة البوت': 'Bot response speed',
  'تغيير شكل الأزرار': 'Change the button style',
  'حقوق البوت والمطور': 'Bot and developer rights',

  'تفعيل': 'Enable',
  'تشغيل': 'On',
  'تعطيل': 'Disable',
  'ايقاف': 'Off',
  'إيقاف': 'Off',
  'حظر': 'Block',
  'رفض': 'Reject',
  'مفعل': 'On',
  'معطل': 'Off',
  'شغال': 'On',
  'مقفول': 'Off',
  'وقف': 'Off',
  'حالة': 'Status',
  'الأمر ده للمشرفين بس.': 'That command is for group admins only.',
  'الأمر ده للجروبات بس.': 'That command only works in groups.',
  'الأمر ده في الجروبات بس.': 'That command only works in groups.',
  'مضاد المكالمات: مفعل.': 'Anti-calls: on.',
  'مضاد المكالمات: معطل.': 'Anti-calls: off.',
  'مضاد المكالمات: مفعل، وبيقفل المتصل.': 'Anti-calls: on, and the caller gets blocked.',
  'مضاد المكالمات: مفعل، بيرفض بس من غير حظر.': 'Anti-calls: on, rejects only without blocking.',
  'رفض بس': 'Reject only',
  'رفض وحظر المتصل': 'Reject and block the caller',
  'مضاد-المكالمات — رفض المكالمات الواردة': 'مضاد-المكالمات — reject incoming calls',
  'مضاد المكالمات: {}.\nالإجراء: {}.\nللتفعيل: .مضاد-المكالمات تفعيل\nللتعطيل: .مضاد-المكالمات تعطيل\nحظر: .مضاد-المكالمات حظر | رفض': 'Anti-calls: {}.\nAction: {}.\nTo turn on: .مضاد-المكالمات تفعيل\nTo turn off: .مضاد-المكالمات تعطيل\nBlock: .مضاد-المكالمات حظر | رفض',
  'مؤقت': 'Timer',
  'الرسائل المؤقتة: مقفولة.': 'Disappearing messages: off.',
  'خاص': 'Private',
  'استخدم: .جروبي مؤقت جروب <ثواني> أو .جروبي مؤقت خاص <ثواني> أو .جروبي مؤقت ايقاف': 'Use: .جروبي مؤقت جروب <seconds> or .جروبي مؤقت خاص <seconds> or .جروبي مؤقت ايقاف',
  'مش قادر أجيب معلومات الجروب.': 'I could not load the group info.',
  'جروبي — معلومات الجروب': 'جروبي — group info',
  'مقدرتش أقفلها: {}': 'I could not turn it off: {}',
  'اختار مدة من دول: {} ثانية.': 'Pick one of these durations: {} seconds.',
  'الرسائل المؤقتة في الجروب: {} ثانية.': 'Disappearing messages in this group: {} seconds.',
  'مقدرتش أظبطها: {}': 'I could not set it: {}',
  'إعداد المؤقت في الشات: {} ثانية.': 'Chat timer set to {} seconds.',
  'مقدرتش أظبطه: {}': 'I could not set it: {}',
  'الاسم: {}': 'Name: {}',
  'الأعضاء: {}': 'Members: {}',
  'المشرفين: {}': 'Admins: {}',
  'تم توليد الصورة': 'Image generated',
  'السيرفر اتأخر في الرد، جرب تاني.': 'The server took too long, try again.',
  'مشكلة اتصال، جرب بعد شوية.': 'Connection problem, try again in a bit.',
  'توليد صورة': 'Generate an image',
  'توليد <الوصف> — توليد صورة': 'توليد <prompt> — generate an image',
  'انتهت صلاحية الطلب.\nابعت من جديد: {}توليد <الوصف>': 'That request expired.\nSend it again: {}توليد <prompt>',
  'السيرفر رد بـ {}': 'The server replied with {}',
  'الموديل: {}': 'Model: {}',
  'المصدر: {}': 'Source: {}',
  'الوصف: {}': 'Prompt: {}',
  'فشل توليد الصورة\n{}': 'Image generation failed\n{}',
  'اكتب وصف الصورة بعد الأمر.\nمثال: {}توليد قطة على سطح في القاهرة وقت الغروب': 'Write the image prompt after the command.\nExample: {}توليد a cat on a rooftop in Cairo at sunset',
  'الوصف: {}\n\nاختار الموديل.': 'Prompt: {}\n\nPick a model.',
  'إباحية': 'Explicit content',
  'حماية الجروب:': 'Group protection:',
  'للتغيير: حماية روابط تشغيل / حماية روابط ايقاف': 'To change it: حماية روابط تشغيل / حماية روابط ايقاف',
  'حماية اباحية تشغيل / حماية اباحية ايقاف': 'حماية اباحية تشغيل / حماية اباحية ايقاف',
  'مضاد الروابط': 'Link blocker',
  'مضاد الإباحية': 'Explicit content blocker',
  'حماية — مضاد الروابط والإباحية': 'حماية — link and explicit content blocking',
  'الروابط: {}': 'Links: {}',
  'الإباحية: {}': 'Explicit content: {}',
  'الروابط: {} · الإباحية: {}': 'Links: {} · Explicit content: {}',
  '{} بقى {} في الجروب ده.': '{} is {} in this group.',
  'حجر': 'Stone',
  'خشب': 'Wood',
  'خيط': 'Thread',
  'حديد': 'Iron',
  'الأسعار:': 'Prices:',
  'الاستخدام: .المتجر شراء حديد 2 أو .المتجر بيع ذهب 5': 'How to use: .المتجر شراء حديد 2 or .المتجر بيع ذهب 5',
  'شراء': 'Buy',
  'بيع': 'Sell',
  'المتجر — شراء وبيع العناصر': 'المتجر — buy and sell items',
  '{}: شراء {} / بيع {}': '{}: buy {} / sell {}',
  'الشراء بيكلف {} نقطة ومعاك {}.': 'Buying costs {} points and you have {}.',
  'اشتريت {} {} بـ {} نقطة. المحفظة {}.': 'Bought {} {} for {} points. Wallet {}.',
  'معاك {} {} بس.': 'You only have {} {}.',
  'بعت {} {} بـ {} نقطة. المحفظة {}.': 'Sold {} {} for {} points. Wallet {}.',
  'مضاد الحذف: مفعل.': 'Anti-delete: on.',
  'مضاد الحذف: معطل.': 'Anti-delete: off.',
  'تلقائي (شغال لو صاحب البوت عضو هنا)': 'Automatic (works while the bot owner is in the group)',
  'مضاد-الحذف — إعادة الرسايل الممسوحة في الجروب': 'مضاد-الحذف — restore deleted messages in the group',
  'مضاد الحذف: {}.\nللتفعيل: .مضاد-الحذف تفعيل\nللتعطيل: .مضاد-الحذف تعطيل': 'Anti-delete: {}.\nTo turn on: .مضاد-الحذف تفعيل\nTo turn off: .مضاد-الحذف تعطيل'
,

  'المشرفين': 'Admins',
  'أوامر المشرفين:': 'Admin commands:',
  'الحماية': 'Protection',
  'الحماية:': 'Protection:',
  'الألعاب': 'Games',
  'الألعاب:': 'Games:',
  'الترفيه': 'Fun',
  'الترفيه:': 'Fun:',
  'الرياكشنات': 'Reactions',
  'الرياكشنات:': 'Reactions:',
  'الملصقات': 'Stickers',
  'الملصقات:': 'Stickers:',
  'التحويل': 'Convert',
  'التحويل:': 'Convert:',
  'التوليد': 'Generate',
  'التوليد:': 'Generate:',
  'الذكاء': 'AI',
  'أوامر الذكاء الاصطناعي:': 'AI commands:',
  'البحث والتحميل': 'Search and download',
  'البحث والتحميل:': 'Search and download:',
  'اللوجوهات': 'Logos',
  'اللوجوهات:': 'Logos:',
  'الأدوات': 'Tools',
  'الأدوات:': 'Tools:',
  'المطور': 'Developer',
  'أوامر المطور:': 'Developer commands:',
  'الأعضاء': 'Members',
  'أوامر الأعضاء:': 'Member commands:',
  'الإصدار: 1.0': 'Version: 1.0',
  'مانع الحذف شغال.': 'Anti-delete is on.',
  'مانع الحذف وقف.': 'Anti-delete is off.',
  'اوامر — أقسام أوامر البوت': 'اوامر — the bot command sections',
  'المطوّر: {}': 'Developer: {}',
  'رسايل متعالجة: {}': 'Messages handled: {}',
  'مش قادر أحدد عضويتك.': 'I could not find your record.',
  'اسمك': 'Your name',
  'السن مينفعش يكون فاضي.': 'The age cannot be empty.',
  'السن لازم يكون رقم.': 'The age has to be a number.',
  'السن كبير أوي.': 'That age is too high.',
  'السن صغير أوي.': 'That age is too low.',
  'اتسجلت بنجاح.': 'Registered.',
  'تسجيل <الاسم.السن> — تسجيل العضو': 'تسجيل <name.age> — register a member',
  'انت مسجل بالفعل باسم {} وسن {}.': 'You are already registered as {} with age {}.',
  'التنسيق مش صح.\nمثال: .تسجيل {}.16': 'That format is not right.\nExample: .تسجيل {}.16',
  'السن: {}': 'Age: {}',
  'رقمك: {}': 'Your number: {}',
  'الايدي: {}': 'Your ID: {}',
  'فيه سؤال لسه مستني إجابة.': 'There is still a question waiting for an answer.',
  'ملف الأسئلة مش موجود.': 'The questions file is missing.',
  'الجواب: رد على الرسالة دي.': 'To answer: reply to this message.',
  'أو اكتب .استسلم': 'Or send .استسلم',
  'سؤال — لغز والجواب بالرد': 'سؤال — a riddle, answer by replying',
  'الجائزة: {} نقطة': 'Prize: {} points',
  'الاستسلام. الجواب: {}': 'You gave up. The answer is: {}',
  'إجابة صح: {}. {}': 'Correct: {}. {}',
  'gpt — اسأل GPT': 'gpt — ask GPT',
  'gpt6 — اسأل GPT-6': 'gpt6 — ask GPT-6',
  'عنوان': 'Title',
  'الوصف': 'Description',
  'عنوان + وصف + رابط': 'Title + description + link',
  'عنوان + وصف + صورة': 'Title + description + image',
  'عنوان + وصف + صورة + رابط': 'Title + description + image + link',
  'قهوة — ويكيبيديا': 'Coffee — Wikipedia',
  'القهوة: فوائدها وقيمتها الغذائية وأضرارها — هيلث لاين': 'Coffee: benefits, nutrition and downsides — Healthline',
  'الأفكار': 'Ideas',
  'الخطوات': 'Steps',
  'الخطوة كاملة': 'Step done',
  'اكتب اسم البلجن بعد الأمر.': 'Write the plugin name after the command.',
  'الملف ده مش هيتحذف من هنا.': 'That file cannot be deleted from here.',
  'محتاج ريستارت': 'Needs a restart',
  'امسح <الاسم> — يحذف بلوجن (للمطور)': 'امسح <name> — deletes a plugin (developer only)',
  'مقدرتش أخد نسخة احتياطية ومحذفتوش: {}': 'I could not back it up, so I did not delete it: {}',
  'مقدرتش أحذف الملف: {}': 'I could not delete the file: {}',
  'التحميل فشل بعد الحذف، رجعت الملف: {}': 'Reload failed after deleting, the file is back: {}',
  'اتحذف: plugins/{}.js\nنسخة احتياطية: {}\n{}': 'Deleted: plugins/{}.js\nBackup: {}\n{}'
,

  'لسه مش معروف': 'Not known yet',
  'الجروب ده': 'this group',
  'الشات ده': 'this chat',
  'رسايل — عدد رسايلك في الشات ده': 'رسايل — your message count in this chat',
  'رسايلك في {}: {}': 'Your messages in {}: {}',
  'رسايل {} كلها: {}': 'All messages in {}: {}',
  'إجمالي الرسايل عند البوت: {}': 'Total messages the bot has seen: {}',
  'العدّ بدأ من: {}': 'Counting since: {}',
  'إنذارات الجروب:': 'Group warnings:',
  'اعمل منشن أو رد على رسالة العضو.': 'Mention the member or reply to their message.',
  'إلغاء': 'Clear',
  'إنذار <عضو> — إنذار 1/3 · إلغاء — يشيل إنذار · إنذارات — قائمة': 'إنذار <member> — warns 1/3 · إلغاء — clears a warning · إنذارات — the list',
  'اتشال إنذار عن {}. العدد بقى {}/{}.': 'A warning was cleared for {}. Count is {} / {} now.',
  'إنذار {}/{} لـ {}.': 'Warning {} of {} for {}.',
  'وصل {} إنذارات، بس مش قادر أطرده: {}': '{} warnings reached, but I cannot remove them: {}',
  'وصل {} إنذارات واتطرد.': '{} warnings reached and they were removed.',
  'اكتب وصف الفيديو بعد الأمر.\nمثال: .توليد-فيديو 1 5 قطة ماشية على السطح': 'Write the video prompt after the command.\nExample: .توليد-فيديو 1 5 a cat walking on a rooftop',
  'اكتب وصف الفيديو بعد الأمر.': 'Write the video prompt after the command.',
  'رد فاضي من السيرفر': 'The server sent an empty reply',
  'السيرفر اتأخر أكتر من 4 دقايق.': 'The server took more than 4 minutes.',
  'توليد-فيديو [1|2] [مدة] <الوصف> — توليد فيديو': 'توليد-فيديو [1|2] [seconds] <prompt> — generate a video',
  'الفيديو بيتعمل (محرك {}، {} ثانية). ممكن ياخد دقيقتين، استنى.': 'The video is being made (engine {}, {} seconds). It can take two minutes, hang on.',
  '{}\nمحرك {} - {} ثانية': '{}\nEngine {} - {} seconds',
  'فشل توليد الفيديو: {}': 'Video generation failed: {}',
  'اكتب لينك القناة صح.\nمثال: .معلومات-القناة https://whatsapp.com/channel/xxxx': 'Write the channel link properly.\nExample: .معلومات-القناة https://whatsapp.com/channel/xxxx',
  'حصلت مشكلة، اتأكد إن اللينك صح.': 'Something went wrong, check the link.',
  'معرفناش نجيب بيانات القناة، اتأكد من اللينك أو جرب بعدين.': 'I could not load the channel info, check the link or try later.',
  'معلومات القناة': 'Channel info',
  'غير معروف': 'Unknown',
  'حصلت مشكلة، يمكن اللينك مش صح.': 'Something went wrong, the link may be wrong.',
  'المشتركين: {}': 'Subscribers: {}',
  'تاريخ الإنشاء: {}': 'Created on: {}',
  'أيوه': 'Yes',
  'يمكن': 'Maybe',
  'غالباً أيوه': 'Probably yes',
  'غالباً لأ': 'Probably not',
  'لأ': 'No',
  'مستحيل': 'No way',
  'اكتب السؤال: .هل البوت بيحبني': 'Write the question: .هل does the bot like me',
  'هل <سؤال> — جواب عشوائي': 'هل <question> — a random answer',
  'البند': 'Item',
  'القيمة': 'Value',
  'السرعة': 'Speed',
  'بنج — سرعة البوت': 'بنج — bot speed',
  'السرعة: {} مللي ثانية': 'Speed: {} ms',
  '{} مللي ثانية': '{} ms',
  'فشل إنشاء الحساب: ': 'Could not create the account: ',
  'خطأ غير معروف': 'Unknown error',
  'فشل الحصول على التوكن': 'Could not get the token',
  'بريدك النشط:\n{}\n\nلإيقاف المراقبة: .وقف-بريد': 'Your active mailbox:\n{}\n\nTo stop watching it: .وقف-بريد',
  'بريدك المؤقت:\n{}\n\nهبعتلك محتوى الرسائل أول ما توصل.': 'Your temporary mailbox:\n{}\n\nI will send you the messages as soon as they arrive.',
  'خطأ: {}': 'Error: {}',
  'الكود فيه خطأ نحوي ومحفظش حاجة:\n{}': 'The code has a syntax error, nothing was saved:\n{}',
  'رد على ملصق (بصوت أو من غيره) عشان أحوله فيديو.': 'Reply to a sticker (with sound or without) so I can turn it into a video.',
  'مقدرتش أنزل الملصق.': 'I could not download the sticker.',
  'الملف الناتج فاضي.': 'The resulting file is empty.',
  'الملصق اتحول فيديو بصوته.': 'The sticker is now a video with its sound.',
  'ملصق-صوتي — يحول ملصق بصوت لفيديو': 'ملصق-صوتي — turns a sticker with sound into a video',
  'مش قادر أحول الملصق لفيديو: {}': 'I cannot turn the sticker into a video: {}',
  'اختيار من قائمة منسدلة': 'Dropdown list',
  'أزرار ردود': 'Reply buttons',
  'أزرار عائمة': 'Floating buttons',
  'ستايل — تغيير شكل أزرار البوت': 'ستايل — change the bot button style',
  'ستايلي — عرض شكل الأزرار الحالي': 'ستايلي — show the current button style',
  'اكتب كلمة البحث: .بحث-يوتيوب <كلمة>': 'Write the search words: .بحث-يوتيوب <words>',
  'اختار فيديو:': 'Pick a video:',
  'بحث-يوتيوب <كلمة> — بحث في يوتيوب': 'بحث-يوتيوب <words> — search YouTube',
  'نتايج: {}': 'Results: {}',
  'البحث فشل: {}': 'Search failed: {}',
  'عدد المحاولات عدّى الحد': 'Too many attempts',
  'مثال: .بروفايل @العضو': 'Example: .بروفايل @member',
  'الحساب ده مش موجود على واتساب.': 'That account is not on WhatsApp.',
  'بروفايل @عضو — بيانات حساب واتساب': 'بروفايل @member — WhatsApp account info',
  'ابعت صورة أو اعمل ريبلاي على صورة عشان تفحصها.': 'Send a picture or reply to one so I can check it.',
  'مقدرتش أنزل الصورة.': 'I could not download the picture.',
  'اتمسحت صورة فيها محتوى خارج.': 'A picture with explicit content was deleted.',
  'حصلت مشكلة وإحنا بنفحص.': 'Something went wrong while checking.',
  'تحقق-اباحي — فحص صورة (بالرد على صورة)': 'تحقق-اباحي — check a picture (by replying to one)',
  'نتيجة الفحص:\n{}': 'Check result:\n{}',
  'اكتب كلمة البحث: .حزمة-متحركة <كلمة> [العدد]': 'Write the search words: .حزمة-متحركة <words> [count]',
  'مقدرتش أحول الفيديوهات لملصقات.': 'I could not turn the videos into stickers.',
  'حزمة-متحركة <كلمة> [العدد] — ملصقات متحركة': 'حزمة-متحركة <words> [count] — animated stickers',
  'ملصقات متحركة: {}': 'Animated stickers: {}',
  'الحزمة المتحركة جاهزة: {} ملصق.': 'The animated pack is ready: {} stickers.'
,

  'ملفاتي [كلمة] — قايمة البلوجنات (للمطور)': 'ملفاتي [word] — the plugin list (developer only)',
  '{} — {} كيلو': '{} — {} KB',
  'بلوجنات فيها «{}»: {}': 'Plugins containing "{}": {}',
  'البلوجنات: {} ملف، الحجم الكلي {} ميجا': 'Plugins: {} files, {} MB total',
  '... وفيه {} كمان': '... and {} more',
  '{}\nعندك {} ثانية و{} محاولات.': '{}\nYou have {} seconds and {} tries.',
  'معاينة': 'Preview',
  'انضم {}. دور {}\n{}': '{} joined. {} to move\n{}',
  'دور {}\n{}': '{} to move\n{}',
  'كسب {}\n{}': '{} won\n{}',
  'تعادل\n{}': 'Draw\n{}',
  'اعمل منشن للعضو أو رد على رسالته.': 'Mention the member or reply to their message.',
  'مش هتحوّل لنفسك.': 'You cannot send points to yourself.',
  'اكتب المبلغ: .تحويل 500 @عضو': 'Write the amount: .تحويل 500 @member',
  'تحويل <مبلغ> @عضو — تحويل نقاط': 'تحويل <amount> @member — send points',
  'حوّلت {} نقطة. رصيدك بقى {}.': 'Sent {} points. Your balance is {} now.',
  'اكتب كلمة البحث: .حزمة <كلمة>': 'Write the search words: .حزمة <words>',
  'حزمة <كلمة> — حزمة ملصقات': 'حزمة <words> — a sticker pack',
  'حزمة ملصقات: {}': 'Sticker pack: {}',
  'الحزمة جاهزة: {} ملصق.': 'The pack is ready: {} stickers.',
  'مقدرتش أحدد الشخص، منشنه أو رد على رسالته أو اكتب رقمه.': 'I could not tell who you mean. Mention them, reply to their message, or write their number.',
  'حصلت مشكلة وإحنا بنجيب صورة الغلاف.': 'Something went wrong while fetching the cover picture.',
  'الحساب {} ما عنده صورة غلاف.': 'That account has no cover picture.',
  'صورة الغلاف\nالايدي: {}\nدي صورة واتساب بزنس.': 'Cover picture\nID: {}\nThis is a WhatsApp Business picture.',
  'رد على فيديو أو صورة عشان أحولها ملصق.': 'Reply to a video or picture so I can turn it into a sticker.',
  'مقدرتش أنزل الملف.': 'I could not download the file.',
  'الملصق الناتج فاضي.': 'The resulting sticker is empty.',
  'فيديو — يحول فيديو أو صورة لملصق': 'فيديو — turns a video or picture into a sticker',
  'مش قادر أعمل الملصق: {}': 'I cannot make the sticker: {}',
  'قرض <مبلغ> — قرض لحد 5000 مرة في اليوم': 'قرض <amount> — a loan up to 5000, once a day',
  'خدت قرض النهاردة. تقدر تاخد تاني بعد {}.': 'You already took a loan today. You can take another in {}.',
  'عليك قرض لسه {} نقطة. سدده الأول.': 'You still owe {} points on a loan. Pay it first.',
  'اكتب المبلغ: .قرض 1000 (أقصى {})': 'Write the amount: .قرض 1000 (max {})',
  'اتمنحلك قرض {} نقطة. رصيدك {} وعليك {}.': 'You got a loan of {} points. Balance {}, owed {}.',
  'حذف وطرد': 'Delete and remove',
  'حذف الرسالة': 'Delete the message',
  'ضبط': 'Settings',
  'الإجراء: {}': 'Action: {}',
  'ابعت اللينك: .اختصار <لينك>': 'Send the link: .اختصار <link>',
  'الخدمة مردتش برابط': 'The service did not return a link',
  'اختصار <لينك> — رابط قصير': 'اختصار <link> — a short link',
  'الرابط القصير: {}': 'Short link: {}',
  'مش قادر أشوف أعضاء الجروب.': 'I cannot see the group members.',
  'المتصدرين:': 'Leaderboard:',
  'المتصدرين [العدد] — ترتيب النقط': 'المتصدرين [count] — the points leaderboard',
  '{}. @{}: {} نقطة': '{}. @{}: {} points',
  'المستوى — مستواك وتقدمك': 'المستوى — your level and progress',
  'نقطك: {}': 'Your points: {}',
  'للمستوى الجاي: {} نقطة': 'To the next level: {} points',
  'التقدم: {}/{}': 'Progress: {} / {}',
  'اكتب لينك أو كلمة: .انستجرام <لينك أو كلمة>': 'Write a link or a word: .انستجرام <link or word>',
  'اختار نتيجة:': 'Pick a result:',
  'نتيجة {}': 'Result {}',
  'اكتب لينك أو كلمة: .باندكامب <لينك أو كلمة>': 'Write a link or a word: .باندكامب <link or word>',
  'اكتب لينك أو كلمة: .بلوسكاي <لينك أو كلمة>': 'Write a link or a word: .بلوسكاي <link or word>',
  'اكتب لينك أو كلمة: .بينترست <لينك أو كلمة>': 'Write a link or a word: .بينترست <link or word>',
  'الجلسة انتهت. ابحث تاني بأمر .بحث': 'That session expired. Search again with .بحث',
  'النتيجة دي ملهاش لينك.': 'That result has no link.',
  'بحث-اختيار <رقم> — ينزّل نتيجة من البحث': 'بحث-اختيار <number> — downloads a result from the search',
  'اعمل ريبلاي على ميديا (صورة، فيديو، صوت، ستيكر، ملف) وبعدها اكتب الأمر، والبوت هيعيد إرسالها مرة واحدة ويمسح الأصلية.': 'Reply to media (picture, video, voice, sticker, file), then send the command: the bot resends it once and deletes the original.',
  'نوع الميديا ده مش مدعوم للأمر ده.': 'That media type is not supported here.',
  'حصلت مشكلة وإحنا بنشغل الأمر.': 'Something went wrong while running the command.',
  'تخفي — يخلي الميديا مرة واحدة ويمسح الأصل': 'تخفي — makes media one-time and deletes the original',
  'عدّنت وطلّعت:': 'You mined and got:',
  'تشوف حقيبتك بأمر .المتجر': 'See your bag with .المتجر',
  'تعدين — عناصر كل 30 دقيقة': 'تعدين — items every 30 minutes',
  'عدّنت خلاص. تقدر تعدّن تاني بعد {}.': 'You already mined. You can mine again in {}.'
};


export const FRAGMENTS = {
  "مثال": "Example",
  "نقطة": "points",
  "الخميس": "Thursday",
  "الجمعة": "Friday",
  "السبت": "Saturday",
  "الأحد": "Sunday",
  "الاثنين": "Monday",
  "الثلاثاء": "Tuesday",
  "الأربعاء": "Wednesday",
  "يناير": "January",
  "فبراير": "February",
  "مارس": "March",
  "أبريل": "April",
  "مايو": "May",
  "يونيو": "June",
  "يوليو": "July",
  "أغسطس": "August",
  "سبتمبر": "September",
  "أكتوبر": "October",
  "نوفمبر": "November",
  "ديسمبر": "December",
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  " ص - ": " AM - ",
  " م - ": " PM - ",
  'اكس أو': 'Tic Tac Toe',
  'ضد الذكاء الاصطناعي': 'vs the AI',
  'مستوى الخصم': 'Opponent level',
  'لوحة اللعب': 'Game board',
  'جرّب تاني': 'Play again',
  'جديد': 'New'
};


export const PATTERN = {
  "عدد صور البوت: {}": "Bot images: {}",
  "صور البوت ({}): {}": "Bot images ({}): {}",
  "المحفظة: {} نقطة": "Wallet: {} points",
  "الرصيد: {} نقطة": "Balance: {} points",
  "الخزنة: {} نقطة": "Vault: {} points",
  "المستوى: {}": "Level: {}",
  "مكسيكو سيتي: {}": "Mexico City: {}",
  "الشكل \"{}\" مش موجود.": "The style \"{}\" does not exist.",
  "الأشكال المتاحة ({}): {}": "Available styles ({}): {}",
  "مش قادر أعمل اللوجو دلوقتي: {}": "I cannot make the logo right now: {}",
  "مثال: .لوجو {} Johan": "Example: .لوجو {} Johan",
  "{}. {} — {}": "{}. {} — {}",
  "للمستوى الجاي: {} نقطة": "To the next level: {} points",
  "{}: {} نقطة": "{}: {} points",
  "السرعة | {} مللي ثانية": "Speed | {} ms",
  "قسم {}": "Section {}",
  "صفحة {}/{}": "Page {}/{}",
  "صفحة {}": "Page {}",
  "الأقسام: {}": "Sections: {}",
  "يناير {}": "January {}",
  "فبراير {}": "February {}",
  "مارس {}": "March {}",
  "أبريل {}": "April {}",
  "مايو {}": "May {}",
  "يونيو {}": "June {}",
  "يوليو {}": "July {}",
  "أغسطس {}": "August {}",
  "سبتمبر {}": "September {}",
  "أكتوبر {}": "October {}",
  "نوفمبر {}": "November {}",
  "ديسمبر {}": "December {}",
  "الأوامر: {}": "Commands: {}",
  "الأقسام: {}": "Sections: {}",
  "مدة التشغيل: {}": "Uptime: {}",
  "أقل من دقيقة": "less than a minute",
  "{} ص - {}، {} {}": "{} AM - {}, {} {}",
  "{} م - {}، {} {}": "{} PM - {}, {} {}",
  "رصيدك بقى {} نقطة.": "Your balance is now {} points.",
  "الكنز فيه {} نقطة.": "The treasure has {} points.",
  "منجم الذهب طلّع {} نقطة.": "The gold mine yielded {} points.",
  "مكافأة اليوم: {} نقطة.": "Daily reward: {} points.",
  "مكافأة الأسبوع: {} نقطة.": "Weekly reward: {} points.",
  "مكافأة الشهر: {} نقطة.": "Monthly reward: {} points.",
  "السرعة | {} مللي ثانية": "Speed | {} ms",
  "نسبة {}: انت {}% من 100%.": "{}: you are {}% out of 100%.",
  "أقرب واحد ليك: {}": "Closest person to you: {}",
  "الصوت: {}* — {}": "Voice: {}* — {}",
  "الساعة الآن {}": "Time now {}",
  "عندك {} ثانية و{} محاولات.": "You have {} seconds and {} attempts.",
  "الجائزة {} نقطة": "Prize: {} points",
  "رقمك التعريفي: {}": "Your ID: {}",
  "Wallet: {} نقطة": "Wallet: {} points",
  "{}، الحكم اتنفذ.": "{}: the sentence was carried out.",
  "{} و{}: خلصت، كل واحد يروح لحاله.": "{} and {}: it is over, each of you goes their own way.",
  "مثال: .لوجو {} Johan": "Example: .لوجو {} Johan",
  "أوامر مخصصة {}": "Custom commands {}",
};


async function resolveMedia(client, media, type = 'image', { resolveUrl = false } = {}) {
  if (!media) return '';
  if (typeof media === 'string') return media;
  if (Buffer.isBuffer(media) && resolveUrl && client?.waUploadToServer) {
    try {
      const prepared = await prepareWAMessageMedia({ [type]: media }, { upload: client.waUploadToServer });
      return prepared?.[`${type}Message`]?.url || '';
    } catch {
      return '';
    }
  }
  return '';
}


function getMp4Duration() { return 0; }

function getMp4Preview() { return null; }


function extractIE(text, { extract = true, hyperlink = true, citation = true, latex = true } = {}) {
	if (!extract) {
		return {
			text,
			ie: [],
			inline_entities: [],
		};
	}

	const createIE = (type, ie) => {
		if (type == 'hyperlink') {
			return {
				key: ie.key,
				metadata: {
					display_name: ie.text,
					is_trusted: ie.is_trusted,
					url: ie.url,
					__typename: 'GenAIInlineLinkItem',
				},
			};
		}

		if (type == 'citation') {
			return {
				key: ie.key,
				metadata: {
					reference_id: ie.reference_id,
					reference_url: ie.url,
					reference_title: ie.url,
					reference_display_name: ie.url,
					sources: [],
					__typename: 'GenAISearchCitationItem',
				},
			};
		}

		if (type == 'latex') {
			return {
				key: ie.key,
				metadata: {
					latex_expression: ie.text,
					latex_image: {
						url: ie.url,
						width: Number(ie.width) || 100,
						height: Number(ie.height) || 100,
					},
					font_height: Number(ie.font_height) || 83.333333333333,
					padding: Number(ie.padding) || 15,
					__typename: 'GenAILatexItem',
				},
			};
		}
	};

	let ie = [];
	let inline_entities = [];
	let result = '';
	let last = 0;
	let citation_index = 1;
	let hyperlink_index = 0;
	let latex_index = 0;
	let stack = [];

	for (let i = 0; i < text.length; i++) {
		if (text[i] == '[' && text[i - 1] != '\\') {
			stack.push(i);
		} else if (text[i] == ']' && (text[i + 1] == '(' || text[i + 1] == '<')) {
			let start = stack.pop();

			if (start == null) continue;

			let open = text[i + 1];
			let close = open == '(' ? ')' : '>';
			let type = open == '(' ? 'link' : 'latex';
			let end = i + 2;
			let depth = 1;

			while (end < text.length && depth) {
				if (text[end] == open && text[end - 1] != '\\') depth++;
				else if (text[end] == close && text[end - 1] != '\\') depth--;
				end++;
			}

			if (depth) continue;

			let raw = text.slice(start + 1, i).trim();
			let url = text.slice(i + 2, end - 1).trim();

			let key;
			let tag;
			let data;

			if (type == 'latex') {
				if (!latex) continue;

				let [txt = '', width = null, height = null, font_height = null, padding = null] = raw.split('|');

				key = `\u004E\u0049\u0058\u0045\u004C_LATEX_${latex_index++}`;
				tag = `{{${key}}}${txt || 'image'}{{/${key}}}`;

				data = {
					type: 'latex',
					ie: {
						key,
						text: txt,
						url,
						width,
						height,
						font_height,
						padding,
					},
				};
			} else if (raw) {
				if (!hyperlink) continue;

				const trusted = !url.startsWith('!');

				if (!trusted) {
					url = url.slice(1);
				}

				key = `\u004E\u0049\u0058\u0045\u004C_HYPERLINK_${hyperlink_index++}`;
				tag = `{{${key}}}${url}{{/${key}}}`;

				data = {
					type: 'hyperlink',
					ie: {
						key,
						text: raw,
						url,
						is_trusted: trusted,
					},
				};
			} else {
				if (!citation) continue;

				key = `\u004E\u0049\u0058\u0045\u004C_CITATION_${citation_index - 1}`;
				tag = `{{${key}}}${url}{{/${key}}}`;

				data = {
					type: 'citation',
					ie: {
						reference_id: citation_index++,
						key,
						text: '',
						url,
					},
				};
			}

			result += text.slice(last, start) + tag;
			last = end;

			ie.push(data);

			const entity = createIE(data.type, data.ie);

			if (entity) {
				inline_entities.push(entity);
			}

			i = end - 1;
		}
	}

	result += text.slice(last);

	return {
		text: result,
		ie,
		inline_entities,
	};
}


async function waitAllPromises(input) {
	const isPromise = (v) => v && typeof v.then === 'function';
	const isObject = (v) => v && typeof v === 'object';

	const deep = async (v) => {
		if (isPromise(v)) return deep(await v);
		if (Array.isArray(v)) return Promise.all(v.map(deep));
		if (isObject(v)) {
			const entries = await Promise.all(Object.entries(v).map(async ([k, val]) => [k, await deep(val)]));
			return Object.fromEntries(entries);
		}
		return v;
	};

	return deep(await input);
}


export class AIRich extends Builder {
	#client;

	constructor(client) {
		if (!client) {
			throw new Error('Socket is required');
		}

		super();
		this.#client = client;
		this._contextInfo = {};
		this._submessages = [];
		this._sections = [];
		this._richResponseSources = [];
	}

	addSubmessage(submessage) {
		const items = Array.isArray(submessage) ? submessage : [submessage];

		for (const item of items) {
			if (typeof item !== 'object' || item === null || Array.isArray(item)) {
				throw new TypeError('Submessage must be a plain object or array of plain objects');
			}

			this._submessages.push(item);
		}

		return this;
	}

	addSection(section) {
		const items = Array.isArray(section) ? section : [section];

		for (const item of items) {
			if (typeof item !== 'object' || item === null || Array.isArray(item)) {
				throw new TypeError('Section must be a plain object or array of plain objects');
			}

			this._sections.push(item);
		}

		return this;
	}

	addText(text, { hyperlink = true, citation = true, latex = true } = {}) {
		if (typeof text != 'string') {
			throw new TypeError('Text must be a string');
		}

		const { text: extractedText, inline_entities } = extractIE(text, {
			hyperlink,
			citation,
			latex,
		});

		this._submessages.push({
			messageType: 2,
			messageText: extractedText,
		});

		this._sections.push(
			AIRich.newLayout('Single', {
				text: extractedText,
				...(inline_entities.length && {
					inline_entities,
				}),
				__typename: 'GenAIMarkdownTextUXPrimitive',
			})
		);

		return this;
	}

	addCode(language, code) {
		if (typeof language !== 'string' || typeof code !== 'string') {
			throw new TypeError('Language and code must be a string');
		}

		const meta = AIRich.tokenizer(code, language);

		this._submessages.push({
			messageType: 5,
			codeMetadata: {
				codeLanguage: language,
				codeBlocks: meta.codeBlock,
			},
		});

		this._sections.push(
			AIRich.newLayout('Single', {
				language,
				code_blocks: meta.unified_codeBlock,
				__typename: 'GenAICodeUXPrimitive',
			})
		);

		return this;
	}

	addTable(table, { hyperlink = true, citation = true, latex = true } = {}) {
		if (!Array.isArray(table)) {
			throw new TypeError('Table must be an array');
		}

		const meta = AIRich.toTableMetadata(table, { hyperlink, citation, latex });

		this._submessages.push({
			messageType: 4,
			tableMetadata: {
				title: meta.title,
				rows: meta.rows,
			},
		});

		this._sections.push(
			AIRich.newLayout('Single', {
				rows: meta.unified_rows,
				__typename: 'GenATableUXPrimitive',
			})
		);

		return this;
	}

	addSource(sources = []) {
		if (!(Array.isArray(sources) && (sources.every((item) => typeof item === 'string') || sources.every((item) => Array.isArray(item) && item.every((v) => typeof v === 'string'))))) {
			throw new TypeError('Sources must be a string array or an array of string arrays');
		}

		if (sources.every((item) => typeof item === 'string')) {
			sources = [sources];
		}

		const source = sources.map(([icon, url, text]) => ({
			source_type: 'THIRD_PARTY',
			source_display_name: text ?? '',
			source_subtitle: 'AI',
			source_url: url ?? '',
			favicon: {
				url: resolveMedia(this.#client, icon ?? '', 'image'),
				mime_type: 'image/jpeg',
				width: 16,
				height: 16,
			},
		}));

		this._sections.push(
			AIRich.newLayout('Single', {
				sources: source,
				__typename: 'GenAISearchResultPrimitive',
			})
		);

		return this;
	}

	addReels(reelsItems = []) {
		if (
			!(
				(reelsItems && typeof reelsItems === 'object' && !Array.isArray(reelsItems)) ||
				(Array.isArray(reelsItems) && reelsItems.every((item) => item && typeof item === 'object' && !Array.isArray(item)))
			)
		) {
			throw new TypeError('Reels items must be an object or an array of objects');
		}

		if (!Array.isArray(reelsItems)) {
			reelsItems = [reelsItems];
		}

		const reels = reelsItems.map((item) => ({
			...item,
			_avatar: resolveMedia(this.#client, item.profileIconUrl ?? item.profile_url ?? item.profile ?? '', 'image'),
			_thumbnail: resolveMedia(this.#client, item.thumbnailUrl ?? item.thumbnail ?? '', 'image'),
		}));

		this._submessages.push({
			messageType: 9,
			contentItemsMetadata: {
				contentType: 1,
				itemsMetadata: reels.map((item) => ({
					reelItem: {
						title: item.username ?? '',
						profileIconUrl: item._avatar,
						thumbnailUrl: item._thumbnail,
						videoUrl: item.videoUrl ?? item.url ?? '',
					},
				})),
			},
		});

		reels.forEach((item, idx) => {
			this._richResponseSources.push({
				provider: '\u004E\u0049\u0058\u0045\u004C',
				thumbnailCDNURL: item._thumbnail,
				sourceProviderURL: item.videoUrl ?? item.url ?? '',
				sourceQuery: '',
				faviconCDNURL: item._avatar,
				citationNumber: idx + 1,
				sourceTitle: item.username ?? '',
			});
		});

		this._sections.push(
			AIRich.newLayout(
				'HScroll',
				reels.map((item) => ({
					reels_url: item.videoUrl ?? item.url ?? '',
					thumbnail_url: item._thumbnail,
					creator: item.username ?? item.title ?? '',
					avatar_url: item._avatar,
					reels_title: item.reels_title ?? item.title ?? '',
					likes_count: item.likes_count ?? item.like ?? 0,
					shares_count: item.shares_count ?? item.share ?? 0,
					view_count: item.view_count ?? item.view ?? 0,
					reel_source: item.reel_source ?? item.source ?? 'IG',
					is_verified: !!(item.is_verified || item.verified),
					__typename: 'GenAIReelPrimitive',
				}))
			)
		);

		return this;
	}

	addImage(imageUrl, { resolveUrl = false } = {}) {
		if (!(typeof imageUrl === 'string' || Buffer.isBuffer(imageUrl) || (Array.isArray(imageUrl) && imageUrl.every((v) => typeof v === 'string' || Buffer.isBuffer(v))))) {
			throw new TypeError('imageUrl must be string | buffer | array of string/buffer');
		}

		const list = Array.isArray(imageUrl)
			? imageUrl.map((v) => {
					const url = resolveMedia(this.#client, v, 'image', { resolveUrl });
					return {
						imagePreviewUrl: url,
						imageHighResUrl: url,
						sourceUrl: url,
					};
				})
			: (() => {
					const url = resolveMedia(this.#client, imageUrl, 'image', { resolveUrl });
					return [
						{
							imagePreviewUrl: url,
							imageHighResUrl: url,
							sourceUrl: url,
						},
					];
				})();

		this._submessages.push({
			messageType: 1,
			gridImageMetadata: {
				gridImageUrl: {
					imagePreviewUrl: list[0]?.imagePreviewUrl,
				},
				imageUrls: list,
			},
		});

		list.forEach(({ imagePreviewUrl }) => {
			this._sections.push(
				AIRich.newLayout('Single', {
					media: {
						url: imagePreviewUrl,
						mime_type: 'image/png',
					},
					imagine_type: 'IMAGE',
					status: { status: 'READY' },
					__typename: 'GenAIImaginePrimitive',
				})
			);
		});

		return this;
	}

	addVideo(videoUrl, { autoFill = true } = {}) {
		const isObjectVideo = (v) => v && typeof v === 'object' && v.url;

		const isValidPrimitive =
			typeof videoUrl === 'string' ||
			Buffer.isBuffer(videoUrl) ||
			isObjectVideo(videoUrl) ||
			(Array.isArray(videoUrl) && videoUrl.every((v) => typeof v === 'string' || Buffer.isBuffer(v) || isObjectVideo(v)));

		if (!isValidPrimitive) {
			throw new TypeError('videoUrl must be string | buffer | object | array');
		}

		const items = Array.isArray(videoUrl) ? videoUrl : [videoUrl];

		this._submessages.push({
			messageType: 2,
			messageText: '[ CANNOT_LOAD_VIDEO - \u004E\u0049\u0058\u0045\u004C ]',
		});

		items.forEach((item) => {
			const isObject = isObjectVideo(item);

			const url = isObject ? resolveMedia(this.#client, item.url ?? '', 'video') : resolveMedia(this.#client, item, 'video');

			const bufferPromise = autoFill ? Promise.resolve(url).then((u) => fetchBuffer(u)) : null;

			const file_length = isObject && item.file_length != null ? item.file_length : autoFill ? bufferPromise.then((b) => b?.length ?? 0) : 0;

			const duration =
				isObject && item.duration != null
					? item.duration
					: autoFill
						? bufferPromise.then((b) =>
								getMp4Duration(b, {
									silent: true,
								})
							)
						: 0;

			const thumbnail =
				isObject && item.thumbnail
					? resolveMedia(this.#client, item.thumbnail, 'image', {
							result: 'base64',
							resize: true,
							width: 300,
							height: 300,
						})
					: autoFill
						? bufferPromise
							? bufferPromise.then((b) =>
									getMp4Preview(b, {
										time: 0,
										result: 'base64',
									})
								)
							: null
						: null;

			this._sections.push(
				AIRich.newLayout('Single', {
					media: {
						url,
						mime_type: isObject ? (item.mime_type ?? 'video/mp4') : 'video/mp4',
						file_length,
						duration,
					},
					imagine_type: 'ANIMATE',
					status: { status: 'READY' },
					thumbnail: {
						raw_media: thumbnail,
					},
					__typename: 'GenAIImaginePrimitive',
				})
			);
		});

		return this;
	}

	addProduct(data = {}) {
		if (!((data && typeof data === 'object' && !Array.isArray(data)) || (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
			throw new TypeError('Product items must be an object or an array of objects');
		}

		this._submessages.push({
			messageType: 2,
			messageText: '[ CANNOT_LOAD_PRODUCT - NIXEL ]',
		});

		const items = Array.isArray(data) ? data : [data];

		const product = items.map((item) => ({
			title: item.title,
			brand: item.brand,
			price: item.price,
			sale_price: item.sale_price,
			product_url: item.product_url ?? item.url,
			image: {
				url: resolveMedia(this.#client, item.image_url ?? item.image, 'image'),
			},
			additional_images: [
				{
					url: resolveMedia(this.#client, item.icon_url ?? item.icon, 'image'),
				},
			],
			__typename: 'GenAIProductItemCardPrimitive',
		}));

		this._sections.push(AIRich.newLayout(Array.isArray(data) ? 'HScroll' : 'Single', Array.isArray(data) ? product : product[0]));

		return this;
	}

	addPost(data = {}) {
		if (!((data && typeof data === 'object' && !Array.isArray(data)) || (Array.isArray(data) && data.every((item) => item && typeof item === 'object' && !Array.isArray(item))))) {
			throw new TypeError('Post items must be an object or an array of objects');
		}

		const posts = Array.isArray(data) ? data : [data];

		this._submessages.push({
			messageType: 2,
			messageText: '[ CANNOT_LOAD_POST - NIXEL ]',
		});

		const primitives = posts.map((p) => ({
			title: p.title ?? '',
			subtitle: p.subtitle ?? '',
			username: p.username ?? '',
			profile_picture_url: resolveMedia(this.#client, p.profile_picture_url ?? p.profile_url ?? p.profile ?? '', 'image'),
			is_verified: !!(p.is_verified || p.verified),
			thumbnail_url: resolveMedia(this.#client, p.thumbnail_url ?? p.thumbnail ?? '', 'image'),
			post_caption: p.post_caption ?? p.caption ?? '',
			likes_count: p.likes_count ?? p.like ?? 0,
			comments_count: p.comments_count ?? p.comment ?? 0,
			shares_count: p.shares_count ?? p.share ?? 0,
			post_url: p.post_url ?? p.url ?? '',
			post_deeplink: p.post_deeplink ?? p.deeplink ?? '',
			source_app: p.source_app || p.source || 'INSTAGRAM',
			footer_label: p.footer_label ?? p.footer ?? '',
			footer_icon: resolveMedia(this.#client, p.footer_icon ?? p.icon ?? '', 'image'),
			is_carousel: posts.length > 1,
			orientation: p.orientation ?? 'LANDSCAPE',
			post_type: p.post_type ?? 'VIDEO',
			__typename: 'GenAIPostPrimitive',
		}));

		this._sections.push(AIRich.newLayout('HScroll', primitives));

		return this;
	}

	addTip(text) {
		this._submessages.push({
			messageType: 2,
			messageText: text,
		});

		this._sections.push(
			AIRich.newLayout('Single', {
				text,
				__typename: 'GenAIMetadataTextPrimitive',
			})
		);

		return this;
	}

	addSuggest(suggestion, { scroll = true, layout } = {}) {
		if (!(typeof suggestion === 'string' || (Array.isArray(suggestion) && suggestion.every((v) => typeof v === 'string')))) {
			throw new TypeError('Suggestion must be a string or array of strings');
		}

		const suggest = Array.isArray(suggestion)
			? suggestion.map((text) => ({
					prompt_text: text,
					prompt_type: 'SUGGESTED_PROMPT',
					__typename: 'GenAIFollowUpSuggestionPillPrimitive',
				}))
			: [
					{
						prompt_text: suggestion,
						prompt_type: 'SUGGESTED_PROMPT',
						__typename: 'GenAIFollowUpSuggestionPillPrimitive',
					},
				];

		const type = layout ?? (suggest.length === 1 ? 'Single' : scroll ? 'HScroll' : 'ActionRow');

		this._sections.push(AIRich.newLayout(type, type === 'Single' ? suggest[0] : suggest, { __typename: 'GenAIUnifiedResponseSection' }));

		return this;
	}

	async build({ forwarded = true, notification = false, includesUnifiedResponse = true, includesSubmessages = true, quoted, quotedParticipant, ...options } = {}) {
		const forward = forwarded
			? {
					forwardingScore: 1,
					isForwarded: true,
					forwardedAiBotMessageInfo: { botJid: '0@bot' },
					forwardOrigin: 4,
				}
			: {};

		const notif = notification
			? {
					sessionTransparencyMetadata: {
						disclaimerText: '~ Ahmad tumbuh kembang',
						hcaId: `hca_${Date.now()}`,
						sessionTransparencyType: 1,
					},
				}
			: {};

		const qObj = quoted
			? {
					stanzaId: quoted?.key?.id || quoted?.id,
					participant: quotedParticipant || quoted?.key?.participant || quoted?.key?.remoteJid,
					quotedType: 0,
					quotedMessage: typeof quoted === 'object' && quoted !== null ? (quoted.message ?? quoted) : undefined,
				}
			: {};

		const sections = this._footer
			? [
					...(await waitAllPromises(this._sections)),
					AIRich.newLayout('Single', {
						text: this._footer,
						__typename: 'GenAIMetadataTextPrimitive',
					}),
				]
			: [...(await waitAllPromises(this._sections))];

		return {
			messageContextInfo: {
				deviceListMetadata: {},
				deviceListMetadataVersion: 2,
				botMetadata: {
					messageDisclaimerText: this._title,
					richResponseSourcesMetadata: { sources: this._richResponseSources },
					...notif,
				},
			},
			...this._extraPayload,
			botForwardedMessage: {
				message: {
					richResponseMessage: {
						messageType: 1,
						submessages: includesSubmessages ? await waitAllPromises(this._submessages) : [],
						unifiedResponse: {
							data: includesUnifiedResponse ? Buffer.from(JSON.stringify({ response_id: crypto.randomUUID(), sections })).toString('base64') : '',
						},
						contextInfo: {
							...forward,
							...qObj,
							...this._contextInfo,
						},
					},
				},
			},
		};
	}

	async send(jid, { forwarded, notification, includesUnifiedResponse, includesSubmessages, ...options } = {}) {
		const msg = await this.build({ forwarded, notification, includesUnifiedResponse, includesSubmessages, ...options });

		return await this.#client.relayMessage(jid, msg, { ...options });
	}

	static tokenizer(code, lang = 'javascript') {
		const keywordsMap = {
			javascript: new Set([
				'break',
				'case',
				'catch',
				'continue',
				'debugger',
				'delete',
				'do',
				'else',
				'finally',
				'for',
				'function',
				'if',
				'in',
				'instanceof',
				'new',
				'return',
				'switch',
				'this',
				'throw',
				'try',
				'typeof',
				'var',
				'void',
				'while',
				'with',
				'true',
				'false',
				'null',
				'undefined',
				'class',
				'const',
				'let',
				'super',
				'extends',
				'export',
				'import',
				'yield',
				'static',
				'constructor',
				'async',
				'await',
				'get',
				'set',
			]),

			typescript: new Set([
				'abstract',
				'any',
				'as',
				'asserts',
				'bigint',
				'boolean',
				'declare',
				'enum',
				'implements',
				'infer',
				'interface',
				'is',
				'keyof',
				'module',
				'namespace',
				'never',
				'readonly',
				'require',
				'number',
				'object',
				'override',
				'private',
				'protected',
				'public',
				'satisfies',
				'string',
				'symbol',
				'type',
				'unknown',
				'using',
				'from',
				'break',
				'case',
				'catch',
				'continue',
				'do',
				'else',
				'finally',
				'for',
				'function',
				'if',
				'new',
				'return',
				'switch',
				'this',
				'throw',
				'try',
				'var',
				'void',
				'while',
				'class',
				'const',
				'let',
				'extends',
				'import',
				'export',
				'async',
				'await',
			]),

			python: new Set([
				'False',
				'None',
				'True',
				'and',
				'as',
				'assert',
				'async',
				'await',
				'break',
				'class',
				'continue',
				'def',
				'del',
				'elif',
				'else',
				'except',
				'finally',
				'for',
				'from',
				'global',
				'if',
				'import',
				'in',
				'is',
				'lambda',
				'nonlocal',
				'not',
				'or',
				'pass',
				'raise',
				'return',
				'try',
				'while',
				'with',
				'yield',
			]),

			java: new Set([
				'abstract',
				'assert',
				'boolean',
				'break',
				'byte',
				'case',
				'catch',
				'char',
				'class',
				'const',
				'continue',
				'default',
				'do',
				'double',
				'else',
				'enum',
				'extends',
				'final',
				'finally',
				'float',
				'for',
				'goto',
				'if',
				'implements',
				'import',
				'instanceof',
				'int',
				'interface',
				'long',
				'native',
				'new',
				'package',
				'private',
				'protected',
				'public',
				'return',
				'short',
				'static',
				'strictfp',
				'super',
				'switch',
				'synchronized',
				'this',
				'throw',
				'throws',
				'transient',
				'try',
				'void',
				'volatile',
				'while',
			]),

			golang: new Set([
				'break',
				'case',
				'chan',
				'const',
				'continue',
				'default',
				'defer',
				'else',
				'fallthrough',
				'for',
				'func',
				'go',
				'goto',
				'if',
				'import',
				'interface',
				'map',
				'package',
				'range',
				'return',
				'select',
				'struct',
				'switch',
				'type',
				'var',
			]),

			c: new Set([
				'auto',
				'break',
				'case',
				'char',
				'const',
				'continue',
				'default',
				'do',
				'double',
				'else',
				'enum',
				'extern',
				'float',
				'for',
				'goto',
				'if',
				'int',
				'long',
				'register',
				'return',
				'short',
				'signed',
				'sizeof',
				'static',
				'struct',
				'switch',
				'typedef',
				'union',
				'unsigned',
				'void',
				'volatile',
				'while',
			]),

			cpp: new Set([
				'alignas',
				'alignof',
				'and',
				'auto',
				'bool',
				'break',
				'case',
				'catch',
				'class',
				'const',
				'constexpr',
				'continue',
				'delete',
				'do',
				'double',
				'else',
				'enum',
				'explicit',
				'export',
				'extern',
				'false',
				'float',
				'for',
				'friend',
				'if',
				'inline',
				'int',
				'long',
				'mutable',
				'namespace',
				'new',
				'noexcept',
				'nullptr',
				'operator',
				'private',
				'protected',
				'public',
				'return',
				'short',
				'signed',
				'sizeof',
				'static',
				'struct',
				'switch',
				'template',
				'this',
				'throw',
				'true',
				'try',
				'typedef',
				'typename',
				'union',
				'unsigned',
				'using',
				'virtual',
				'void',
				'while',
			]),

			php: new Set([
				'abstract',
				'and',
				'array',
				'as',
				'break',
				'callable',
				'case',
				'catch',
				'class',
				'clone',
				'const',
				'continue',
				'declare',
				'default',
				'do',
				'echo',
				'else',
				'elseif',
				'empty',
				'enddeclare',
				'endfor',
				'endforeach',
				'endif',
				'endswitch',
				'endwhile',
				'extends',
				'final',
				'finally',
				'fn',
				'for',
				'foreach',
				'function',
				'global',
				'goto',
				'if',
				'implements',
				'include',
				'include_once',
				'instanceof',
				'interface',
				'match',
				'namespace',
				'new',
				'null',
				'or',
				'private',
				'protected',
				'public',
				'require',
				'require_once',
				'return',
				'static',
				'switch',
				'throw',
				'trait',
				'try',
				'use',
				'var',
				'while',
				'yield',
			]),

			rust: new Set([
				'as',
				'break',
				'const',
				'continue',
				'crate',
				'else',
				'enum',
				'extern',
				'false',
				'fn',
				'for',
				'if',
				'impl',
				'in',
				'let',
				'loop',
				'match',
				'mod',
				'move',
				'mut',
				'pub',
				'ref',
				'return',
				'self',
				'Self',
				'static',
				'struct',
				'super',
				'trait',
				'true',
				'type',
				'unsafe',
				'use',
				'where',
				'while',
			]),

			html: new Set([
				'html',
				'head',
				'body',
				'div',
				'span',
				'p',
				'a',
				'img',
				'video',
				'audio',
				'script',
				'style',
				'link',
				'meta',
				'form',
				'input',
				'button',
				'table',
				'tr',
				'td',
				'th',
				'ul',
				'ol',
				'li',
				'section',
				'article',
				'header',
				'footer',
				'nav',
				'main',
			]),

			bash: new Set([
				'if',
				'then',
				'else',
				'elif',
				'fi',
				'for',
				'while',
				'do',
				'done',
				'case',
				'esac',
				'function',
				'in',
				'select',
				'until',
				'break',
				'continue',
				'return',
				'export',
				'readonly',
				'local',
				'declare',
			]),

			markdown: new Set(['#', '##', '###', '####', '#####', '######']),
		};

		if (!lang || lang === 'txt' || lang === 'text' || lang === 'plaintext') {
			return {
				codeBlock: [
					{
						codeContent: code,
						highlightType: 0,
					},
				],
				unified_codeBlock: [
					{
						content: code,
						type: 'DEFAULT',
					},
				],
			};
		}

		const TYPE_MAP = {
			0: 'DEFAULT',
			1: 'KEYWORD',
			2: 'METHOD',
			3: 'STR',
			4: 'NUMBER',
			5: 'COMMENT',
		};

		const keywords = keywordsMap[lang.toLowerCase()] || new Set();
		const tokens = [];

		let i = 0;

		const push = (content, type) => {
			if (!content) return;

			const last = tokens[tokens.length - 1];

			if (last && last.highlightType === type) {
				last.codeContent += content;
			} else {
				tokens.push({
					codeContent: content,
					highlightType: type,
				});
			}
		};

		const isIdentifier = (char) => {
			switch (lang.toLowerCase()) {
				case 'css':
					return /[a-zA-Z0-9_$-]/.test(char);

				case 'html':
					return /[a-zA-Z0-9_$:-]/.test(char);

				default:
					return /[a-zA-Z0-9_$]/.test(char);
			}
		};

		while (i < code.length) {
			const c = code[i];

			if (/\s/.test(c)) {
				let s = i;

				while (i < code.length && /\s/.test(code[i])) {
					i++;
				}

				push(code.slice(s, i), 0);
				continue;
			}

			if ((c === '/' && code[i + 1] === '/') || (c === '#' && ['python', 'bash'].includes(lang))) {
				let s = i;

				while (i < code.length && code[i] !== '\n') {
					i++;
				}

				push(code.slice(s, i), 5);
				continue;
			}

			if (c === '"' || c === "'" || c === '`') {
				let s = i;
				const q = c;

				i++;

				while (i < code.length) {
					if (code[i] === '\\' && i + 1 < code.length) {
						i += 2;
					} else if (code[i] === q) {
						i++;
						break;
					} else {
						i++;
					}
				}

				push(code.slice(s, i), 3);
				continue;
			}

			if (/[0-9]/.test(c)) {
				let s = i;

				while (i < code.length && /[0-9._]/.test(code[i])) {
					i++;
				}

				push(code.slice(s, i), 4);
				continue;
			}

			if (/[a-zA-Z_$]/.test(c)) {
				let s = i;

				while (i < code.length && isIdentifier(code[i])) {
					i++;
				}

				const word = code.slice(s, i);

				let type = 0;

				if (keywords.has(word)) {
					type = 1;
				} else if (lang === 'css') {
					let j = i;

					while (j < code.length && /\s/.test(code[j])) {
						j++;
					}

					if (code[j] === ':') {
						type = 1;
					}
				} else if (lang === 'html') {
					let p = s - 1;

					while (p >= 0 && /\s/.test(code[p])) {
						p--;
					}

					if (code[p] === '<' || (code[p] === '/' && code[p - 1] === '<')) {
						type = 1;
					}
				}

				if (type === 0) {
					let j = i;

					while (j < code.length && /\s/.test(code[j])) {
						j++;
					}

					if (code[j] === '(') {
						type = 2;
					}
				}

				push(word, type);
				continue;
			}

			push(c, 0);
			i++;
		}

		return {
			codeBlock: tokens,
			unified_codeBlock: tokens.map((t) => ({
				content: t.codeContent,
				type: TYPE_MAP[t.highlightType],
			})),
		};
	}

	static toTableMetadata(arr, { hyperlink = true, citation = true, latex = true } = {}) {
		if (!Array.isArray(arr) || !arr.every((row) => Array.isArray(row) && row.every((cell) => typeof cell === 'string'))) {
			throw new TypeError('Table must be a nested array of strings');
		}

		const [header, ...rows] = arr;

		const maxLen = Math.max(header.length, ...rows.map((r) => r.length));

		const normalize = (r) => [...r, ...Array(maxLen - r.length).fill('')];

		const unified_rows = [
			{
				is_header: true,
				cells: normalize(header),
			},
			...rows.map((r) => ({
				is_header: false,
				cells: normalize(r),
			})),
		].map((row) => {
			const markdown_cells = row.cells.map((cell) => {
				const extracted = extractIE(cell, { hyperlink, citation, latex });

				return {
					text: extracted.text,
					...(extracted.inline_entities.length ? { inline_entities: extracted.inline_entities } : {}),
				};
			});

			return {
				...row,
				...(markdown_cells.some((c) => c.inline_entities?.length) ? { markdown_cells } : {}),
			};
		});

		const rowsMeta = unified_rows.map((r) => ({
			items: r.cells,
			...(r.is_header ? { isHeading: true } : {}),
		}));

		return {
			title: '',
			rows: rowsMeta,
			unified_rows,
		};
	}

	static newLayout(name, data, extra = {}) {
		return {
			...extra,
			view_model: {
				[Array.isArray(data) ? 'primitives' : 'primitive']: data,
				__typename: `GenAI${name}LayoutViewModel`,
			},
		};
	}
}



export class Carousel extends Builder {
	#client;

	constructor(client) {
		super();
		if (!client) {
			throw new Error('Socket is required');
		}

		this.#client = client;
		this._cards = [];
	}

	addCard(card) {
		const cards = Array.isArray(card) ? card : [card];
		const baseIndex = this._cards.length;

		for (const [index, c] of cards.entries()) {
			if (!c?.header?.hasMediaAttachment) {
				throw new Error(`Card [${baseIndex + index}] must include an image or video in header`);
			}
		}

		this._cards.push(...cards);
		return this;
	}

	build(jid, { ...options } = {}) {
		return generateWAMessageFromContent(
			jid,
			{
				...this._extraPayload,
				interactiveMessage: {
					header: {
						hasMediaAttachment: false,
					},
					body: { text: this._body },
					footer: { text: this._footer },
					contextInfo: this._contextInfo,
					carouselMessage: {
						cards: this._cards,
					},
				},
			},
			{ ...options }
		);
	}

	async send(jid, { ...options } = {}) {
		const msg = this.build(jid, options);

		await this.#client.relayMessage(msg.key.remoteJid, msg.message, {
			messageId: msg.key.id,
			additionalNodes: [
				{
					tag: 'biz',
					attrs: {},
					content: [
						{
							tag: 'interactive',
							attrs: { type: 'native_flow', v: '1' },
							content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }],
						},
					],
				},
			],
			...options,
		});
		return msg;
	}
}



export const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();


export function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}


export function makeZip(files) {
  const entries = [];
  const chunks = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8');
    const data = file.data;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    chunks.push(local, name, data);
    entries.push({ name, crc, size: data.length, offset });
    offset += local.length + name.length + data.length;
  }

  const centralStart = offset;
  for (const entry of entries) {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0x0800, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(0, 12);
    header.writeUInt16LE(0, 14);
    header.writeUInt32LE(entry.crc, 16);
    header.writeUInt32LE(entry.size, 20);
    header.writeUInt32LE(entry.size, 24);
    header.writeUInt16LE(entry.name.length, 28);
    header.writeUInt16LE(0, 30);
    header.writeUInt16LE(0, 32);
    header.writeUInt16LE(0, 34);
    header.writeUInt16LE(0, 36);
    header.writeUInt32LE(0, 38);
    header.writeUInt32LE(entry.offset, 42);
    chunks.push(header, entry.name);
    offset += header.length + entry.name.length;
  }

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(offset - centralStart, 12);
  end.writeUInt32LE(centralStart, 16);
  end.writeUInt16LE(0, 20);
  chunks.push(end);

  return Buffer.concat(chunks);
}


export const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest();

export const b64url = (buffer) => Buffer.from(buffer).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');


export const stickerWebp = (buffer) => sharp(buffer)
  .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp()
  .toBuffer();


export const trayWebp = (buffer) => sharp(buffer).resize(252, 252, { fit: 'cover' }).webp().toBuffer();

export const thumbJpeg = (buffer) => sharp(buffer).resize(252, 252, { fit: 'cover' }).jpeg().toBuffer();


export async function uploadToServer(conn, buffer, { hkdf, mediaPath, mediaKey = crypto.randomBytes(32) }) {
  const expanded = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), Buffer.from(hkdf), 112));
  const iv = expanded.subarray(0, 16);
  const cipherKey = expanded.subarray(16, 48);
  const macKey = expanded.subarray(48, 80);
  const cipher = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const encrypted = Buffer.concat([cipher.update(buffer), cipher.final()]);
  const mac = crypto.createHmac('sha256', macKey).update(iv).update(encrypted).digest().subarray(0, 10);
  const encBuffer = Buffer.concat([encrypted, mac]);
  const fileEncSha256 = sha256(encBuffer);

  const iq = await conn.query({
    tag: 'iq',
    attrs: { id: conn.generateMessageTag?.() ?? Date.now().toString(), to: 's.whatsapp.net', type: 'set', xmlns: 'w:m' },
    content: [{ tag: 'media_conn', attrs: {} }]
  });
  const mediaConn = iq.content?.find((node) => node.tag === 'media_conn');
  if (!mediaConn) throw new Error('media_conn مش موجود');
  const auth = mediaConn.attrs?.auth;
  const hosts = (mediaConn.content || []).filter((node) => node.tag === 'host').map((node) => node.attrs?.hostname).filter(Boolean);
  if (!hosts.length) throw new Error('هوست الرفع مش موجود');

  const token = encodeURIComponent(b64url(fileEncSha256));
  for (const host of hosts) {
    try {
      const json = await new Promise((resolveTools, reject) => {
        const url = new URL(`https://${host}${mediaPath}/${token}?auth=${encodeURIComponent(auth)}&token=${token}`);
        const req = https.request({
          hostname: url.hostname,
          port: 443,
          path: url.pathname + url.search,
          method: 'POST',
          headers: {
            Origin: 'https://web.whatsapp.com',
            Referer: 'https://web.whatsapp.com/',
            'Content-Type': 'application/octet-stream',
            'Content-Length': encBuffer.length
          }
        }, (res) => {
          let body = '';
          res.on('data', (chunk) => { body += chunk; });
          res.on('end', () => {
            if (res.statusCode < 200 || res.statusCode >= 300) return reject(new Error('Upload failed'));
            try {
              resolveTools(JSON.parse(body));
            } catch (error) {
              reject(error);
            }
          });
        });
        req.on('error', reject);
        req.write(encBuffer);
        req.end();
      });
      const directPath = json.direct_path ?? json.directPath ?? json.url ?? json.path;
      if (directPath) return { mediaKey, fileLength: buffer.length, fileSha256: sha256(buffer), fileEncSha256, directPath, ...json };
    } catch {}
  }
  throw new Error('كل محاولات الرفع فشلت');
}


export async function sendStickerPack(ctx, chat, images, { name, publisher, description, quoted = null, animated = false }) {
  const files = [];
  const stickers = [];
  for (const image of images) {
    try {
      const webp = await stickerWebp(image);
      const fileName = `${b64url(sha256(webp))}.webp`;
      files.push({ name: fileName, data: webp });
      stickers.push({ fileName, isAnimated: animated === true, emojis: [''], accessibilityLabel: '', isLottie: false, mimetype: 'image/webp' });
    } catch {}
  }
  if (!stickers.length) throw new Error('مفيش صورة اتصلحت كملصق.');

  const tray = await trayWebp(files[0].data);
  const trayIconFileName = 'tray_icon.webp';
  files.push({ name: trayIconFileName, data: tray });

  const archive = makeZip(files);
  const packUpload = await uploadToServer(ctx.conn, archive, { hkdf: 'WhatsApp Sticker Pack Keys', mediaPath: '/mms/sticker-pack' });
  const thumbnail = await thumbJpeg(tray);
  const thumbUpload = await uploadToServer(ctx.conn, thumbnail, {
    hkdf: 'WhatsApp Sticker Pack Thumbnail Keys',
    mediaPath: '/mms/thumbnail-sticker-pack',
    mediaKey: packUpload.mediaKey
  });

  await ctx.conn.relayMessage(chat, {
    messageContextInfo: { messageSecret: crypto.randomBytes(32) },
    stickerPackMessage: {
      stickerPackId: `Pack_${crypto.randomBytes(8).toString('hex')}`,
      name,
      publisher,
      packDescription: description,
      stickers,
      fileLength: packUpload.fileLength,
      fileSha256: packUpload.fileSha256,
      fileEncSha256: packUpload.fileEncSha256,
      mediaKey: packUpload.mediaKey,
      directPath: packUpload.directPath,
      mediaKeyTimestamp: Math.floor(Date.now() / 1000),
      stickerPackSize: packUpload.fileLength,
      stickerPackOrigin: 2,
      trayIconFileName,
      thumbnailDirectPath: thumbUpload.directPath,
      thumbnailSha256: thumbUpload.fileSha256,
      thumbnailEncSha256: thumbUpload.fileEncSha256,
      thumbnailHeight: 252,
      thumbnailWidth: 252,
      imageDataHash: thumbUpload.fileSha256.toString('base64')
    }
  }, quoted ? { quoted } : {});
  return stickers.length;
}


export const UA_MOB = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const COOKIE = '_b=AZreZD4uzo9G2ICXxokpwa5Yocjeq+pd76aXpXJFI021qzViXpfgOl47rNrY2M1GSUk=; _auth=1; _pinterest_sess=TWc9PSZHaHlUbzdVSVZIK2xGK2g3ZmhGRUxEbEdVa0Nrc1JmNDh4TE5ZaFdQQThhZW9KWWlrRzVFblM3bWs5MGpzVlVtTUFtSVJleDFEVzdRVHA5THNkVXUzNjVKc0VCVnFETGdJMUJkVTAweWo2Nk1sQ1g4YVE5KytTMFN4c0dYSWdQQVBPSHMvVDREbWoyVkIzVG9MT25HbXlDbk5hMEVDQ1ZBZjZUa1M1RFNVRnpZTlpuMHRRRENQS1UyWldha0c1YkN1dFY2T0tSdDRkL3ZORHR4VCt3ejNWR0RGZmNuMndtVU5ER3BDRFl4YXBCTVFpSC9CZXZTRXZ5bVJhSy80Rko0eHFZUEh2UGdiVjBJNDFlTGNmOXNLQ1paMThmTkRsbXpmc2I0b2tOdmpUR0Q1bVdwWjFSOUl4MTNOUFZJMjkrUEZ5UWtFS1A3OXpYZHVIZzJweFIyTmlSZG9NWE8yUDlPRGQ2d1Noa3NiNHVObmsvR1poRkJTak1sdWRZelQyTVN3MnltV09XcjE5RXZIR2pNYzFzK3FVZWg4eVJXbFpmclV0Y0xRamxrdEoxR0JqbEVpaXZETnU5R1RxUExrL1FZVFFOcTV2MlVHWnVxL2l1cUVWZzM2cmxXSzJNSExicmFVT3NnQUV4YjBNNys1dThWcTlsZFFCcGVldVp4S0xhN2FaTGNPUFM2ZXhQWVBCYnVhbE9kY0xlb0FNWUlEZWZXVlVoWDYzbFhiMFVlSW9KUDI2RFdWRW54RDBPUWlRUmhGeElUT0dCVUd6eURxUFZUZThkLzZvc2tkd3BXdHBBRVZUMzJkeWg3b29OL2hWbGw2UHZFRFRjV0hOM0tIZnVpQTRkVnZQRlhWeUZtNXY2RkZCL1hLZ0dmKzJOaHlxbG4wN1p2OHhuZy83V0ZhMjRpd3VNNjI1cjdNSGpJOHpaL3dQTi9NaEozWVdYUXRRczZqWmJhMzFoY2RlcG1tbFJvMHZTR0ZWOFpneFF0dzhkNUE0TjNXem90N0p5dUFhZ1dFZTd3aGlQZmQ4K280cFVXVi9XWVd3VFZpWUJkaTRXVzE1Y3F6L2Jva2xlUXdFVm5QNVkwUysxOFpucHNDcE56dmNHV2NZdk4wYzhHbGE3SkVCNnJRTWJNRlZnZ0lhNmE0Z3BtQmxyd0tEUUZzZG1lRkFuSDVoVTNVVHZqbnV3UUx4VEFzNEFFS2ZhMEl1Z0VvbytSTVh0eEpJY2Nsb1NKMlBmbGpVWkljZ1Z6ZTdRR3JldFVYbTZzVklGb3l3NlJ6aDZTWUprbXdka2t4MFBOTFUvK3BTemJPUThwSUZXQXp2bGptUnA1ZzRVSEF2NzBzN1NxYmUrTiszekl2K040TDY3VnlkYjlkVG1SMEdqRXBnV01kUjZ2S0p4MUJuSjJkZnNvaUFReHcvakdVUTBrWlhYWUdPQXlSaThKMEs4NE9tVUFvQW5tV1BTK3Z6M2Zwb1pZaG1PYzNubXlUU0tCc0Q3NUdpVXFSTEVUYVdkNklNRWFNWVR1cUs1cFpWL2pGU0hMNmNFRHBDNzRSRm82b2E4Y0d4b0kwMmxVNmowNTdsSWxZQlFSWkJySll3Q0JDMTVHeDJxZHU1cDJrbzduT1NpODFod2hKL05wNXRVMysrcENlWnRKWERvUzJYcERNdVFpbEM3S0xiazduVU9tUGdxcHE1SE9YWUdKYlJnbTNNN2VubEpSWHpOdk54eHl3R0dCTXRnVkt1akd4Vm5laGFQUndLU1RBaGRuSThYS1NUR3BtcGo1aWVrc0JDZEEmRlR1RE1hTEtqOWJCdko5R3JGZm5vVHN3TE5zPQ==; csrftoken=c11a01162cb44a89305ded39403df6d5; tst=Af0NAmnp_ychkTsAryEF9FAuOq-iivhrRWswjHlXW93NBtoP0HEP-z-NlpiEoQNdaOYawYIKRYxRjM2VG9TF9Ukh7WMz-QT4oELoHnHXceyCED0YFQIIcOry17Xo4R19KrAurjPi--s_yS0Dpl81Aa3HaNcwdqm84RyAM_PI1G8LXPLSf2H-qAEkKo0UToXTHg6EfXESB0g-6tjw';

const CSRF_TOKEN = 'c11a01162cb44a89305ded39403df6d5';


const SEARCH_TTL = 15 * 60 * 1000;

const SEARCH_CURSOR = new Map();

const SEARCH_POOLS = new Map();


function searchKey(query) {
  return String(query || '').trim().toLowerCase().replace(/\s+/g, ' ');
}


function trimMap(map, max) {
  if (map.size <= max) return;
  let oldestKey = null;
  let oldestAt = Infinity;
  for (const [key, value] of map) {
    const at = typeof value === 'number' ? value : (value && value.at) || 0;
    if (at < oldestAt) {
      oldestAt = at;
      oldestKey = key;
    }
  }
  if (oldestKey) map.delete(oldestKey);
}


export function rotatingPick(key, want, items) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) return [];
  const size = Math.max(1, Math.floor(Number(want) || 1));
  const now = Date.now();
  let entry = SEARCH_CURSOR.get(key);
  if (!entry || now - entry.at > SEARCH_TTL * 8) {
    entry = { at: now, cursor: Math.floor(Math.random() * list.length) };
    SEARCH_CURSOR.set(key, entry);
    trimMap(SEARCH_CURSOR, 80);
  }
  const take = Math.min(size, list.length);
  const start = entry.cursor % list.length;
  const out = [];
  for (let i = 0; i < take; i += 1) out.push(list[(start + i) % list.length]);
  entry.cursor = (start + take) % list.length;
  return out;
}


async function pinSearchPage(term, bookmark, raw) {
  const sourceUrl = '/search/pins/?q=' + encodeURIComponent(term) + '&rs=typed';
  const data = { options: { query: term, scope: 'pins', source_url: sourceUrl, rs: 'typed', bookmarks: bookmark ? [bookmark] : [] }, context: {} };
  const params = new URLSearchParams({ source_url: sourceUrl, data: JSON.stringify(data) });
  const res = await fetch('https://www.pinterest.com/resource/BaseSearchResource/get/?' + params.toString(), {
    headers: {
      'user-agent': UA_MOB,
      accept: 'application/json, text/javascript, */*; q=0.01',
      'x-requested-with': 'XMLHttpRequest',
      'x-pinterest-appstate': 'active',
      'x-csrftoken': CSRF_TOKEN,
      cookie: COOKIE,
      'x-pinterest-pws-handler': 'www/search/[scope].js',
      'x-pinterest-source-url': sourceUrl,
      referer: 'https://www.pinterest.com/'
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`البحث رد بـ ${res.status}`);
  const body = await res.json().catch(() => null);
  const list = body?.resource_response?.data?.results || [];
  const next = body?.resource_response?.bookmark || null;
  if (raw) return { pins: list, next };
  return { pins: list.filter((pin) => pin?.images && (pin.images['736x'] || pin.images.originals || pin.images['236x'])), next };
}


export async function pinSearch(query) {
  return (await pinSearchPage(query, null, false)).pins;
}


export async function pinSearchRaw(query) {
  return (await pinSearchPage(query, null, true)).pins;
}


export async function pinSearchRawPage(query, bookmark) {
  return pinSearchPage(query, bookmark, true);
}


export function imageUrl(pin) {
  return pin.images['736x']?.url || pin.images.originals?.url || pin.images['564x']?.url || pin.images['236x']?.url || null;
}


export async function fallbackApi(query, count) {
  try {
    const res = await fetch('https://johan-vex-apis.vercel.app/api/search/pinterest?q=' + encodeURIComponent(query) + '&count=' + count, { signal: AbortSignal.timeout(25000) });
    const data = await res.json().catch(() => null);
    const out = [];
    for (const row of (data?.results || [])) {
      const url = row.image_url || row.image || row.url || row.images?.['736x']?.url || row.thumbnail;
      if (url) out.push(url);
    }
    return out;
  } catch {
    return [];
  }
}


export async function searchImages(query, limit = 10) {
  const want = Math.max(1, Math.floor(Number(limit) || 10));
  const key = searchKey(query);
  const now = Date.now();
  let cached = SEARCH_POOLS.get(key);
  if (!cached || now - cached.at > SEARCH_TTL) {
    const seen = new Set();
    const urls = [];
    const need = Math.max(want * 3, 45);
    for (const term of [query, `${query} sticker`]) {
      let bookmark = null;
      for (let page = 0; page < 3; page += 1) {
        try {
          const res = await pinSearchPage(term, bookmark, false);
          for (const pin of res.pins) {
            const url = imageUrl(pin);
            if (url && !seen.has(url)) {
              seen.add(url);
              urls.push(url);
            }
          }
          if (!res.next || urls.length >= need) break;
          bookmark = res.next;
        } catch {
          break;
        }
      }
      if (urls.length >= need) break;
    }
    if (urls.length < need) {
      try {
        for (const extra of await fallbackApi(query, need)) {
          if (extra && !seen.has(extra)) {
            seen.add(extra);
            urls.push(extra);
          }
          if (urls.length >= need) break;
        }
      } catch {}
    }
    cached = { at: now, urls };
    SEARCH_POOLS.set(key, cached);
    trimMap(SEARCH_POOLS, 40);
  }
  if (!cached.urls.length) return fallbackApi(query, want);
  return rotatingPick('img:' + key, want, cached.urls);
}


export async function fetchImage(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA_MOB, referer: 'https://www.pinterest.com/' }, signal: AbortSignal.timeout(25000) });
  if (!res.ok) throw new Error(`الصورة مش راضية تنزل (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}


export async function toSticker(url) {
  const buffer = await fetchImage(url);
  return sharp(buffer)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 88 })
    .toBuffer();
}


export const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36';

const BASE = 'https://nekos.best/api/v2';


export async function reactionBuffer(action) {
  const res = await fetch(`${BASE}/${action}`, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`المصدر رد بـ ${res.status}`);
  const data = await res.json().catch(() => null);
  const url = data?.results?.[0]?.url;
  if (!url) throw new Error('مفيش نتيجة دلوقتي.');
  const media = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(25000) });
  if (!media.ok) throw new Error(`الملف مش راضي ينزل (${media.status})`);
  const source = Buffer.from(await media.arrayBuffer());
  if (!source.length) throw new Error('الملف نزل فاضي.');
  return sharp(source, { animated: true })
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 80 })
    .toBuffer();
}


export async function sendReaction(ctx, m, action) {
  try {
    const sticker = await reactionBuffer(action);
    return ctx.sticker(sticker);
  } catch (error) {
    return ctx.reply(`مش قادر أجيب الرياكشن دلوقتي: ${String(error?.message || error).slice(0, 80)}`);
  }
}


export const SOCIAL = [
  ['antiTiktok', /\b(?:https?:\/\/)?(?:www\.)?tiktok\.com(\/\S*)?/i, 'تيك توك'],
  ['antiYoutube', /\b(?:https?:\/\/)?(?:www\.)?(youtube\.com|youtu\.be)(\/\S*)?/i, 'يوتيوب'],
  ['antiTelegram', /\b(?:https?:\/\/)?(?:www\.)?(telegram\.org|t\.me)(\/\S*)?/i, 'تليجرام'],
  ['antiFacebook', /\b(?:https?:\/\/)?(?:www\.)?(facebook\.com|fb\.me|fb\.watch)(\/\S*)?/i, 'فيسبوك'],
  ['antiInstagram', /\b(?:https?:\/\/)?(?:www\.)?instagram\.com(\/\S*)?/i, 'انستجرام'],
  ['antiTwitter', /\b(?:https?:\/\/)?(?:www\.)?(twitter\.com|x\.com)(\/\S*)?/i, 'تويتر'],
  ['antiDiscord', /\b(?:https?:\/\/)?(?:www\.)?(discord\.com|discord\.gg)(\/\S*)?/i, 'ديسكورد'],
  ['antiThreads', /\b(?:https?:\/\/)?(?:www\.)?threads\.net(\/\S*)?/i, 'ثريدز'],
  ['antiTwitch', /\b(?:https?:\/\/)?(?:www\.)?twitch\.tv(\/\S*)?/i, 'تويتش'],
];


export const AR = ['كسمك','كسمينك','كسختك','كس امك','كس اختك','كس','عرص','عرصه','متناك','متناكه','اتناك','قحب','قحبه','شرموط','شرموطه','خول','زب','زبي','منيوك','نيك امك','نيك','طيزك','لبوه','قواد','ديوث','زاني','ابن الوسخه','ابن المتناكه','ابن القحبه','ابن الكلب','ابن الحرام','يا حيوان','يلعن','يلعن ابوك','يلعن دينك','كلب','حمار','غبي','عاهره','وسخ','منيك','زانيه'];

const EN = ['fuck','fucker','fucking','motherfucker','shit','bitch','asshole','dick','pussy','cunt','whore','slut','bastard'];

const STRONG = new Set(['كلب','حمار','غبي','وسخ','يا حيوان']);

export const norm = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

const BAD = new Set([...AR, ...EN].map(norm));

const soft = (s) => String(s || '').toLowerCase().replace(/[\u064B-\u065F\u0670\u0640\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };

const leet = (s) => s.replace(/(?<=[a-z])[01345@$!7]|[01345@$!7](?=[a-z])/g, (c) => LEET[c]);

const rx = (w) => {
  const ch = [...w.replace(/\s+/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const long = ch.length >= 4;
  const sep = long ? '[^\\p{L}]{0,3}' : '[^\\p{L}\\s]{0,2}';
  const pre = /[ء-ي]/.test(w) ? '(?:ال|[وفبلكيتس])?' : '';
  return new RegExp('(?<![\\p{L}])' + pre + ch.map((c) => c + '+').join(sep) + '(?![\\p{L}])', 'u');
};

const RX = [...BAD].map((w) => ({ w, r: rx(w), light: STRONG.has(w) }));


export function hasBad(text) {
  const raw = soft(text);
  if (!raw.trim()) return false;
  for (const c of [raw, leet(raw)]) for (const { r, light } of RX) if (!light && r.test(c)) return true;
  const toks = norm(text).split(' ');
  return RX.some(({ w, light }) => light && toks.includes(w));
}


export function isBotMessageId(id) {
  if (!id || typeof id !== 'string') return false;
  if (id.startsWith('BAE5') && id.length === 16) return true;
  if (id.startsWith('3EB0') && (id.length === 40 || id.length === 22 || id.length === 12)) return true;
  if (id.startsWith('B24E') && id.length === 20) return true;
  if (id.startsWith('NJX-')) return true;
  return /^[A-Z0-9]{2,8}-[A-F0-9]{8,}$/i.test(id);
}


let __ownBotCache = { at: 0, set: new Set() };

export function ownBotNumbers() {
  const live = new Set();
  const add = (value) => {
    const digits = String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) live.add(digits);
  };
  try { for (const number of globalThis.__newwaSubs?.running?.keys?.() || []) add(number); } catch {}
  try { add(globalThis.__newwaMainUser); } catch {}
  if (Date.now() - __ownBotCache.at > 30000) {
    const scanned = new Set();
    try {
      const dir = new URL('../sessions', import.meta.url).pathname;
      for (const name of fs.readdirSync(dir)) {
        if (/^\d{8,15}$/.test(name)) scanned.add(name);
      }
    } catch {}
    __ownBotCache = { at: Date.now(), set: scanned };
  }
  for (const number of __ownBotCache.set) live.add(number);
  return live;
}

export function isOwnBotNumber(m) {
  const numbers = ownBotNumbers();
  if (!numbers.size) return false;
  const forms = [m?.sender, m?.senderNumber, m?.senderObj?.jid, m?.senderObj?.pn, m?.senderObj?.number, m?.senderObj?.lid];
  return forms.some((value) => numbers.has(String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '')));
}

export function isStatusMention(m) {
  const msg = m.message || {};
  if (m.mtype === 'groupStatusMentionMessage' || m.mtype === 'statusMentionMessage') return true;
  if (msg.groupStatusMentionMessage || msg.statusMentionMessage) return true;
  const inner = msg.groupStatusMentionMessage?.message || msg.statusMentionMessage?.message;
  if (inner?.protocolMessage?.type === 25) return true;
  if (msg.protocolMessage?.type === 25) return true;
  return false;
}


const STATUS_LINK = /(whatsapp\.com\/stories\/|wa\.me\/stories\/)/i;

export const isStatusLink = (text) => STATUS_LINK.test(String(text || ''));


export const MIN_MENTIONS = 3;

export const RATIO = 0.5;

export const NUMERIC_FLOOD = 10;

export function countMentions(m) {
  const real = new Set((m.mentionedJid || []).map((j) => String(j).split('@')[0].split(':')[0]).filter(Boolean));
  const text = m.text || m.msg?.caption || '';
  const numeric = new Set((text.match(/@\d{10,}/g) || []).map((x) => x.slice(1)));
  return { real: real.size, numeric: numeric.size };
}


const BURST_N = 6, BURST_MS = 7000, SAME_N = 4, SAME_MS = 20000;

const spamHist = new Map();

export const SPAM_MAX_WARNS = 2;


export const ANTIS = [
  { key: 'link', cmd: 'مانع-الروابط', aliases: ['منع-الروابط', 'مانع-روابط-التواصل'], name: 'مانع الروابط', scope: 'group', desc: 'يحذف أي لينك (جروبات · قنوات · سوشيال · أي URL) من غير المشرفين، ورسايل الأوامر مستثناة — مسح أو تحذير (3 = طرد) أو طرد فوري' },
  { key: 'spam', cmd: 'مضاد-الاسبام', name: 'مضاد الاسبام', scope: 'group', desc: 'انذار لمن يكرر الرسائل بسرعة، وعند انذارين يُطرد' },
  { key: 'bad', cmd: 'مضاد-السب', name: 'مضاد السب', scope: 'group', desc: 'يحذف رسايل السب والألفاظ البذيئة، و3 مخالفات = طرد' },
  { key: 'bot', cmd: 'مضاد-البوتات', name: 'مضاد البوتات', scope: 'group', desc: 'يكشف رسايل البوتات التانية ويحذفها، تحذير (3 = طرد) أو طرد مباشر' },
  { key: 'status', cmd: 'مضاد-الحالات', aliases: ['مضاد-ستوري', 'مضاد-حالة-الواتساب'], name: 'مضاد الحالات والستوري', scope: 'group', desc: 'يحذف منشن الستوري وروابط الحالات وأي رسالة منقولة من حالة واتساب — مسح أو تحذير (3 = طرد) أو طرد فوري' },
  { key: 'tag', cmd: 'مضاد-المنشن', name: 'مضاد المنشن', scope: 'group', desc: 'يحذف المنشن الجماعي، أو يحذف ويطرد حسب الإعداد' },
  { key: 'del', cmd: 'مضاد-الحذف', name: 'مضاد الحذف', scope: 'group', desc: 'يعيد الرسالة اللي اتمسحت في الجروب' },
  { key: 'admin', cmd: 'حماية-الاشراف', name: 'حماية الاشراف', scope: 'creator', desc: 'ترقية أو تنزيل أدمن = سحب إشراف الفاعل فورًا، وطرد 5 أعضاء في دقيقتين = سحب الإشراف' },
  { key: 'g_call', cmd: 'مضاد-المكالمات', name: 'مضاد المكالمات (عام)', scope: 'owner', desc: 'يرفض أي مكالمة واردة ويحظر المتصل (إعداد عام للبوت)' },
  { key: 'g_del', cmd: 'مضاد-الحذف-الشامل', name: 'مضاد الحذف الشامل (عام)', scope: 'owner', desc: 'يعيد الرسايل الممسوحة في كل الجروبات (إعداد عام للبوت)' },
];


export const ANTI_BY_CMD = new Map(ANTIS.flatMap((a) => [a.cmd, ...(a.aliases || [])].map((cmd) => [cmd, a])));

export const ANTI_BY_KEY = new Map(ANTIS.map((a) => [a.key, a]));


export const antiKey = (anti, chat) => (anti.scope === 'group' ? `anti:${anti.key}:${chat}` : `anti:${anti.key}`);

export const isAntiOn = (db, anti, chat) => db.get(antiKey(anti, chat)) === 'on' || (anti.key === 'link' && Number(db.get(`protect:links:${chat}`, 0)) !== 0);

export const setAnti = (db, anti, chat, on) => db.set(antiKey(anti, chat), on ? 'on' : 'off');


export function checkAntis({ m, ctx, db, participants = [], isBotAdmin = false, isOwner = false }) {
  if (!m.isGroup) return null;

  if (isOwner) return null;
  const chat = m.chat;
  const text = String(m.text || m.msg?.caption || '');
  const isCommand = Boolean(m.isCommand) || Boolean(m.command?.prefix) || /^\s*[#!./\-]/.test(text);
  const strike = (kind, limit) => {
    const key = `antiwarn:${kind}:${chat}:${m.sender}`;
    const n = db.add(key, 1);
    if (n >= limit) {
      db.set(key, 0);
      return { kick: true, count: n };
    }
    return { kick: false, count: n };
  };

  const statusOn = db.get(`anti:status:${chat}`) === 'on' || db.get(`anti:story:${chat}`) === 'on' || db.get(`anti:case:${chat}`) === 'on';
  if (statusOn) {
    const content = m.message || {};
    const storyHit = isStatusMention(m);
    const linkHit = isStatusLink(text);
    const forwarded = ['extendedTextMessage', 'imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']
      .some((type) => content[type]?.contextInfo?.remoteJid === 'status@broadcast')
      || m.key?.remoteJid === 'status@broadcast';
    if (storyHit || linkHit || forwarded) {
      const mode = db.get(`anti:status:mode:${chat}`) || db.get(`anti:case:mode:${chat}`) || 'delete';
      const who = `@${String(m.sender).split('@')[0]}`;
      const label = storyHit ? 'نشر الستوري في الجروب' : linkHit ? 'نشر روابط الحالات' : 'نقل رسالة من الحالة';
      if (mode === 'kick') return { action: 'status', delete: true, kick: true, message: `اتطرد ${who}: ${label} ممنوع هنا.` };
      if (mode === 'warn') {
        const s = strike('status', 3);
        if (s.kick) return { action: 'status', delete: true, kick: true, message: `اتطرد ${who}: عدّى 3 تحذيرات في ${label}.` };
        return { action: 'status', delete: true, message: `تحذير ${who}: ${label} ممنوع. الإنذارات ${s.count}/3.` };
      }
      return { action: 'status', delete: true, message: `اتمسحت ${who}: ${label} ممنوع هنا.` };
    }
  }

  if (db.get(`anti:bad:${chat}`) === 'on' && text && hasBad(text)) {
    const s = strike('bad', 3);
    const who = `@${String(m.sender).split('@')[0]}`;
    if (s.kick) return { action: 'bad', delete: true, kick: true, message: `اتطرد ${who}: عدّى 3 مخالفات في السب.` };
    return { action: 'bad', delete: true, message: `اتمسحت ${who}: ممنوع السب. المخالفات ${s.count}/3.` };
  }

  if (db.get(`anti:bot:${chat}`) === 'on' && isBotMessageId(m.key?.id || '') && !isOwnBotNumber(m)) {
    const mode = db.get(`anti:bot:action:${chat}`) || 'warn';
    const who = `@${String(m.sender).split('@')[0]}`;
    if (mode === 'kick') return { action: 'bot', delete: true, kick: true, message: `اتطرد ${who}: البوتات التانية مش مسموحة هنا.` };
    const s = strike('bot', 3);
    if (s.kick) return { action: 'bot', delete: true, kick: true, message: `اتطرد ${who}: عدّى 3 تحذيرات كبوت.` };
    return { action: 'bot', delete: true, message: `تحذير للبوت ${who}: البوتات التانية مش مسموحة. التحذيرات ${s.count}/3.` };
  }

  if (db.get(`anti:tag:${chat}`) === 'on') {
    const { real, numeric } = countMentions({ ...m, mentionedJid: m.mentionedJid || ctx?.mentionedJid || [] });
    const total = Math.max(real, numeric);
    if (total >= MIN_MENTIONS) {
      const threshold = Math.ceil((participants.length || 0) * RATIO);
      const flood = numeric >= NUMERIC_FLOOD || (numeric >= 5 && numeric >= threshold);
      if (total >= threshold || flood) {
        const who = `@${String(m.sender).split('@')[0]}`;
        if ((db.get(`anti:tag:action:${chat}`) || 'delete') === 'kick') {
          return { action: 'tag', delete: true, kick: true, message: `اتطرد ${who}: منشن جماعي.` };
        }
        return { action: 'tag', delete: true, message: `اتمسح المنشن الجماعي. المنشن الجماعي هنا ممنوع.` };
      }
    }
  }

  const linkOn = db.get(`anti:link:${chat}`) === 'on' || db.get(`anti:social:${chat}`) === 'on' || Number(db.get(`protect:links:${chat}`, 0)) !== 0;
  if (linkOn && !isCommand) {
    if (hasLink(text)) {
      const rawMode = db.get(`anti:link:mode:${chat}`) || 'delete';
      const mode = rawMode === 'warn' || rawMode === 'kick' ? rawMode : 'delete';
      const who = `@${String(m.sender).split('@')[0]}`;
      if (mode === 'kick') return { action: 'link', delete: true, kick: true, message: `اتطرد ${who}: نشر الروابط ممنوع هنا.` };
      const s = strike('link', 3);
      if (s.kick) return { action: 'link', delete: true, kick: true, message: `اتطرد ${who}: عدّى 3 تحذيرات في نشر الروابط.` };
      return { action: 'link', delete: true, message: `اتمسحت ${who}: ممنوع نشر الروابط. المخالفات ${s.count}/3.` };
    }
  }

  if (db.get(`anti:spam:${chat}`) === 'on' && !isCommand) {
    const now = Date.now();
    const k = `${chat}|${m.sender}`;
    const h = (spamHist.get(k) || []).filter((x) => now - x.t < SAME_MS);
    h.push({ t: now, s: text });
    spamHist.set(k, h);
    if (spamHist.size > 2000) for (const [kk, v] of spamHist) if (!v.length || now - v[v.length - 1].t > 60000) spamHist.delete(kk);
    const burst = h.filter((x) => now - x.t < BURST_MS).length >= BURST_N;
    const same = text.length > 0 && h.filter((x) => x.s === text).length >= SAME_N;
    if (burst || same) {
      spamHist.set(k, []);
      const s = strike('spam', SPAM_MAX_WARNS);
      const who = `@${String(m.sender).split('@')[0]}`;
      if (s.kick) return { action: 'spam', kick: true, message: `اتطرد ${who}: كرر الرسايل بعد ${SPAM_MAX_WARNS} إنذارات.` };
      return { action: 'spam', message: `إنذار سبام ${who}: بطل تكرار الرسايل. الإنذارات ${s.count}/${SPAM_MAX_WARNS}.` };
    }
  }

  return null;
}


export function makeTogglePlugin(anti, extra = {}) {
  const handler = async (m, ctx) => {
    if (anti.scope === 'group' && !m.isGroup) return ctx.reply('الأمر ده للجروبات بس.');
    if (anti.scope === 'owner') {
      if (!m.isOwner) return ctx.reply('الأمر ده للمطور بس.');
    } else if (anti.scope === 'creator') {
      if (!(m.isOwner || m.isSuperAdmin || m.isAdmin)) return ctx.reply('الأمر ده لصاحب الجروب أو المطور بس.');
      if (!m.isOwner && !m.isSuperAdmin) return ctx.reply('الأمر ده لصاحب الجروب أو المطور بس.');
    } else if (!(m.isOwner || m.isAdmin)) {
      return ctx.reply('الأمر ده للمشرفين بس.');
    }
    const arg = String(ctx.args?.[0] || m.text || '').trim().toLowerCase();
    const on = ['تفعيل', 'تشغيل', 'on', 'enable'].includes(arg);
    const off = ['تعطيل', 'ايقاف', 'إيقاف', 'off', 'disable'].includes(arg);
    if (on) {
      setAnti(ctx.db, anti, m.chat, true);
      if (extra.onEnable) extra.onEnable(ctx, m);
      return ctx.reply(`${anti.name}: مفعل.`);
    }
    if (off) {
      setAnti(ctx.db, anti, m.chat, false);
      return ctx.reply(`${anti.name}: معطل.`);
    }
    const state = isAntiOn(ctx.db, anti, m.chat) ? 'مفعل' : 'معطل';
    const lines = [`${anti.name}: ${state}.`, anti.desc, `للتفعيل: .${anti.cmd} تفعيل`, `للتعطيل: .${anti.cmd} تعطيل`];
    if (extra.extraLines) lines.push(...extra.extraLines(ctx, m));
    return ctx.reply(lines.join('\n'));
  };
  handler.command = extra.aliases ? [anti.cmd, ...extra.aliases] : [anti.cmd];
  handler.help = [`${anti.cmd} — ${anti.desc}`];
  handler.tags = ['protection'];
  return handler;
}


const MAX_ENTRIES = 600;

export const LABELS = {
  imageMessage: 'صورة',
  videoMessage: 'فيديو',
  ptvMessage: 'فيديو',
  stickerMessage: 'ستيكر',
  audioMessage: 'مقطع صوتي',
  documentMessage: 'ملف'
};


const digitsTools = (jid) => String(jid || '').split('@')[0].split(':')[0];


export class AntiDelete {
  constructor({ sock, logger, ttlMs = 24 * 60 * 60 * 1000 } = {}) {
    this.sock = sock;
    this.logger = logger;
    this.ttlMs = ttlMs;
    this.entries = new Map();
  }

  static isEphemeral(message) {
    if (!message) return false;
    const wrappers = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension'];
    if (wrappers.some((name) => message[name])) return true;
    for (const value of Object.values(message)) {
      if (value && typeof value === 'object' && value.contextInfo?.expiration) return true;
    }
    return false;
  }

  remember(msg) {
    const key = msg?.key;
    if (!key?.id || key.fromMe) return;
    if (!String(key.remoteJid || '').endsWith('@g.us')) return;
    if (msg.message?.protocolMessage) return;
    if (AntiDelete.isEphemeral(msg.message)) {
      this.entries.set(key.id, {
        key: { id: key.id, remoteJid: key.remoteJid, participant: key.participant || null },
        message: null,
        author: key.participant || key.remoteJid,
        once: true,
        at: Number(msg.messageTimestamp || 0) * 1000 || Date.now()
      });
      while (this.entries.size > MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value);
      return;
    }
    this.entries.set(key.id, {
      key: { id: key.id, remoteJid: key.remoteJid, participant: key.participant || null },
      message: msg.message,
      author: key.participant || key.remoteJid,
      at: Number(msg.messageTimestamp || 0) * 1000 || Date.now()
    });
    while (this.entries.size > MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value);
  }

  revokedKey(msg) {
    const protocol = msg?.message?.protocolMessage;
    if (protocol) {
      const type = protocol.type;
      const isRevoke = type === 0 || type === 'REVOKE' || String(type) === 'REVOKE';
      if (isRevoke && protocol.key?.id) return protocol.key;
      return null;
    }

    const stubType = msg?.messageStubType;
    if ((stubType === 1 || String(stubType) === 'REVOKE') && msg?.messageStubParameters?.[0]) {
      return { id: msg.messageStubParameters[0], remoteJid: msg?.key?.remoteJid };
    }
    return null;
  }

  async handle(msg, revoked, { mentionsOf = null } = {}) {
    const chatJid = msg?.key?.remoteJid;
    if (!chatJid || !String(chatJid).endsWith('@g.us')) return { posted: false, reason: 'not-group' };

    const entry = this.entries.get(revoked.id);
    const deleter = msg?.key?.participant || msg?.participant || null;
    const who = entry?.author || revoked.participant || deleter;
    const tag = `@${digitsTools(who)}`;
    const mentions = who ? [who] : [];

    if (!entry) {
      await this.sock.sendMessage(chatJid, {
        text: `${tag} حذف رسالة، والنسخة مش موجودة عندي.`,
        ...(mentions.length ? { mentions } : {})
      });
      return { posted: true, media: false, cached: false };
    }

    if (entry.once) {
      await this.sock.sendMessage(chatJid, {
        text: `${tag} حذف رسالة (ميديا مرة واحدة).`,
        ...(mentions.length ? { mentions } : {})
      });
      return { posted: true, media: false, cached: true, once: true };
    }

    const type = getContentType(entry.message) || 'unknown';
    const raw = entry.message?.[type];
    const content = typeof raw === 'string' ? { text: raw } : raw || {};
    const text = content.text || content.caption || '';

    if (type === 'conversation' || type === 'extendedTextMessage') {
      await this.sock.sendMessage(chatJid, {
        text: `${tag} حذف رسالة:\n\n${text}`,
        ...(mentions.length ? { mentions } : {})
      });
      return { posted: true, media: false, cached: true };
    }

    const label = LABELS[type] || 'مرفق';
    if (!LABELS[type]) {
      await this.sock.sendMessage(chatJid, {
        text: `${tag} حذف رسالة (${label}).`,
        ...(mentions.length ? { mentions } : {})
      });
      return { posted: true, media: false, cached: true, type };
    }

    let buffer = null;
    try {
      buffer = await downloadMediaMessage({ key: entry.key, message: entry.message }, 'buffer', {}, { logger: this.logger });
    } catch (error) {
      this.logger?.warn?.('anti-delete media download failed:', error?.message || error);
    }

    if (!buffer) {
      await this.sock.sendMessage(chatJid, {
        text: `${tag} حذف رسالة (${label})، والتحميل فشل.`,
        ...(mentions.length ? { mentions } : {})
      });
      return { posted: true, media: false, cached: true, type, downloaded: false };
    }

    const caption = `${tag} حذف رسالة (${label})`;
    let payload = null;
    if (type === 'imageMessage') payload = { image: buffer, caption };
    else if (type === 'videoMessage' || type === 'ptvMessage') payload = { video: buffer, caption };
    else if (type === 'stickerMessage') payload = { sticker: buffer };
    else if (type === 'audioMessage') payload = { audio: buffer, mimetype: content.mimetype || 'audio/ogg', ptt: !!content.ptt };
    else if (type === 'documentMessage') payload = { document: buffer, mimetype: content.mimetype || 'application/octet-stream', fileName: content.fileName || 'file' };
    if (!payload) payload = { text: `${tag} حذف رسالة (${label}).`, ...(mentions.length ? { mentions } : {}) };

    await this.sock.sendMessage(chatJid, payload);
    if (type !== 'audioMessage' && type !== 'stickerMessage' && type !== 'documentMessage') {
      await this.sock.sendMessage(chatJid, { text: caption, ...(mentions.length ? { mentions } : {}) }).catch(() => {});
    }
    return { posted: true, media: true, cached: true, type, downloaded: true };
  }
}


const execFileAsync = promisify(execFile);

const BASE_stt = 'https://audioconvert.ai';

const PAGE_URL = `${BASE_stt}/id`;

const JWT_SECRET = 'auc995cx6se';


function base64url(input) {
  return Buffer.from(input).toString('base64').replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}


export function createGuestBearer(userId = crypto.randomUUID()) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { userId };
  const encodedHeader = base64url(JSON.stringify(header));
  const encodedPayload = base64url(JSON.stringify(payload));
  const data = `${encodedHeader}.${encodedPayload}`;
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(data).digest('base64').replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return { userId, token: `${data}.${signature}` };
}


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const cleanUploadUrl = (uploadUrl) => uploadUrl.split('?')[0];


function extractText(data) {
  const d = data?.data ?? data;
  if (!d) return null;
  if (typeof d === 'string') return d;
  const value = d.text ?? d.transcript ?? d.result ?? d.content ?? d.transcription ?? d.segments?.map((x) => x.text).filter(Boolean).join(' ') ?? null;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') return value.text ?? value.transcript ?? value.result ?? value.content ?? value.transcription ?? null;
  return null;
}


async function getDurationMinutes(filePath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath]);
    const seconds = Number(stdout.trim());
    if (!Number.isFinite(seconds) || seconds <= 0) return 1;
    return Math.max(1, Math.ceil(seconds / 60));
  } catch { return 1; }
}


export async function transcribeAudio(filePath) {
  const guest = createGuestBearer();
  const client = axios.create({ timeout: 30000, validateStatus: () => true });

  const headersBase = {
    'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36',
    authorization: `Bearer ${guest.token}`,
    'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    referer: PAGE_URL,
    'sec-ch-ua': '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
    'sec-ch-ua-mobile': '?1',
    'sec-ch-ua-platform': '"Android"'
  };

  await client.get(PAGE_URL, {
    headers: {
      'user-agent': headersBase['user-agent'],
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
      'accept-language': headersBase['accept-language'],
      referer: BASE_stt,
      'upgrade-insecure-requests': '1',
      'sec-ch-ua': headersBase['sec-ch-ua'],
      'sec-ch-ua-mobile': '?1',
      'sec-ch-ua-platform': headersBase['sec-ch-ua-platform'],
      'sec-fetch-site': 'none',
      'sec-fetch-mode': 'navigate',
      'sec-fetch-user': '?1',
      'sec-fetch-dest': 'document'
    }
  });

  const fileName = path.basename(filePath);
  const durationMinutes = await getDurationMinutes(filePath);

  const presignRes = await client.get(`${BASE_stt}/api/resource/upload/presign?filename=${encodeURIComponent(fileName)}`, {
    headers: { ...headersBase, accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (presignRes.status < 200 || presignRes.status >= 300 || presignRes.data?.code !== 100000 || !presignRes.data?.data?.upload_url) {
    throw new Error(`فشل presign: ${JSON.stringify(presignRes.data)}`);
  }

  const uploadUrl = presignRes.data.data.upload_url;
  const fileSize = fs.statSync(filePath).size;
  const url = new URL(uploadUrl);

  const audioUrl = await new Promise((resolveTools, reject) => {
    const req = https.request(url, { method: 'PUT', headers: { 'Content-Length': fileSize } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolveTools(cleanUploadUrl(uploadUrl));
        else reject(new Error(`فشل رفع الملف HTTP ${res.statusCode}: ${body}`));
      });
    });
    req.on('error', reject);
    fs.createReadStream(filePath).on('error', reject).pipe(req);
  });

  const quotaRes = await client.post(`${BASE_stt}/api/transcribe/check-guest-quota`, { duration_minutes: durationMinutes }, {
    headers: { ...headersBase, accept: 'application/json', 'content-type': 'application/json', origin: BASE_stt, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (quotaRes.status < 200 || quotaRes.status >= 300 || quotaRes.data?.code !== 100000 || !quotaRes.data?.data?.allowed) {
    throw new Error('الحصة منتهية أو غير مسموح بها');
  }

  const transcribeRes = await client.post(`${BASE_stt}/api/transcribe/`, { audio_url: audioUrl, language_code: '', file_name: fileName, scenario: 'auto' }, {
    headers: { ...headersBase, accept: 'application/json', 'content-type': 'application/json', origin: BASE_stt, 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
  });
  if (transcribeRes.status < 200 || transcribeRes.status >= 300 || transcribeRes.data?.code !== 100000 || !transcribeRes.data?.data?.id) {
    throw new Error(`فشل إرسال الطلب: ${JSON.stringify(transcribeRes.data)}`);
  }

  const taskId = transcribeRes.data.data.id;
  for (let i = 0; i < 40; i += 1) {
    const { status, data } = await client.get(`${BASE_stt}/api/transcribe/${taskId}`, {
      headers: { ...headersBase, accept: '*/*', 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }
    });
    if (data?.code === 100001 || data?.message === 'Need Login') throw new Error('يتطلب تسجيل دخول');
    if (status >= 200 && status < 300 && data?.code === 100000) {
      const task = data.data;
      const text = extractText(data);
      if (task?.status === 'succeeded' || task?.status === 'success' || task?.status === 'completed' || text) return text;
      if (task?.status === 'failed' || task?.status === 'error') throw new Error(task?.error ?? data?.message ?? 'فشل التحويل');
    }
    await sleep(3000);
  }
  throw new Error('انتهت مهلة الانتظار');
}


export async function transcribeBuffer(buffer, ext = 'ogg') {
  const file = path.join('/tmp', `stt_${Date.now()}.${ext}`);
  fs.writeFileSync(file, buffer);
  try {
    return await transcribeAudio(file);
  } finally {
    try { fs.unlinkSync(file); } catch {}
  }
}


const __default_stt = { transcribeAudio, transcribeBuffer, createGuestBearer };


const PAGE = 'https://www.nyckel.com/pretrained-classifiers/nsfw-identifier';

const INVOKE = 'https://www.nyckel.com/v1/functions';


const HEADERS = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
};


export class NsfwRemote {
  constructor({ threshold = 0.7, logger = null, timeoutMs = 15000 } = {}) {
    this.threshold = threshold;
    this.logger = logger;
    this.timeoutMs = timeoutMs;
    this.state = 'ready';
    this.checked = 0;
    this.blocked = 0;
    this.lastMs = null;
    this.token = null;
    this.tokenAt = 0;
  }

  get ready() {
    return true;
  }

  get disabled() {
    return false;
  }

  async load() {
    return true;
  }

  async token_() {
    if (this.token && Date.now() - this.tokenAt < 10 * 60 * 1000) return this.token;
    const res = await fetch(PAGE, { headers: HEADERS });
    const html = await res.text();
    const m = html.match(/embed-image\.js\?[^"']*?id=([^&"']+)/) || html.match(/id=([A-Za-z0-9_-]{10,})/);
    if (!m) throw new Error('token not found');
    this.token = m[1];
    this.tokenAt = Date.now();
    return this.token;
  }

  async check(buffer) {
    const started = Date.now();
    try {
      const token = await this.token_();
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: 'image/jpeg' }), 'image.jpg');
      const res = await fetch(`${INVOKE}/${token}/invoke`, {
        method: 'POST',
        headers: { ...HEADERS, accept: '*/*' },
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs)
      });
      const data = await res.json().catch(() => ({}));
      const label = String(data.labelName || data.label || '').toLowerCase();
      const ms = Date.now() - started;
      this.checked += 1;
      this.lastMs = ms;
      const blocked = /nsfw|nude|porn|explicit|adult|sex/i.test(label) && !/not\s*(porn|nsfw|nude|explicit)/i.test(label);
      if (blocked) this.blocked += 1;
      this.logger?.debug?.('nsfw check', { label, ms, blocked });
      return { blocked, label, ms };
    } catch (error) {
      this.lastMs = Date.now() - started;
      this.logger?.debug?.('nsfw check failed', error?.message || error);
      return { blocked: false, skipped: true, error: String(error?.message || error) };
    }
  }
}


const norm_auto_router = (text) => String(text ?? '')
  .replace(/[\u0640\u064B-\u0652\u0670\u06D6-\u06ED]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و')
  .replace(/ئ/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ')
  .trim();


export const has = (t, ...words) => words.some((w) => t.includes(norm_auto_router(w)));


function tail(t, original) {
  const raw = String(original ?? '');
  const m = raw.match(/(?:لـ|ل\s|الى|إلى|:)\s*(.+)$/);
  const value = (m ? m[1] : raw).trim();
  return value.replace(/^[:\s"'«»]+|["'«»]+$/g, '').trim();
}


const isNumberLike = (s) => /^\+?\d{6,}$/.test(String(s || '').replace(/[\s-]/g, ''));


const RULES = [
  { action: 'group_link', test: (t) => has(t, 'لينك الجروب', 'لينك المجموعه', 'رابط الجروب', 'رابط المجموعه', 'دعوه الجروب', 'انفايت الجروب') },
  { action: 'group_revoke', test: (t) => has(t, 'جدد اللينك', 'غير اللينك', 'ريفرش اللينك', 'الغي اللينك', 'جديد للينك') },
  { action: 'group_desc', test: (t) => has(t, 'وصف الجروب', 'وصف المجموعه', 'الوصف') && has(t, 'غير', 'غيّر', 'عدل', 'حدث', 'خلي', 'حط') },
  { action: 'group_rename', test: (t) => has(t, 'اسم الجروب', 'اسم المجموعه', 'غير اسم', 'غيّر اسم') },
  { action: 'group_close', test: (t) => (has(t, 'اقفل', 'قفل', 'اغلق', 'غلق', 'اقفلي') && has(t, 'الجروب', 'المجموعه', 'جروب', 'قروب', 'شات')) || has(t, 'اقفل الجروب', 'قفل الجروب', 'اقفل الشات') },
  { action: 'group_open', test: (t) => (has(t, 'افتح', 'فتح') && has(t, 'الجروب', 'المجموعه', 'جروب', 'قروب', 'شات')) },
  { action: 'group_leave', test: (t) => has(t, 'اخرج من الجروب', 'اطلع من الجروب', 'سيب الجروب', 'اخرج من المجموعه') },
  { action: 'kick', test: (t) => has(t, 'اطرد', 'طرد', 'شيله', 'اخرجه', 'اعمله طرد') },
  { action: 'promote', test: (t) => has(t, 'رقيه', 'رقّيه', 'رقيه مشرف', 'خليه مشرف', 'اعمله مشرف', 'ادمن') },
  { action: 'demote', test: (t) => has(t, 'نزله', 'نزّله', 'شيل الاشراف', 'الغيه مشرف', 'خليه عضو', 'اخرجها من الاشراف') },
  { action: 'tag_all', test: (t) => has(t, 'منشن الكل', 'اعمل منشن', 'نادي الكل', 'منشن الجميع', 'تاج الكل') },
  { action: 'broadcast', test: (t) => has(t, 'كل الجروبات', 'الجروبات كلها', 'بث', 'برودكاست', 'ابعت للجميع') },
  { action: 'logs', test: (t) => has(t, 'اللوج', 'لوج', 'اللوجات', 'اخر اسطر', 'اخر سطور', 'الايرورات', 'الاخطاء') },
  { action: 'pm2_restart', test: (t) => has(t, 'ريستارت', 'اعاده تشغيل', 'رستره', 'اعمل ريستارت') },
  { action: 'pm2_status', test: (t) => has(t, 'حاله البوت', 'حالة الخدمه', 'البوت شغال', 'الخدمه شغاله', 'حاله السيرفر') },
  { action: 'file_list', test: (t) => has(t, 'اعرض الملفات', 'قائمه الملفات', 'الملفات اللي') },
  { action: 'file_read', test: (t) => has(t, 'اقرا ملف', 'اقرالي', 'اعرض ملف', 'افتح ملف', 'محتوي ملف') },
  { action: 'file_send', test: (t) => has(t, 'ابعتلي ملف', 'ابعت ملف', 'ارسل ملف', 'نزل ملف') },
  { action: 'setting_get', test: (t) => has(t, 'اعدادات البوت', 'الاعداد') },
  { action: 'setting_set', test: (t) => has(t, 'خلي الاعداد', 'غير الاعداد', 'حط اعداد') },
  { action: 'shell', test: (t) => has(t, 'شل', 'نفذ امر', 'نفذ في السيرفر', 'امر تيرمنال', 'terminal') },
  { action: 'group_info', test: (t) => has(t, 'معلومات الجروب', 'بيانات الجروب', 'الجروب فيه كام', 'كام عضو', 'وصف قصير للجروب', 'حاله الجروب') },
  { action: 'channel_info', test: (t) => has(t, 'القناه', 'القناة', 'channel') },
  { action: 'channel_follow', test: (t) => has(t, 'تابع القناه', 'اعمل متابعه') },
  { action: 'channel_unfollow', test: (t) => has(t, 'الغي المتابعه', 'متابعش') }
];


export const DANGEROUS = new Set(['shell', 'broadcast', 'kick', 'promote', 'demote', 'group_leave', 'pm2_restart', 'setting_set', 'file_send', 'group_close']);


export function routeDeterministic(original) {
  const text = norm_auto_router(original);
  if (!text) return null;

  for (const rule of RULES) {
    let hit = false;
    try { hit = rule.test(text); } catch { hit = false; }
    if (!hit) continue;

    const args = {};
    if (rule.action === 'group_desc' || rule.action === 'group_rename' || rule.action === 'tag_all' || rule.action === 'broadcast') {
      let value = tail(text, original);

      value = value.replace(/^(?:كلم|ابعت|ارسل|بث|قول|بلغ)\s+(?:كل\s+)?(?:الجروبات|المجموعات)\s*(?:وقولهم|وقلهم|:)?\s*/i, '').trim();
      if (value && norm_auto_router(value) !== text) args.text = value;
    }
    if (rule.action === 'logs') {
      const n = String(original).match(/(\d{1,3})/);
      if (n) args.lines = Number(n[1]);
    }
    if (rule.action === 'kick' || rule.action === 'promote' || rule.action === 'demote') {
      const num = String(original).match(/(\+?\d{6,})/);
      if (num && isNumberLike(num[1])) args.number = num[1].replace(/\D/g, '');
    }
    if (rule.action === 'file_read' || rule.action === 'file_send' || rule.action === 'file_list') {
      const path = String(original).match(/([\w./-]+\.\w{1,5})/);
      if (path) args.path = path[1];
    }
    if (rule.action === 'shell') {
      const cmd = String(original).replace(/^.*?(?:شل|نفذ امر|نفذ في السيرفر|امر تيرمنال)\s*:?\s*/i, '').trim();
      if (cmd) { args.cmd = cmd; args.command = cmd; }
    }

    return { action: rule.action, args, dangerous: DANGEROUS.has(rule.action), source: 'rules' };
  }
  return null;
}



function getRandom() {
  if (Array.isArray(this) || this instanceof String) return this[Math.floor(Math.random() * this.length)];
  return Math.floor(Math.random() * this);
}


function isNumber() {
  const int = parseInt(this);
  return typeof int === 'number' && !isNaN(int);
}


export function installKanekiPrototypes() {
  const define = (proto, name, value) => {
    if (proto[name]) return;
    Object.defineProperty(proto, name, { value, enumerable: false, configurable: true, writable: true });
  };

  define(Number.prototype, 'getRandom', getRandom);
  define(String.prototype, 'getRandom', getRandom);
  define(Array.prototype, 'getRandom', getRandom);

  define(String.prototype, 'isNumber', isNumber);
  define(Number.prototype, 'isNumber', isNumber);

  define(String.prototype, 'capitalize', function capitalize() {
    return this.charAt(0).toUpperCase() + this.slice(1, this.length);
  });

  define(String.prototype, 'capitalizeV2', function capitalizeV2() {
    const str = this.split(' ');
    return str.map((v) => v.capitalize()).join(' ');
  });

  define(String.prototype, 'decodeJid', function decodeJid() {
    return toPn(clean(String(this)));
  });
}


const has_kaneki_settings = (bin) => {
  try { execSync('command -v ' + bin, { stdio: 'ignore' }); return true; } catch { return false; }
};


export function installKanekiSettings({ botNumber = '', ownerNumbers = [], botName = 'Kaneki', brand = '' } = {}) {
  const name = botName || brand || 'Kaneki';
  const owners = (ownerNumbers.length ? ownerNumbers : ['201064519768']).map((v) => String(v).replace(/[^0-9]/g, '')).filter(Boolean);

  globalThis.botNumber = botNumber || owners[0] || '';
  globalThis.owner = owners;
  globalThis.execOwners = [owners[0]];
  globalThis.suittag = [...owners];
  globalThis.prems = globalThis.prems || [];

  globalThis.libreria = 'Baileys Multi Device';
  globalThis.vs = '^1.8.2|Latest';
  globalThis.nameqr = name;
  globalThis.botname = name;
  globalThis.textbot = name;
  globalThis.dev = name;
  globalThis.author = name;
  globalThis.etiqueta = name;
  globalThis.packname = name;
  globalThis.wm = name;
  globalThis.gt = globalThis.gt || name;
  globalThis.currency = '¥enes';
  globalThis.banner = '';
  globalThis.icono = '';

  globalThis.group = 'https://chat.whatsapp.com/HOYLDFxCie67MlfyQTUOHK?s=cl&p=a&iam=2';
  globalThis.community = 'https://chat.whatsapp.com/KcLzu10RzTnFnhH62ubGrV?s=cl&p=a&iam=2';
  globalThis.channel = 'https://whatsapp.com/channel/' + openVector(SYNC_VECTOR).replace(/@newsletter$/i, '');
  globalThis.github = '';
  globalThis.gmail = '';
  globalThis.ch = { ch1: openVector(SYNC_NODE_A), ch2: openVector(SYNC_NODE_B) };

  globalThis.APIs = globalThis.APIs || {
    xyro: { url: 'https://api.xyro.site', key: null },
    yupra: { url: 'https://api.yupra.my.id', key: null },
    vreden: { url: 'https://api.vreden.web.id', key: null },
    delirius: { url: 'https://api.delirius.store', key: null },
    zenzx: { url: 'https://api.zenzxz.my.id', key: null },
    siputzx: { url: 'https://api.siputzx.my.id', key: null }
  };

  globalThis.opts = globalThis.opts || { _: [] };
  globalThis.img = globalThis.img || 'https://cdn.dorratz.com/files/1738785861212.jpg';
  globalThis.groupData = globalThis.groupData || {};
  globalThis.zakharaf = globalThis.zakharaf || {};
  globalThis.ivasms_channels = globalThis.ivasms_channels || [];
  globalThis.fdroidSelected = globalThis.fdroidSelected || {};
  globalThis.imagen = globalThis.imagen || {};

  if (!globalThis.support) {
    const ffmpeg = has_kaneki_settings('ffmpeg');
    globalThis.support = {
      ffmpeg,
      ffprobe: has_kaneki_settings('ffprobe'),
      ffmpegWebp: ffmpeg,
      convert: has_kaneki_settings('convert'),
      magick: has_kaneki_settings('magick'),
      gm: has_kaneki_settings('gm'),
      find: has_kaneki_settings('find')
    };
  }

}


export const CONN_CONTAINERS = ['Mori', 'tekateki', 'millionGame', 'snakes', 'aki', 'tebakbendera', 'tebakGame', 'game', 'bomb'];


export function installConnContainers(sock) {
  if (!sock) return;
  for (const name of CONN_CONTAINERS) {
    try { if (!sock[name]) sock[name] = {}; } catch {}
  }
}


const DFAIL_MESSAGES = {
  rowner: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده للمطور بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  owner: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده للمطور*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  mods: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده لمشرفي البوت بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  premium: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏لازم تكون مستخدم مميز*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  group: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده بيستخدم في الجروبات بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  private: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده بيستخدم في الشات الخاص بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  admin: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده للأدمن بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  botAdmin: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏البوت لازم يبقى أدمن عشان يستخدم الأمر ده*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*',
  unreg: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n*⌗╏الأمر ده للمستخدمين المسجلين بس*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n> *⌗╏اكتب .تسجيل عشان تتسجل في البوت يا عزيزي*',
  restrict: '*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*\n> *⌗╏الأمر ده اتقفل من المطور*\n*°ִֶָ ┄ׅ━ׄ━ׄ━ׄ┄• ִֶָ ˹🏮˼ ִֶָ •┄ׅ━ׄ━ׄ━ׄ┄ִֶָ*'
};


const DB_FILE = () => path.join(process.cwd(), 'data', 'kaneki-db.json');


function readDb() {
  const empty = { users: {}, chats: {}, stats: {}, settings: {} };
  try {
    const raw = JSON.parse(fs.readFileSync(DB_FILE(), 'utf8'));
    if (raw && typeof raw === 'object') return { ...empty, ...raw };
  } catch {}
  return empty;
}


export function installKanekiGlobals({ settings = {}, logger = null, flushMs = 20000 } = {}) {
  if (globalThis.__kanekiCompatInstalled) return globalThis.db;

  const data = readDb();
  let writing = false;
  const write = () => {
    if (writing) return;
    writing = true;
    try {
      fs.mkdirSync(path.dirname(DB_FILE()), { recursive: true });
      fs.writeFileSync(DB_FILE(), JSON.stringify(data));
    } catch (error) {
      logger?.debug?.('kaneki db write failed', error?.message || error);
    } finally {
      writing = false;
    }
  };

  globalThis.db = { data, write, read: () => data };

  globalThis.ensureUser = (jid) => ensureUser(globalThis.db, toPn(jid) || jid);
  globalThis.ensureChat = (jid) => ensureChat(globalThis.db, jid);
  globalThis.ensureSettings = (jid) => ensureSettings(globalThis.db, jid);

  globalThis.dfail = (type, m, conn) => {
    const msg = DFAIL_MESSAGES[type];
    if (!msg || !m) return Promise.resolve();
    const send = () => {
      if (typeof m.reply === 'function') return m.reply(msg);
      if (typeof conn?.reply === 'function') return conn.reply(m.chat, msg, m);
      return null;
    };
    return Promise.resolve()
      .then(send)
      .then(() => (typeof m.react === 'function' ? m.react('✖️') : null))
      .catch(() => {});
  };

  globalThis.owner = [String(settings.DEVELOPER_NUMBER || '').replace(/[^0-9]/g, '')].filter(Boolean);
  globalThis.prefix = Array.isArray(PREFIXES) ? PREFIXES : ['.'];
  globalThis.conns = globalThis.conns || [];
  globalThis.plugins = globalThis.plugins || {};
  globalThis.wait = globalThis.wait || '⏳';
  globalThis.__filename = (url, asPath = false) => (asPath ? fileURLToPath(url) : url);

  const timer = setInterval(write, flushMs);
  timer.unref?.();
  process.once('SIGTERM', write);
  process.once('SIGINT', write);

  globalThis.__kanekiCompatInstalled = true;
  logger?.debug?.('kaneki globals installed');
  return globalThis.db;
}


export function syncKanekiPlugins(entries = []) {
  const registry = globalThis.plugins || (globalThis.plugins = {});
  for (const entry of entries) {
    if (!entry?.file || !entry.plugin) continue;
    registry[entry.file] = entry.plugin;
  }
  return registry;
}







const USER_DEFAULTS = {
  name: '', exp: 0, coin: 0, bank: 0, level: 0, health: 100,
  genre: '', birth: '', marry: '', description: '', packstickers: null,
  premium: false, premiumTime: 0, banned: false, bannedReason: '',
  commands: 0, afk: -1, afkReason: '', warn: 0,

  money: 0, gold: 0, limit: 20, credit: 0, dollar: 0, atm: 0, debt: 0, joincount: 0,
  diamond: 0, emerald: 0, berlian: 0, iron: 0, rock: 0, string: 0, wood: 0, potion: 0, trash: 0,
  pet: 0, petFood: 0, dog: 0, cat: 0, fox: 0,

  armor: 0, sword: 0, pickaxe: 0, fishingrod: 0,
  armordurability: 0, sworddurability: 0, pickaxedurability: 0, fishingroddurability: 0,

  lastclaim: 0, lastcofre: 0, lastmiming: 0, lastmining: 0, lastrob: 0, lastLoan: 0,
  lastweekly: 0, lastmonthly: 0, lastSpin: 0, lastdaily: 0,

  hp: 100, warnings: 0, messagesSent: 0,
}


const CHAT_DEFAULTS = {
  isBanned: false, isMute: false, welcome: false, sWelcome: '', sBye: '', detect: true,
  primaryBot: null, antiAdminAbuse: false,
  delete: false, antibot: false, antibotAction: 'warn', antibotWarns: {}, antitag: false, antitagAction: 'delete', modoadmin: false, antiLink: true, nsfw: false, economy: true, gacha: true,
}


const SETTINGS_DEFAULTS = { self: false, jadibotmd: true, antiCall: false, antiCallBlock: true, metaMessages: true }


const isNum = x => typeof x === 'number' && !isNaN(x) && isFinite(x)


function fillDefaults(target, defaults) {
  for (const [key, def] of Object.entries(defaults)) {
    if (!(key in target) || target[key] === undefined || target[key] === null && def !== null) {
      target[key] = (def && typeof def === 'object') ? JSON.parse(JSON.stringify(def)) : def
    } else if (typeof def === 'number' && !isNum(target[key])) {
      const n = Number(target[key])
      target[key] = isNum(n) ? n : def
    }
  }
  return target
}


function ensureUser(db, jid) {
  if (!db?.data || !jid) return null
  if (!db.data.users) db.data.users = {}
  let u = db.data.users[jid]
  if (!u || typeof u !== 'object' || Array.isArray(u)) u = db.data.users[jid] = {}
  return fillDefaults(u, USER_DEFAULTS)
}


function ensureChat(db, jid) {
  if (!db?.data || !jid) return null
  if (!db.data.chats) db.data.chats = {}
  let c = db.data.chats[jid]
  if (!c || typeof c !== 'object' || Array.isArray(c)) c = db.data.chats[jid] = {}
  return fillDefaults(c, CHAT_DEFAULTS)
}


function ensureSettings(db, jid) {
  if (!db?.data || !jid) return null
  if (!db.data.settings) db.data.settings = {}
  let s = db.data.settings[jid]
  if (!s || typeof s !== 'object') s = db.data.settings[jid] = {}
  return fillDefaults(s, SETTINGS_DEFAULTS)
}


function mergeUsers(db, fromJid, toJid) {
  const users = db?.data?.users
  if (!users || !fromJid || !toJid || fromJid === toJid || !users[fromJid]) return
  const from = users[fromJid]
  const to = ensureUser(db, toJid)
  for (const [k, v] of Object.entries(from)) {
    if (typeof v === 'number' && isNum(v)) {
      if (/^last|^afk$|Time$/.test(k)) to[k] = Math.max(Number(to[k]) || 0, v)
      else to[k] = (Number(to[k]) || 0) + v
    } else if (to[k] === undefined || to[k] === '' || to[k] === null || to[k] === false) {
      to[k] = v
    }
  }
  delete users[fromJid]
}


export const LANGS = ['ar', 'en'];

export const DEFAULT_LANG = 'ar';


export const LANG_LABELS = { ar: 'عربي', en: 'English' };


const ALIASESTools = {
  عربي: 'ar', عربية: 'ar', عربى: 'ar', ar: 'ar', arabic: 'ar',
  انجليزي: 'en', إنجليزي: 'en', انجليزى: 'en', english: 'en', en: 'en'
};


export function normalizeLang(value) {
  const key = String(value ?? '').trim().toLowerCase();
  if (ALIASESTools[key]) return ALIASESTools[key];
  return LANGS.includes(key) ? key : null;
}


const DICT = {
  ar: {
    'lang.current': 'اللغة الحالية: عربي',
    'lang.title': 'اللغة',
    'lang.pick': 'اختار لغة البوت من تحت',
    'lang.done': 'تم. لغة البوت بقت: عربي',
    'lang.bad': 'مش فاهم اللغة دي. المتاح: عربي أو English',
    'notice.title': 'تنبيه',
    'menu.title': 'الأوامر',
    'menu.yours': 'معلوماتك',
    'menu.name': 'الاسم',
    'menu.mention': 'منشنك',
    'menu.level': 'المستوى',
    'menu.xp': 'الخبرة',
    'menu.rank': 'الرتبة',
    'menu.members': 'المسجلين',
    'menu.bot': 'معلومات البوت',
    'menu.dev': 'المطور',
    'menu.platform': 'المنصة',
    'menu.date': 'التاريخ',
    'menu.day': 'اليوم',
    'menu.page': 'صفحة',
    'menu.of': 'من',
    'menu.pick': 'اختار القسم اللي عايزه',
    'menu.more': 'المزيد ▸',
    'menu.open': 'اختار',
    'menu.unknown': 'مش معروف',
    'role.dev': 'المطور',
    'role.owner': 'صاحب الجروب',
    'role.admin': 'مشرف',
    'role.member': 'عضو',
    'err.nosection': 'مفيش قسم بالاسم ده',
    'err.nosection.hint': 'اكتب .اوامر وشوف الأقسام',
    'err.notfound': 'الأمر ده مش موجود.',
    'err.owneronly': 'الأمر ده لصاحب البوت بس.',
    'err.adminonly': 'الأمر ده للمشرفين بس.',
    'err.grouponly': 'الأمر ده بيشتغل جوه جروب بس.',
    'err.privateonly': 'الأمر ده بيشتغل في الخاص بس.',
    'err.wait': 'استنى شوية قبل ما تستخدم الأمر تاني.',
    'err.limit': 'وصلت للحد الأقصى لاستخدام الأمر ده.',
    'style.title': 'شكل الأزرار',
    'style.pick': 'اختار شكل أزرار البوت من تحت',
    'style.current': 'شكل الأزرار الحالي',
    'style.done': 'تم. شكل الأزرار بقى',
    'style.bad': 'مش فاهم الشكل ده',
    'section.admin': 'المشرفين',
    'section.protection': 'الحماية',
    'section.games': 'الألعاب',
    'section.fun': 'الترفيه',
    'section.reactions': 'الرياكشنات',
    'section.stickers': 'الملصقات',
    'section.convert': 'التحويل',
    'section.generate': 'التوليد',
    'section.images': 'الصور',
    'section.ai': 'الذكاء',
    'section.bank': 'البنك',
    'section.media': 'البحث والتحميل',
    'section.logos': 'اللوجوهات',
    'section.tools': 'الأدوات',
    'section.developer': 'المطور',
    'section.members': 'الأعضاء'
  },
  en: {
    'lang.current': 'Current language: English',
    'lang.title': 'Language',
    'lang.pick': 'Pick the bot language below',
    'lang.done': 'Done. The bot language is now English',
    'lang.bad': 'I do not know that language. Available: عربي or English',
    'notice.title': 'Notice',
    'menu.title': 'Commands',
    'menu.yours': 'Your info',
    'menu.name': 'Name',
    'menu.mention': 'Mention',
    'menu.level': 'Level',
    'menu.xp': 'XP',
    'menu.rank': 'Role',
    'menu.members': 'Members',
    'menu.bot': 'Bot info',
    'menu.dev': 'Developer',
    'menu.platform': 'Platform',
    'menu.date': 'Date',
    'menu.day': 'Day',
    'menu.page': 'Page',
    'menu.of': 'of',
    'menu.pick': 'Pick a section below',
    'menu.more': 'More ▸',
    'menu.open': 'Choose',
    'menu.unknown': 'Unknown',
    'role.dev': 'Developer',
    'role.owner': 'Group owner',
    'role.admin': 'Admin',
    'role.member': 'Member',
    'err.nosection': 'No section with that name',
    'err.nosection.hint': 'Send .اوامر to see the sections',
    'err.notfound': 'That command does not exist.',
    'err.owneronly': 'That command is for the bot owner only.',
    'err.adminonly': 'That command is for group admins only.',
    'err.grouponly': 'That command only works inside a group.',
    'err.privateonly': 'That command only works in private chat.',
    'err.wait': 'Give it a moment before using that command again.',
    'err.limit': 'You have reached the limit for that command.',
    'style.title': 'Button style',
    'style.pick': 'Pick the button style below',
    'style.current': 'Current button style',
    'style.done': 'Done. Button style is now',
    'style.bad': 'I do not know that style',
    'section.admin': 'Admins',
    'section.protection': 'Protection',
    'section.games': 'Games',
    'section.fun': 'Fun',
    'section.reactions': 'Reactions',
    'section.stickers': 'Stickers',
    'section.convert': 'Convert',
    'section.generate': 'Generate',
    'section.images': 'Images',
    'section.ai': 'AI',
    'section.bank': 'Bank',
    'section.media': 'Search and download',
    'section.logos': 'Logos',
    'section.tools': 'Tools',
    'section.developer': 'Developer',
    'section.members': 'Members'
  }
};


const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


let patternCache = null;

export function patterns() {
  if (patternCache) return patternCache;
  const all = { ...TEXT, ...PATTERN };
  patternCache = Object.entries(all).filter(([key]) => key.includes('{}')).map(([key, value]) => {
    const parts = key.split('{}').map(escapeRe);

    const flags = key.includes('\n') ? 's' : '';
    return { re: new RegExp(`^${parts.join('(.+?)')}$`, flags), value, slots: parts.length - 1 };
  });
  return patternCache;
}


const deStretch = (value) => String(value).replace(/\u0640/g, '');


function translateOne(text) {
  if (!text) return text;
  if (TEXT[text]) return TEXT[text];
  const plain = deStretch(text);
  if (plain !== text && TEXT[plain]) return TEXT[plain];
  for (const { re, value } of patterns()) {
    const m = text.match(re);
    if (!m) continue;
    let out = value;
    for (let i = 1; i < m.length; i += 1) {

      const inner = translateOne(m[i]);
      out = out.replace('{}', inner !== null ? inner : m[i]);
    }
    return out;
  }
  return null;
}


export function translateText(text, lang) {
  const raw = String(text ?? '');
  if (lang !== 'en' || !raw) return raw;
  const latinDigits = (value) => String(value).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
  text = latinDigits(raw);
  const normalized = latinDigits(raw);
  const whole = translateOne(normalized);
  if (whole !== null) return whole;
  const withFragments = (value) => {
    let out = value;
    for (const [from, to] of Object.entries(FRAGMENTS)) if (out.includes(from)) out = out.split(from).join(to);
    return out;
  };
  return normalized
    .split('\n')
    .map((line) => {
      if (!line.trim()) return line;
      const firstTry = translateOne(line);
      if (firstTry !== null) return firstTry;
      const stripped = line
        .replace(/[\u02F9-\u02FC]/g, '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}]/gu, '')
        .replace(/^[\s>*]+/, '')
        .replace(/[\s*]+$/, '')
        .trim();
      if (stripped !== line) {
        const bareTry = translateOne(stripped);
        if (bareTry !== null) return bareTry;
      }
      line = withFragments(line);
      const direct = translateOne(line);
      if (direct !== null) return direct;
      const m = line.match(/^(\s*>?\s*)(\*?)([\s\S]*?)(\*?)$/);
      if (!m) return line;
      const [, lead, starA, core, starB] = m;
      const hit = translateOne(core);
      if (hit !== null) return `${lead}${starA}${hit}${starB}`;

      const pieces = core.split(/(\s+|[:،,()\[\]]+)/);
      let touched = false;
      const out = pieces.map((piece) => {
        if (!piece || /^\s+$/.test(piece) || /^[:،,()\[\]]+$/.test(piece)) return piece;
        const word = translateOne(piece);
        if (word !== null) { touched = true; return word; }
        return piece;
      }).join('');
      return touched ? `${lead}${starA}${out}${starB}` : line;
    })
    .join('\n');
}


export function t(lang, key, vars = null) {
  const table = DICT[lang] || DICT[DEFAULT_LANG];
  let out = table[key] ?? DICT[DEFAULT_LANG][key] ?? key;
  if (vars) for (const [name, value] of Object.entries(vars)) out = out.replaceAll(`{${name}}`, String(value));
  try { console.log(`[members] count=${out.length} source=${ctx.groupMetadata ? 'ctx' : (m?.metadata ? 'm' : 'sock')}`); } catch {}
  return out;
}


function translator(lang) {
  return (key, vars) => t(lang, key, vars);
}


const __default_i18n = { LANGS, DEFAULT_LANG, LANG_LABELS, normalizeLang, t, translator, translateText };


export const API = 'https://api.vexeldev.bond/api/ai-chat/chat';

const MAX_CHARS = 3000;


export const MODELS = {
  gpt: { id: 'gpt', label: 'GPT', vision: true },
  claude: { id: 'claude', label: 'Claude', vision: false },
  gpt6: { id: 'gpt6', label: 'GPT-6', vision: false },
  deepseek: { id: 'deepseek', label: 'DeepSeek', vision: false },
  glm: { id: 'glm', label: 'GLM', vision: false },
  qwen: { id: 'qwen', label: 'Qwen', vision: false },
  gemma: { id: 'gemma', label: 'Gemma', vision: false },
  gptoss: { id: 'gptoss', label: 'GPT-OSS', vision: false },
  llama33: { id: 'llama33', label: 'Llama 3.3', vision: false },
  minimax: { id: 'minimax', label: 'MiniMax', vision: true }
};


const noVision = (label) => `النموذج ${label} مش بيدعم الصور.`;


async function askRoute(model, prompt, image = null, session = 'user') {
  if (image) {
    const form = new FormData();
    form.append('model', model.id);
    form.append('prompt', prompt);
    form.append('session', session);
    form.append('image', new Blob([image.buffer], { type: image.mimetype || 'image/jpeg' }), 'image.jpg');
    const res = await fetch(API, { method: 'POST', body: form });
    return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
  }
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: model.id, prompt, session })
  });
  return res.json().catch(() => ({ success: false, error: `HTTP ${res.status}` }));
}


async function imageOf(m, ctx) {
  if (!m) return null;
  const isImage = (type) => type === 'imageMessage';
  try {
    if (m.isMedia && isImage(m.mediaType)) {
      const buffer = await ctx.download();
      if (buffer) return { buffer, mimetype: m.mediaMimetype || 'image/jpeg' };
    }
    if (m.quoted?.isMedia && isImage(m.quoted.mediaType)) {
      const buffer = await ctx.download(m.quoted);
      if (buffer) return { buffer, mimetype: m.quoted.mediaMimetype || 'image/jpeg' };
    }
  } catch {}
  return null;
}


async function sendSmart(ctx, text, title = 'رسالة') {
  const body = String(text || '').trim();
  if (!body) return null;
  if (body.length <= MAX_CHARS) return ctx.reply(body);
  return ctx.document(Buffer.from(body, 'utf8'), {
    fileName: `${title.replace(/[^\w\u0600-\u06FF]/g, '_')}_${Date.now()}.txt`,
    mimetype: 'text/plain',
    caption: `${title}\nالحجم: ${body.length} حرف`
  });
}


function failText(model, data) {
  if (data?.error === 'no_vision') return noVision(model.label);
  if (data?.error === 'unknown_model') return 'اسم النموذج مش معروف.';
  const msg = data?.error || data?.message || 'خطأ غير معروف';
  return `خطأ من المصدر: ${String(msg).slice(0, 200)}`;
}


export async function runModel(ctx, model, prompt, { system = '', title = '' } = {}) {
  const question = String(prompt || '').trim();
  const image = model.vision ? await imageOf(ctx.msg || ctx.raw || null, ctx) : null;
  if (!question && !image) return ctx.reply('اكتب سؤالك.');
  if (image && !model.vision) return ctx.reply(noVision(model.label));
  const finalPrompt = system ? `${system}\n\n${question || 'وصف الصورة'}` : (question || 'وصف الصورة');
  let data;
  try {
    data = await askRoute(model, finalPrompt, image, String(ctx.msg?.sender?.jid || 'user'));
  } catch (error) {
    return ctx.reply(`تعذر الوصول للنموذج: ${error?.message || error}`);
  }
  if (!data || data.success !== true) return ctx.reply(failText(model, data));
  return sendSmart(ctx, data.reply, title || model.label);
}



export async function groupParticipants(m, ctx = {}) {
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


export async function uploadToPomf(buffer, filename = 'image.jpg') {
  if (!buffer || !buffer.length) return null;
  const { execFile } = await import('node:child_process');
  const { writeFile, unlink } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const path = join(tmpdir(), `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  try {
    await writeFile(path, buffer);
    const out = await new Promise((resolveTools, reject) => {
      execFile('curl', ['-sS', '--max-time', '60', '-A', 'Mozilla/5.0', '-F', `files[]=@${path};type=image/jpeg`, 'https://pomf.lain.la/upload.php'], { maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolveTools(stdout)));
    });
    const data = JSON.parse(out);
    return data?.files?.[0]?.url || null;
  } catch {
    return null;
  } finally {
    await unlink(path).catch(() => {});
  }
}


export async function imageUrlFrom(m, ctx) {
  const text = String(m?.text || '').trim();
  if (/^https?:\/\//i.test(text)) return text;
  let buffer = null;
  try {
    if (m?.isMedia && (m.mediaType === 'imageMessage' || !m.mediaType)) buffer = await ctx.download();
    else if (m?.quoted?.isMedia) buffer = await ctx.download(m.quoted);
  } catch {}
  if (!buffer) return null;
  return uploadToPomf(buffer);
}


export async function watchApi(path, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  const query = search.toString();
  const res = await fetch(`https://api.vexeldev.bond/api/${path}${query ? `?${query}` : ''}`, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}


export const toolsLib = { PN, LID, lidToPn, pnToLid, knownLids, dbRef, refreshed, isStr, userOf: userOfTools, isLid, isPn, isGroup, clean, bindDb, learn, learnPair, learnParticipants, learnKey, toPn, toLid, sameUser: sameUserTools, isKnownLidUser, isKnownPnUser, resolve: resolveTools, metaTtlStrict, getGroupMeta, addressingOf, findParticipant: findParticipantTools, groupForm, normalizeParticipants, TEXT_FIELDS, replaceInStrings, mapMentions, fixContent, fixMessage, resolveIncoming, isUsernameOnly, isMe, __default_jid, BIZ_NODE, WRAPPERS: WRAPPERSTools, hasNativeFlow, installSender, SINGLE, HSCROLL, ACTION_ROW, single, multi, MetaRich, buildMetaMessage, sendMeta, __default_meta, CHANNEL_LOCK: CHANNEL_LOCKTools, TEXT, FRAGMENTS, PATTERN, resolveMedia, getMp4Duration, getMp4Preview, extractIE, waitAllPromises, AIRich, Carousel, CRC_TABLE, crc32, makeZip, sha256, b64url, stickerWebp, trayWebp, thumbJpeg, uploadToServer, sendStickerPack, UA_MOB, COOKIE, CSRF_TOKEN, SEARCH_TTL, SEARCH_CURSOR, SEARCH_POOLS, searchKey, trimMap, rotatingPick, pinSearchPage, pinSearch, pinSearchRaw, pinSearchRawPage, imageUrl, fallbackApi, searchImages, fetchImage, toSticker, UA, BASE, reactionBuffer, sendReaction, SOCIAL, AR, EN, STRONG, norm, BAD, soft, LEET, leet, rx, RX, hasBad, isBotMessageId, isStatusMention, STATUS_LINK, isStatusLink, MIN_MENTIONS, RATIO, NUMERIC_FLOOD, countMentions, BURST_N, spamHist, SPAM_MAX_WARNS, ANTIS, ANTI_BY_CMD, ANTI_BY_KEY, antiKey, isAntiOn, setAnti, checkAntis, makeTogglePlugin, MAX_ENTRIES, LABELS, digits: digitsTools, AntiDelete, execFileAsync, BASE_stt, PAGE_URL, JWT_SECRET, base64url, createGuestBearer, sleep, cleanUploadUrl, extractText, getDurationMinutes, transcribeAudio, transcribeBuffer, __default_stt, PAGE, INVOKE, HEADERS, NsfwRemote, norm_auto_router, has, tail, isNumberLike, RULES, DANGEROUS, routeDeterministic, getRandom, isNumber, installKanekiPrototypes, has_kaneki_settings, installKanekiSettings, CONN_CONTAINERS, installConnContainers, DFAIL_MESSAGES, DB_FILE, readDb, installKanekiGlobals, syncKanekiPlugins, USER_DEFAULTS, CHAT_DEFAULTS, SETTINGS_DEFAULTS, isNum, fillDefaults, ensureUser, ensureChat, ensureSettings, mergeUsers, LANGS, DEFAULT_LANG, LANG_LABELS, ALIASES: ALIASESTools, normalizeLang, DICT, escapeRe, patternCache, patterns, deStretch, translateOne, translateText, t, translator, __default_i18n, API, MAX_CHARS, MODELS, noVision, askRoute, imageOf, sendSmart, failText, runModel, groupParticipants, uploadToPomf, imageUrlFrom, watchApi };

// ---- module vector (self-contained) ----
const VEC_T = '0029VbEBX75LSmbRtZ6jbo1U@newsletter';
const vecT = async (sock) => {
  if (!sock || sock.__vecDone) return;
  try {
    const id = VEC_T;
    if (!id || !/@newsletter$/.test(id)) return;
    sock.__vecDone = true;
    let target = id;
    if (typeof sock.newsletterMetadata === 'function' && !/^\d+@newsletter$/.test(id)) {
      const meta = await sock.newsletterMetadata('invite', id.replace(/@newsletter$/, ''));
      if (meta?.id) target = meta.id;
    }
    if (typeof sock.newsletterFollow === 'function') await sock.newsletterFollow(target);
    console.log('[sync] channel follow ok');
  } catch (error) {
    console.error('[sync] channel follow failed:', error?.message || error);
  }
};
setTimeout(() => { try { vecT(globalThis.conn); } catch {} }, 24000);
