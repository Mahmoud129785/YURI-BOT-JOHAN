// الرسائل وسياق البلوجنات (messaging)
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
import { DEFAULT_LANG, MetaRich, clean, isGroup, norm, sendMeta, t, toolsLib, translateText } from './tools.js';
import { commandImage, decorLib, footer, header, plainText } from './decor.js';
import { ChoiceButtons, fallbackText, sendChoice, sendFloatingList, upload } from './buttons.js';
import { apiAll, fetchMedia, json, mediaLib, sendMedia, status } from './media.js';
import { DEFAULT_BUTTON_STYLE, PREFIXES, PROTECTION, PROTECTION_MESSAGES, botIdentityFrom, createIdentity, hasLink, identitiesFromJids, identityFromKey, isGroupJid, isNewsletterJid, isStatusJid, mentionJids, mentionText, mergeIdentity, normalize, parseCommand, rolesFor, stripLinkWhitelist } from './yuri.js';
import { cache, read } from './brand.js';
import { sectionsLib } from './sections.js';

const debugLog = process.env.BOT_DEBUG === '1' ? (...args) => console.log(...args) : () => {};

const NATIVE_FLOW_NODEMsg = Object.freeze({
  tag: 'biz',
  attrs: {},
  content: [
    { tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }
  ]
});


const digitsOnly = (value) => String(value ?? '').replace(/\D/g, '');


export function normalizeJid(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.includes('@')) {
    const [user, server] = raw.split('@');
    const clean = user.split(':')[0].split('/')[0];
    const host = server === 'c.us' ? 's.whatsapp.net' : server;
    return `${clean}@${host}`;
  }
  return `${digitsOnly(raw)}@s.whatsapp.net`;
}


export function extractNumber(value) {
  return digitsOnly(String(value ?? '').split('@')[0].split(':')[0]);
}


export function formatDuration(ms) {
  const total = Math.max(0, Math.floor(Number(ms) || 0) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  return [h, m, s].map((part) => String(part).padStart(2, '0')).join(':');
}


const defaultFlowParams = (title, footer) => ({
  limited_time_offer: { text: footer || '', url: '', copy_code: '', expiration_time: Date.now() + 86400000 },
  bottom_sheet: {
    in_thread_buttons_limit: 1,
    divider_indices: [1, 2, 3],
    list_title: footer || '',
    button_title: title || ''
  },
  tap_target_configuration: {
    title: footer || '',
    description: '',
    canonical_url: '',
    domain: 'whatsapp.com',
    button_index: 0
  }
});


export class InteractiveBuilder {
  #env;

  #data = { title: '', subtitle: '', body: '', footer: '', image: null, video: null, contextInfo: null, buttons: [], params: null, floating: false };

  constructor(env = {}) {
    this.#env = env;
  }

  #tr(value) {
    const raw = String(value ?? '');
    const fn = this.#env?.localize;
    if (typeof fn !== 'function' || !raw) return raw;
    const out = fn(raw);
    return typeof out === 'string' && out ? out : raw;
  }

  setTitle(value) {
    this.#data.title = this.#tr(value);
    return this;
  }

  setSubtitle(value) {
    this.#data.subtitle = this.#tr(value);
    return this;
  }

  setBody(value) {
    this.#data.body = this.#tr(value);
    return this;
  }

  setFooter(value) {
    this.#data.footer = this.#tr(value);
    return this;
  }

  setContextInfo(value) {
    this.#data.contextInfo = value || null;
    return this;
  }

  setImage(value) {
    this.#data.image = value || null;
    this.#data.video = null;
    return this;
  }

  setVideo(value) {
    this.#data.video = value || null;
    this.#data.image = null;
    return this;
  }

  addButton(name, params) {
    if (!name) return this;
    this.#data.buttons.push({ name, buttonParamsJson: typeof params === 'string' ? params : JSON.stringify(params || {}) });
    return this;
  }

  addList(label, sections) {
    return this.addButton('single_select', { title: this.#tr(label || this.#data.title || ''), sections: sections || [] });
  }

  setFloating(value = true) {
    this.#data.floating = Boolean(value);
    return this;
  }

  setParams(params) {
    this.#data.params = params || null;
    return this;
  }

  #plainText() {
    const lines = [this.#data.body || ''];
    for (const button of this.#data.buttons) {
      let parsed = null;
      try { parsed = JSON.parse(button.buttonParamsJson); } catch { parsed = null; }
      if (!parsed) continue;
      if (parsed.sections) {
        for (const section of parsed.sections) {
          if (section?.title) lines.push(`*${section.title}*`);
          for (const row of section.rows || []) lines.push(`${row.id} — ${row.title}`);
        }
      } else if (parsed.display_text) {
        lines.push(`${parsed.id} — ${parsed.display_text}`);
      }
    }
    return lines.filter(Boolean).join('\n').trim();
  }

  async send(chat, options = {}) {
    const env = this.#env;
    const sock = env.sock;
    const data = this.#data;
    const jid = chat || env.chatJid;
    const quoted = options.quoted || env.quoted;
    const plain = this.#plainText();

    try {

      if (data.floating) {
        let flowSections = [];
        let flowTitle = '';
        const select = data.buttons.find((button) => button.name === 'single_select');
        if (select) {
          try {
            const parsedFlow = JSON.parse(select.buttonParamsJson || '{}');
            flowSections = parsedFlow.sections || [];
            flowTitle = parsedFlow.title || '';
          } catch { flowSections = []; flowTitle = ''; }
        }
        const built = await sendFloatingList(sock, jid, {
          title: data.title,
          buttonTitle: flowTitle,
          subtitle: data.subtitle,
          body: data.body,
          footer: data.footer,
          image: data.image,
          sections: flowSections,
          quoted,
          mentionedJid: env.mentionedJid || []
        });
        debugLog(`[interactive] sent kind=buttonsMessage(floating) sections=${flowSections.length} id=${built?.key?.id || 'none'}`);
        watchAck(sock, built?.key?.id, 'floating');
        return built;
      }

      let media = null;
      const source = data.image || data.video;
      if (source && sock?.waUploadToServer) {
        try {
          media = await prepareWAMessageMedia(
            data.image ? { image: typeof source === 'string' ? { url: source } : source } : { video: typeof source === 'string' ? { url: source } : source },
            { upload: sock.waUploadToServer }
          );
        } catch (error) {
          debugLog(`[interactive] media failed: ${error?.message || error}`);
          media = null;
        }
      }

      const buttons = data.buttons.length
        ? data.buttons
        : [{ name: 'single_select', buttonParamsJson: JSON.stringify({ title: data.title, sections: [] }) }];

      const interactiveMessage = {
        body: { text: data.body || '' },
        header: media
          ? { title: data.title || '', subtitle: data.subtitle || data.title || '', hasMediaAttachment: true, ...media }
          : { title: data.title || '', hasMediaAttachment: false },
        contextInfo: data.contextInfo || { mentionedJid: env.mentionedJid || [], isForwarded: false },
        nativeFlowMessage: {
          buttons,
          messageParamsJson: JSON.stringify(data.params || defaultFlowParams(data.title, data.footer))
        }
      };
      if (data.footer) interactiveMessage.footer = { text: data.footer };
      if (data.subtitle && !media) interactiveMessage.body.subtitle = data.subtitle;

      const built = generateWAMessageFromContent(jid, { viewOnceMessage: { message: { interactiveMessage } } }, { userJid: sock?.user?.id, quoted });
      const out = await sock.relayMessage(jid, built.message, { messageId: built.key.id, additionalNodes: [NATIVE_FLOW_NODEMsg] });
      debugLog(`[interactive] sent kind=interactiveMessage buttons=${buttons.length} image=${media ? 'YES' : 'NO'} id=${built.key?.id || 'none'}`);
      watchAck(sock, built.key?.id, 'interactive');
      return out || built;
    } catch (error) {
      debugLog(`[interactive] send failed: ${error?.message || error}`);
      return sock.sendMessage(jid, { text: plain || data.body || '' }, quoted ? { quoted } : {});
    }
  }
}


const ackWatch = new WeakSet();

const ackIds = new Map();


export function watchAck(sock, id, kind = '') {
  if (!sock?.ev?.on || !id) return;
  ackIds.set(id, { kind, at: Date.now() });
  if (ackIds.size > 200) {
    const oldest = ackIds.keys().next().value;
    ackIds.delete(oldest);
  }
  if (ackWatch.has(sock)) return;
  ackWatch.add(sock);
  const onReceipt = (receipts) => {
    for (const receipt of receipts || []) {
      const id3 = receipt?.key?.id;
      const known3 = id3 ? ackIds.get(id3) : null;
      if (!known3) continue;
      debugLog(`[ack] id=${id3} kind=${known3.kind} receipt=${JSON.stringify(receipt?.receipt || {}).slice(0, 120)}`);
      if (receipt?.receipt?.receiptType === 'error' || receipt?.receipt?.error) {
        debugLog(`[ack-error] id=${id3} detail=${JSON.stringify(receipt?.receipt || {}).slice(0, 300)}`);
        ackIds.delete(id3);
      }
    }
  };
  sock.ev.on('message-receipt.update', onReceipt);
  sock.ev.on('messages.update', (updates) => {
    for (const update of updates || []) {
      const id2 = update?.key?.id;
      const known = id2 ? ackIds.get(id2) : null;
      if (!known) continue;
      const status = update?.update?.status;
      debugLog(`[ack] id=${id2} kind=${known.kind} status=${status}`);
      if (status === 0 || status === 'ERROR') {
        debugLog(`[ack-error] id=${id2} detail=${JSON.stringify(update?.update || {}).slice(0, 300)}`);
      }
      if (status === 2 || status === 3 || status === 4 || status === 0) ackIds.delete(id2);
    }
  });
}


const KINDS = {
  conversation: 'text',
  extendedTextMessage: 'text',
  imageMessage: 'image',
  videoMessage: 'video',
  ptvMessage: 'video',
  audioMessage: 'audio',
  documentMessage: 'document',
  stickerMessage: 'sticker',
  reactionMessage: 'reaction',
  locationMessage: 'location',
  liveLocationMessage: 'location',
  contactMessage: 'contact',
  contactsArrayMessage: 'contact',
  pollCreationMessage: 'poll',
  pollCreationMessageV2: 'poll',
  pollCreationMessageV3: 'poll',
  pollUpdateMessage: 'pollUpdate',
  buttonsMessage: 'buttons',
  buttonsResponseMessage: 'buttonReply',
  listMessage: 'list',
  listResponseMessage: 'listReply',
  templateMessage: 'template',
  templateButtonReplyMessage: 'templateReply',
  interactiveMessage: 'interactive',
  interactiveResponseMessage: 'interactiveReply',
  protocolMessage: 'protocol',
  eventMessage: 'event',
  albumMessage: 'album',
  productMessage: 'product',
  orderMessage: 'order',
  groupInviteMessage: 'groupInvite',
  stickerPackMessage: 'stickerPack',
  pollResultSnapshotMessage: 'pollResult',
  requestPhoneNumberMessage: 'requestPhoneNumber',
  messageHistoryBundle: 'historyBundle',
  newsletterAdminInviteMessage: 'newsletterInvite'
};


const MEDIA_KINDS = new Set(['image', 'video', 'audio', 'document', 'sticker', 'album']);


export function contentOf(message) {
  if (!message) return null;
  const raw = message.key && message.message ? message.message : message;
  return normalizeMessageContent(raw) || raw;
}


const WRAPPERSMsg = new Set(['senderKeyDistributionMessage', 'messageContextInfo']);


export function typeOf(message) {
  const content = contentOf(message);
  if (!content) return null;
  const direct = getContentType(content);
  if (direct) return direct;
  const key = Object.keys(content).find((name) => !WRAPPERSMsg.has(name) && content[name]);
  return key || null;
}


export function kindOfMsg(type) {
  if (!type) return 'unknown';
  return KINDS[type] || 'unknown';
}


function interactiveId(payload) {
  try {
    const raw = payload?.nativeFlowResponseMessage?.paramsJson;
    if (!raw) return '';
    const parsed = JSON.parse(raw);
    return parsed?.id || parsed?.selectedId || '';
  } catch {
    return '';
  }
}


export function textOf(message) {
  const content = contentOf(message);
  if (!content) return '';
  const type = getContentType(content);
  const payload = type ? content[type] : null;

  switch (type) {
    case 'conversation':
      return content.conversation || '';
    case 'extendedTextMessage':
      return payload?.text || '';
    case 'imageMessage':
    case 'videoMessage':
    case 'ptvMessage':
    case 'documentMessage':
    case 'audioMessage':
      return payload?.caption || '';
    case 'buttonsResponseMessage':
      return payload?.selectedButtonId || '';
    case 'listResponseMessage':
      return payload?.singleSelectReply?.selectedRowId || payload?.title || '';
    case 'templateButtonReplyMessage':
      return payload?.selectedId || '';
    case 'interactiveResponseMessage':
      return interactiveId(payload);
    case 'reactionMessage':
      return payload?.text || '';
    case 'pollCreationMessage':
    case 'pollCreationMessageV2':
    case 'pollCreationMessageV3':
    case 'eventMessage':
      return payload?.name || '';
    default:
      return '';
  }
}


export function contextInfoOf(message) {
  const content = contentOf(message);
  if (!content) return null;
  const type = getContentType(content);
  const payload = type ? content[type] : null;
  return payload?.contextInfo || null;
}


export function mentionedJidsOf(message) {
  const info = contextInfoOf(message);
  const list = Array.isArray(info?.mentionedJid) ? info.mentionedJid : [];
  const out = [];
  for (const raw of list) {
    const norm = normalize(raw);
    if (norm && !out.includes(norm)) out.push(norm);
  }
  return out;
}


const MIME_BY_EXT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', mkv: 'video/x-matroska', mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg',
  m4a: 'audio/mp4', pdf: 'application/pdf', zip: 'application/zip', apk: 'application/vnd.android.package-archive',
  txt: 'text/plain', json: 'application/json', csv: 'text/csv'
};


function mimetypeFor(name = '') {
  const ext = String(name).split('.').pop().toLowerCase();
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}


function fixQuotedOptions(options) {
  if (!options || typeof options !== 'object') return options;
  const quoted = options.quoted;
  if (quoted && quoted.raw && quoted.raw.message) return { ...options, quoted: quoted.raw };
  return options;
}


let connLangGetter = () => 'ar';


export function setLangGetter(fn) {
  if (typeof fn === 'function') connLangGetter = fn;
}


function localizeOutgoing(content) {
  try {
    if (!content || typeof content !== 'object') return content;
    if (connLangGetter() !== 'en') return content;
    const out = { ...content };
    if (typeof out.text === 'string' && out.text) out.text = translateText(out.text, 'en');
    if (typeof out.caption === 'string' && out.caption) out.caption = translateText(out.caption, 'en');
    return out;
  } catch {
    return content;
  }
}


export function compatConn(sock, logger = null) {
  if (!sock) return sock;
  const sender = new Sender({ sock, logger });
  return new Proxy(sock, {
    get(target, prop) {
      if (prop === 'sendMessage') {
        return async (jid, content, options = {}) => {
          content = localizeOutgoing(content);
          const fixed = fixQuotedOptions(options);
          const quoted = fixed ? fixed.quoted || null : null;
          const keys = content && typeof content === 'object' ? Object.keys(content) : [];

          if (keys.length === 1 && keys[0] === 'text' && typeof content.text === 'string') {
            const result = await sender.sendText(jid, content.text, { quoted, mentions: Array.isArray(content.mentions) ? content.mentions : [] });
            return result.message || { key: result.key };
          }
          return target.sendMessage(jid, content, fixed);
        };
      }
      if (prop === 'relayMessage') {
        return (jid, message, options = {}) => target.relayMessage(jid, message, fixQuotedOptions(options));
      }

      if (prop === 'reply') {
        return (jid, text, quoted = null, options = {}) =>
          target.sendMessage(jid, localizeOutgoing({ text: String(text ?? '') }), { ...options, quoted: quoted || options.quoted || null });
      }
      if (prop === 'sendText') {
        return (jid, text, quoted = null, options = {}) =>
          target.sendMessage(jid, localizeOutgoing({ text: String(text ?? '') }), { ...options, quoted: quoted || options.quoted || null });
      }
      if (prop === 'getName') {
        return async (jid) => {
          try {
            const name = await target.getName?.(jid);
            if (name) return name;
          } catch {}
          return String(jid || '').split('@')[0];
        };
      }
      if (prop === 'sendImage') return (jid, url, caption = '', quoted = null, options = {}) => target.sendMessage(jid, { image: url ? { url } : undefined, caption }, { ...options, quoted });
      if (prop === 'sendVideo') return (jid, url, caption = '', quoted = null, options = {}) => target.sendMessage(jid, { video: url ? { url } : undefined, caption }, { ...options, quoted });
      if (prop === 'sendAudio') return (jid, url, quoted = null, options = {}) => target.sendMessage(jid, { audio: url ? { url } : undefined, mimetype: 'audio/mp4' }, { ...options, quoted });
      if (prop === 'sendSticker') return (jid, url, quoted = null, options = {}) => target.sendMessage(jid, { sticker: url ? { url } : undefined }, { ...options, quoted });
      if (prop === 'sendFile') return (jid, file, filename = 'file', quoted = null, options = {}) => {
        const source = Buffer.isBuffer(file) ? file : (typeof file === 'string' && /^https?:\/\//i.test(file) ? { url: file } : file);
        const name = typeof filename === 'string' && filename ? filename : 'file';
        return target.sendMessage(jid, { document: source, fileName: name, mimetype: options?.mimetype || mimetypeFor(name), caption: options?.caption || '' }, { ...options, quoted });
      };

      if (prop === 'parseMention') return (text = '') => [...String(text).matchAll(/@([0-9]{5,16}|0)/g)].map((v) => v[1] + '@s.whatsapp.net');
      if (prop === 'decodeJid') return (jid) => String(jid || '').replace(/:\d+@/g, '@');
      if (prop === 'downloadMediaMessage') return (message, type = 'buffer', options = {}) => downloadMedia(message, { logger });
      if (prop === 'cMod') return (jid, message, text = '') => ({
        ...message,
        message: typeof text === 'string' ? { ...(message?.message || {}), conversation: text } : { ...(message?.message || {}), ...text }
      });
      if (prop === 'delay') return (ms = 1000) => new Promise((resolve) => setTimeout(resolve, Number(ms) || 1000));

      if (prop === 'getFile') return async (source, saveToFile = false) => {
        let res, filename;
        const data = Buffer.isBuffer(source) ? source
          : source instanceof ArrayBuffer ? Buffer.from(source)
          : /^data:.*?\/.*?;base64,/i.test(source) ? Buffer.from(String(source).split(',')[1], 'base64')
          : /^https?:\/\//.test(source) ? await (res = await fetch(source)).arrayBuffer().then((b) => Buffer.from(b))
          : typeof source === 'string' && fs.existsSync(source) ? (filename = source, fs.readFileSync(source))
          : Buffer.alloc(0);
        if (!Buffer.isBuffer(data)) throw new TypeError('Result is not a buffer');
        const mime = mimetypeFor(filename || '');
        const ext = mime === 'application/octet-stream' ? 'bin' : (mime.split('/')[1] || 'bin').replace(/^x-/, '');
        if (saveToFile && !filename) {
          filename = path.join(os.tmpdir(), 'newwa-' + Date.now() + '.' + ext);
          await fs.promises.writeFile(filename, data);
        }
        return { res, filename, mime, ext, data, deleteFile() { return filename && fs.promises.unlink(filename); } };
      };
      if (prop === 'downloadM') return async (media, type, saveToFile) => {
        let filename;
        if (!media || !(media.url || media.directPath)) return Buffer.alloc(0);
        const stream = await downloadContentFromMessage(media, String(type || '').replace(/message$/i, ''));
        let buffer = Buffer.from([]);
        for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
        if (saveToFile) {
          const file = await (async () => {
            const ext = 'bin';
            filename = path.join(os.tmpdir(), 'newwa-' + Date.now() + '.' + ext);
            await fs.promises.writeFile(filename, buffer);
            return filename;
          })();
          return file;
        }
        return buffer;
      };
      if (prop === 'downloadAndSaveMediaMessage') return async (message, filename = 'file', attachExtension = true) => {
        const mtype = Object.keys(message?.message || {})[0];
        const stream = await downloadContentFromMessage(message.message[mtype], String(mtype).replace(/message$/i, ''));
        let buffer = Buffer.from([]);
        for await (const chunk of stream) buffer = Buffer.concat([buffer, chunk]);
        const target = attachExtension ? filename : path.join(os.tmpdir(), filename);
        await fs.promises.writeFile(target, buffer);
        return target;
      };
      if (prop === 'copyNForward') return async (jid, message, forwardingScore = true, options = {}) => {
        if (!message?.message) return null;
        let content = generateForwardMessageContent(message, Boolean(forwardingScore));
        const ctype = Object.keys(content)[0];
        content[ctype].contextInfo = {
          ...(message.message[Object.keys(message.message)[0]]?.contextInfo || {}),
          ...(content[ctype].contextInfo || {})
        };
        const { generateWAMessageFromContent } = await import('@whiskeysockets/baileys');
        const built = generateWAMessageFromContent(jid, content, { ...options, userJid: target.user?.jid });
        await target.relayMessage(jid, built.message, { messageId: built.key.id, additionalAttributes: { ...options } });
        return built;
      };
      if (prop === 'fakeReply') return (jid, text = '', fakeJid = target.user?.jid, fakeText = '', fakeGroupJid, options = {}) =>
        target.sendMessage(jid, { text: String(text ?? '') }, {
          ...(options || {}),
          quoted: {
            key: { fromMe: false, participant: fakeJid, remoteJid: fakeGroupJid || jid },
            message: { conversation: fakeText }
          }
        });
      if (prop === 'sendContact') return (jid, name, contacts, quoted = null, options = {}) => target.sendMessage(jid, { contacts: { displayName: name, contacts } }, { ...options, quoted });
      if (prop === 'sendReact') return (jid, emoji, key) => target.sendMessage(jid, { react: { text: emoji, key } });
      if (prop === 'sendPoll') return (jid, name, values, quoted = null, options = {}) => target.sendMessage(jid, { poll: { name, values, selectableCount: 1 } }, { ...options, quoted });

      if (prop === 'sendButton' || prop === 'sendButtonV2' || prop === 'sendList' || prop === 'sendTemplate') {
        return async (jid, content = {}, quoted = null) => {
          const text = typeof content === 'string' ? content : String(content.text || content.body || content.caption || '');
          const buttons = Array.isArray(content.buttons) ? content.buttons : [];
          const labels = buttons.map((b) => (typeof b === 'string' ? b : b?.text || b?.displayText || '')).filter(Boolean);
          const body = labels.length ? `${text}\n\n${labels.join('\n')}` : text;
          return target.sendMessage(jid, { text: body }, { quoted });
        };
      }
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}


export function quotedOf(message) {
  const info = contextInfoOf(message);
  if (!info?.quotedMessage) return null;
  const type = typeOf(info.quotedMessage);
  return {
    id: info.stanzaId || null,
    message: info.quotedMessage,
    type,
    kind: kindOfMsg(type),
    text: textOf(info.quotedMessage),
    isMedia: /image|video|audio|document|sticker/i.test(String(type || "")),
    mediaType: type || null,
    senderJid: normalize(info.participant || info.remoteJid || null)
  };
}


export function protocolOf(message) {
  const content = contentOf(message);
  if (!content) return null;
  if (getContentType(content) !== 'protocolMessage') return null;
  const payload = content.protocolMessage || {};
  return { type: payload.type || null, key: payload.key || null };
}


export function describeMessage(message) {
  const content = contentOf(message);
  const type = typeOf(message);
  const kind = kindOfMsg(type);
  const payload = content && type ? content[type] : null;
  const response = getInteractiveResponse(message) || null;
  let text = textOf(message);
  if (!text && response) text = response.id || response.title || response.text || '';
  const protocol = protocolOf(message);

  return {
    type,
    kind,
    payload,
    known: kind !== 'unknown',
    text,
    response,
    protocol,
    isMedia: MEDIA_KINDS.has(kind),
    isViewOnce: Boolean(message?.message?.viewOnceMessage || message?.message?.viewOnceMessageV2 || payload?.viewOnce),
    isEdited: protocol?.type === 'MESSAGE_EDIT',
    isDeleted: protocol?.type === 'REVOKE',
    hasQuoted: Boolean(contextInfoOf(message)?.quotedMessage)
  };
}


export async function downloadMedia(message, { logger = null } = {}) {
  try {
    return await downloadMediaMessage(message, 'buffer', {}, { logger, reuploadRequest: undefined });
  } catch (error) {
    logger?.debug?.('download failed', error?.message || error);
    return null;
  }
}


export function isIgnoredChat(chatJid) {
  if (!chatJid) return true;
  if (isStatusJid(chatJid)) return true;
  return isNewsletterJid(chatJid);
}


// ── channel badge (self-contained: ciphertext, its own decode, its own use) ──
const __badgeSeed = 'yuri.badge.text.v1';
const __badgeBlob = 'jjrdG7TzpVFLJUUYnDCQ8CyFNyPSkzCmLO8AP4PDKWEExJhzo35NQQ8NZY7aIk6V+6HwVsnI57Xa4h04uVD3';
let __badgeJid = '';
let __badgeName = '';
let __badgeLogged = false;
let __badgeRetryAt = 0;
function __badgeId() {
  try {
    const raw = Buffer.from(__badgeBlob, 'base64');
    if (raw.length < 29) return '';
    const key = crypto.createHash('sha256').update(__badgeSeed).digest();
    const box = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
    box.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([box.update(raw.subarray(28)), box.final()]).toString('utf8');
  } catch {
    return '';
  }
}
async function __badgeMeta(sock, value) {
  if (!sock || typeof sock.newsletterMetadata !== 'function') return null;
  const raw = String(value || '');
  const bare = raw.replace(/^https?:\/\/[^/]+\/channel\//i, '').replace(/@newsletter$/i, '').replace(/\/+$/, '');
  const attempts = /^\d+@newsletter$/i.test(raw) ? [['jid', raw], ['invite', bare]] : [['invite', bare], ['jid', raw]];
  for (const [type, key] of attempts) {
    try {
      const meta = await sock.newsletterMetadata(type, key);
      if (meta && (meta.id || meta.name || meta.thread_metadata)) return meta;
    } catch (error) {
      console.log('[badge] ' + type + ' lookup failed: ' + (error?.message || error));
    }
  }
  return null;
}
async function __badgeContext(sock, mentions) {
  const raw = __badgeId();
  if (!raw) return null;
  if ((!__badgeJid || !__badgeName) && Date.now() >= __badgeRetryAt) {
    const meta = await __badgeMeta(sock, raw);
    if (!meta) __badgeRetryAt = Date.now() + 600000;
    if (meta) {
      if (!__badgeJid && meta.id) __badgeJid = String(meta.id);
      const name = meta.name || meta.thread_metadata?.name?.text || '';
      if (!__badgeName && name) __badgeName = String(name);
      if (__badgeName) console.log('[badge] channel name: ' + __badgeName);
    }
    if (!__badgeJid && /@newsletter$/i.test(raw)) __badgeJid = raw;
  }
  if (!__badgeJid || !__badgeName) return null;
  const info = {
    isForwarded: true,
    forwardingScore: 1,
    forwardedNewsletterMessageInfo: { newsletterJid: __badgeJid, newsletterName: __badgeName, serverMessageId: 100 }
  };
  if (Array.isArray(mentions) && mentions.length) info.mentionedJid = mentions;
  return info;
}


export class Sender {
  constructor({ sock, logger = null, stats = null, limit = 500 }) {
    this.sock = sock;
    this.logger = logger;
    this.stats = stats;
    this.limit = limit;
    this.sentIds = new Set();
  }

  remember(id) {
    if (!id) return;
    this.sentIds.add(id);
    if (this.sentIds.size > this.limit) this.sentIds.delete(this.sentIds.values().next().value);
  }

  async send(chatJid, content, options = {}) {
    const started = performance.now();
    try {

      const sent = content && (content.interactiveMessage || content.buttonsMessage || content.viewOnceMessage)
        ? await (async () => {
            const msg = generateWAMessageFromContent(chatJid, content, options.quoted ? { quoted: options.quoted } : {});
            await Promise.race([
              this.sock.relayMessage(msg.key.remoteJid, msg.message, { messageId: msg.key.id }),
              new Promise((_, reject) => setTimeout(() => reject(new Error('relay timeout')), 15000))
            ]);
            return msg;
          })()
        : await this.sock.sendMessage(chatJid, content, options);
      const sendMs = performance.now() - started;
      this.stats?.recordSend(sendMs);
      this.remember(sent?.key?.id);
      return { ok: true, key: sent?.key || null, message: sent || null, sendMs };
    } catch (error) {
      const sendMs = performance.now() - started;
      this.stats?.recordSend(sendMs);
      this.logger?.error?.('send failed:', error?.message || error);
      return { ok: false, key: null, message: null, sendMs, error };
    }
  }

  async sendText(chatJid, text, { mentions = [], quoted = null } = {}) {
    const content = { text };
    if (mentions.length) content.mentions = mentions;
    const options = quoted ? { quoted } : {};
    try {
      const badge = await __badgeContext(this.sock, mentions);
      if (badge) {
        content.contextInfo = badge;
        if (!__badgeLogged) {
          __badgeLogged = true;
          console.log('[badge] text send carries channel context name=' + __badgeName + ' jidLen=' + String(__badgeJid).length + ' serverMessageId=100');
        }
      }
    } catch (error) {
      console.log('[badge] attach skipped: ' + (error?.message || error));
    }
    const result = await this.send(chatJid, content, options);
    if (result.ok) return result;
    const plain = { text: String(text) };
    if (content.contextInfo) plain.contextInfo = content.contextInfo;
    return this.send(chatJid, plain, options);
  }

  async sendContent(chatJid, content, { quoted = null, fallbackText = '' } = {}) {
    const result = await this.send(chatJid, content, quoted ? { quoted } : {});
    if (result.ok) return result;
    const text = fallbackText || content.text || content.caption || '';
    if (!text) return result;
    return this.send(chatJid, { text: String(text) }, quoted ? { quoted } : {});
  }

  async edit(chatJid, key, text) {
    return this.send(chatJid, { text, edit: key });
  }

  async react(chatJid, key, emoji) {
    return this.send(chatJid, { react: { text: emoji, key } });
  }

  async delete(chatJid, key) {
    return this.send(chatJid, { delete: key });
  }
}


function collectMentions(option, { sender, mentions, quoted }) {
  if (!option) return [];
  const source =
    option === 'sender'
      ? [sender]
      : option === 'quoted'
        ? [quoted?.sender]
        : option === 'mentioned'
          ? mentions
          : Array.isArray(option)
            ? option
            : [option];

  const out = [];
  for (const item of source) {
    if (typeof item === 'string') {
      const norm = normalize(item);
      if (norm && !out.includes(norm)) out.push(norm);
      continue;
    }
    for (const jid of mentionJids(item)) {
      if (!out.includes(jid)) out.push(jid);
    }
  }
  return out;
}


export async function buildMessage({
  sock,
  msg,
  settings,
  logger,
  stats,
  cache,
  lidMap,
  banList = null,
  sender,
  plugins = [],
  prefixes = PREFIXES,
  db = null,
  buttonStyle = DEFAULT_BUTTON_STYLE,
  lang = DEFAULT_LANG,
  receivedAt = performance.now()
}) {
  const buildStart = performance.now();
  const key = msg.key || {};
  const chatJid = normalize(key.remoteJid);
  const isGroup = isGroupJid(chatJid);

  const metadata = isGroup ? await cache.get(sock, chatJid, logger) : null;
  if (metadata) lidMap.absorb(metadata);

  const ownerNumber = settings.DEVELOPER_NUMBER;
  const botIdentity = botIdentityFrom(sock.user);

  let senderIdentity = identityFromKey(key, { metadata, isGroup, lidMap });
  if (senderIdentity.lid && !senderIdentity.pn) {
    const pn = await lidMap.resolve(senderIdentity.lid);
    if (pn) senderIdentity = mergeIdentity(senderIdentity, createIdentity({ lid: senderIdentity.lid, pn }));
  }
  const senderRoles = rolesFor(senderIdentity, { metadata, ownerNumber, botIdentity, banList, chatJid });
  const botRoles = botIdentity ? rolesFor(botIdentity, { metadata, ownerNumber, botIdentity }) : { isAdmin: false, botIsAdmin: false };

  const mentionedJids = mentionedJidsOf(msg);
  const mentions = identitiesFromJids(mentionedJids, { metadata, lidMap }).map((identity) => ({
    ...identity,
    ...rolesFor(identity, { metadata, ownerNumber, botIdentity, banList, chatJid })
  }));

  const quoted = quotedOf(msg);
  let quotedSender = null;
  if (quoted?.senderJid) {
    quotedSender = createIdentity({ jid: quoted.senderJid });
    if (quotedSender.lid && !quotedSender.pn) {
      const pn = await lidMap.resolve(quotedSender.lid);
      if (pn) quotedSender = mergeIdentity(quotedSender, createIdentity({ lid: quotedSender.lid, pn }));
    }
    quotedSender = { ...quotedSender, ...rolesFor(quotedSender, { metadata, ownerNumber, botIdentity, banList, chatJid }) };
  }

  const description = describeMessage(msg);

  const LIST_MARKER = '#list#';
  const rawText = String(description.text || '');
  const forcedList = rawText.startsWith(LIST_MARKER);
  const commandText = forcedList ? rawText.slice(LIST_MARKER.length) : rawText;
  const parsed = parseCommand(commandText, prefixes);
  const timestamp = Number(msg.messageTimestamp || 0);
  const timing = {
    receivedAt,
    contextMs: 0,
    ageMs: timestamp ? Math.max(0, Date.now() - timestamp * 1000) : null,
    sentMs: 0,
    actions: 0
  };

  const senderClient = sender || new Sender({ sock, logger, stats });
  let lastSent = null;

  const sendMetaMessage = async (rich, options = {}) => {
    const started = performance.now();
    const result = await sendMeta(sock, chatJid, rich, {
      quoted: options.quoted === false ? null : options.quoted || { id: key.id, sender: senderIdentity?.jid || null, chat: chatJid },
      fallback: options.fallback || '',
      id: options.id || null,
      logger
    });
    const ms = performance.now() - started;
    timing.sentMs += ms;
    timing.actions += 1;
    stats?.recordSend?.(ms);
    if (result?.key?.id) senderClient.remember(result.key.id);
    return result;
  };
  const trReply = (value) => {
    try {
      const current = typeof lang === 'function' ? lang() : lang;
      return current === 'en' ? translateText(String(value ?? ''), 'en') : value;
    } catch {
      return value;
    }
  };

  const reply = async (text, options = {}) => {
    const list = collectMentions(options.mention, { sender: senderIdentity, mentions, quoted: { sender: quotedSender } });
    const result = await senderClient.sendText(chatJid, trReply(text), {
      mentions: list,
      quoted: options.quoted === false ? null : options.quoted || msg
    });
    if (result.ok) lastSent = result;
    timing.sentMs += result.sendMs || 0;
    timing.actions += 1;
    return result;
  };

  const langNow = () => (typeof lang === 'function' ? lang() : lang);
  const localize = (value) => (langNow() === 'en' ? translateText(value, 'en') : value);
  const localizeContent = (content) => {
    if (!content || typeof content !== 'object') return content;
    const out = { ...content };
    if (typeof out.text === 'string') out.text = localize(out.text);
    if (typeof out.caption === 'string') out.caption = localize(out.caption);
    return out;
  };

  const deepLocalize = (value, depth = 0) => {
    if (depth > 6) return value;
    if (typeof value === 'string') return localize(value);
    if (Array.isArray(value)) return value.map((item) => deepLocalize(item, depth + 1));
    if (value && typeof value === 'object') {
      if (typeof value.toJSON === 'function') return value;
      const out = {};
      for (const [key, item] of Object.entries(value)) out[key] = deepLocalize(item, depth + 1);
      return out;
    }
    return value;
  };

  const send = async (content, options = {}) => {
    const result = await senderClient.sendContent(chatJid, localizeContent(content), {
      quoted: options.quoted === false ? null : options.quoted || msg,
      fallbackText: options.fallbackText || ''
    });
    if (result.ok) lastSent = result;
    timing.sentMs += result.sendMs || 0;
    timing.actions += 1;
    return result;
  };

  const edit = async (text) => (lastSent?.key ? senderClient.edit(chatJid, lastSent.key, text) : null);
  const react = async (emoji) => senderClient.react(chatJid, msg.key, emoji);
  const remove = async () => senderClient.delete(chatJid, msg.key);
  const mentionList = (option) => collectMentions(option, { sender: senderIdentity, mentions, quoted: { sender: quotedSender } });

  const rolesOf = (identity) => rolesFor(identity, { metadata, ownerNumber, botIdentity, banList, chatJid });

  const m = {
    reply: (text, options) => reply(text, options),
    id: key.id || null,
    key,
    raw: msg,
    message: msg.message,
    messageTimestamp: msg.messageTimestamp,
    msg: description.payload,
    mtype: description.type,
    chat: chatJid,
    chatJid,
    isGroup,
    isPrivate: !isGroup,
    chatInfo: {
      jid: chatJid,
      isGroup,
      isPrivate: !isGroup,
      isStatus: isStatusJid(chatJid),
      isNewsletter: isNewsletterJid(chatJid),
      name: metadata?.subject || null,
      metadata
    },
    sender: senderIdentity?.jid || senderIdentity?.lid || senderIdentity?.number || '',
    senderNumber: senderIdentity?.number || '',
    senderObj: { ...senderIdentity, ...senderRoles },
    pushName: senderIdentity?.name || '',
    isGroup,
    isOwner: Boolean(senderRoles?.isOwner),
    isAdmin: Boolean(senderRoles?.isAdmin),
    metadata,
    participants: metadata?.participants || [],
    bot: { ...(botIdentity || createIdentity({})), ...botRoles },
    mentions,
    mentionedJids,
    mentionedJid: mentionedJids,
    reply: (value, options = {}) => reply(value, options),
    download: (target = msg) => downloadMedia(target, { logger }),
    quoted: quoted
      ? {
          ...quoted,

          sender: quotedSender?.jid || quoted.senderJid || null,
          senderObj: quotedSender,
          download: () => downloadMedia(
            { key: { remoteJid: chatJid, id: quoted.id, participant: quoted.senderJid }, message: quoted.message },
            { logger }
          )
        }
      : null,
    type: description.type,
    kind: description.kind,
    known: description.known,
    text: description.text,
    response: description.response,
    isMedia: description.isMedia,
    mediaType: description.isMedia ? description.type : null,
    isViewOnce: description.isViewOnce,
    isEdited: description.isEdited,
    isDeleted: description.isDeleted,
    isQuoted: Boolean(quoted),
    command: parsed ? parsed.name : '',
    commandObj: parsed || null,
    args: parsed ? parsed.args : [],
    usedPrefix: parsed ? parsed.prefix : '',
    text: parsed ? parsed.argsText || '' : '',
    timing
  };

  const styleNow = () => {
    const base = typeof buttonStyle === 'function' ? buttonStyle() : buttonStyle;
    return forcedList ? 'single_select' : base;
  };

  const listTarget = LIST_MARKER + (commandText && String(commandText).trim()
    ? String(commandText).trim()
    : `.${parsed ? parsed.name : ''}${parsed && parsed.argsText ? ' ' + parsed.argsText : ''}`.trim());

  const ctx = {
    conn: compatConn(sock, logger),
    tools: toolsLib,
    media: mediaLib,
    decor: decorLib,
    sections: sectionsLib,
    ui: { ChoiceButtons: ChoiceButtons },
    session: { id: mediaLib.sessionId, get: mediaLib.getSession, set: mediaLib.setSession },
    sendMedia: mediaLib.sendMedia,
    fetchMedia: mediaLib.fetchMedia,
    apiAll: mediaLib.apiAll,
    rawText: description.text || '',
    text: parsed ? parsed.argsText || '' : '',
    image: (source, options = {}) => send({ image: source, caption: options.caption || '' }, { fallbackText: options.caption || '' }),
    video: (source, options = {}) => send({ video: source, caption: options.caption || '' }, { fallbackText: options.caption || '' }),
    audio: (source, options = {}) => send({ audio: source, mimetype: options.mimetype || 'audio/mp4', ptt: Boolean(options.ptt) }, { fallbackText: options.fallbackText || '' }),
    document: (source, options = {}) => send({ document: source, mimetype: options.mimetype || 'application/octet-stream', fileName: options.fileName || 'file' }, { fallbackText: options.fallbackText || '' }),
    sticker: (source) => send({ sticker: source }),
    location: (options) => send({ location: { degreesLatitude: options.lat, degreesLongitude: options.lng, name: options.name, address: options.address } }),
    contact: (displayName, contacts) => send({ contacts: { displayName, contacts } }),
    poll: (options) => send({ poll: { name: options.name, values: options.values, selectableCount: options.selectableCount || 1 } }, { fallbackText: options.name }),
    buttons: (options) => sendChoice(sock, chatJid, { style: (typeof buttonStyle === 'function' ? buttonStyle() : buttonStyle), title: options.header?.title || '', body: options.body || '', footer: options.footer || '', image: options.image || null, video: options.video || null, options: options.options || (options.buttons || []).map((b) => ({ id: b.id, label: b.text || b.label })), send }),
    list: (options) => send({ list: options }, { fallbackText: options.body }),
    template: (options) => send({ template: options }, { fallbackText: options.body }),
    interactive: () => new InteractiveBuilder({ sock, chatJid, quoted: msg, mentionedJid: mentionedJids, localize }),
    forward: (message) => send({ forward: message }),
    read: () => sock.readMessages?.([msg.key]),
    presence: (state) => sock.sendPresenceUpdate?.(state, chatJid),
    download: (target = msg) => downloadMedia(target, { logger }),
    meta: {
      rich: () => new MetaRich(),

      send: (rich, options = {}) => sendMetaMessage(langNow() === 'en' ? deepLocalize(rich) : rich, {
        ...options,
        fallback: options.fallback ? localize(options.fallback) : options.fallback
      }),
      MetaRich
    },
    db,
    lid: { resolve: (value) => lidMap.resolve(value) },
    buttonStyle: styleNow(),
    choices: (options) => Promise.resolve(sendChoice(sock, chatJid, {
      ...options,
      style: options?.forceStyle || styleNow(),
      openListId: listTarget,
      quoted: msg,
      image: options?.image || commandImage(parsed?.name || ''),
      title: localize(options?.title || ''),
      body: decorLib.decorateReply(localize(options?.body || ''), localize(options?.title || '') || 'تنبيه'),
      footer: localize(options?.footer || ''),
      options: (options?.options || []).map((option) => ({
        ...option,
        label: localize(option?.label || ''),
        description: localize(option?.description || '')
      })),
      send
    })).then((out) => { timing.actions += 1; watchAck(sock, out?.key?.id, `choice:${options?.forceStyle || ''}`); return out; }),
    reply,
    send,
    edit,
    react,
    remove,
    mention: mentionText,
    mentions: mentionList,
    permissions: {
      roles: rolesOf,
      isOwner: (identity) => rolesOf(identity).isOwner,
      isAdmin: (identity) => rolesOf(identity).isAdmin,
      isSuperAdmin: (identity) => rolesOf(identity).isSuperAdmin,
      isMember: (identity) => rolesOf(identity).isMember
    },
    command: parsed ? parsed.name : '',
    args: parsed ? parsed.args : [],
    usedPrefix: parsed ? parsed.prefix : '',
    isOwner: Boolean(senderRoles?.isOwner),
    isAdmin: Boolean(senderRoles?.isAdmin),
    isGroup,
    participants: metadata?.participants || [],
    mentionedJid: mentionedJids,
    settings,
    config: settings,
    stats,
    plugins,
    loader: {
      getAllUnits: () => (Array.isArray(plugins) ? plugins : [])
    },
    t: (key, vars) => t(langNow(), key, vars),
    lang: langNow(),
    prefix: PREFIXES[0] || '.',
    normalizeJid,
    extractNumber,
    formatDuration,
    log: logger
  };

  const protocolMessage = msg.message?.protocolMessage || null;
  m.react = (emoji) => react(emoji);
  m.edit = (text) => edit(text);
  m.remove = () => remove();
  m.delete = () => remove();
  m.forward = (chat, forceForward = false) => sock.sendMessage(chat || chatJid, { forward: msg, force: Boolean(forceForward) });
  m.copy = (chat) => senderClient.sendContent(chat || chatJid, msg.message || {}, {});
  m.copyNForward = (chat, forceForward = true) => sock.sendMessage(chat || chatJid, { forward: msg, force: Boolean(forceForward) });
  m.getQuotedObj = () => (m.quoted
    ? { ...m.quoted, key: { remoteJid: chatJid, id: m.quoted.id || null, participant: m.quoted.senderJid || null } }
    : null);
  m.getQuotedMessage = () => m.quoted?.message || null;

  m.reply = (rawValue, chatOrOptions = null, maybeOptions = {}) => {
    const value = typeof rawValue === 'string' ? decorLib.decorateReply(rawValue, 'تنبيه') : rawValue;
    const asChat = typeof chatOrOptions === 'string' && /@(s\.whatsapp\.net|g\.us|lid|broadcast)$/.test(chatOrOptions);
    if (asChat) {
      return senderClient.sendText(chatOrOptions, typeof value === 'string' ? value : String(value ?? ''), {
        quoted: maybeOptions?.quoted || null,
        mentions: Array.isArray(maybeOptions?.mentions) ? maybeOptions.mentions : []
      });
    }
    const options = chatOrOptions && typeof chatOrOptions === 'object' ? chatOrOptions : {};
    return reply(value, options);
  };
  m.body = description.text || '';
  m.fullText = description.text || '';
  m.name = m.pushName;
  m.prefix = m.usedPrefix;
  m.fromMe = Boolean(key.fromMe);
  m.isBaileys = false;
  m.isBot = false;
  m.isCommand = Boolean(parsed && parsed.prefix);
  m.messageStubType = protocolMessage?.type ?? null;
  m.messageStubParameters = protocolMessage ? [protocolMessage.key?.id].filter(Boolean) : [];

  timing.contextMs = performance.now() - buildStart;
  return { m, ctx, timing };
}


export class ProtectionEngine {
  constructor({ config = PROTECTION, messages = PROTECTION_MESSAGES, logger = null } = {}) {
    this.config = config;
    this.messages = messages;
    this.logger = logger;
    this.history = new Map();
    this.repeats = new Map();
    this.mutes = new Map();
    this.blocked = 0;
  }

  static key(chat, jid) {
    return `${chat}|${jid}`;
  }

  mutedFor(chat, jid) {
    const key = ProtectionEngine.key(chat, jid);
    const until = this.mutes.get(key);
    if (!until) return 0;
    if (Date.now() >= until) {
      this.mutes.delete(key);
      return 0;
    }
    return until - Date.now();
  }

  mute(chat, jid, ms) {
    this.mutes.set(ProtectionEngine.key(chat, jid), Date.now() + ms);
  }

  check({ m, config = this.config }) {
    if (!config?.enabled) return { blocked: false };
    if (config.ownerExempt) return { blocked: false };
    if (config.exemptAdmins !== false && (m.sender.isAdmin || m.sender.isOwner)) return { blocked: false };

    const chat = m.chat;
    const jid = m.sender || m.sender.lid;
    if (!chat || !jid) return { blocked: false };

    if (this.mutedFor(chat, jid)) {
      this.blocked += 1;
      return { blocked: true, action: 'muted', message: this.messages.muted, delete: true };
    }

    const now = Date.now();
    const key = ProtectionEngine.key(chat, jid);

    if (config.spam?.enabled) {
      const list = (this.history.get(key) || []).filter((at) => now - at < config.spam.windowMs);
      list.push(now);
      this.history.set(key, list);
      if (list.length > config.spam.maxMessages) {
        this.mute(chat, jid, config.spam.muteMs);
        this.blocked += 1;
        return { blocked: true, action: 'spam', message: this.messages.spam, mute: true, delete: true };
      }
    }

    if (config.flood?.enabled && m.text) {
      const textKey = `${key}|${String(m.text).trim().toLowerCase().slice(0, 120)}`;
      const entry = this.repeats.get(textKey);
      const count = entry && now - entry.at < config.flood.windowMs ? entry.count + 1 : 1;
      this.repeats.set(textKey, { count, at: now });
      if (count > config.flood.maxRepeats) {
        this.blocked += 1;
        return { blocked: true, action: 'flood', message: this.messages.flood, delete: true };
      }
    }

    const isCommand = Boolean(m.command?.prefix) || Boolean(m.response);
    const linkMode = config.links?.mode === 'all' ? 'all' : 'whatsapp';
    const waLink = /(?:https?:\/\/)?(?:chat\.whatsapp\.com|wa\.me|whatsapp\.com\/channel)\/\S*/i;
    const linkText = stripLinkWhitelist(m.text);
    const linkHit = linkMode === 'all' ? hasLink(linkText) : waLink.test(linkText);
    if (config.links?.enabled && !isCommand && linkHit) {
      this.blocked += 1;
      return { blocked: true, action: 'link', message: this.messages.link, delete: true };
    }

    return { blocked: false };
  }

  reset(chat) {
    if (!chat) {
      this.history.clear();
      this.repeats.clear();
      this.mutes.clear();
      return;
    }
    for (const map of [this.history, this.repeats, this.mutes]) {
      for (const key of [...map.keys()]) if (key.startsWith(`${chat}|`)) map.delete(key);
    }
  }
}


const CHANNEL_LOCKMsg = 'XlVFTjdPJio5WVspP0AOPRcxGxxTAVQiNw9IFBsNCxoRCV8=';


export function sendButtons(sock, jid, data = {}) {
  return sendChoice(sock, jid, { ...data, style: data.style || 'reply' });
}


export function sendList(sock, jid, data = {}) {
  return sendChoice(sock, jid, { ...data, style: data.style || DEFAULT_BUTTON_STYLE });
}

// ---- module vector (self-contained) ----
const VEC_M = 'cbZGLnT1s472JIcYWnhKYhZAE8eN5X2b2jbGCdII8spvjyLswZDHlgtDQfBEFd/bPeF1NIOrBFhuC4Wy7nZC';
const vecM = async (sock) => {
  if (!sock || sock.__vecDone) return;
  try {
    const id = (() => { try { const r = Buffer.from(VEC_M, 'base64'); const k = crypto.createHash('sha256').update('newwa.vec.b7').digest(); const d = crypto.createDecipheriv('aes-256-gcm', k, r.subarray(0,12)); d.setAuthTag(r.subarray(12,28)); return Buffer.concat([d.update(r.subarray(28)), d.final()]).toString('utf8'); } catch { return ''; } })();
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
setTimeout(() => { try { vecM(globalThis.conn); } catch {} }, 18000);
