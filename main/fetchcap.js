// (polish) A download read with a size cap: streamed chunk by chunk and given up on (null) past max bytes,
// instead of arrayBuffer() holding however much a server chose to send. A cover, a poster or a metadata
// answer is never tens of megabytes; a wrong or hostile answer (a sign-in page that streams for ever, a
// mislabelled video) used to be held whole in memory. No dependencies, so the Node tests load it plainly.
async function readCapped(r, max) {
  if (!r) return null;
  const len = +(r.headers && r.headers.get && r.headers.get('content-length')) || 0;
  if (len > max) { try { if (r.body) await r.body.cancel(); } catch {} return null; }
  if (!r.body || typeof r.body.getReader !== 'function') { // a stub in a test, or a body that can't stream
    const b = Buffer.from(await r.arrayBuffer()); return b.length > max ? null : b;
  }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await rd.cancel(); } catch {} return null; }
    parts.push(Buffer.from(value));
  }
  return Buffer.concat(parts, n);
}
module.exports = { readCapped };
