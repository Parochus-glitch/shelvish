// (Shelvish) The console itself at the far left of a shelf: the hardware model (the same
// themes\<system>\console.glb the museum shows) sitting grounded on the shelf as an object —
// no case around it, no auto-rotate, no float: its bounding-box bottom rests on the shelf
// floor (its contact shadow), sized like a console beside game cases, not like a case.
// Enter/click opens it big (drag / arrows / pad to turn by hand, wheel / triggers to zoom).
// One WebGL canvas is shared: shelf stage, then viewer, then back.
// No model yet: a filled console silhouette (never blank); Enter opens the picker (app.js).
window.ShelfModel = (() => {
  const T = () => window.BS3D && window.BS3D.THREE;
  let renderer, scene, camera, canvas, holder, raf = 0, lastT = 0;
  let url = null, loading = null, ready = false, failed = false, yaw = .5, pitch = .16, zoomFac = 1; // grounded three-quarter facing; zoomFac > 1 is closer (viewer only)
  let host = null, viewing = false, drag = null, viewEl = null, onClose = null;
  const cache = new Map(); // url -> holder (built once; shelf switches swap it back in)

  function ensure() {
    if (renderer) return true;
    const THREE = T(); if (!THREE) return false;
    canvas = document.createElement('canvas'); canvas.className = 'shelf-model-gl';
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
    catch { return false; }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new window.BS3D.RoomEnvironment(), .04).texture; pm.dispose(); scene.environmentIntensity = .55; } catch {}
    camera = new THREE.PerspectiveCamera(30, 1, .05, 50);
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(2.5, 4, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb4ff, .4); fill.position.set(-3, 1.5, 1); scene.add(fill);
    canvas.addEventListener('pointerdown', e => { if (!viewing) return; drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!drag) return; yaw += (e.clientX - drag.x) * .01; pitch = Math.max(-.2, Math.min(1.2, pitch + (e.clientY - drag.y) * .008)); drag = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', () => drag = null);
    canvas.addEventListener('wheel', e => { if (!viewing) return; e.preventDefault(); zoomFac = Math.max(.55, Math.min(1.9, zoomFac * (e.deltaY < 0 ? 1.12 : .89))); }, { passive: false });
    return true;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - (lastT || now)) / 1000); lastT = now;
    if (!canvas.isConnected || document.hidden) return;
    const hostEl = canvas.parentElement;
    if (!viewing && hostEl && hostEl.closest('.slot.far')) return; // off-screen buffer case: don't draw
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 8 || h < 8) return;
    const pr = Math.min(devicePixelRatio || 1, viewing ? 2 : 1.5);
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    if (holder) { holder.rotation.y = yaw; }
    // fit the whole console in the stage (its bottom is y=0, resting on the floor): distance from
    // its real proportions, so a wide NES and a tall PS5 both sit grounded at console scale
    const mh = (holder && holder.userData.h) || .6, mw = (holder && holder.userData.w) || 1, md = (holder && holder.userData.d) || .6;
    const vis = 2 * Math.tan(camera.fov * Math.PI / 360); // visible height at distance 1
    const pw = mw * Math.abs(Math.cos(yaw)) + md * Math.abs(Math.sin(yaw)); // projected width at its facing
    const fit = Math.max(mh / (vis * (viewing ? .78 : .94)), pw / (vis * camera.aspect * .94));
    const zoom = Math.max(1.1, Math.min(5, fit / (viewing ? zoomFac : 1)));
    // floor-anchored framing: the view centre sits 44% of the visible height above the floor, so
    // the console's bottom rests at the stage foot (its shadow) however wide and low it is —
    // centred framing left a wide console floating halfway up its stage
    const cy = vis * zoom * (viewing ? .40 : .44);
    camera.position.set(0, cy + Math.sin(pitch) * zoom, Math.cos(pitch) * zoom);
    camera.lookAt(0, cy, 0);
    renderer.render(scene, camera);
  }
  function startLoop() { if (!raf) { lastT = 0; raf = requestAnimationFrame(frame); } }

  async function load(u) {
    if (!u || u === url && (ready || loading)) return ready;
    url = u; ready = false; failed = false;
    if (holder) { scene.remove(holder); holder = null; }
    if (cache.has(u)) { holder = cache.get(u); scene.add(holder); ready = true; mark(); return true; }
    if (!ensure()) { failed = true; mark(); return false; }
    const mine = u;
    loading = (async () => {
      try {
        const gltf = await new window.BS3D.GLTFLoader().loadAsync(u);
        if (window.ConsoleFit) { try { await ConsoleFit.fixMaterials(gltf); const fa = ConsoleFit.analyze(gltf.scene, 'controller|gamepad|joystick|cable|memory.?card|wire'); ConsoleFit.show(gltf.scene, fa, {}, 'console'); } catch {} }
        const THREE = T(), m = gltf.scene;
        m.traverse(n => { if (n.isMesh) n.frustumCulled = false; });
        const box = new THREE.Box3().setFromObject(m), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        const k = 1 / Math.max(size.x, size.y, size.z, .0001);
        const h = new THREE.Group(); m.scale.setScalar(k); m.position.set(-c.x * k, -box.min.y * k, -c.z * k); h.add(m); h.userData = { w: size.x * k, h: size.y * k, d: size.z * k }; // bottom at y=0: grounded
        cache.set(mine, h);
        if (cache.size > 4) { const old = [...cache.keys()].find(x => x !== mine); if (old) cache.delete(old); }
        if (url !== mine) return false;
        holder = h; scene.add(holder); ready = true; mark(); return true;
      } catch (e) { if (url === mine) { failed = true; mark(); } return false; }
      finally { if (loading && url === mine) loading = null; }
    })();
    return loading;
  }
  function mark() { // the silhouette shows until the console model is really standing there
    if (host) host.classList.toggle('model-on', ready);
    if (viewEl) viewEl.classList.toggle('model-on', ready);
  }
  // put the canvas on the shelf stage (stageEl) and load url; false when there's no model/WebGL
  function attach(stageEl, u) {
    if (!stageEl || !u || !ensure()) return false;
    host = stageEl; if (!viewing) { yaw = .5; pitch = .16; } // back to its grounded shelf facing
    if (canvas.parentElement !== stageEl && !viewing) stageEl.appendChild(canvas);
    startLoop(); load(u); mark();
    return true;
  }
  function detach(stageEl) {
    if (host === stageEl) host = null;
    if (!viewing && canvas && canvas.parentElement === stageEl) canvas.remove();
    if (stageEl) stageEl.classList.remove('model-on');
  }
  function view(u, title, credit, closeCb, actions) {
    if (!ensure()) return false;
    viewing = true; onClose = closeCb || null; zoomFac = 1; pitch = .3;
    if (!viewEl) {
      viewEl = document.createElement('div'); viewEl.id = 'modelView'; viewEl.setAttribute('aria-hidden', 'true');
      viewEl.innerHTML = '<div class="mv-stage"></div><div class="mv-title"></div><div class="mv-credit"></div><div class="mv-actions"></div><div class="mv-hint"></div>';
      document.body.appendChild(viewEl);
      viewEl.addEventListener('click', e => { if (e.target === viewEl) close(); });
    }
    const act = viewEl.querySelector('.mv-actions'); act.innerHTML = '';
    (actions || []).forEach(a => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mv-btn'; b.textContent = a.label; b.addEventListener('click', a.fn); act.appendChild(b); });
    viewEl.querySelector('.mv-title').textContent = title || '';
    viewEl.querySelector('.mv-credit').textContent = credit ? [credit.name, credit.author && 'by ' + credit.author, credit.licence, credit.source && 'via ' + credit.source].filter(Boolean).join(' · ') : '';
    viewEl.querySelector('.mv-stage').appendChild(canvas);
    viewEl.classList.add('on'); viewEl.setAttribute('aria-hidden', 'false');
    startLoop(); load(u); mark();
    return true;
  }
  function close() {
    if (!viewing) return;
    viewing = false; drag = null; yaw = .5; pitch = .16; zoomFac = 1; // grounded again on the shelf
    if (viewEl) { viewEl.classList.remove('on'); viewEl.setAttribute('aria-hidden', 'true'); }
    if (host) host.appendChild(canvas); else if (canvas) canvas.remove();
    mark();
    const cb = onClose; onClose = null; if (cb) cb();
  }
  function viewKey(k) {
    if (!viewing) return false;
    if (k === 'Escape' || k === 'Backspace') { close(); return true; }
    if (k === 'ArrowLeft') yaw -= .3; else if (k === 'ArrowRight') yaw += .3;
    else if (k === 'ArrowUp') pitch = Math.max(-.2, pitch - .15);
    else if (k === 'ArrowDown') pitch = Math.min(1.2, pitch + .15);
    else if (k === '+' || k === '=') zoomFac = Math.min(1.9, zoomFac * 1.15);
    else if (k === '-' || k === '_') zoomFac = Math.max(.55, zoomFac * .87);
    else return false;
    return true;
  }
  return { attach, detach, view, close, viewKey,
    padTurn: (dx, dy) => { if (!viewing) return; yaw += dx; pitch = Math.max(-.2, Math.min(1.2, pitch + dy)); },
    padZoom: d => { if (viewing) zoomFac = Math.max(.55, Math.min(1.9, zoomFac * Math.exp(d))); },
    setHint: html => { if (viewEl) viewEl.querySelector('.mv-hint').innerHTML = html; }, load: u => (ensure() ? load(u) : Promise.resolve(false)), get viewing() { return viewing; }, get ready() { return ready; }, get failed() { return failed; } };
})();
