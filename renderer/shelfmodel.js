// (Shelvish) The console itself at the far left of a shelf: the hardware model (the same
// themes\<system>\console.glb the museum shows) sitting grounded on the shelf as an object —
// no case around it, no auto-rotate, no float: its bounding-box bottom rests on the shelf
// floor (its contact shadow), sized like a console beside game cases, not like a case.
// Enter/click opens it big (drag / arrows / pad to turn by hand, wheel / triggers to zoom).
// One WebGL canvas is shared: shelf stage, then viewer, then back.
// No model yet: a filled console silhouette (never blank); Enter opens the picker (app.js).
window.ShelfModel = (() => {
  const T = () => window.BS3D && window.BS3D.THREE;
  let renderer, scene, camera, canvas, reflect, holder, raf = 0, lastT = 0;
  let url = null, loading = null, ready = false, failed = false, yaw = .5, pitch = .16, zoomFac = 1; // current pose
  let tYaw = yaw, tPitch = pitch, tZoom = 1, dirty = true, chromeT = 0, chromeHideT = 0; // target pose: input moves the target, frame() eases the model to it (never snaps)
  let host = null, viewing = false, drag = null, viewEl = null, onClose = null;
  const cache = new Map(); // url -> holder (built once; shelf switches swap it back in)

  function ensure() {
    if (renderer) return true;
    const THREE = T(); if (!THREE) return false;
    canvas = document.createElement('canvas'); canvas.className = 'shelf-model-gl';
    reflect = document.createElement('canvas'); reflect.className = 'console-reflect'; reflect.setAttribute('aria-hidden', 'true');
    try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); }
    catch { return false; }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new window.BS3D.RoomEnvironment(), .04).texture; pm.dispose(); scene.environmentIntensity = .55; } catch {}
    camera = new THREE.PerspectiveCamera(30, 1, .05, 50);
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(2.5, 4, 3); scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb4ff, .4); fill.position.set(-3, 1.5, 1); scene.add(fill);
    canvas.addEventListener('pointerdown', e => { if (!viewing) return; wakeChrome(); drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!viewing) return; wakeChrome(); if (!drag) return; tYaw += (e.clientX - drag.x) * .01; tPitch = Math.max(-.2, Math.min(1.2, tPitch + (e.clientY - drag.y) * .008)); drag = { x: e.clientX, y: e.clientY }; needRender(); });
    canvas.addEventListener('pointerup', () => drag = null);
    canvas.addEventListener('wheel', e => { if (!viewing) return; e.preventDefault(); wakeChrome(); tZoom = Math.max(.55, Math.min(1.9, tZoom * (e.deltaY < 0 ? 1.12 : .89))); needRender(); }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(() => needRender()).observe(canvas);
    return true;
  }
  function needRender() { dirty = true; startLoop(); }
  function wakeChrome() {
    if (!viewEl || !viewing) return;
    viewEl.classList.remove('chrome-off', 'chrome-gone');
    clearTimeout(chromeT); clearTimeout(chromeHideT);
    chromeT = setTimeout(() => { if (viewEl && viewing && !drag) { viewEl.classList.add('chrome-off'); chromeHideT = setTimeout(() => { if (viewEl && viewing) viewEl.classList.add('chrome-gone'); }, 520); } }, 1700);
  }
  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, Math.max(.001, (now - (lastT || now)) / 1000)); lastT = now;
    if (!canvas.isConnected || document.hidden) { dirty = true; return; }
    const hostEl = canvas.parentElement;
    if (!viewing && hostEl && hostEl.closest('.slot.far')) { dirty = true; return; } // off-screen buffer: don't draw (attach/place re-renders when it nears)
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 8 || h < 8) { dirty = true; return; }
    // Ease the current pose towards the input target (case Inspect does the same): a key/pad step
    // sets a new target and the console glides there instead of snapping to the next position.
    const k = 1 - Math.exp(-dt * 11);
    yaw += (tYaw - yaw) * k; pitch += (tPitch - pitch) * k;
    zoomFac = Math.exp(Math.log(zoomFac) + (Math.log(tZoom) - Math.log(zoomFac)) * k);
    const moving = Math.abs(tYaw - yaw) > .0007 || Math.abs(tPitch - pitch) > .0007 || Math.abs(tZoom - zoomFac) > .001;
    if (!moving) { yaw = tYaw; pitch = tPitch; zoomFac = tZoom; }
    const pr = Math.min(devicePixelRatio || 1, viewing ? 1.75 : 1.25);
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true;
    }
    if (!dirty && !moving && !drag) return; // a grounded console is still: no per-frame WebGL redraw competing with cover decode / the shelf slide
    if (holder) holder.rotation.y = yaw;
    // Fit with real margins on every side: the old .94 fit + floor 6% from the stage foot put a wide
    // console's front/bottom corners outside the canvas, so an invisible rectangle clipped it.
    const mh = (holder && holder.userData.h) || .6, mw = (holder && holder.userData.w) || 1, md = (holder && holder.userData.d) || .6;
    const vis = 2 * Math.tan(camera.fov * Math.PI / 360); // visible height at distance 1
    const pw = mw * Math.abs(Math.cos(yaw)) + md * Math.abs(Math.sin(yaw)); // projected width at its facing
    const ph = mh * Math.cos(Math.min(1.1, Math.abs(pitch))) + md * Math.sin(Math.min(1.1, Math.abs(pitch))); // projected height, depth included
    const pd = mw * Math.abs(Math.sin(yaw)) + md * Math.abs(Math.cos(yaw)); // depth extent: its front corners are nearer the camera and project larger
    const fit = Math.max(ph / (vis * (viewing ? .58 : .70)), pw / (vis * camera.aspect * (viewing ? .70 : .82))) + pd / 2; // +pd/2 cancels that perspective magnification
    const zoom = Math.max(1.1, Math.min(6, fit / (viewing ? zoomFac : 1)));
    // Floor line 10% (shelf) / 18% (viewer) above the stage foot: room for the front-bottom edge in
    // perspective and for the reflection below it, so nothing touches the canvas bounds.
    const cy = vis * zoom * (viewing ? .32 : .40);
    camera.position.set(0, cy + Math.sin(pitch) * zoom, Math.cos(pitch) * zoom);
    camera.lookAt(0, cy, 0);
    renderer.render(scene, camera);
    if (reflect && reflect.isConnected && ready) { // the console's own reflection: a mirrored snapshot under the floor line, faded by CSS
      const rw = Math.max(2, Math.round(canvas.width / 2)), rh = Math.max(2, Math.round(canvas.height / 2));
      if (reflect.width !== rw || reflect.height !== rh) { reflect.width = rw; reflect.height = rh; }
      try { reflect.getContext('2d').drawImage(canvas, 0, 0, rw, rh); } catch {}
    }
    dirty = false;
    if (viewing && (moving || drag)) raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!raf) raf = requestAnimationFrame(frame); }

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
    needRender();
    try { dispatchEvent(new CustomEvent('shelfmodel-ready', { detail: { ready, failed } })); } catch {}
  }
  // put the canvas on the shelf stage (stageEl) and load url; false when there's no model/WebGL
  function attach(stageEl, u) {
    if (!stageEl || !u || !ensure()) return false;
    host = stageEl; if (reflect && stageEl) stageEl.appendChild(reflect); if (!viewing) { yaw = tYaw = .5; pitch = tPitch = .16; zoomFac = tZoom = 1; } // back to its grounded shelf facing
    if (canvas.parentElement !== stageEl && !viewing) stageEl.appendChild(canvas);
    needRender(); load(u); mark();
    return true;
  }
  function detach(stageEl) {
    if (host === stageEl) host = null;
    if (!viewing && canvas && canvas.parentElement === stageEl) canvas.remove();
    if (stageEl) stageEl.classList.remove('model-on');
  }
  function view(u, title, credit, closeCb, actions) {
    if (!ensure()) return false;
    viewing = true; onClose = closeCb || null; tZoom = 1; tPitch = .3;
    if (!viewEl) {
      viewEl = document.createElement('div'); viewEl.id = 'modelView'; viewEl.setAttribute('aria-hidden', 'true');
      viewEl.innerHTML = '<div class="mv-stage"></div><div class="mv-chrome"><div class="mv-title"></div><div class="mv-credit"></div><div class="mv-actions"></div><div class="mv-hint"></div></div>';
      document.body.appendChild(viewEl);
      viewEl.addEventListener('click', e => { if (e.target === viewEl) close(); });
      viewEl.addEventListener('pointermove', wakeChrome); viewEl.addEventListener('pointerdown', wakeChrome);
    }
    const act = viewEl.querySelector('.mv-actions'); act.innerHTML = '';
    (actions || []).forEach(a => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mv-btn'; b.textContent = a.label; b.addEventListener('click', a.fn); act.appendChild(b); });
    viewEl.querySelector('.mv-title').textContent = title || '';
    viewEl.querySelector('.mv-credit').textContent = credit ? [credit.name, credit.author && 'by ' + credit.author, credit.licence, credit.source && 'via ' + credit.source].filter(Boolean).join(' · ') : '';
    const mvStage=viewEl.querySelector('.mv-stage');mvStage.appendChild(canvas);if(reflect)mvStage.appendChild(reflect);
    viewEl.classList.add('on'); viewEl.setAttribute('aria-hidden', 'false');
    wakeChrome(); needRender(); load(u); mark();
    return true;
  }
  function close() {
    if (!viewing) return;
    viewing = false; drag = null; yaw = tYaw = .5; pitch = tPitch = .16; zoomFac = tZoom = 1; clearTimeout(chromeT); // grounded again on the shelf
    if (viewEl) { viewEl.classList.remove('on'); viewEl.setAttribute('aria-hidden', 'true'); }
    if (host) { host.appendChild(canvas); if (reflect) host.appendChild(reflect); } else if (canvas) { canvas.remove(); if (reflect) reflect.remove(); }
    needRender(); mark();
    const cb = onClose; onClose = null; if (cb) cb();
  }
  function viewKey(k) {
    if (!viewing) return false;
    wakeChrome();
    if (k === 'Escape' || k === 'Backspace') { close(); return true; }
    if (k === 'ArrowLeft') tYaw -= .3; else if (k === 'ArrowRight') tYaw += .3;
    else if (k === 'ArrowUp') tPitch = Math.max(-.2, tPitch - .15);
    else if (k === 'ArrowDown') tPitch = Math.min(1.2, tPitch + .15);
    else if (k === '+' || k === '=') tZoom = Math.min(1.9, tZoom * 1.15);
    else if (k === '-' || k === '_') tZoom = Math.max(.55, tZoom * .87);
    else return false;
    needRender(); return true;
  }
  return { attach, detach, view, close, viewKey,
    padTurn: (dx, dy) => { if (!viewing) return; wakeChrome(); tYaw += dx; tPitch = Math.max(-.2, Math.min(1.2, tPitch + dy)); needRender(); },
    padZoom: d => { if (viewing) { wakeChrome(); tZoom = Math.max(.55, Math.min(1.9, tZoom * Math.exp(d))); needRender(); } },
    wake: wakeChrome, render: needRender,
    setHint: html => { if (viewEl) viewEl.querySelector('.mv-hint').innerHTML = html; }, load: u => (ensure() ? load(u) : Promise.resolve(false)), get viewing() { return viewing; }, get ready() { return ready; }, get failed() { return failed; }, get pose() { return { yaw, pitch, zoomFac, tYaw, tPitch, tZoom }; } };
})();
