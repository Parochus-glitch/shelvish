// (Shelvish) In-app 3D console models from Sketchfab: search is public, but Sketchfab's Download API
// requires the end user's own Sketchfab account token (their guidelines: apps must authenticate the
// user, and must show each model's licence + author). So: browse/search/thumbnails/licences in-app
// with no account; downloading uses the token from Settings -> Accounts & services -> Sketchfab,
// sent only to api.sketchfab.com and never logged. The archive (glTF + .bin + textures) is folded
// into one binary .glb — the format the old app proved loads everywhere (shelf, viewer, museum,
// insert); a self-contained .gltf installed instead simply never showed up for Larry.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { readCapped } = require('./fetchcap');

const BASE = 'https://api.sketchfab.com/v3';
const UA = `Shelvish/${(() => { try { return require('../package.json').version; } catch { return '0'; } })()}`;
const MAX_JSON = 4 << 20, MAX_ARCHIVE = 96 << 20, MAX_ENTRY = 96 << 20, MAX_TOTAL = 160 << 20;
const QUERY = { gc: 'gamecube console', wii: 'nintendo wii console', wiiu: 'nintendo wii u console', sw: 'nintendo switch dock', sw2: 'nintendo switch 2 console', psp: 'psp handheld', psvita: 'ps vita handheld', ps2: 'playstation 2 console', ps3: 'playstation 3 console', ps4: 'playstation 4 console', ps5: 'playstation 5 console', x360: 'xbox 360 console', n3ds: 'nintendo 3ds handheld', psx: 'playstation 1 console', nes: 'nes console', snes: 'super nintendo console', n64: 'nintendo 64 console', gb: 'game boy handheld', gbc: 'game boy color handheld', gba: 'game boy advance handheld', nds: 'nintendo ds handheld', megadrive: 'sega genesis console', mastersystem: 'sega master system console', gamegear: 'sega game gear handheld', dreamcast: 'sega dreamcast console', saturn: 'sega saturn console', pcengine: 'turbografx 16 console', neogeo: 'neo geo aes console', arcade: 'arcade cabinet', segacd: 'sega cd console', sega32x: 'sega 32x', atari2600: 'atari 2600 console', atarilynx: 'atari lynx handheld', wonderswan: 'wonderswan handheld', dos: 'retro pc computer', ngp: 'neo geo pocket handheld', ngpc: 'neo geo pocket color handheld', gamecom: 'tiger game.com handheld', pc: 'gaming pc computer', ports: 'retro game console', custom: 'retro game console' };

let getToken = () => '', log = () => {}, fetchFn = null;
function init(o = {}) { getToken = o.token || getToken; log = o.log || log; fetchFn = o.fetch || null; }
const token = () => String((getToken && getToken()) || '').trim();
const doFetch = (u, o) => (fetchFn || require('electron').net.fetch)(u, o);
class ModelError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

async function apiJson(p, { auth = false, timeout = 15000 } = {}) {
  const headers = { 'User-Agent': UA, Accept: 'application/json' };
  if (auth) { const t = token(); if (!t) throw new ModelError('notoken', 'Add your free Sketchfab token first: Settings → Accounts & services → Sketchfab'); headers.Authorization = 'Token ' + t; }
  let r;
  try { r = await doFetch(BASE + p, { headers, signal: AbortSignal.timeout(timeout), cache: 'no-store' }); }
  catch (e) { throw new ModelError('net', /abort|timeout/i.test(String(e && e.name) + ' ' + String(e && e.message)) ? 'Sketchfab took too long to answer' : "Couldn't reach Sketchfab"); }
  if (r.status === 401 || r.status === 403) throw new ModelError('auth', 'Sketchfab did not accept that token — check it in Settings → Accounts & services');
  if (r.status === 429) throw new ModelError('rate', 'Sketchfab asked us to slow down — try again in a minute');
  if (!r.ok) throw new ModelError('net', `Sketchfab answered ${r.status}`);
  const b = await readCapped(r, MAX_JSON);
  if (!b) throw new ModelError('net', 'Sketchfab sent too much data');
  try { return JSON.parse(b.toString('utf8')); } catch { throw new ModelError('net', 'Sketchfab sent something unreadable'); }
}

// one search result -> the row the picker shows (licence + author always carried: CC terms require it)
function parseResult(m) {
  if (!m || !/^[a-f0-9]{16,64}$/i.test(String(m.uid || ''))) return null;
  const imgs = (m.thumbnails && Array.isArray(m.thumbnails.images)) ? m.thumbnails.images.filter(i => i && /^https:\/\//.test(String(i.url || ''))) : [];
  imgs.sort((a, b) => Math.abs((a.width || 0) - 512) - Math.abs((b.width || 0) - 512));
  return {
    uid: m.uid, name: String(m.name || 'Untitled').slice(0, 120),
    author: String((m.user && (m.user.displayName || m.user.username)) || '').slice(0, 80),
    licence: String((m.license && (m.license.label || m.license.slug)) || '').slice(0, 60),
    likes: +m.likeCount || 0, faces: +m.faceCount || 0,
    thumb: imgs.length ? imgs[0].url : '',
    url: /^https:\/\/sketchfab\.com\//.test(String(m.viewerUrl || '')) ? m.viewerUrl : `https://sketchfab.com/3d-models/${m.uid}`,
  };
}
// Larry wants the console itself, not a model of its game case: drop results that are plainly a
// case/box/cover/cartridge/disc (or a lone controller) with no hardware word to redeem them.
function isHardwareModel(m) {
  const n = String((m && m.name) || '').toLowerCase();
  const hardware = /\b(console|hardware|system|handheld|computer|pc|cabinet|dock)\b/.test(n);
  if (/\b(case|box|cover|cartridge|disc|disk|manual|poster|artwork|sleeve|jewel)\b/.test(n) && !hardware) return false;
  if (/\b(controller|gamepad|joystick)\b/.test(n) && !hardware) return false;
  return true;
}
async function search(sysId, name, query) {
  const q = String(query || '').trim().slice(0, 80) || QUERY[sysId] || `${name || sysId} console`;
  const j = await apiJson(`/search?type=models&downloadable=true&sort_by=-likeCount&count=24&q=${encodeURIComponent(q)}`);
  const list = (Array.isArray(j.results) ? j.results : []).map(parseResult).filter(Boolean).filter(isHardwareModel);
  return { ok: true, query: q, list, hasToken: !!token() };
}

// ---- zip: central-directory reader (store/deflate only), every entry size-capped, no path escapes ----
function unzipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new ModelError('zip', 'That download was not a model archive');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new ModelError('zip', 'That download was not a model archive');
  const count = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  const out = new Map(); let total = 0, p = cdOff;
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new ModelError('zip', 'That model archive is damaged');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen).replace(/\\/g, '/');
    p += 46 + nameLen + extraLen + commentLen;
    if (!name || name.endsWith('/') || name.split('/').includes('..') || path.isAbsolute(name)) continue;
    if (usize > MAX_ENTRY || (total += usize) > MAX_TOTAL) throw new ModelError('zip', 'That model is too big');
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) throw new ModelError('zip', 'That model archive is damaged');
    const lName = buf.readUInt16LE(localOff + 26), lExtra = buf.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lName + lExtra, raw = buf.subarray(start, start + csize);
    let data;
    try { data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX_ENTRY }) : null; }
    catch { throw new ModelError('zip', 'That model archive is damaged'); }
    if (!data) throw new ModelError('zip', 'That model archive uses a packing Shelvish cannot open');
    out.set(name, data);
  }
  return out;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ktx2: 'image/ktx2', bin: 'application/octet-stream' };
// Pack a glTF document + its external buffers/images into one binary .glb (single BIN chunk).
// resolve(uri) -> Buffer | null for external parts; data: URIs are decoded here.
function docToGlb(doc, resolve) {
  if (!doc || typeof doc !== 'object' || !doc.asset) throw new ModelError('zip', 'That model file is damaged');
  const parts = []; let binLen = 0;
  const push = data => { const off = binLen; parts.push(data); binLen += data.length; const pad = (4 - (binLen % 4)) % 4; if (pad) { parts.push(Buffer.alloc(pad)); binLen += pad; } return off; };
  const uriData = uri => {
    const u = String(uri || '');
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(u);
    if (m) return m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    const data = resolve && resolve(u);
    if (!data) throw new ModelError('zip', 'That model is missing a part (' + path.posix.basename(u.replace(/\\/g, '/')) + ') — a .glb has everything in one file');
    return data;
  };
  // original buffers first, in order, so bufferViews only need their offset shifted
  const bufOff = (Array.isArray(doc.buffers) ? doc.buffers : []).map(b => {
    if (!b || !b.uri) return 0; // already the GLB binary chunk (re-packing a .glb's JSON): nothing to add
    let data = uriData(b.uri);
    if (+b.byteLength && data.length > +b.byteLength) data = data.subarray(0, +b.byteLength);
    return push(Buffer.from(data));
  });
  (Array.isArray(doc.bufferViews) ? doc.bufferViews : []).forEach(v => {
    if (!v) return; const src = v.buffer || 0; v.byteOffset = (v.byteOffset || 0) + (bufOff[src] || 0); v.buffer = 0;
  });
  doc.bufferViews = Array.isArray(doc.bufferViews) ? doc.bufferViews : [];
  (Array.isArray(doc.images) ? doc.images : []).forEach(im => {
    if (!im || !im.uri) return;
    const data = uriData(im.uri);
    const ext = path.posix.extname(String(im.uri).split(/[?#]/)[0]).slice(1).toLowerCase();
    im.mimeType = im.mimeType || MIME[ext] || 'image/png';
    im.bufferView = doc.bufferViews.push({ buffer: 0, byteOffset: push(Buffer.from(data)), byteLength: data.length }) - 1;
    delete im.uri;
  });
  doc.buffers = [{ byteLength: binLen }];
  const json = Buffer.from(JSON.stringify(doc), 'utf8');
  const jsonPad = (4 - (json.length % 4)) % 4;
  const total = 12 + 8 + json.length + jsonPad + (binLen ? 8 + binLen : 0);
  const head = Buffer.alloc(12 + 8); head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  head.writeUInt32LE(json.length + jsonPad, 12); head.write('JSON', 16, 'latin1');
  const out = [head, json, Buffer.alloc(jsonPad, 0x20)];
  if (binLen) { const bh = Buffer.alloc(8); bh.writeUInt32LE(binLen, 0); bh.write('BIN\0', 4, 'latin1'); out.push(bh, ...parts); }
  return Buffer.concat(out, total);
}
// a downloaded archive -> the .glb to install (a .glb inside passes through, checked)
function embedGltf(entries) {
  const names = [...entries.keys()];
  const glb = names.filter(n => /\.glb$/i.test(n)).sort((a, b) => entries.get(b).length - entries.get(a).length)[0];
  if (glb) { const data = entries.get(glb); if (data.length < 20 || data.toString('latin1', 0, 4) !== 'glTF') throw new ModelError('zip', 'That model file is damaged'); return { ext: 'glb', data }; }
  const gltfName = names.filter(n => /\.gltf$/i.test(n)).sort((a, b) => entries.get(b).length - entries.get(a).length)[0];
  if (!gltfName) throw new ModelError('zip', 'That archive held no .glb or .gltf model');
  let doc; try { doc = JSON.parse(entries.get(gltfName).toString('utf8')); } catch { throw new ModelError('zip', 'That model file is damaged'); }
  const dir = path.posix.dirname(gltfName);
  const resolve = uri => {
    const clean = decodeURIComponent(String(uri)).replace(/\\/g, '/');
    const joined = path.posix.normalize(path.posix.join(dir === '.' ? '' : dir, clean));
    return entries.get(joined) || entries.get(clean) || entries.get(names.find(n => n.toLowerCase() === joined.toLowerCase()) || '') || null;
  };
  return { ext: 'glb', data: docToGlb(doc, resolve) };
}
// a .gltf file the user picked (its .bin/textures beside it) -> one .glb; a .glb passes through checked
function modelFileToGlb(file) {
  const data = fs.readFileSync(file);
  if (/\.glb$/i.test(file)) { if (data.length < 20 || data.toString('latin1', 0, 4) !== 'glTF') throw new ModelError('zip', 'That .glb file is damaged'); return data; }
  let doc; try { doc = JSON.parse(data.toString('utf8')); } catch { throw new ModelError('zip', 'That .gltf file is damaged'); }
  const dir = path.dirname(path.resolve(file));
  const resolve = uri => {
    const clean = decodeURIComponent(String(uri)).replace(/\\/g, '/');
    const p = path.resolve(dir, clean);
    if (!p.toLowerCase().startsWith(dir.toLowerCase() + path.sep)) return null; // parts live beside the model, nowhere else
    try { return fs.readFileSync(p); } catch { return null; }
  };
  return docToGlb(doc, resolve);
}

// download one model and install it as sysId's console model. install(sysId, tmpFile, credit) does the
// themes.set + credit write in main (kept injectable for tests). onProgress({stage, done, total}).
async function download(sysId, item, install, onProgress) {
  const uid = String(item && item.uid || '');
  if (!/^[a-f0-9]{16,64}$/i.test(uid)) throw new ModelError('bad', 'Unknown model');
  const say = (stage, done, total) => { try { onProgress && onProgress({ sysId, uid, stage, done: done || 0, total: total || 0 }); } catch {} };
  say('asking');
  const j = await apiJson(`/models/${uid}/download`, { auth: true, timeout: 30000 });
  const link = j && j.gltf && typeof j.gltf.url === 'string' ? j.gltf.url : '';
  if (!/^https:\/\//.test(link)) throw new ModelError('net', 'Sketchfab would not hand over that model (it may not be downloadable with your account)');
  say('downloading', 0, +j.gltf.size || 0);
  let r;
  try { r = await doFetch(link, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000), cache: 'no-store' }); }
  catch { throw new ModelError('net', "Couldn't download that model"); }
  if (!r.ok) throw new ModelError('net', `The model download answered ${r.status}`);
  // streamed with a cap, reporting progress as it lands
  const total = +(r.headers && r.headers.get && r.headers.get('content-length')) || +j.gltf.size || 0;
  if (total > MAX_ARCHIVE) { try { r.body && await r.body.cancel(); } catch {} throw new ModelError('zip', 'That model is too big'); }
  let buf;
  if (r.body && typeof r.body.getReader === 'function') {
    const rd = r.body.getReader(), parts = []; let n = 0, lastSay = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length;
      if (n > MAX_ARCHIVE) { try { await rd.cancel(); } catch {} throw new ModelError('zip', 'That model is too big'); }
      parts.push(Buffer.from(value)); if (Date.now() - lastSay > 250) { lastSay = Date.now(); say('downloading', n, total); } }
    buf = Buffer.concat(parts, n);
  } else { buf = await readCapped(r, MAX_ARCHIVE); if (!buf) throw new ModelError('zip', 'That model is too big'); }
  say('installing', buf.length, total || buf.length);
  const { ext, data } = embedGltf(unzipEntries(buf));
  const credit = { name: String(item.name || '').slice(0, 120), author: String(item.author || '').slice(0, 80), licence: String(item.licence || '').slice(0, 60), url: String(item.url || ''), source: 'Sketchfab' };
  const dest = await install(sysId, ext, data, credit);
  log('model downloaded:', sysId, credit.name, 'by', credit.author, credit.licence, Math.round(data.length / 1024) + ' KB');
  say('done', buf.length, total || buf.length);
  return { ok: true, sysId, file: path.basename(String(dest || ('console.' + ext))), credit };
}

module.exports = { init, search, download, parseResult, isHardwareModel, unzipEntries, embedGltf, docToGlb, modelFileToGlb, QUERY, ModelError };
