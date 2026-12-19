// Native Rust image tools engine for Shelvish.
// Replaces hidden Chromium BrowserWindow helpers with the high-performance native binary 'shelvish-imgtools'.
'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let binPath = null;
let binChecked = false;

function findBinary() {
  if (binChecked) return binPath;
  binChecked = true;

  const ext = process.platform === 'win32' ? '.exe' : '';
  const binName = `shelvish-imgtools${ext}`;

  // 1. Unpacked asar path (packaged app)
  const unpacked = path.join(__dirname, 'bin', binName).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  if (fs.existsSync(unpacked)) { binPath = unpacked; return binPath; }

  // 2. Local main/bin path
  const local = path.join(__dirname, 'bin', binName);
  if (fs.existsSync(local)) { binPath = local; return binPath; }

  // 3. Cargo target/release build path
  const cargo = path.join(__dirname, '..', 'target', 'release', binName);
  if (fs.existsSync(cargo)) { binPath = cargo; return binPath; }

  binPath = null;
  return null;
}

// A small pool: one worker shrank covers one at a time (~180 ms each for a big scan), so a shelf of
// seventeen covers took 3-5 s to appear. Four workers in parallel bring that under a second; each is
// a tiny native process and idle ones cost nothing.
const POOL = 4;
let workers = [];
let reqId = 1;
const pending = new Map();

function startWorker() {
  const bin = findBinary();
  if (!bin) return null;
  workers = workers.filter(w => w.proc && !w.proc.killed);
  if (workers.length >= POOL) return workers.reduce((a, b) => (a.busy <= b.busy ? a : b));
  try {
    const proc = spawn(bin, ['--worker'], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
    const w = { proc, busy: 0, buf: '' };
    proc.stdout.on('data', chunk => {
      w.buf += chunk.toString('utf8');
      let nl;
      while ((nl = w.buf.indexOf('\n')) >= 0) {
        const line = w.buf.slice(0, nl).trim(); w.buf = w.buf.slice(nl + 1);
        if (!line) continue;
        try {
          const resp = JSON.parse(line);
          if (resp.id != null && pending.has(resp.id)) {
            const { resolve, timer, owner } = pending.get(resp.id);
            clearTimeout(timer); pending.delete(resp.id); if (owner) owner.busy = Math.max(0, owner.busy - 1);
            resolve(resp);
          }
        } catch {}
      }
    });
    const gone = () => { workers = workers.filter(x => x !== w); for (const [id, j] of pending) if (j.owner === w) { clearTimeout(j.timer); pending.delete(id); j.resolve({ ok: false, err: 'worker stopped' }); } };
    proc.on('error', gone); proc.on('exit', gone);
    workers.push(w);
    return w;
  } catch { return workers[0] || null; }
}

function stopWorker() {
  for (const w of workers) { try { w.proc.kill(); } catch {} }
  workers = [];
  for (const [, { reject, timer }] of pending) { clearTimeout(timer); reject(new Error('worker stopped')); }
  pending.clear();
}

function sendJob(req, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const w = startWorker();
    if (!w) return resolve({ ok: false, err: 'no binary' });

    const id = reqId++;
    req.id = id;

    const timer = setTimeout(() => {
      if (pending.has(id)) {
        const j = pending.get(id); if (j.owner) j.owner.busy = Math.max(0, j.owner.busy - 1);
        pending.delete(id);
        resolve({ ok: false, err: 'timeout' });
      }
    }, timeoutMs);

    w.busy++;
    pending.set(id, { resolve, reject, timer, owner: w });

    try {
      w.proc.stdin.write(JSON.stringify(req) + '\n');
    } catch (e) {
      clearTimeout(timer);
      pending.delete(id);
      resolve({ ok: false, err: e.message });
    }
  });
}

function isAvailable() {
  return !!findBinary();
}

async function shrink(fileOrBuf, w) {
  const req = { mode: 'shrink', w };
  if (typeof fileOrBuf === 'string') req.file = fileOrBuf;
  else if (Buffer.isBuffer(fileOrBuf)) req.data = fileOrBuf.toString('base64');
  else return null;

  const resp = await sendJob(req);
  if (!resp || !resp.ok || !resp.data) return null;
  return Buffer.from(resp.data, 'base64');
}

async function crop(fileOrBuf) {
  const req = { mode: 'crop' };
  if (typeof fileOrBuf === 'string') req.file = fileOrBuf;
  else if (Buffer.isBuffer(fileOrBuf)) req.data = fileOrBuf.toString('base64');
  else return null;

  const resp = await sendJob(req);
  if (!resp || !resp.ok || !Array.isArray(resp.pages) || resp.pages.length < 2) return null;
  return {
    left: Buffer.from(resp.pages[0], 'base64'),
    right: Buffer.from(resp.pages[1], 'base64'),
  };
}

async function spine(fileOrBuf, opts = {}) {
  const req = {
    mode: 'spine',
    front: opts.front || 0.71,
    spine: opts.spine || 0.074,
    part: opts.part || 'spine',
  };
  if (typeof fileOrBuf === 'string') req.file = fileOrBuf;
  else if (Buffer.isBuffer(fileOrBuf)) req.data = fileOrBuf.toString('base64');
  else return null;

  const resp = await sendJob(req);
  if (!resp || !resp.ok || !resp.data) return null;
  return Buffer.from(resp.data, 'base64');
}

async function rebrand(fileOrBuf, opts = {}) {
  const req = {
    mode: 'rebrand',
    plat: opts.plat || 'ps5',
    part: opts.part || '',
  };
  if (typeof fileOrBuf === 'string') req.file = fileOrBuf;
  else if (Buffer.isBuffer(fileOrBuf)) req.data = fileOrBuf.toString('base64');
  else return null;

  const resp = await sendJob(req);
  if (!resp || !resp.ok || !resp.data) return null;
  return Buffer.from(resp.data, 'base64');
}

async function cart(fileOrBuf, sys = 'sw') {
  const req = { mode: 'cart', sys };
  if (typeof fileOrBuf === 'string') req.file = fileOrBuf;
  else if (Buffer.isBuffer(fileOrBuf)) req.data = fileOrBuf.toString('base64');
  else return null;

  const resp = await sendJob(req);
  if (!resp || !resp.ok || !resp.data) return null;
  return Buffer.from(resp.data, 'base64');
}

module.exports = {
  isAvailable,
  findBinary,
  shrink,
  crop,
  spine,
  rebrand,
  cart,
  stop: stopWorker,
};
