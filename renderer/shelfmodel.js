// (Shelvish) The console itself at the far left of a shelf: the hardware model (the same
// themes\<system>\console.glb the museum shows) standing on the shelf as an object — no case
// around it — slowly turning while selected. Enter/click opens it big (drag / arrow keys to
// turn, wheel to zoom). One WebGL canvas is shared: shelf stage, then viewer, then back.
// No model yet: a filled console silhouette (never blank); Enter opens the picker (app.js).
window.ShelfModel = (() => {
  const T = () => window.BS3D && window.BS3D.THREE;
  let renderer, scene, camera, canvas, holder, raf = 0, lastT = 0;
  let url = null, loading = null, ready = false, failed = false, yaw = .6, pitch = .32, zoom = 3.4;
  let host = null, viewing = false, spin = true, drag = null, viewEl = null, onClose = null;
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
    canvas.addEventListener('wheel', e => { if (!viewing) return; e.preventDefault(); zoom = Math.max(1.8, Math.min(6, zoom + Math.sign(e.deltaY) * .3)); }, { passive: false });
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
    if (spin && !drag && (viewing || (hostEl && hostEl.closest('.slot.sel')))) yaw += dt * .45;
    if (holder) { holder.rotation.y = yaw; }
    camera.position.set(0, Math.sin(pitch) * zoom, Math.cos(pitch) * zoom);
    camera.lookAt(0, viewing ? .32 : .2, 0); // on the shelf the console sits lower, grounded on its shadow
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
        const h = new THREE.Group(); m.scale.setScalar(k); m.position.set(-c.x * k, -box.min.y * k, -c.z * k); h.add(m);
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
    host = stageEl;
    if (canvas.parentElement !== stageEl && !viewing) stageEl.appendChild(canvas);
    startLoop(); load(u); mark();
    return true;
  }
  function detach(stageEl) {
    if (host === stageEl) host = null;
    if (!viewing && canvas && canvas.parentElement === stageEl) canvas.remove();
    if (stageEl) stageEl.classList.remove('model-on');
  }
  function view(u, title, credit, closeCb) {
    if (!ensure()) return false;
    viewing = true; onClose = closeCb || null; zoom = 2.5;
    if (!viewEl) {
      viewEl = document.createElement('div'); viewEl.id = 'modelView'; viewEl.setAttribute('aria-hidden', 'true');
      viewEl.innerHTML = '<div class="mv-stage"></div><div class="mv-title"></div><div class="mv-credit"></div><div class="mv-hint">Drag or ←→↑↓ to turn · wheel to zoom · Esc to close</div>';
      document.body.appendChild(viewEl);
      viewEl.addEventListener('click', e => { if (e.target === viewEl) close(); });
    }
    viewEl.querySelector('.mv-title').textContent = title || '';
    viewEl.querySelector('.mv-credit').textContent = credit ? [credit.name, credit.author && 'by ' + credit.author, credit.licence, credit.source && 'via ' + credit.source].filter(Boolean).join(' · ') : '';
    viewEl.querySelector('.mv-stage').appendChild(canvas);
    viewEl.classList.add('on'); viewEl.setAttribute('aria-hidden', 'false');
    startLoop(); load(u); mark();
    return true;
  }
  function close() {
    if (!viewing) return;
    viewing = false; drag = null;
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
    else if (k === ' ') spin = !spin;
    else return false;
    return true;
  }
  return { attach, detach, view, close, viewKey, load: u => (ensure() ? load(u) : Promise.resolve(false)), get viewing() { return viewing; }, get ready() { return ready; }, get failed() { return failed; } };
})();
