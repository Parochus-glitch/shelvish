// Long-session accumulation guards: caches that grew for the whole session stay bounded,
// evicted 3D models free their GPU resources, stale cover prefetch is dropped on shelf change,
// and only the current console's model is preloaded (not every console's).
'use strict';
const fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
const app = read('renderer/app.js'), museum = read('renderer/museum.js'),
  shelf = read('renderer/shelfmodel.js'), covers = read('renderer/covers.js');
let fails = 0;
const check = (name, ok) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name); if (!ok) fails++; };

check('museum model cache bounded with disposal', /MODEL_KEEP = 8/.test(museum) && /function dropModel/.test(museum) && /n\.geometry\.dispose\(\)/.test(museum));
check('museum trims after close, not while rows share geometry', /if \(active\) return; while \(modelCache\.size > MODEL_KEEP\)/.test(museum) && /trimModels\(\); \}/.test(museum));
check('only current console model preloaded', /only the shelf you're on/.test(app) && !/for\(const sh of allShelves\.filter\(x=>x\.kind==="console"/.test(app));
check('shelf console eviction disposes holder', /function disposeHolder/.test(shelf) && /disposeHolder\(oh\)/.test(shelf));
check('icon cover cache bounded, blob URLs revoked', /iconCache\.size>48/.test(covers) && /revokeObjectURL\(u\)/.test(covers));
check('stale prefetch dropped on shelf build, queue capped', /prefetchQ\.length=0/.test(app) && /prefetchQ\.length>64/.test(app));
check('generated cover cache still capped', /cache\.size>240/.test(covers));
check('coverReady/prefetchSeen still capped', /coverReady\.size>400/.test(app) && /prefetchSeen\.size>600/.test(app));

console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
