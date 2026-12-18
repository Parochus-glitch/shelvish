// (Shelvish) main/modeldl.js: Sketchfab search rows (licence/author kept), the archive reader, glTF
// packing into one binary .glb, and download -> install with a pretend Sketchfab.
// Run: node linux/ci/modeldl-test.js
'use strict';
const path = require('path'), zlib = require('zlib');
const M = require(path.join(__dirname, '..', '..', 'main', 'modeldl.js'));
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 300))); if (!ok) fails++; };

// a minimal zip writer (store + deflate) for fixtures
function zipOf(entries) {
  const locals = [], centrals = []; let off = 0;
  for (const [name, data, deflate] of entries) {
    const nb = Buffer.from(name), raw = deflate ? zlib.deflateRawSync(data) : data, method = deflate ? 8 : 0;
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(raw.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
    locals.push(lh, nb, raw);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(raw.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(off, 42); centrals.push(ch, nb);
    off += 30 + nb.length + raw.length;
  }
  const cd = Buffer.concat(centrals), eo = Buffer.alloc(22);
  eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(entries.length, 8); eo.writeUInt16LE(entries.length, 10);
  eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, eo]);
}
const gltfDoc = { asset: { version: '2.0' }, buffers: [{ uri: 'scene.bin', byteLength: 4 }], images: [{ uri: 'textures/skin.png' }] };
const archive = zipOf([
  ['scene.gltf', Buffer.from(JSON.stringify(gltfDoc)), true],
  ['scene.bin', Buffer.from([1, 2, 3, 4]), false],
  ['textures/skin.png', Buffer.from([137, 80, 78, 71]), true],
  ['../evil.txt', Buffer.from('no'), false],
]);

(async () => {
  const row = M.parseResult({ uid: 'a'.repeat(32), name: 'GameCube', user: { displayName: 'Ada' }, license: { label: 'CC Attribution' }, likeCount: 9, faceCount: 100, thumbnails: { images: [{ url: 'https://media.sketchfab.com/x.jpg', width: 448 }] }, viewerUrl: 'https://sketchfab.com/3d-models/x' });
  check('search row keeps name/author/licence/thumb', row && row.author === 'Ada' && row.licence === 'CC Attribution' && /sketchfab/.test(row.thumb), JSON.stringify(row));
  check('a result without a real uid is dropped', M.parseResult({ uid: 'nope' }) === null);
  check('case/box/cover models are not console hardware', !M.isHardwareModel({ name: 'Nintendo Wii game case' }) && !M.isHardwareModel({ name: 'SNES box art' }) && !M.isHardwareModel({ name: 'Game Boy cartridge' }) && !M.isHardwareModel({ name: 'Wii controller' }));
  check('console hardware models pass the filter', M.isHardwareModel({ name: 'Nintendo Wii console' }) && M.isHardwareModel({ name: 'GameCube' }) && M.isHardwareModel({ name: 'PSP handheld' }));

  const entries = M.unzipEntries(archive);
  check('archive entries read (stored + deflated)', entries.get('scene.bin').length === 4 && entries.has('textures/skin.png'));
  check('path-escaping entries are skipped', !entries.has('../evil.txt'));
  const embedded = M.embedGltf(entries);
  const jl = embedded.data.readUInt32LE(12), doc = JSON.parse(embedded.data.toString('utf8', 20, 20 + jl));
  check('glTF archive packs into one binary .glb', embedded.ext === 'glb' && embedded.data.toString('latin1', 0, 4) === 'glTF' && embedded.data.readUInt32LE(8) === embedded.data.length);
  check('glb JSON: one buffer, image in a bufferView, no external uris', doc.buffers.length === 1 && doc.images[0].bufferView != null && !doc.images[0].uri && doc.images[0].mimeType === 'image/png', JSON.stringify(doc));
  let missing = ''; try { M.embedGltf(new Map([['scene.gltf', Buffer.from(JSON.stringify(gltfDoc))]])); } catch (e) { missing = e.message; }
  check('a glTF missing its parts is refused in words', /missing a part/.test(missing), missing);
  const rawGlb = Buffer.alloc(20); rawGlb.write('glTF', 0, 'latin1'); rawGlb.writeUInt32LE(2, 4); rawGlb.writeUInt32LE(20, 8);
  const glb = M.embedGltf(new Map([['model.glb', rawGlb]]));
  check('a .glb in the archive passes through', glb.ext === 'glb' && glb.data.toString().startsWith('glTF'));
  let threw = ''; try { M.embedGltf(new Map([['readme.txt', Buffer.from('x')]])); } catch (e) { threw = e.message; }
  check('an archive with no model is refused in words', /no \.glb or \.gltf/.test(threw), threw);

  // pretend Sketchfab: search (no token needed), then download (token required + sent only there)
  const seen = [];
  const fetchStub = async (url, o) => {
    seen.push([url, o && o.headers && o.headers.Authorization || '']);
    const json = obj => ({ ok: true, status: 200, headers: { get: () => null }, body: new ReadableStream({ start(c) { c.enqueue(Buffer.from(JSON.stringify(obj))); c.close(); } }) });
    if (url.includes('/search?')) return json({ results: [{ uid: 'b'.repeat(32), name: 'SNES', user: { displayName: 'Bo' }, license: { label: 'CC0 Public Domain' }, thumbnails: { images: [] } }] });
    if (url.includes('/download')) return json({ gltf: { url: 'https://cdn.example/model.zip', size: archive.length } });
    return { ok: true, status: 200, headers: { get: k => k === 'content-length' ? String(archive.length) : null },
      body: new ReadableStream({ start(c) { c.enqueue(archive.subarray(0, 50)); c.enqueue(archive.subarray(50)); c.close(); } }) };
  };
  M.init({ token: () => '', fetch: fetchStub, log: () => {} });
  const s = await M.search('snes', 'Super Nintendo');
  check('search works without a token and says so', s.list.length === 1 && s.hasToken === false && /super nintendo/.test(s.query), JSON.stringify(s));
  let noTok = ''; try { await M.download('snes', s.list[0], async () => {}); } catch (e) { noTok = e.code; }
  check('download without a token asks for one', noTok === 'notoken', noTok);

  M.init({ token: () => 'sekrit-token', fetch: fetchStub, log: () => {} });
  let installed = null; const stages = [];
  const r = await M.download('snes', s.list[0], async (sysId, ext, data, credit) => { installed = { sysId, ext, data, credit }; return 'console.' + ext; },
    p => stages.push(p.stage));
  check('download installs a binary .glb with credit', r.ok && installed.ext === 'glb' && installed.data.toString('latin1', 0, 4) === 'glTF' && installed.credit.author === 'Bo' && installed.credit.source === 'Sketchfab');
  check('progress stages reported', stages.includes('downloading') && stages[stages.length - 1] === 'done', stages.join(','));
  check('token sent only to the Sketchfab download call', seen.filter(([, a]) => a).every(([u, a]) => u.startsWith('https://api.sketchfab.com/') && a === 'Token sekrit-token'), JSON.stringify(seen));
})().then(() => { console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed'); process.exit(fails ? 1 : 0); },
  e => { console.log('FAIL  ran without an error -> ' + e.stack); process.exit(1); });
