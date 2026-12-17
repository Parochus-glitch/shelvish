// (polish) main/fetchcap.js: a download is read with a size cap — whole when it fits, given up on (null)
// past the cap, whether the server said how big it was or not. Plain Node, pretend answers.
// Run: node linux/ci/fetchcap-test.js
'use strict';
const path = require('path');
const { readCapped } = require(path.join(__dirname, '..', '..', 'main', 'fetchcap.js'));
let fails = 0; const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 300))); if (!ok) fails++; };
const streamOf = chunks => new ReadableStream({ start(c) { for (const ch of chunks) c.enqueue(ch); c.close(); } });
const ans = (chunks, len) => ({ headers: { get: k => k === 'content-length' && len != null ? String(len) : null }, body: streamOf(chunks) });
(async () => {
  const small = await readCapped(ans([Buffer.from('hello '), Buffer.from('world')], 11), 100);
  check('a download that fits is read whole', small && small.toString() === 'hello world', small);
  const exact = await readCapped(ans([Buffer.alloc(100, 65)], 100), 100);
  check('a download exactly at the cap is kept', exact && exact.length === 100);
  check('a stated size past the cap is refused before reading', await readCapped(ans([Buffer.alloc(10)], 101), 100) === null);
  check('a streamed size past the cap is given up on', await readCapped(ans([Buffer.alloc(60), Buffer.alloc(60)]), 100) === null);
  check('a stub answer with only arrayBuffer() is capped too',
    await readCapped({ arrayBuffer: async () => Buffer.alloc(101) }, 100) === null &&
    (await readCapped({ arrayBuffer: async () => Buffer.from('ok') }, 100)).toString() === 'ok');
  check('no answer is null, not a throw', await readCapped(null, 100) === null);
})().then(() => { console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed'); process.exit(fails ? 1 : 0); },
  e => { console.log('FAIL  ran without an error -> ' + e.stack); process.exit(1); });
