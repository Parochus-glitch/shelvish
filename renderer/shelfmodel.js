// (Shelvish) The console itself at the far left of a shelf: the hardware model (the same
// themes\<system>\console.glb the museum shows) sitting grounded on the shelf as an object —
// no case around it, no auto-rotate, no float: its bounding-box bottom rests on the shelf
// floor (its contact shadow), sized like a console beside game cases, not like a case.
// Enter/click opens it big (drag / arrows / pad to turn by hand, wheel / triggers to zoom).
// One WebGL canvas is shared: shelf stage, then viewer, then back.
// No model yet: a filled console silhouette (never blank); Enter opens the picker (app.js).
window.ShelfModel = (() => {
  const T = () => window.BS3D && window.BS3D.THREE;
  let renderer, scene, camera, canvas, holder, reflectHolder = null, raf = 0, lastT = 0;
  const reflectUniforms = { uReflectFade: { value: .3 }, uReflectAlpha: { value: .4 } };
  let url = null, loading = null, ready = false, failed = false, yaw = .5, pitch = .16, zoomFac = 1; // current pose
  let tYaw = yaw, tPitch = pitch, tZoom = 1, dirty = true, chromeT = 0, callT = 0, controls = false, btnFocus = 0; // controls hidden until called up (Menu/H or the subtle Controls pill) // target pose: input moves the target, frame() eases the model to it (never snaps)
  let host = null, viewing = false, drag = null, viewEl = null, onClose = null;
  // Per-system saved placement (console.json shelfYaw/shelfPitch/shelfScale/shelfLift): some downloaded
  // models face backwards/sideways by default. yaw/pitch are offsets from the grounded shelf pose.
  let place = { yaw: 0, pitch: 0, scale: 1, lift: 0 };
  const baseYaw = () => .5 + place.yaw, basePitch = () => .16 + place.pitch;
  function setPlacement(p) {
    place = { yaw: +(p && p.yaw) || 0, pitch: Math.max(-.5, Math.min(.8, +(p && p.pitch) || 0)),
      scale: Math.max(.5, Math.min(1.8, +(p && p.scale) || 1)), lift: Math.max(-.2, Math.min(.4, +(p && p.lift) || 0)) };
    if (!viewing) { yaw = tYaw = baseYaw(); pitch = tPitch = basePitch(); }
    needRender();
  }
  const cache = new Map(); // url -> holder (built once; shelf switches swap it back in)
  function disposeHolder(h) { // an evicted console frees its geometry/materials/textures (reflection materials are clones; geometry/textures shared with it, freed once via the holder)
    if (!h) return;
    const mats = new Set();
    h.traverse(n => { if (n.geometry) n.geometry.dispose(); (Array.isArray(n.material) ? n.material : n.material ? [n.material] : []).forEach(m => { if (!m || mats.has(m)) return; mats.add(m); for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); }); });
    if (h.userData.reflect) h.userData.reflect.traverse(n => { (Array.isArray(n.material) ? n.material : n.material ? [n.material] : []).forEach(m => { if (m && !mats.has(m)) m.dispose(); }); });
  }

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
    canvas.addEventListener('pointerdown', e => { if (!viewing) return; activity(); drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!viewing) return; if (!drag) return; activity(); tYaw += (e.clientX - drag.x) * .01; tPitch = Math.max(-.2, Math.min(1.2, tPitch + (e.clientY - drag.y) * .008)); drag = { x: e.clientX, y: e.clientY }; needRender(); });
    canvas.addEventListener('pointerup', () => drag = null);
    canvas.addEventListener('wheel', e => { if (!viewing) return; e.preventDefault(); activity(); tZoom = Math.max(.55, Math.min(1.9, tZoom * (e.deltaY < 0 ? 1.12 : .89))); needRender(); }, { passive: false });
    if (window.ResizeObserver) new ResizeObserver(() => needRender()).observe(canvas);
    return true;
  }
  // The reflection is the console itself mirrored in the same scene (scale y=-1 about the
  // floor plane y=0), not a snapshot: it stays aligned with the model's x, width, facing and
  // perspective at every pose, like the cases' floor reflection. A shader fade takes it from
  // full strength at the contact line to nothing a short way below, so it never ends in a
  // rectangular crop. (The old mirrored snapshot showed the empty strip below the floor.)
  function reflectMaterial(src, seen) {
    if (seen.has(src)) return seen.get(src);
    const m = src.clone(); seen.set(src, m);
    m.transparent = true; m.depthWrite = false;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, reflectUniforms);
      sh.vertexShader = 'varying float vReflectY;\n' + sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n\tvReflectY = (modelMatrix * vec4(transformed, 1.0)).y;');
      // Discard above the floor plane outright: the reflection lives below y=0 only, so it can
      // never rise into the console body (the glass slab in Larry's PS2 photo) whatever the
      // model's bounding box or hidden parts do.
      sh.fragmentShader = 'varying float vReflectY;\nuniform float uReflectFade;\nuniform float uReflectAlpha;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        'if (vReflectY > 0.001) discard;\n#include <opaque_fragment>\n\tgl_FragColor.a *= uReflectAlpha * pow(clamp(1.0 + vReflectY / max(uReflectFade, 0.001), 0.0, 1.0), 1.35);');
    };
    m.customProgramCacheKey = () => 'shelf-console-reflect';
    return m;
  }
  function reflectionOf(h) {
    if (h.userData.reflect) return h.userData.reflect;
    const r = h.clone(true), seen = new Map();
    r.scale.y = -1; // mirror about the floor the console stands on
    r.traverse(n => {
      if (n.isMesh) {
        n.frustumCulled = false; n.renderOrder = 2;
        n.material = Array.isArray(n.material) ? n.material.map(m => reflectMaterial(m, seen)) : reflectMaterial(n.material, seen);
      } else if (n !== r) n.visible = n.visible && !n.isSprite && !n.isLine && !n.isPoints;
    });
    h.userData.reflect = r;
    return r;
  }
  function setHolder(h) {
    if (holder && holder !== h) scene.remove(holder);
    if (reflectHolder && (!h || reflectHolder !== h.userData.reflect)) { scene.remove(reflectHolder); reflectHolder = null; }
    holder = h || null;
    if (holder) {
      if (!holder.parent) scene.add(holder);
      reflectHolder = reflectionOf(holder);
      if (!reflectHolder.parent) scene.add(reflectHolder);
    }
  }
  function needRender() { dirty = true; startLoop(); }
  // Controls are hidden until called up: the viewer opens as model + reflection only, with a
  // subtle Controls pill that fades back. Menu/Start, H, or clicking the pill toggles the full
  // control bar; B/Esc dismisses it first (a second press closes). Shown controls idle-fade
  // after 4s; ordinary input never wakes them — only the toggle does.
  function paintControls() {
    if (!viewEl) return;
    viewEl.classList.toggle('controls-on', controls);
    viewEl.querySelectorAll('.mv-btn').forEach((b, i) => b.classList.toggle('pad-focus', controls && i === btnFocus));
  }
  function activity() { // input while controls are shown keeps them up a little longer; it never summons them
    if (!viewing || !controls) return;
    clearTimeout(chromeT);
    chromeT = setTimeout(() => { if (viewing && controls && !drag) setControls(false); }, 4000);
  }
  function setControls(on) {
    controls = !!on && viewing;
    clearTimeout(chromeT);
    if (controls) { btnFocus = 0; activity(); }
    paintControls();
    return controls;
  }
  const toggleControls = () => setControls(!controls);
  function focusBtn(d) {
    if (!controls || !viewEl) return false;
    const n = viewEl.querySelectorAll('.mv-btn').length; if (!n) return false;
    btnFocus = (btnFocus + d + n) % n; paintControls(); activity(); return true;
  }
  function activateBtn() {
    if (!controls || !viewEl) return false;
    const b = viewEl.querySelectorAll('.mv-btn')[btnFocus]; if (!b) return false;
    activity(); b.click(); return true;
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
    if (holder) { holder.rotation.y = yaw; holder.scale.setScalar(place.scale); holder.position.y = place.lift; }
    if (reflectHolder) { reflectHolder.rotation.y = yaw; reflectHolder.scale.set(place.scale, -place.scale, place.scale); reflectHolder.position.y = -place.lift; } // mirrored about the floor, same facing/size
    // Fit with real margins on every side: the old .94 fit + floor 6% from the stage foot put a wide
    // console's front/bottom corners outside the canvas, so an invisible rectangle clipped it.
    const mh = ((holder && holder.userData.h) || .6) * place.scale, mw = ((holder && holder.userData.w) || 1) * place.scale, md = ((holder && holder.userData.d) || .6) * place.scale;
    const vis = 2 * Math.tan(camera.fov * Math.PI / 360); // visible height at distance 1
    const pw = mw * Math.abs(Math.cos(yaw)) + md * Math.abs(Math.sin(yaw)); // projected width at its facing
    const ph = mh * Math.cos(Math.min(1.1, Math.abs(pitch))) + md * Math.sin(Math.min(1.1, Math.abs(pitch))); // projected height, depth included
    const pd = mw * Math.abs(Math.sin(yaw)) + md * Math.abs(Math.cos(yaw)); // depth extent: its front corners are nearer the camera and project larger
    const fit = Math.max(ph / (vis * (viewing ? .54 : .70)), pw / (vis * camera.aspect * (viewing ? .70 : .82))) + pd / 2; // +pd/2 cancels that perspective magnification
    // The shelf stage reaches further below the console than above it (style.css .console-stage
    // bottom:-38%) so the reflection has room to fade out inside the canvas. That taller canvas
    // would shrink and drop the console, so the shelf zoom grows by the same ratio (1.54/1.26)
    // and the floor line moves up the canvas by it: console size and shelf position unchanged,
    // reflection room gained below.
    const zoom = Math.max(1.1, Math.min(7.5, fit / (viewing ? zoomFac : 1) * (viewing ? 1 : 1.222)));
    const cy = vis * zoom * (viewing ? .27 : .236); // floor line ~74% (shelf) / 77% (viewer) down the canvas
    camera.position.set(0, cy + Math.sin(pitch) * zoom, Math.cos(pitch) * zoom);
    camera.lookAt(0, cy, 0);
    reflectUniforms.uReflectFade.value = Math.max(.16, Math.min(.34, mh * .9)); // fade length under the floor, world units
    reflectUniforms.uReflectAlpha.value = viewing ? .34 : .42; // comparable to the selected case's reflection
    if (holder && !holder.userData.compiled && renderer.compileAsync) { holder.userData.compiled = true; renderer.compileAsync(scene, camera).then(() => needRender()).catch(() => {}); }
    renderer.render(scene, camera);
    dirty = false;
    if (viewing && (moving || drag)) raf = requestAnimationFrame(frame);
  }
  function startLoop() { if (!raf) raf = requestAnimationFrame(frame); }

  async function load(u) {
    if (!u || u === url && (ready || loading)) return ready;
    url = u; ready = false; failed = false;
    setHolder(null);
    if (cache.has(u)) { const h = cache.get(u); cache.delete(u); cache.set(u, h); setHolder(h); ready = true; mark(); return true; }
    if (!ensure()) { failed = true; mark(); return false; }
    const mine = u;
    loading = (async () => {
      try {
        await new Promise(r => setTimeout(r, 0)); // let the shelf slide/input land before the parse below holds this thread
        const gltf = await new window.BS3D.GLTFLoader().loadAsync(u);
        await capTextures(gltf.scene);
        if (window.ConsoleFit) { try { await ConsoleFit.fixMaterials(gltf); const fa = ConsoleFit.analyze(gltf.scene, 'controller|gamepad|joystick|cable|memory.?card|wire'); ConsoleFit.show(gltf.scene, fa, {}, 'console'); } catch {} }
        const THREE = T(), m = gltf.scene;
        m.traverse(n => { if (n.isMesh) n.frustumCulled = false; });
        // Ground on what's visible: Box3.setFromObject includes the parts ConsoleFit.show() just
        // hid (controller/cable/disc), so a hidden piece below the console floated the body above
        // the floor and its reflection climbed into the lower half.
        let box = window.ConsoleFit ? ConsoleFit.visibleBox(m) : new THREE.Box3().setFromObject(m);
        if (box.isEmpty()) box = new THREE.Box3().setFromObject(m);
        const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        const k = 1 / Math.max(size.x, size.y, size.z, .0001);
        const h = new THREE.Group(); m.scale.setScalar(k); m.position.set(-c.x * k, -box.min.y * k, -c.z * k); h.add(m); h.userData = { w: size.x * k, h: size.y * k, d: size.z * k }; // bottom at y=0: grounded
        cache.set(mine, h);
        while (cache.size > 4) { const old = [...cache.keys()].find(x => x !== mine); if (!old) break; const oh = cache.get(old); cache.delete(old); if (oh !== holder) disposeHolder(oh); } // evicted consoles used to keep their GPU geometry/textures for the whole session
        if (url !== mine) return false;
        setHolder(h); ready = true; mark(); return true;
      } catch (e) { if (url === mine) { failed = true; mark(); } return false; }
      finally { if (loading && url === mine) loading = null; }
    })();
    return loading;
  }
  // Downloaded models bring 2K-4K textures; uploading them at full size on first draw froze the
  // shelf. Cap at 1024 (the console is ~600px on screen) via an off-thread bitmap resize.
  async function capTextures(root) {
    const seen = new Set(), jobs = [];
    root.traverse(n => { (Array.isArray(n.material) ? n.material : n.material ? [n.material] : []).forEach(m => { for (const k in m) { const t = m[k]; if (!t || !t.isTexture || seen.has(t)) continue; seen.add(t); const im = t.image; if (!im || !im.width || Math.max(im.width, im.height) <= 1024 || typeof createImageBitmap === 'undefined') continue;
      const sc = 1024 / Math.max(im.width, im.height);
      jobs.push(createImageBitmap(im, { resizeWidth: Math.max(1, Math.round(im.width * sc)), resizeHeight: Math.max(1, Math.round(im.height * sc)), resizeQuality: 'medium' }).then(bm => { t.image = bm; t.needsUpdate = true; }).catch(() => {})); } }); });
    if (jobs.length) await Promise.all(jobs);
  }
  function mark() { // the silhouette shows until the console model is really standing there
    if (host) host.classList.toggle('model-on', ready);
    if (viewEl) viewEl.classList.toggle('model-on', ready);
    needRender();
    try { dispatchEvent(new CustomEvent('shelfmodel-ready', { detail: { ready, failed } })); } catch {}
  }
  // put the canvas on the shelf stage (stageEl) and load url; false when there's no model/WebGL
  function attach(stageEl, u, placement) {
    if (!stageEl || !u || !ensure()) return false;
    host = stageEl; setPlacement(placement); if (!viewing) { yaw = tYaw = baseYaw(); pitch = tPitch = basePitch(); zoomFac = tZoom = 1; } // its saved grounded shelf facing
    if (canvas.parentElement !== stageEl && !viewing) stageEl.appendChild(canvas);
    needRender(); load(u); mark();
    return true;
  }
  function detach(stageEl) {
    if (host === stageEl) host = null;
    if (!viewing && canvas && canvas.parentElement === stageEl) canvas.remove();
    if (stageEl) stageEl.classList.remove('model-on');
  }
  function view(u, title, credit, closeCb, actions, placement) {
    if (!ensure()) return false;
    setPlacement(placement);
    viewing = true; onClose = closeCb || null; tZoom = 1; yaw = tYaw = baseYaw(); pitch = tPitch = .3 + place.pitch; // viewer opens at the saved facing
    if (!viewEl) {
      viewEl = document.createElement('div'); viewEl.id = 'modelView'; viewEl.setAttribute('aria-hidden', 'true');
      viewEl.innerHTML = '<div class="mv-stage"></div><button type="button" class="mv-call" aria-label="Show controls">Controls</button><div class="mv-chrome"><div class="mv-title"></div><div class="mv-credit"></div><div class="mv-actions"></div><div class="mv-hint"></div></div>';
      document.body.appendChild(viewEl);
      viewEl.addEventListener('click', e => { if (e.target === viewEl) close(); });
      viewEl.querySelector('.mv-call').addEventListener('click', () => toggleControls());
    }
    const act = viewEl.querySelector('.mv-actions'); act.innerHTML = '';
    (actions || []).forEach(a => { const b = document.createElement('button'); b.type = 'button'; b.className = 'mv-btn'; b.textContent = a.label; b.addEventListener('click', a.fn); act.appendChild(b); });
    viewEl.querySelector('.mv-title').textContent = title || '';
    viewEl.querySelector('.mv-credit').textContent = credit ? [credit.name, credit.author && 'by ' + credit.author, credit.licence, credit.source && 'via ' + credit.source].filter(Boolean).join(' · ') : '';
    viewEl.querySelector('.mv-stage').appendChild(canvas);
    viewEl.classList.add('on'); viewEl.setAttribute('aria-hidden', 'false');
    controls = false; paintControls(); // opens clean: model + reflection, controls only when called
    viewEl.classList.remove('call-dim'); clearTimeout(callT);
    callT = setTimeout(() => { if (viewEl && viewing) viewEl.classList.add('call-dim'); }, 2600); // the pill fades back, hover/click still finds it
    needRender(); load(u); mark();
    return true;
  }
  function close() {
    if (!viewing) return;
    viewing = false; drag = null; yaw = tYaw = baseYaw(); pitch = tPitch = basePitch(); zoomFac = tZoom = 1; clearTimeout(chromeT); clearTimeout(callT); controls = false; paintControls(); // grounded again on the shelf, saved facing
    if (viewEl) { viewEl.classList.remove('on'); viewEl.setAttribute('aria-hidden', 'true'); }
    if (host) host.appendChild(canvas); else if (canvas) canvas.remove();
    needRender(); mark();
    const cb = onClose; onClose = null; if (cb) cb();
  }
  function viewKey(k) {
    if (!viewing) return false;
    if (k === 'h' || k === 'H') { toggleControls(); return true; }
    if (k === 'Escape' || k === 'Backspace') { if (controls) setControls(false); else close(); return true; }
    activity();
    if (k === 'ArrowLeft') tYaw -= .3; else if (k === 'ArrowRight') tYaw += .3;
    else if (k === 'ArrowUp') tPitch = Math.max(-.2, tPitch - .15);
    else if (k === 'ArrowDown') tPitch = Math.min(1.2, tPitch + .15);
    else if (k === '+' || k === '=') tZoom = Math.min(1.9, tZoom * 1.15);
    else if (k === '-' || k === '_') tZoom = Math.max(.55, tZoom * .87);
    else return false;
    needRender(); return true;
  }
  return { attach, detach, view, close, viewKey,
    padTurn: (dx, dy) => { if (!viewing) return; activity(); tYaw += dx; tPitch = Math.max(-.2, Math.min(1.2, tPitch + dy)); needRender(); },
    padZoom: d => { if (viewing) { activity(); tZoom = Math.max(.55, Math.min(1.9, tZoom * Math.exp(d))); needRender(); } },
    toggleControls, setControls, focusBtn, activateBtn, get controls() { return controls; }, render: needRender, setPlacement,
    // capture the pose on screen as the saved placement (offsets from the shelf/viewer defaults)
    capturePlacement: () => ({ yaw: tYaw - .5, pitch: Math.max(-.5, Math.min(.8, tPitch - .3)), scale: place.scale, lift: place.lift }),
    rotate90: () => { tYaw += Math.PI / 2; needRender(); },
    nudgeScale: d => { place.scale = Math.max(.5, Math.min(1.8, place.scale + d)); needRender(); return place.scale; },
    get placement() { return { ...place }; },
    setHint: html => { if (viewEl) viewEl.querySelector('.mv-hint').innerHTML = html; }, setCall: html => { if (viewEl) viewEl.querySelector('.mv-call').innerHTML = html; }, load: u => (ensure() ? load(u) : Promise.resolve(false)), get viewing() { return viewing; }, get ready() { return ready; }, get failed() { return failed; }, get pose() { return { yaw, pitch, zoomFac, tYaw, tPitch, tZoom }; } };
})();
