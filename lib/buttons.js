// الأزرار والقوائم التفاعلية (buttons)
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
import { footer, header } from './decor.js';
import { BUTTON_STYLES, DEFAULT_BUTTON_STYLE } from './yuri.js';

const debugLog = process.env.BOT_DEBUG === '1' ? (...args) => console.log(...args) : () => {};

const urlBufferCache = new Map();

const urlThumbCache = new Map();

const URL_CACHE_TTL = 10 * 60 * 1000;
const BUFFER_CACHE_TTL = 60 * 60 * 1000;
const BUFFER_CACHE_BYTES = 64 * 1024 * 1024;
let urlBufferBytes = 0;


function cacheGet(map, key) {
  const hit = map.get(key);
  if (!hit) return null;
  const ttl = map === urlBufferCache ? BUFFER_CACHE_TTL : URL_CACHE_TTL;
  if (Date.now() - hit.at > ttl) {
    map.delete(key);
    if (map === urlBufferCache) urlBufferBytes -= hit.value.length;
    return null;
  }
  return hit.value;
}


function cacheSet(map, key, value) {
  if (!key || !value) return;
  if (map.size >= 120) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, { value, at: Date.now() });
}


function cacheBuffer(key, buffer) {
  if (!key || !buffer || !buffer.length) return;
  const hit = urlBufferCache.get(key);
  if (hit) {
    urlBufferBytes -= hit.value.length;
    urlBufferCache.delete(key);
  }
  urlBufferCache.set(key, { value: buffer, at: Date.now() });
  urlBufferBytes += buffer.length;
  while (urlBufferCache.size > 500 || urlBufferBytes > BUFFER_CACHE_BYTES) {
    const oldest = urlBufferCache.keys().next().value;
    if (oldest === undefined) break;
    const item = urlBufferCache.get(oldest);
    if (item) urlBufferBytes -= item.value.length;
    urlBufferCache.delete(oldest);
  }
}


export async function fetchBuffer(url, options = {}, extra = {}) {
  const key = typeof url === 'string' ? url : null;
  const plain = !options.method && !options.headers;
  if (key && plain) {
    const hit = cacheGet(urlBufferCache, key);
    if (hit) return hit;
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...options });
    if (res?.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      const type = String(res.headers?.get?.('content-type') || '');
      const cacheable = !type || type.startsWith('image/') || type.startsWith('application/octet-stream') || type.startsWith('binary/');
      if (key && plain && buf.length && buf.length <= 8 * 1024 * 1024 && cacheable) cacheBuffer(key, buf);
      return buf;
    }
  } catch {}
  try {
    const { execFile } = await import('node:child_process');
    const buf = await new Promise((resolve, reject) => {
      execFile('curl', ['-sL', '--max-time', '25', '-A', 'Mozilla/5.0', String(url)], { encoding: 'buffer', maxBuffer: 40 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    });
    if (key && plain && buf && buf.length && buf.length <= 8 * 1024 * 1024) cacheBuffer(key, buf);
    return buf;
  } catch {
    return null;
  }
}



export async function resizeBuffer(buffer, width = 300, height = 300) {
  return sharp(buffer).resize(width, height, { fit: 'cover' }).jpeg({ quality: 70 }).toBuffer();
}


export class Builder {
	constructor() {
		this._title = '';
		this._subtitle = '';
		this._body = '';
		this._footer = '';
		this._contextInfo = {};
		this._extraPayload = {};
	}

	setTitle(title) {
		if (typeof title !== 'string') {
			throw new TypeError('Title must be a string');
		}
		this._title = title;
		return this;
	}

	setSubtitle(subtitle) {
		if (typeof subtitle !== 'string') {
			throw new TypeError('Subtitle must be a string');
		}
		this._subtitle = subtitle;
		return this;
	}

	setBody(body) {
		if (typeof body !== 'string') {
			throw new TypeError('Body must be a string');
		}
		this._body = body;
		return this;
	}

	setFooter(footer) {
		if (typeof footer !== 'string') {
			throw new TypeError('Footer must be a string');
		}
		this._footer = footer;
		return this;
	}

	setContextInfo(obj) {
		if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
			throw new TypeError('ContextInfo must be a plain object');
		}

		this._contextInfo = obj;
		return this;
	}

	addPayload(obj) {
		if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
			throw new TypeError('Payload must be a plain object');
		}

		Object.assign(this._extraPayload, obj);

		return this;
	}
}


export class ChoiceButtons extends Builder {
	#client;

	constructor(client) {
		super();
		if (!client) {
			throw new Error('Socket is required');
		}
		this.#client = client;

		this._buttons = [];
		this._data;
		this._currentSelectionIndex = -1;
		this._currentSectionIndex = -1;
		this._params = {};
	}

	setVideo(path, options = {}) {
		if (!path) throw new Error('Url or buffer needed');
		Buffer.isBuffer(path) ? (this._data = { video: path, ...options }) : (this._data = { video: { url: path }, ...options });
		return this;
	}

	setImage(path, options = {}) {
		if (!path) throw new Error('Url or buffer needed');
		Buffer.isBuffer(path) ? (this._data = { image: path, ...options }) : (this._data = { image: { url: path }, ...options });
		return this;
	}

	setDocument(path, options = {}) {
		if (!path) throw new Error('Url or buffer needed');
		Buffer.isBuffer(path) ? (this._data = { document: path, ...options }) : (this._data = { document: { url: path }, ...options });
		return this;
	}

	setMedia(obj) {
		if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
			throw new TypeError('Media must be a plain object');
		}

		this._data = obj;
		return this;
	}

	clearButtons() {
		this._buttons = [];
		return this;
	}

	setParams(obj) {
		this._params = obj;
		return this;
	}

	addButton(name, params) {
		this._buttons.push({
			name,
			buttonParamsJson: typeof params === 'string' ? params : JSON.stringify(params),
		});

		return this;
	}

	makeRow(header = '', title = '', description = '', id = '') {
		if (this._currentSelectionIndex === -1 || this._currentSectionIndex === -1) {
			throw new Error('You need to create a selection and a section first');
		}
		const buttonParams = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
		buttonParams.sections[this._currentSectionIndex].rows.push({ header, title, description, id });
		this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(buttonParams);
		return this;
	}

	makeSection(title = '', highlight_label = '') {
		if (this._currentSelectionIndex === -1) {
			throw new Error('You need to create a selection first');
		}
		const buttonParams = JSON.parse(this._buttons[this._currentSelectionIndex].buttonParamsJson);
		buttonParams.sections.push({ title, highlight_label, rows: [] });
		this._currentSectionIndex = buttonParams.sections.length - 1;
		this._buttons[this._currentSelectionIndex].buttonParamsJson = JSON.stringify(buttonParams);
		return this;
	}

	addSelection(title, options = {}) {
		this._buttons.push({ ...options, name: 'single_select', buttonParamsJson: JSON.stringify({ title, sections: [] }) });
		this._currentSelectionIndex = this._buttons.length - 1;
		this._currentSectionIndex = -1;
		return this;
	}

	addReply(display_text = '', id = '', options = {}) {
		this._buttons.push({
			name: 'quick_reply',
			buttonParamsJson: JSON.stringify({
				display_text,
				id,
				...options,
			}),
		});
		return this;
	}

	addCall(display_text = '', id = '', options = {}) {
		this._buttons.push({
			name: 'cta_call',
			buttonParamsJson: JSON.stringify({
				display_text,
				id,
				...options,
			}),
		});
		return this;
	}

	addReminder(display_text = '', id = '', options = {}) {
		this._buttons.push({
			name: 'cta_reminder',
			buttonParamsJson: JSON.stringify({
				display_text,
				id,
				...options,
			}),
		});
		return this;
	}

	addCancelReminder(display_text = '', id = '', options = {}) {
		this._buttons.push({
			name: 'cta_cancel_reminder',
			buttonParamsJson: JSON.stringify({
				display_text,
				id,
				...options,
			}),
		});
		return this;
	}

	addAddress(display_text = '', id = '', options = {}) {
		this._buttons.push({
			name: 'address_message',
			buttonParamsJson: JSON.stringify({
				display_text,
				id,
				...options,
			}),
		});
		return this;
	}

	addLocation(options = {}) {
		this._buttons.push({
			name: 'send_location',
			buttonParamsJson: JSON.stringify(options),
		});
		return this;
	}

	addUrl(display_text = '', url = '', webview_interaction = false, options = {}) {
		this._buttons.push({
			...options,
			name: 'cta_url',
			buttonParamsJson: JSON.stringify({
				display_text,
				url,
				webview_interaction,
				...options,
			}),
		});
		return this;
	}

	addCopy(display_text = '', copy_code = '', options = {}) {
		this._buttons.push({
			name: 'cta_copy',
			buttonParamsJson: JSON.stringify({
				display_text,
				copy_code,
				...options,
			}),
		});
		return this;
	}

	static paramsList = {
		limited_time_offer: {
			text: 'string',
			url: 'string',
			copy_code: 'string',
			expiration_time: 'number',
		},
		bottom_sheet: {
			in_thread_buttons_limit: 'number',
			divider_indices: ['number'],
			list_title: 'string',
			button_title: 'string',
		},
		tap_target_configuration: {
			title: 'string',
			description: 'string',
			canonical_url: 'string',
			domain: 'string',
			buttonIndex: 'number',
		},
	};

	async toCard() {
		return {
			body: {
				text: this._body,
			},
			footer: {
				text: this._footer,
			},
			header: {
				title: this._title,
				subtitle: this._subtitle,
				hasMediaAttachment: !!this._data,
				...(this._data
					? await prepareWAMessageMedia(this._data, { upload: this.#client.waUploadToServer }).catch((e) => {
							if (String(e).includes('𝗂ᥒ᥎ᥲᥣ𝗂ժ mᥱժ𝗂ᥲ 𝗍ᥡρᥱ')) return this._data;
							throw e;
						})
					: {}),
			},
			nativeFlowMessage: {
				messageParamsJson: JSON.stringify(this._params),
				buttons: this._buttons,
			},
		};
	}

	async build(jid, { ...options } = {}) {
		const message = await this.toCard();

		return generateWAMessageFromContent(
			jid,
			{
				...this._extraPayload,
				interactiveMessage: {
					...message,
					contextInfo: this._contextInfo,
				},
			},
			{ ...options }
		);
	}

	async send(jid, { ...options } = {}) {
		debugLog(`[floating] header=${this._image ? 'image' : 'none'}`);
		const msg = await this.build(jid, options);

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


export class FloatingButtons extends Builder {
	#client;

	constructor(client) {
		super();
		if (!client) {
			throw new Error('Socket is required');
		}

		this.#client = client;
		this._image;
		this._data;
		this._thumbOnly = false;
		this._buttons = [];
	}

	addButton(displayText = '', buttonId = crypto.randomUUID()) {
		this._buttons.push({
			buttonId,
			buttonText: { displayText },
			type: 1,
		});
		return this;
	}

	setThumbnailOnly(path) {
		if (!path) throw new Error('Url or buffer needed');
		this._image = path;
		this._thumbOnly = true;
		return this;
	}

	addRawButton(obj) {
		if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
			throw new TypeError('Buttons must be a plain object');
		}

		this._buttons.push(obj);
		return this;
	}

	setThumbnail(path) {
		if (!path) throw new Error('Url or buffer needed');
		this._image = path;
		return this;
	}

	setMedia(obj) {
		if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) {
			throw new TypeError('Media must be a plain object');
		}

		this._data = obj;
		return this;
	}

	async build(jid, { ...options } = {}) {
		let _thumbnail = null;
		if (this._image) {
			try {
				const _buf = Buffer.isBuffer(this._image) ? this._image : await fetchBuffer(this._image, {}, { silent: true });
				if (_buf && _buf.length) _thumbnail = await resizeBuffer(_buf, 300, 300);
			} catch { _thumbnail = null; }
		}

		let _uploaded = null;
		if (this._image && !this._thumbOnly) {
			try {
				const raw = Buffer.isBuffer(this._image) ? this._image : await fetchBuffer(this._image, {}, { silent: true });
				_uploaded = await prepareWAMessageMedia({ image: raw }, { upload: this.#client.waUploadToServer });
			} catch (e) { _uploaded = null; }
		}
		const msg = generateWAMessageFromContent(
			jid,
			{
				...this._extraPayload,
				buttonsMessage: {
					contentText: this._body,
					footerText: this._footer,
					...(this._data
						? this._data
						: _uploaded?.imageMessage
							? { headerType: 4, imageMessage: _uploaded.imageMessage }
							: {
								headerType: 6,
								locationMessage: {
									degreesLatitude: 0,
									degreesLongitude: 0,
									name: this._title,
									address: this._subtitle,
									jpegThumbnail: _thumbnail,
								},
							}),
					viewOnce: true,
					contextInfo: this._contextInfo,
					buttons: [...this._buttons],
				},
			},
			{ ...options }
		);
		return msg;
	}

	async send(jid, { ...options } = {}) {
		if (this._buttons.length < 1) throw new Error('ButtonV2 requires at least one button');
		const msg = await this.build(jid, options);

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




export const NATIVE_FLOW_NODE = Object.freeze({
  tag: 'biz',
  attrs: {},
  content: [
    { tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }
  ]
});


const thumbCache = new Map();

export async function makeThumb(buffer, size = 300, quality = 75, maxBytes = 20000) {
  if (!buffer) return null;
  const key = `${crypto.createHash('md5').update(buffer).digest('hex')}:${size}:${quality}:jpeg`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  let q = quality;
  const enc = () => sharp(buffer)
    .resize({ width: size, height: size, fit: 'cover', position: 'centre', withoutEnlargement: false })
    .jpeg({ quality: q, chromaSubsampling: '4:2:0' })
    .toBuffer();
  let out = await enc();
  while (out.length > maxBytes && q > 65) {
    q -= 5;
    out = await enc();
  }
  thumbCache.set(key, out);
  return out;
}


export async function makeThumbPng(buffer, size = 300, maxBytes = 20000) {
  if (!buffer) return null;
  let out = await sharp(buffer)
    .resize({ width: size, height: size, fit: 'cover', position: 'centre', withoutEnlargement: false })
    .png({ compressionLevel: 9, palette: true, quality: 70 })
    .toBuffer();
  if (out.length > maxBytes) {
    out = await sharp(buffer)
      .resize({ width: size, height: size, fit: 'cover', position: 'centre', withoutEnlargement: false })
      .png({ compressionLevel: 9, palette: true, quality: 50 })
      .toBuffer();
  }
  return out;
}


export function toSections(options = [], title = 'الأوامر') {
  const rows = (options || []).filter((option) => option && option.id && option.label).slice(0, 100)
    .map((option) => ({ header: '', title: option.label, description: option.description || '', id: option.id }));
  const sections = [];
  for (let start = 0; start < rows.length; start += 10) {
    sections.push({ title, rows: rows.slice(start, start + 10) });
  }
  return sections;
}


async function makeThumbFromUrl(url) {
  const cached = cacheGet(urlThumbCache, url);
  if (cached) return cached;
  const buf = await fetchBuffer(url, {}, { silent: true });
  if (!buf || !buf.length) return null;
  const thumb = await makeThumb(buf);
  if (thumb) cacheSet(urlThumbCache, url, thumb);
  return thumb;
}


export async function sendFloatingList(sock, jid, { title = 'الأوامر', buttonTitle = '', subtitle = '', body = '', footer = '', image = null, imageMode = 'thumb', options = [], sections = null, quoted = null, mentionedJid = [] } = {}) {
  let thumb = null;
  if (image) {
    try {
      const buf = Buffer.isBuffer(image) ? image : null;
      thumb = await makeThumb(buf || (typeof image === 'string' ? null : image));
      if (!thumb && typeof image === 'string') thumb = await makeThumbFromUrl(image);
    } catch (e) {
      debugLog(`[floating] thumb failed: ${e?.message || e}`);
      thumb = null;
    }
  }
  const header = {
    headerType: 6,
    locationMessage: {
      degreesLatitude: 0,
      degreesLongitude: 0,
      name: title || '',
      address: subtitle || '',
      ...(thumb ? { jpegThumbnail: thumb } : {})
    }
  };

  if (!sections && Array.isArray(options) && options.length) {
    const buttons = options.slice(0, 6).map((o) => ({
      buttonText: { displayText: o.label || o.title || '?' },
      buttonId: o.id || 'x',
      type: 1
    }));
    const built = generateWAMessageFromContent(jid, {
      buttonsMessage: {
        contentText: body || '',
        footerText: footer || '',
        ...header,
        viewOnce: true,
        contextInfo: { mentionedJid: mentionedJid || [] },
        buttons
      }
    }, { userJid: sock?.user?.id, quoted });
    await sock.relayMessage(jid, built.message, { messageId: built.key.id, additionalNodes: [NATIVE_FLOW_NODE] });
    debugLog(`[floating] sent kind=buttonsMessage buttons=${buttons.length} headerType=${header.headerType} id=${built?.key?.id || 'none'}`);
    return built;
  }

  const list = sections || toSections(options, title);
  const label = buttonTitle || title;
  const params = JSON.stringify({ title: label, sections: list });
  const built = generateWAMessageFromContent(jid, {
    buttonsMessage: {
      contentText: body || '',
      footerText: footer || '',
      ...header,
      viewOnce: true,
      contextInfo: { mentionedJid: mentionedJid || [] },
      buttons: [{
        buttonText: { displayText: label || 'الأوامر' },
        buttonId: 'menu',
        type: 1,
        nativeFlowInfo: { name: 'single_select', paramsJson: params }
      }]
    }
  }, { userJid: sock?.user?.id, quoted });
  try {
    await sock.relayMessage(jid, built.message, { messageId: built.key.id, additionalNodes: [NATIVE_FLOW_NODE] });
  } catch (error) {
    debugLog(`[floating] relay failed: ${error?.message || error}`);
    throw error;
  }
  debugLog(`[floating] sent kind=buttonsMessage+nativeFlow rows=${list.length} headerType=${header.headerType} id=${built?.key?.id || 'none'}`);
  return built;
}


export async function sendInteractiveList(sock, jid, { title = 'الأوامر', body = '', footer = '', image = null, options = [], sections = null, quoted = null, mentionedJid = [] } = {}) {
  const ui = new ChoiceButtons(sock).setBody(body || '');
  if (footer) ui.setFooter(footer);
  if (image) ui.setImage(image);
  ui.addSelection(title || 'الأوامر');

  const list = sections || toSections(options, title);
  for (const section of list) {
    ui.makeSection(section.title || title);
    for (const row of section.rows || []) ui.makeRow(row.header || '', row.title, row.description || '', row.id);
  }
  const built = await ui.send(jid);
  return built;
}


const cleanButtons = (options) => (options || []).filter((o) => o && o.id && o.label);


export const fallbackText = (body, list) =>
  [body, '', ...list.map((option) => `${option.id} — ${option.label}`)].join('\n').trim() || body || '';


export async function upload(sock, kind, source) {
  if (!source || !sock?.waUploadToServer) return null;
  try {
    const media = await prepareWAMessageMedia(
      { [kind]: typeof source === 'string' ? { url: source } : source },
      { upload: sock.waUploadToServer }
    );
    return media?.[`${kind}Message`] || null;
  } catch {
    return null;
  }
}


export async function sendChoice(sock, jid, { style = DEFAULT_BUTTON_STYLE, title = '', body = '', footer = '', options = [], image = null, video = null, openListId = '', quoted = null, send = null } = {}) {
  if (typeof image === 'string' && image) {
    const _buf = await fetchBuffer(image);
    image = _buf && _buf.length ? _buf : null;
  }
  const picked = style === 'floatlist' || BUTTON_STYLES.includes(style) ? style : DEFAULT_BUTTON_STYLE;
  const list = cleanButtons(options);
  const fallback = fallbackText(body, list);

  if (!list.length) {
    return send ? send({ text: body || '' }) : sock.sendMessage(jid, { text: body || '' });
  }

  if (picked === 'text') {
    return send ? send({ text: fallback }) : sock.sendMessage(jid, { text: fallback });
  }

  try {

    if (picked === 'floating') {
      try {
        const out = await sendFloatingList(sock, jid, {
          title: title || 'الأوامر',
          buttonTitle: title || 'الأوامر',
          body,
          footer,
          image,
          sections: toSections(list, title || 'الأوامر'),
          quoted: quoted || null
        });
        debugLog(`[ui] sent style=floating kind=buttonsMessage+nativeFlow rows=${list.length} id=${out?.key?.id || 'none'}`);
        return out;
      } catch (error) {
        debugLog(`[ui] floating failed: ${error?.message || error} → single_select`);
      }
    }

    const ui = new ChoiceButtons(sock).setBody(body);
    if (footer) ui.setFooter(footer);
    if (image) ui.setImage(image);
    else if (video) ui.setVideo(video);

    if (picked === 'reply') {
      list.slice(0, 10).forEach((option) => ui.addReply(option.label, option.id));
    } else {
      ui.addSelection(title || 'اختر');
      const rows = list.slice(0, 100);
      for (let start = 0; start < rows.length; start += 10) {
        ui.makeSection(title || 'الأوامر');
        rows.slice(start, start + 10).forEach((option) => ui.makeRow('', option.label, option.description || '', option.id));
      }
    }
    const out = await ui.send(jid);
    debugLog(`[ui] sent style=${picked} options=${list.length} id=${out?.key?.id || 'none'}`);
    return out;
  } catch (error) {

    debugLog(`[ui] send failed style=${picked}: ${error?.message || error}`);
    if (send) return send({ text: fallback });
    return sock.sendMessage(jid, { text: fallback });
  }
}
