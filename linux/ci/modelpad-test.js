// (Shelvish, Larry's 1.14.3 console-model feedback) The 3D console is grounded at console scale
// with clear ground beside its neighbour, fully pad-navigable (picker + viewer), prompts follow
// the active input, and the model can be changed or removed from the slot, quick menu and Settings.
// Plain Node, reading the renderer sources (behaviour is exercised in the Electron harness).
// Run: node linux/ci/modelpad-test.js
'use strict';
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', '..', 'renderer', f), 'utf8');
const app = R('app.js'), css = R('style.css'), sm = R('shelfmodel.js'), set = R('settings.js'), cf = R('consolefit.js');
let fails = 0;
const check = (name, ok, detail) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok || detail == null ? '' : '  -> ' + String(detail).slice(0, 300))); if (!ok) fails++; };

// grounded, no auto-rotate/float, console scale, no neighbour clipping
check('no auto-rotate anywhere in the shelf model', !/spin/.test(sm) && !/yaw \+= dt/.test(sm));
check('bounding-box bottom rests on the floor (y=0)', /-box\.min\.y \* k/.test(sm));
check('floor-anchored framing with canvas margins (no clipping)', /vis \* zoom \* \(viewing \? \.27 : \.236\)/.test(sm) && /pd \/ 2/.test(sm) && /\.console-stage\{[^}]*left:-14%[^}]*bottom:-38%[^}]*overflow:visible/.test(css));
check('viewer pose eases to input target, never snaps', /tYaw/.test(sm) && /1 - Math\.exp\(-dt \* 11\)/.test(sm) && !/ArrowLeft'\) yaw -=/.test(sm));
check('grounded console renders on demand, not every frame', /no per-frame WebGL redraw/.test(sm) && /function needRender/.test(sm));
check('console reflection is the mirrored model in-scene, fading under the floor', /r\.scale\.y = -1/.test(sm) && /uReflectFade/.test(sm) && /gl_FragColor\.a \*= uReflectAlpha/.test(sm) && !/\.console-reflect|drawImage\(canvas/.test(sm + css));
check('grounds on visible body, not hidden parts below it', /ConsoleFit\.visibleBox\(m\)/.test(sm));
check('reflection discarded above the floor plane', /if \(vReflectY > 0\.001\) discard;/.test(sm));
check('near-opaque shells solidified, clear small parts kept', /function solidifyMaterials/.test(cf) && /solid\.transparent = false; solid\.opacity = 1; solid\.depthWrite = true/.test(cf) && /opacity >= \.75/.test(cf) && /longest \* \.25/.test(cf) && /solidifyMaterials\(gltf\.scene\)/.test(cf));
check('viewer opens clean, controls hidden until called', /controls = false; paintControls\(\); \/\/ opens clean/.test(sm) && /#modelView \.mv-chrome\{[^}]*opacity:0;visibility:hidden/.test(css) && /#modelView\.controls-on \.mv-chrome\{opacity:1/.test(css));
check('subtle Controls pill, fades back, click toggles', /mv-call/.test(sm) && /call-dim/.test(css) && /2600/.test(sm) && /querySelector\('\.mv-call'\)\.addEventListener\('click', \(\) => toggleControls\(\)\)/.test(sm));
check('Menu/Start and H toggle controls, input never wakes them', /edge\(gp,9,\(\)=>\{ShelfModel\.toggleControls\(\);modelPrompts\(\)\}\)/.test(app) && /e\.key==="h"\|\|e\.key==="H"/.test(app) && !/wakeChrome|ShelfModel\.wake/.test(sm + app));
check('B/Esc dismisses controls first, then closes; idle fade 4s', /if\(ShelfModel\.controls\)ShelfModel\.setControls\(false\);else ShelfModel\.close\(\)/.test(app) && /if \(controls\) setControls\(false\); else close\(\);/.test(sm) && /4000/.test(sm));
check('pad navigates buttons while shown, direct shortcuts while hidden', /ShelfModel\.controls\?ShelfModel\.focusBtn\(-1\):ShelfModel\.padTurn/.test(app) && /if\(ShelfModel\.controls\)ShelfModel\.activateBtn\(\);else if\(mi&&mi\.kind==="model"\)modelSetFacing/.test(app));
check('meta/hint follow model presence', /shelfmodel-ready/.test(app) && /"View":"Add console"/.test(app));
check('fit uses rotated projected width', /pw = mw \* Math\.abs\(Math\.cos\(yaw\)\) \+ md \* Math\.abs\(Math\.sin\(yaw\)\)/.test(sm));
check('console object is console-sized, bottom level with cases', /\.console-object\{[^}]*width:calc\(var\(--bw\)\*1\.62\)[^}]*height:calc\(var\(--bh\)\*1\.24\)/.test(css));
check('console keeps clear ground as you scroll right (and selected)', /s\.g\.kind==="model"\)x\+=d===0\?-bw\*\.38:sg\*bw\*\(\.74\+\.5\*\(ad-1\)\)/.test(app));

// gamepad: picker and viewer branches in the pad loop, before browse fallthrough
const poll = app.slice(app.indexOf('function pollBody(t){'));
const padAt = poll.indexOf('if(window.ShelfModel&&ShelfModel.viewing){');
check('pad loop has a viewer branch', padAt > 0 && padAt < poll.indexOf('if(mode==="inspect"){'));
check('viewer pad: sticks/dpad turn, triggers zoom, B back', /ShelfModel\.padTurn\(sx/.test(app) && /ShelfModel\.padZoom\(rt/.test(app) && /edge\(gp,1,\(\)=>\{if\(ShelfModel\.controls\)/.test(app));
check('viewer pad: A set facing, View rotate 90, X change, Y remove', /else if\(mi&&mi\.kind==="model"\)modelSetFacing/.test(app) && /edge\(gp,8,\(\)=>ShelfModel\.rotate90\(\)\)/.test(app) && /edge\(gp,2,\(\)=>\{if\(mi&&mi\.kind==="model"\)modelChange/.test(app) && /edge\(gp,3,\(\)=>\{if\(mi&&mi\.kind==="model"\)modelRemove/.test(app));
check('pad loop has a picker branch', /if\(modelPick\.open\)\{/.test(app) && /modelPickStep\(mv\)/.test(app));
check('picker pad: A download, B back, X file, bumpers page', /edge\(gp,0,\(\)=>modelPickChoose\(\)\);edge\(gp,1,\(\)=>modelPickClose\(\)\)/.test(app) && /edge\(gp,2,\(\)=>modelPickFile\(\)\)/.test(app) && /edge\(gp,4,\(\)=>modelPickStep\(-5\)\)/.test(app));

// prompts follow the active input
check('prompts render from showPad()/glyph()', /function modelPrompts\(\)/.test(app) && /const pad=showPad\(\),K=/.test(app) && /glyph\("sq"\)/.test(app));
check('input switch refreshes model prompts', /paintMenuGlyph\(\);modelPrompts\(\);/.test(app));
check('placeholder hint is input-aware, not hard-coded Enter', /console-ph-hint"><\/span>/.test(app) && /\$\{okWord\(\)\} adds the console/.test(app));
check('viewer hint is set by the prompt system, not hard-coded', /setHint:/.test(sm) && !/Drag or ←→↑↓/.test(sm));

// re-select / remove discoverability
check('viewer carries Change/Remove buttons', /label:"Change model"/.test(app) && /label:"Remove model"/.test(app) && /mv-actions/.test(sm));
check('quick menu on the console slot offers View/Change/Remove', /id:"model"/.test(app) && /\["change","Change model…"\]/.test(app) && /\["remove",modelArm/.test(app));
check('Settings offers Change/Remove for the shelf in front', /Change console model/.test(set) && /modelChangeCurrent/.test(set) && /Remove console model/.test(set));
check('remove asks twice and only removes a picked model', /Press Remove again to confirm/.test(app) && /if\(!ownModel\(id\)\)/.test(app) && /removeTheme\(id,"model"\)/.test(app));
check('change reopens the picker, current model kept until install', /function modelChange\(id,name\)\{[^}]*modelPickOpen\(id,name\)\}/.test(app));

// saved placement (models that face the wrong way by default)
check('placement persisted per system in console.json', /shelfYaw/.test(app) && /saveConsoleFit\(id,patch\)/.test(app) && /placementFor\(g\.sysId\)/.test(app));
check('viewer captures pose as shelf facing, rotate 90, reset', /capturePlacement/.test(sm) && /rotate90/.test(sm) && /Set as shelf facing/.test(app) && /Reset facing/.test(app));
check('shelf and viewer open at saved facing', /baseYaw\(\)/.test(sm) && /viewer opens at the saved facing/.test(sm));
check('reflection mirrors placement scale/lift', /reflectHolder\.scale\.set\(place\.scale, -place\.scale, place\.scale\)/.test(sm));

console.log(fails ? `\n${fails} FAIL` : '\nall pass');
process.exit(fails ? 1 : 0);
