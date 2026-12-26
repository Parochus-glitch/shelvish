// Based on Boxshelf by sassiestrhihno (https://github.com/sassiestrhihno/boxshelf-source, GPL-3.0): most of this file is Boxshelf's
// main/pcgames.js; modified for Shelvish (see the git history).
// PC games beyond Steam (beta.4): the Epic Games Launcher's installs (on the PC shelf), on the Ports shelf everything
// Quiver Launcher installed (recomps, ports, compilations, tools and emulators alike; Quiver 3, portable or installed,
// and Quiver 4) and the games RecompLauncher installed, and on
// the Custom shelf any program added by hand in Settings → Custom games (Shelvish: Ports is its own shelf, Larry). Each game is { id, source, title, exe | uri, icon?, appid? }: the screen only ever names a
// game by id, and main starts it from this list (never a path the screen sends).
//   - Epic: its manifests (ProgramData\Epic\EpicGamesLauncher\Data\Manifests\*.item); started through the launcher's own
//     link, so its sign-in, cloud saves and overlay work as usual.
//   - Quiver 3 keeps apps.json + settings.json beside its program (portable) and the games in Apps\<folder>; Quiver 4
//     keeps library.json (added to the library) / installs.json (actually downloaded) / catalog.json (its cached
//     catalog: the original game and console each port is of) / apps-folder.json in %APPDATA%\com.quiverlauncher.app,
//     or in a data\ folder beside a portable QuiverLauncher.exe (portable.txt), or where QUIVER_DATA points.
//   - RecompLauncher keeps library.json in %APPDATA%\com.recomplauncher.app: its installed map is both the library
//     and the installed list (no added-but-not-downloaded state), each record naming its folder and program; the
//     cached catalog (cache\pc-catalog.json) names the original game (apps[].game) and console (apps[].origin).
//     Read only, never written. (Formats from the launchers' public source, checked 2026-12-16.)
//   - Covers: an Epic game's title is matched once to a Steam app (the store's search) and Steam's own art is used
//     (steamart.js); only while box art downloads are on. Quiver's and hand-added games aren't matched (a recomp often
//     shares its name with an unrelated Steam game) and keep Shelvish's made-up case, as does a title with no match.
const fs = require('fs');
const path = require('path');
const https = require('https');

const ON_SHELF = new Set(['pc', ...require('./systems').CONSOLES.map(c => c.id)]); // (the shelves a game added by hand can sit on besides Custom)
let log = () => {}, dataDir = '';
const isFile = p => { try { return fs.statSync(p).isFile(); } catch { return false; } };
const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
// (Shelvish) a port's name as its folder/program/catalog slug gives it is often machine-formatted
// ("BreathOfTheWild-BotWRecompiledWindows" in Larry's Quiver library: no spaces, a duplicated acronym, build
// tokens on the end), which read badly on the shelf and matched no box art. Clean only machine-looking names;
// a name already written for people ("Zelda 64: Recompiled", "Body Harvest", "(C-12) Final Resistance") is
// left exactly as it is. The cleaned name is both the display title and the art-lookup title.
const PORT_SUFFIX = /^(windows|win64|win32|win|x64|x86|linux|macos|mac|pc|recompiled|recomp|decomp)$/i; // not "port": Mystery_Port is a name
const SMALL_WORD = /^(of|the|and|a|an|in|on|to|for)$/i;
function cleanPortTitle(raw) {
  let t = String(raw || '').trim().replace(/\.exe$/i, '');
  if (!t) return '';
  t = t.replace(/\s*[\[(](windows|win64|win32|x64|linux|macos|mac|pc)[\])]\s*$/i, '')
       .replace(/[\s._-]+v?\d+(\.\d+)+[a-z]?$/i, '').trim(); // "(Windows)", " v1.2.3" on the end
  const allCaps = /[A-Z]/.test(t) && t === t.toUpperCase();
  if (/\s/.test(t) && !allCaps && !/_/.test(t)) return t; // already a person's title: keep it verbatim
  if (!allCaps && !/[-_.\s]/.test(t) && !/[a-z][A-Z]|[A-Za-z]\d|\d[A-Za-z]/.test(t)) return t; // one plain word ("ares"): its own styling
  let segs = t.split(/[-_.\s]+/).filter(Boolean);
  // build/platform tokens on the end, as their own segment or glued to the last one ("…RecompiledWindows")
  for (let i = 0; i < 6 && segs.length; i++) {
    const last = segs[segs.length - 1];
    if (segs.length > 1 && PORT_SUFFIX.test(last)) { segs.pop(); continue; }
    const m = /(windows|win64|win32|recompiled|recomp|decomp|linux|macos)$/i.exec(last);
    if (m && last.length > m[0].length + 2) { segs[segs.length - 1] = last.slice(0, -m[0].length); continue; }
    break;
  }
  const wordsOf = seg => seg.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2').replace(/(\d)([A-Za-z]{2,})/g, '$1 $2').split(' ').filter(Boolean);
  // a duplicated acronym segment ("BreathOfTheWild-BotW": initials BOTW): drop it before camel-splitting
  if (segs.length > 1) {
    const last = segs[segs.length - 1], init = segs.slice(0, -1).flatMap(wordsOf).map(w => w[0]).join('');
    if (/^[A-Za-z]{3,6}$/.test(last) && last.toLowerCase() === init.toLowerCase()) segs.pop();
  }
  let words = segs.flatMap(wordsOf);
  words = words.map((w, i) => {
    if (/^(ii|iii|iv|vi|vii|viii|ix|xi|xii|hd|dx|64)$/i.test(w)) return w.toUpperCase() === '64' ? w : w.toUpperCase();
    if (i > 0 && SMALL_WORD.test(w)) return w.toLowerCase();
    if (allCaps || /^[a-z]+$/.test(w)) return w[0].toUpperCase() + w.slice(1).toLowerCase();
    return w;
  });
  return words.join(' ').trim() || t;
}
// an original console's name as a launcher's catalog gives it -> Shelvish's shelf id for it (for the original box art)
const PLAT = { n64: 'n64', snes: 'snes', nes: 'nes', gb: 'gb', gbc: 'gbc', gba: 'gba', nds: 'nds', ds: 'nds', '3ds': 'n3ds', n3ds: 'n3ds', gc: 'gc', gamecube: 'gc', wii: 'wii', wiiu: 'wiiu', switch: 'sw', sw: 'sw', ps1: 'psx', psx: 'psx', ps2: 'ps2', ps3: 'ps3', ps4: 'ps4', ps5: 'ps5', psp: 'psp', psvita: 'psvita', vita: 'psvita', dc: 'dreamcast', dreamcast: 'dreamcast', saturn: 'saturn', genesis: 'megadrive', megadrive: 'megadrive', mastersystem: 'mastersystem', gamegear: 'gamegear', segacd: 'segacd', '32x': 'sega32x', sega32x: 'sega32x', xbox: 'xbox', x360: 'x360', arcade: 'arcade', pcengine: 'pcengine', neogeo: 'neogeo' };
const platOf = v => PLAT[String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || '';
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'game';

function init(dir, logger) { dataDir = dir; if (logger) log = logger; }

// ---------- Epic Games ----------
const EPIC_DIR = () => path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
function epicGames(dir = EPIC_DIR()) {
  let files = []; try { files = fs.readdirSync(dir).filter(f => /\.item$/i.test(f)); } catch { return []; }
  const out = [], seen = new Set();
  for (const f of files.slice(0, 2000)) {
    const m = readJson(path.join(dir, f)); if (!m || typeof m !== 'object') continue;
    const app = String(m.AppName || ''), title = String(m.DisplayName || '').trim();
    if (!app || !title || m.bIsIncompleteInstall === true || /^UE_/i.test(app)) continue; // half-installed, or the Unreal Engine
    const cats = Array.isArray(m.AppCategories) ? m.AppCategories.map(String) : null;
    if (cats && !cats.includes('games')) continue; // plugins, engine parts, tools
    if (m.InstallLocation && !isDir(m.InstallLocation)) continue; // its folder is gone (a removed drive, a deleted install)
    const id = 'epic-' + slug(app); if (seen.has(id)) continue; seen.add(id);
    const ns = String(m.CatalogNamespace || ''), item = String(m.CatalogItemId || '');
    const uri = 'com.epicgames.launcher://apps/' + (ns && item ? encodeURIComponent(`${ns}:${item}:${app}`) : encodeURIComponent(app)) + '?action=launch&silent=true';
    out.push({ id, source: 'epic', title, uri, dir: m.InstallLocation || '', exe: m.InstallLocation && m.LaunchExecutable ? path.join(m.InstallLocation, m.LaunchExecutable) : '' });
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

// ---------- (beta.7) more stores on the PC shelf: GOG Galaxy, Ubisoft Connect, EA app, Xbox / Game Pass ----------
// Windows only; read only. Each store's install list, the way the store itself leaves it:
//   - GOG: HKLM\SOFTWARE\WOW6432Node\GOG.com\Games\<id> (gameName, path, exe / launchCommand, dependsOn = a DLC). GOG games
//     have no copy protection: Shelvish starts the game's own program (Home menu and quit work as for any app).
//   - Ubisoft Connect: HKLM\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs\<id>\InstallDir; started through Connect's
//     link uplay://launch/<id>/0 (its sign-in and cloud saves).
//   - EA app: every EA game folder has __Installer\installerdata.xml (its content ids and title); found from the
//     uninstall list and the usual EA Games folders; started through the EA app's link origin2://game/launch?offerIds=….
//   - Xbox / Game Pass: each drive's Xbox games folder (named in <drive>:\.GamingRoot: "RGBX", 4 bytes, then the folder
//     in UTF-16; usually XboxGames), each game's Content\MicrosoftGame.config (its package name, title, program id);
//     started as the Windows app it is (shell:AppsFolder\<package family>!<app id>), the family looked up once and kept.
const { execFile } = require('child_process');
const run = (cmd, args, ms = 20000) => new Promise(res => { try { execFile(cmd, args, { windowsHide: true, timeout: ms, maxBuffer: 64 << 20 }, (err, out) => res(err && !out ? '' : String(out || ''))); } catch { res(''); } });
// `reg query <key> /s` → Map(full key → { value name (lower case): data })
function parseReg(out) {
  const m = new Map(); let cur = null;
  for (const line of String(out).split(/\r?\n/)) {
    if (/^HKEY_/.test(line)) { cur = {}; m.set(line.trim(), cur); continue; }
    const v = /^ {4}(.+?) {4}(REG_\w+)(?: {4}(.*))?$/.exec(line);
    if (v && cur) { const k = v[1].toLowerCase(); cur[k] = (v[3] || '').trim();
      // (a REG_BINARY value is printed as hex: its text, for the stores that keep a string that way (HoYoPlay), under "<name>#text")
      if (v[2] === 'REG_BINARY' && /^([0-9a-f]{2})+$/i.test(cur[k])) cur[k + '#text'] = Buffer.from(cur[k], 'hex').toString('utf8').replace(/\0+$/, ''); }
  }
  return m;
}
const regTree = key => process.platform === 'win32' ? run('reg', ['query', key, '/s']).then(parseReg) : Promise.resolve(new Map());
const xmlText = (x, tag) => { const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, 'i').exec(x); return m ? m[1].trim() : ''; };
const unxml = s => String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
const splitCmd = c => { const m = /^\s*"([^"]+)"\s*(.*)$/.exec(String(c || '')) || /^\s*(\S+)\s*(.*)$/.exec(String(c || '')); return m ? { exe: m[1], args: m[2] || '' } : { exe: '', args: '' }; };

async function gogGames() {
  const out = [];
  for (const [k, v] of await regTree('HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games')) {
    const id = (/\\Games\\(\d+)$/i.exec(k) || [])[1]; if (!id || v.dependson) continue; // (dependsOn: a DLC of another game)
    const title = String(v.gamename || v.gametitle || '').trim(), dir = v.path || '';
    if (!title || !dir || !isDir(dir)) continue;
    let { exe, args } = splitCmd(v.launchcommand);
    if (!exe || !isFile(exe)) { exe = v.exe && isFile(v.exe) ? v.exe : mainExe(dir); args = v.launchparam || ''; }
    if (!exe) continue;
    out.push({ id: 'gog-' + id, source: 'gog', title, exe, args: String(args || '').slice(0, 1000) });
  }
  return out;
}
// ---------- HoYoPlay (Genshin Impact, Honkai: Star Rail, Zenless Zone Zero, Honkai Impact 3rd) (Shelvish) ----------
// HoYoPlay writes each installed game into HKCU\Software\Cognosphere\HYP\<version>\<game>: GameBiz (the game's code, such as
// hk4e_global) and GameInstallPath (its folder). The game's own program starts it: HoYoPlay's launcher doesn't have to run.
// (Where HoYoPlay keeps its install list is also what the Playnite add-on "HoYoPlay Library" by darklinkpower reads; this is
// written for Shelvish's own code.)
const HOYO = [
  { re: /^hk4e/i, title: 'Genshin Impact', exes: ['GenshinImpact.exe', 'YuanShen.exe'] },
  { re: /^hkrpg/i, title: 'Honkai: Star Rail', exes: ['StarRail.exe'] },
  { re: /^nap/i, title: 'Zenless Zone Zero', exes: ['ZenlessZoneZero.exe'] },
  { re: /^bh3/i, title: 'Honkai Impact 3rd', exes: ['BH3.exe'] },
];
const regStr = (v, k) => String(v[k + '#text'] != null ? v[k + '#text'] : v[k] || '').trim();
// the game's program: in its folder, else in a folder just inside it (a game folder inside the install folder)
function findExe(dir, names) {
  for (const n of names) { const f = path.join(dir, n); if (isFile(f)) return f; }
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch {}
  for (const e of ents) if (e.isDirectory()) for (const n of names) { const f = path.join(dir, e.name, n); if (isFile(f)) return f; }
  return '';
}
function hoyoFromTree(tree) { // tree: regTree's answer
  const out = [], seen = new Set();
  for (const v of tree.values()) {
    const biz = regStr(v, 'gamebiz'), dir = regStr(v, 'gameinstallpath').replace(/[\\/]+$/, '');
    if (!biz || !dir) continue;
    const def = HOYO.find(d => d.re.test(biz)); if (!def || !isDir(dir)) continue;
    const exe = findExe(dir, def.exes); if (!exe) continue;
    const id = 'hoyo-' + slug(biz); if (seen.has(id)) continue; seen.add(id);
    out.push({ id, source: 'hoyoplay', title: def.title + (/_cn$/i.test(biz) ? ' (China)' : ''), exe, args: '', dir });
  }
  return out;
}
async function hoyoGames() { return hoyoFromTree(await regTree('HKCU\\Software\\Cognosphere\\HYP')); }
async function ubisoftGames() {
  const out = [];
  for (const [k, v] of await regTree('HKLM\\SOFTWARE\\WOW6432Node\\Ubisoft\\Launcher\\Installs')) {
    const id = (/\\Installs\\(\d+)$/i.exec(k) || [])[1], dir = String(v.installdir || '').replace(/[\\/]+$/, '').replace(/\//g, '\\');
    if (!id || !dir || !isDir(dir)) continue;
    out.push({ id: 'ubisoft-' + id, source: 'ubisoft', title: path.basename(dir), uri: `uplay://launch/${id}/0`, exe: mainExe(dir) || '', dir });
  }
  return out;
}
async function eaGames() {
  if (process.platform !== 'win32') return [];
  const dirs = new Set();
  for (const key of ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'])
    for (const v of (await regTree(key)).values()) { const d = String(v.installlocation || '').replace(/^"|"$/g, '').replace(/[\\/]+$/, ''); if (d && isFile(path.join(d, '__Installer', 'installerdata.xml'))) dirs.add(path.resolve(d)); }
  for (const pf of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) { let ents = []; try { ents = fs.readdirSync(path.join(pf, 'EA Games'), { withFileTypes: true }); } catch {} for (const e of ents) if (e.isDirectory()) { const d = path.join(pf, 'EA Games', e.name); if (isFile(path.join(d, '__Installer', 'installerdata.xml'))) dirs.add(path.resolve(d)); } }
  return eaFromDirs([...dirs]);
}
// the games in these EA game folders (each with __Installer\installerdata.xml)
function eaFromDirs(dirs) {
  const out = [], seen = new Set();
  for (const d of dirs) {
    let x = ''; try { x = fs.readFileSync(path.join(d, '__Installer', 'installerdata.xml'), 'utf8'); } catch { continue; }
    const ids = [...x.matchAll(/<contentID>\s*([^<\s]+)\s*<\/contentID>/gi)].map(m => m[1]).slice(0, 20);
    if (!ids.length) continue;
    const en = /<gameTitle\s+locale="en_US"\s*>([^<]+)</i.exec(x), title = unxml(en ? en[1] : xmlText(x, 'gameTitle')) || path.basename(d);
    const id = 'ea-' + slug(ids[0]); if (seen.has(id)) continue; seen.add(id);
    out.push({ id, source: 'ea', title: title.trim(), uri: 'origin2://game/launch?offerIds=' + encodeURIComponent(ids.join(',')) + '&autoDownload=1', exe: mainExe(d) || '', dir: d });
  }
  return out;
}
// Xbox: the package families looked up once (data\pc-xbox.json: { "<package name>": "<family>" })
let xboxFam = null; const xboxFile = () => path.join(dataDir, 'pc-xbox.json');
function xboxRoots() {
  const roots = [];
  for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const drive = L + ':\\'; let rel = null;
    try { const b = fs.readFileSync(drive + '.GamingRoot'); if (b.slice(0, 4).toString('latin1') === 'RGBX') rel = b.slice(8).toString('utf16le').split('\0')[0]; } catch { if (L !== 'C') continue; }
    const dir = rel ? (path.isAbsolute(rel) ? rel : path.join(drive, rel)) : path.join(drive, 'XboxGames');
    if (isDir(dir)) roots.push(dir);
  }
  return roots;
}
// (Shelvish, Boxshelf beta discussion 39) a package's family is its name and its publisher's id: the first 8 bytes of
// the SHA-256 of the publisher (UTF-16), in Windows' own base 32. Worked out here when PowerShell doesn't answer
function publisherId(pub) {
  const h = require('crypto').createHash('sha256').update(Buffer.from(String(pub), 'utf16le')).digest().subarray(0, 8);
  let bits = ''; for (const b of h) bits += b.toString(2).padStart(8, '0'); bits += '0';
  const A = '0123456789abcdefghjkmnpqrstvwxyz'; let out = ''; for (let i = 0; i < 65; i += 5) out += A[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
const xboxIo = { platform: () => process.platform, roots: () => xboxRoots(), run: (...a) => run(...a) }; // (swapped by the tests)
// a Windows app's address in shell:AppsFolder (<package family>!<app id>): the only form launch:pc starts as an app
const isShellApp = a => typeof a === 'string' && /^[\w.-]+_[a-z0-9]+![\w.-]+$/i.test(a);
// (beta discussion 39) Settings → Custom games → Add games → Microsoft Store apps: every Store app in the Start menu
// ({ title, app }), for putting one Windows never lists as a game on the shelf by hand
async function storeApps() {
  if (xboxIo.platform() !== 'win32') return [];
  const out = await xboxIo.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-StartApps | ForEach-Object { $_.Name + '|' + $_.AppID }; 'TS-END'"], 30000);
  if (!/^TS-END\s*$/m.test(out)) return null; // (no answer: the page says so)
  const seen = new Set(), list = [];
  for (const line of out.split(/\r?\n/)) { const i = line.lastIndexOf('|'); if (i < 1) continue; const title = line.slice(0, i).trim(), app = line.slice(i + 1).trim();
    if (!isShellApp(app) || seen.has(app.toLowerCase())) continue; seen.add(app.toLowerCase()); list.push({ title: title.slice(0, 120), app }); }
  return list.sort((a, b) => a.title.localeCompare(b.title));
}
const XBOX_RECHECK = 24 * 3600e3; // a game Windows said isn't installed is asked about again after a day (installed since, repaired)
// (beta discussion 39) older Store games: Windows installs them in its protected WindowsApps folder, not in an Xbox games
// folder, so the scan never sees them. These are asked about by name like the others ({ name: its package, appId, title })
const STORE_GAMES = [{ name: 'Microsoft.MinecraftUWP', appId: 'App', title: 'Minecraft for Windows', publisher: '' }];
async function xboxGames() {
  if (xboxIo.platform() !== 'win32') return [];
  const scanned = xboxScan(xboxIo.roots()), found = [...scanned, ...STORE_GAMES.filter(s => !scanned.some(f => f.name === s.name))];
  // (1.6.3: answers saved by the lookup that asked for every game at once are thrown away: Windows refused that whenever
  // more than one game was installed, so they all got saved as not installed)
  if (!xboxFam) { xboxFam = readJson(xboxFile()) || {}; if (xboxFam.__v !== 2) xboxFam = { __v: 2 }; }
  const asked = +xboxFam.__askedAt || 0, stale = Date.now() - asked > XBOX_RECHECK;
  const missing = found.filter(f => !(f.name in xboxFam) || (xboxFam[f.name] === '' && stale)).map(f => f.name); // ('' = asked, not installed)
  let guessed = null;
  if (missing.length) {
    const list = missing.map(n => "'" + n.replace(/'/g, "''") + "'").join(',');
    // (the end mark tells an answer from a PowerShell that failed or timed out: that used to leave every game remembered
    // as not installed for good, so the Xbox games never showed). (1.6.3, beta discussion 39) one name per Get-AppxPackage:
    // its -Name takes a single name, so a list of two or more was refused and the answer came back empty
    const outp = await xboxIo.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `foreach ($n in @(${list})) { Get-AppxPackage -Name $n | ForEach-Object { $_.Name + '|' + $_.PackageFamilyName } }; 'TS-END'`], 30000);
    if (/^TS-END\s*$/m.test(outp)) {
      for (const n of missing) xboxFam[n] = '';
      for (const line of outp.split(/\r?\n/)) { const [n, fam] = line.trim().split('|'); if (n && fam) xboxFam[n] = fam; }
      xboxFam.__askedAt = Date.now();
      try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(xboxFile(), JSON.stringify(xboxFam)); } catch {}
    } else {
      guessed = new Set(missing); // no answer: this time each game's family is worked out from its publisher, nothing remembered
      log('Xbox games: Windows didn\'t answer which are installed; showing the ones in the Xbox games folders');
    }
  }
  const famOf = f => guessed && guessed.has(f.name) ? (f.publisher ? f.name + '_' + publisherId(f.publisher) : '') : xboxFam[f.name];
  return found.filter(f => famOf(f)).map(f => ({ id: 'xbox-' + slug(f.name), source: 'xbox', title: f.title.trim(), shellApp: `${famOf(f)}!${f.appId}`, exe: '', dir: f.dir })); // (upstream beta.12 dir: Seamless play watches the game there, main/gamewatch.js)
}
// a MicrosoftGame.config as text: UTF-8, or UTF-16 with its byte-order mark (some games ship it so, and were left out)
function readConfigText(f) {
  const b = fs.readFileSync(f);
  if (b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b[0] === 0xfe && b[1] === 0xff) { const c = Buffer.from(b.subarray(2)); c.swap16(); return c.toString('utf16le'); }
  return b.toString('utf8').replace(/^\uFEFF/, '');
}
// the games in these Xbox games folders: { name (its package), publisher, appId, title, dir }
function xboxScan(roots) {
  const found = [];
  for (const root of roots) {
    let ents = []; try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      if (!e.isDirectory()) continue;
      const cfgF = path.join(root, e.name, 'Content', 'MicrosoftGame.config'); let x = ''; try { x = readConfigText(cfgF); } catch { continue; } // (GameSave and other parts of the Xbox app have none)
      const idTag = (/<Identity\s[^>]*>/i.exec(x) || [''])[0];
      const name = (/\bName="([^"]+)"/i.exec(idTag) || [])[1], publisher = unxml((/\bPublisher="([^"]+)"/i.exec(idTag) || [])[1] || ''), appId = (/<Executable\s[^>]*\bId="([^"]+)"/i.exec(x) || [])[1] || 'Game';
      let title = unxml((/<ShellVisuals\s[^>]*\bDefaultDisplayName="([^"]+)"/i.exec(x) || [])[1] || '');
      if (!title || /^ms-resource:/i.test(title)) title = e.name;
      if (name) found.push({ name, publisher, appId, title, dir: path.join(root, e.name) });
    }
  }
  return found;
}
// all four at once; each one that fails is only logged (one store's oddity must not empty the shelf)
async function storeGames(pc = {}) {
  const want = { gog: pc.gog !== false, ubisoft: pc.ubisoft !== false, ea: pc.ea !== false, xbox: pc.xbox !== false, hoyoplay: pc.hoyoplay !== false };
  const jobs = { gog: gogGames, ubisoft: ubisoftGames, ea: eaGames, xbox: xboxGames, hoyoplay: hoyoGames }, out = [];
  await Promise.all(Object.keys(jobs).filter(k => want[k]).map(k => jobs[k]().then(l => out.push(...l), e => log('PC library', k, e && e.message))));
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

// ---------- the program in a game's folder ----------
// the biggest .exe that isn't a helper (crash reporters, installers, redistributables, uninstallers, updaters), two
// folders deep at most: recomps ship as one program beside its DLLs, some in a bin\ folder
const HELPER = /^(unins.*|uninstall.*|setup.*|install.*|vc_?redist.*|dxsetup.*|dotnet.*|crash.*|.*crashhandler.*|.*updater.*|update\.exe|unitycrashhandler.*|ue4prereq.*|easyanticheat.*|.*_launcher_setup.*|7z.*|cmd\.exe|notification_helper.*)$/i;
// (Shelvish, Linux) a native Linux port is an extensionless executable, an .AppImage or a shell script,
// not a .exe — Ports detection must accept those there (a .exe still counts: Wine/Proton launches it)
const isProgram = p => { const n = path.basename(String(p || ''));
  if (/\.exe$/i.test(n)) return true;
  if (process.platform !== 'linux') return false;
  if (/\.(appimage|sh)$/i.test(n)) return true;
  if (/\.[a-z0-9]{1,5}$/i.test(n)) return false;
  try { return !!(fs.statSync(p).mode & 0o111); } catch { return false; } };
function mainExe(dir, depth = 2) {
  let best = null, size = -1;
  const walk = (d, left) => {
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isFile() && isProgram(p) && !HELPER.test(e.name)) { let s = 0; try { s = fs.statSync(p).size; } catch { continue; } if (s > size) { best = p; size = s; } }
      else if (e.isDirectory() && left > 0 && !/^(_?redist|_commonredist|directx|vcredist|support|tools?|mods?|saves?|config|logs?|.*_original|backups?)$/i.test(e.name)) walk(p, left - 1); // (_Redist: installers; bin_original: a modded game's untouched copy)
    }
  };
  walk(dir, depth); return best;
}

// ---------- Quiver Launcher ----------
// A Quiver folder is one holding apps.json (Quiver 3) or installs.json (Quiver 4). Where it usually is, then the folder
// chosen in Settings (a portable copy can be anywhere)
// (Shelvish, Linux) Tauri apps keep state under XDG config/data, not %APPDATA%
const xdgDirs = () => { const H = process.env.HOME || '';
  return [process.env.XDG_CONFIG_HOME || (H && path.join(H, '.config')), process.env.XDG_DATA_HOME || (H && path.join(H, '.local', 'share'))].filter(Boolean); };
function quiverStd() {
  const A = process.env.APPDATA || '', L = process.env.LOCALAPPDATA || '';
  const win = [path.join(A, 'com.quiverlauncher.app'), path.join(L, 'com.quiverlauncher.app'), path.join(A, 'QuiverLauncher'), path.join(L, 'QuiverLauncher'), path.join(L, 'QuiverLauncher', 'current')];
  const linux = xdgDirs().flatMap(d => [path.join(d, 'com.quiverlauncher.app'), path.join(d, 'QuiverLauncher')]);
  return [process.env.QUIVER_DATA || '', ...(process.platform === 'linux' ? [...linux, ...win] : win)].filter(Boolean); // win paths kept on Linux: a Windows copy on an external drive still reads
}
const isQuiver = d => isFile(path.join(d, 'apps.json')) || isFile(path.join(d, 'installs.json'));
// (Shelvish) a portable Quiver 4 keeps its state in data\ beside the program: the chosen folder, its data\
// folder, and its parent (Settings may point at either) are all tried
function quiverRoots(chosen) { const r = []; if (chosen) { r.push(chosen); r.push(path.join(chosen, 'data')); r.push(path.dirname(chosen)); r.push(path.join(path.dirname(chosen), 'data')); } for (const d of quiverStd()) r.push(d); return [...new Set(r.map(p => path.resolve(p)))].filter(isQuiver); }
// Settings → Find (Shelvish): a portable copy unzipped anywhere — Downloads/Desktop/Documents, a games
// folder, or an external drive (Larry's Quiver lives on one, same layout, any drive letter). Breadth-first
// so a shallow copy wins over a deep one: home folders four deep, every drive root (C:–Z: that exists,
// removable included) three deep — F:\Games\Launchers\QuiverLauncher is found, a full-disk crawl never
// happens. Bounded by folders looked in and by time; folders that can't hold it are skipped, likely names
// (quiver/recomp/launcher/games/…) are looked in first. Several copies: the one whose state file was
// touched most recently (the live install, not a stale unzip) is the one returned.
const FIND_SKIP = /^(node_modules|\$recycle\.bin|windows|appdata|system volume information|steamapps|\.git|cache|temp|program files( \(x86\))?|programdata|recovery)$/i;
const FIND_FIRST = /quiver|recomp|launcher|games?|apps|portable|emulat|ports?|decomp/i;
function findStarts() {
  if (process.platform === 'linux') { // (Shelvish) home folders + where external drives mount
    const H = process.env.HOME || '';
    const starts = ['Downloads', 'Desktop', 'Documents', 'Games'].map(d => H && path.join(H, d)).filter(s => s && isDir(s)).map(dir => ({ dir, depth: 4 }));
    for (const r of ['/media', '/run/media', '/mnt']) if (isDir(r)) starts.push({ dir: r, depth: 3 });
    return starts;
  }
  const H = process.env.USERPROFILE || '', L = process.env.LOCALAPPDATA || '';
  const starts = [path.join(H, 'Downloads'), path.join(H, 'Desktop'), path.join(H, 'Documents'), path.join(H, 'OneDrive', 'Desktop'), path.join(H, 'OneDrive', 'Documents'), path.join(L, 'Programs')].filter(s => s && isDir(s)).map(dir => ({ dir, depth: 4 }));
  if (process.platform === 'win32') for (let c = 67; c <= 90; c++) { const r = String.fromCharCode(c) + ':\\'; if (isDir(r)) starts.push({ dir: r, depth: 3 }); }
  return starts;
}
// isIt(dir, fileNames) -> state-file path if dir is the launcher's folder, else ''; opts: { roots, maxMs, maxDirs } (tests)
function findLauncher(isIt, opts = {}) {
  const deadline = Date.now() + (opts.maxMs || 15000), maxDirs = opts.maxDirs || 30000;
  const queue = (opts.roots || findStarts()).map(r => typeof r === 'string' ? { dir: r, depth: 3 } : r).filter(r => r.dir && isDir(r.dir));
  const seenDirs = new Set(), found = [];
  let seen = 0;
  while (queue.length && seen < maxDirs && Date.now() < deadline) {
    const { dir: d, depth: left } = queue.shift();
    const key = path.resolve(d).toLowerCase(); if (seenDirs.has(key)) continue; seenDirs.add(key); seen++;
    let ents = []; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    const state = isIt(d, ents.filter(e => e.isFile()).map(e => e.name));
    if (state) { let mt = 0; try { mt = fs.statSync(state).mtimeMs; } catch {} found.push({ dir: d, mt }); continue; } // never descend into the launcher's own games
    if (left > 0) {
      const kids = ents.filter(e => e.isDirectory() && !FIND_SKIP.test(e.name));
      kids.sort((a, b) => (FIND_FIRST.test(b.name) ? 1 : 0) - (FIND_FIRST.test(a.name) ? 1 : 0));
      for (const e of kids) queue.push({ dir: path.join(d, e.name), depth: left - 1 });
    }
  }
  found.sort((a, b) => b.mt - a.mt);
  return found.length ? found[0].dir : null;
}
function quiverFind(opts) {
  return findLauncher((d, files) => {
    if (!files.some(f => /^quiverlauncher(\.desktop)?(\.exe)?$/i.test(f))) return '';
    for (const r of [path.join(d, 'data'), d]) for (const f of ['installs.json', 'apps.json']) if (isFile(path.join(r, f))) return path.join(r, f);
    return '';
  }, opts);
}
function quiver3(root, data) {
  const d = data || quiverData(root), s = d.settings, apps = d.apps3, appsDir = d.appsDir;
  const names = s.UserAppDisplayNames && typeof s.UserAppDisplayNames === 'object' ? s.UserAppDisplayNames : {};
  const out = [];
  for (const a of apps.slice(0, 2000)) {
    if (!a || typeof a !== 'object') continue;
    const folder = typeof a.folderName === 'string' ? a.folderName : '';
    const dir = typeof a.installPath === 'string' && a.installPath ? a.installPath : folder ? path.join(appsDir, folder) : '';
    if (!dir || !isDir(dir)) continue; // listed but not installed
    const exe = mainExe(dir); if (!exe) continue;
    const own = names[a.repository] || names[folder] || names[a.name];
    out.push({ key: a.repository || folder, title: cleanPortTitle(own || a.name || a.project || folder), exe, icon: typeof a.appIconUrl === 'string' && /^https:\/\//.test(a.appIconUrl) ? a.appIconUrl : '', tags: Array.isArray(a.tags) ? a.tags.map(String) : [], shelf: 'ports', artTitle: cleanPortTitle(a.name || own || folder) });
  }
  return out;
}
// (Shelvish, issue 16) Quiver 4's catalog.json: the last catalog it saw, by app id ({ name, slug, artwork,
// libraryArt, tags… }). Its library only points at these, so the names (and the box art found by them) come from here
// The catalog is the big file (a 20k-entry one is ~9 MB and ~1 s to parse on a slow PC, and it was parsed
// several times per scan: the list, then the loose-folder names). It only changes when Quiver refreshes it,
// so the parsed copy is kept and reused while the file's mtime and size stand; a changed file is re-read.
const catalogCache = new Map(); // catalog.json path -> { mtimeMs, size, out }
function quiverCatalog(root) {
  const f = path.join(root, 'catalog.json');
  let st = null; try { st = fs.statSync(f); } catch {}
  const hit = st && catalogCache.get(f);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.out;
  const c = readJson(f), out = {};
  const L = Array.isArray(c) ? c : c && typeof c === 'object' ? Object.values(c) : [];
  for (const e of L.slice(0, 20000)) if (e && typeof e === 'object' && typeof e.id === 'string' && typeof e.name === 'string' && e.name.trim()) out[e.id] = e;
  if (st) { if (catalogCache.size > 8) catalogCache.clear(); catalogCache.set(f, { mtimeMs: st.mtimeMs, size: st.size, out }); }
  return out;
}
// One root's state files, each parsed once per scan and shared by the list reader, the names map and the
// apps-folder lookup (they used to re-read installs/library/apps/settings/catalog between them).
function quiverData(root) {
  const q4 = isFile(path.join(root, 'installs.json'));
  const lib = q4 ? readJson(path.join(root, 'library.json')) : null;
  const af = q4 ? readJson(path.join(root, 'apps-folder.json')) : null;
  const settings = q4 ? null : (readJson(path.join(root, 'settings.json')) || {});
  return { q4, root,
    inst: q4 ? readJson(path.join(root, 'installs.json')) : null,
    libItems: Array.isArray(lib) ? lib : lib && Array.isArray(lib.items) ? lib.items : lib && typeof lib === 'object' ? Object.values(lib) : [],
    apps3: q4 ? [] : (() => { const j = readJson(path.join(root, 'apps.json')); return j && Array.isArray(j.apps) ? j.apps : []; })(),
    settings: settings || {},
    appsDir: q4 ? (af && typeof af.path === 'string' && af.path ? af.path : path.join(root, 'apps'))
      : (typeof settings.AppsPath === 'string' && settings.AppsPath.trim() ? settings.AppsPath.trim() : path.join(root, 'Apps')),
    catalog: q4 ? quiverCatalog(root) : null };
}
// (Shelvish) a catalog entry's original game: games[].title and its console (consoles / basedOn), for the
// Ports shelf's cover (the original game's box). Everything Quiver installed sits on Ports (Larry: compilations
// and launcher apps, tools and emulators included), but only a single original game gives a box to wear: a
// compilation, tool or emulator has none, so it keeps Quiver's capsule art (or the filled placeholder) and no
// box is guessed from its name (noOrigBox). An entry the catalog doesn't know stays unknown, not noOrigBox.
const catOrig = e => { const known = !!(e && typeof e === 'object' && Object.keys(e).length);
  const games = e && Array.isArray(e.games) ? e.games.filter(x => x && typeof x.title === 'string' && x.title.trim()) : [];
  const g = games.length === 1 && !/^(emulator|tool|launcher|collection|compilation)$/i.test(e.projectType || '') ? games[0] : null;
  const plat = g ? platOf(e.basedOn && e.basedOn.console) || platOf(Array.isArray(e.consoles) ? e.consoles[0] : '') || platOf(Array.isArray(g.originalSystems) ? g.originalSystems[0] : '') : '';
  return { artTitle: g ? g.title.trim() : '', plat, shelf: 'ports', ...(known && !g ? { noOrigBox: true } : {}) }; };
const catIcon = e => { const a = e && e.libraryArt && typeof e.libraryArt === 'object' ? e.libraryArt : {}; const u = a.capsule || e.artwork || ''; return typeof u === 'string' && /^https:\/\//.test(u) ? u : ''; };
function quiver4(root, data) {
  const d = data || quiverData(root), inst = d.inst, appsDir = d.appsDir, items = d.libItems;
  const byId = new Map(items.filter(x => x && x.id).map(x => [String(x.id), x])), cat = d.catalog;
  const entries = Array.isArray(inst) ? inst.map(x => [x && (x.id || x.app), x]) : inst && typeof inst === 'object' ? Object.entries(inst) : [];
  const out = [];
  for (const [id, i] of entries.slice(0, 2000)) {
    if (!i || typeof i !== 'object') continue;
    // (Shelvish, issue 16) an app Quiver 4 groups by console sits in <apps folder>/<group>/<folder> (group: "Ports/N64",
    // "Emulators"): read without the group it was never found, and came back from the apps folder under its folder's name
    const grp = typeof i.group === 'string' && i.group ? i.group.split(/[\\/]+/).filter(x => x && x !== '..' && x !== '.') : [];
    const dir = typeof i.dir === 'string' && i.dir ? i.dir : typeof i.folder === 'string' && i.folder ? path.join(appsDir, ...grp, i.folder) : '';
    let exe = typeof i.program === 'string' && i.program ? (path.isAbsolute(i.program) ? i.program : path.join(dir, i.program)) : '';
    if (!exe && Array.isArray(i.executables) && i.executables.length) { const e = String(i.executables[0]); exe = path.isAbsolute(e) ? e : path.join(dir, e); }
    if (!exe || !isFile(exe)) exe = dir && isDir(dir) ? mainExe(dir) : null;
    if (!exe || !isProgram(exe)) continue;
    const it = byId.get(String(id)) || {}, ov = it.overrides || {}, ce = cat[String(id)] || {}; // (issue 16: the catalog's name, as Quiver shows it)
    const title = cleanPortTitle(ov.name || (it.custom && it.custom.name) || (it.local && it.local.name) || ce.name || it.slug || ce.slug || i.folder || path.basename(path.dirname(exe)));
    const orig = catOrig(ce); if (!orig.artTitle && !orig.noOrigBox) orig.artTitle = title; out.push({ key: String(id), title, exe, icon: typeof ov.cover === 'string' && /^https:\/\//.test(ov.cover) ? ov.cover : catIcon(ce), coverUrl: catIcon(ce), tags: Array.isArray(ce.tags) ? ce.tags.map(String).slice(0, 20) : [], ...orig, shelf: 'ports' });
  }
  return out;
}
// (Shelvish, issue 16) Quiver's apps folder: Quiver 3's AppsPath (else <root>\Apps), Quiver 4's apps-folder.json
// (else <root>\apps)
function quiverAppsDir(root, data) { return (data || quiverData(root)).appsDir; }
// (Shelvish, issue 16) an app Quiver has installed but its list doesn't show (not written there yet, or in a layout
// read above only in part) still gets its case: every folder in the apps folder with a program in it, the ones the list
// already gave (their program is inside) left out, so a rescan never doubles a game
const NOT_APP = /^(\.|_)|^(temp|tmp|cache|downloads?|logs?|backups?|updates?)$/i;
// (Shelvish, issue 16 again) what Quiver's own lists call an app whose folder they don't point at (no folderName, or a
// folder named another way): matched by the folder's name against each entry's folder, project, repository and name, in
// letters and digits only and with a version on the end left off. It gets the name the first import gave it, and with that
// the box art, instead of its folder's name
const qKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const qBare = s => qKey(String(s || '').replace(/[\s._-]*v?\d+(\.\d+)+[a-z]?$/i, '')); // "Starship-v1.0.2" → "starship"
function quiverNames(root, data) {
  const d = data || quiverData(root);
  const m = new Map(), put = (k, v) => { if (typeof k !== 'string') return; for (const f of [qKey, qBare]) { const n = f(k); if (n.length >= 3 && !m.has(n)) m.set(n, v); } };
  const s = d.settings, own = s.UserAppDisplayNames && typeof s.UserAppDisplayNames === 'object' ? s.UserAppDisplayNames : {};
  for (const a of d.apps3.slice(0, 5000)) {
    if (!a || typeof a !== 'object') continue; const repo = typeof a.repository === 'string' ? a.repository : '';
    const title = String(own[repo] || own[a.folderName] || own[a.name] || a.name || a.project || '').trim(); if (!title) continue;
    const v = { title, icon: typeof a.appIconUrl === 'string' && /^https:\/\//.test(a.appIconUrl) ? a.appIconUrl : '', tags: Array.isArray(a.tags) ? a.tags.map(String) : [] };
    for (const k of [a.folderName, a.project, repo.split('/').pop(), a.name, cleanPortTitle(a.name || a.project || '')]) put(k, v);
  }
  // (issue 16) Quiver 4's catalog: by its slug, its name and the id's last part ("github:owner/repo" → repo)
  for (const e of Object.values(d.catalog || {})) { const v = { title: e.name.trim(), icon: catIcon(e), coverUrl: catIcon(e), tags: Array.isArray(e.tags) ? e.tags.map(String).slice(0, 20) : [], ...catOrig(e) }; for (const k of [e.slug, e.id.split(/[:/]/).pop(), e.name, cleanPortTitle(e.name), v.artTitle]) put(k, v); }
  for (const it of d.libItems.slice(0, 5000)) {
    if (!it || typeof it !== 'object') continue; const ov = it.overrides || {};
    const title = String(ov.name || (it.custom && it.custom.name) || (it.local && it.local.name) || it.name || '').trim(); if (!title) continue;
    const v = { title, icon: typeof ov.cover === 'string' && /^https:\/\//.test(ov.cover) ? ov.cover : '', tags: [] };
    for (const k of [it.folder, it.slug, it.local && it.local.folder, typeof it.repository === 'string' ? it.repository.split('/').pop() : '', title]) put(k, v);
  }
  return m;
}
// (Shelvish, issue 16) Quiver 4 groups new apps by kind and console: Emulators, Tools, Games, Ports\<console>. Those
// folders hold apps, they aren't apps (one was taken for an app named "Ports", with whatever program was inside)
const Q_GROUP = /^(emulators|tools|games)$/i, Q_PORTS = /^ports$/i;
function quiverAppDirs(appsDir, grouped) {
  const kids = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory() && !NOT_APP.test(e.name)).map(e => path.join(d, e.name)); } catch { return []; } };
  const out = [];
  for (const d of kids(appsDir).slice(0, 2000)) {
    const n = path.basename(d);
    if (grouped && Q_PORTS.test(n)) { for (const c of kids(d).slice(0, 200)) for (const a of kids(c).slice(0, 2000)) out.push({ dir: a, group: path.basename(c) }); }
    else if (grouped && Q_GROUP.test(n)) for (const a of kids(d).slice(0, 2000)) out.push({ dir: a, group: n });
    else out.push({ dir: d, group: '' });
  }
  return out.slice(0, 5000);
}
// the apps-folder folders its list doesn't show, with their program: found before the names map is built,
// so a scan with nothing loose (the usual one) never pays for the names
function quiverLooseDirs(appsDir, listed, grouped) {
  const inside = listed.map(e => path.resolve(e).toLowerCase()), out = [];
  for (const { dir: d, group } of quiverAppDirs(appsDir, grouped)) {
    const dir = path.resolve(d), pre = dir.toLowerCase() + path.sep;
    if (inside.some(x => x.startsWith(pre))) continue;
    const exe = mainExe(dir); if (!exe) continue;
    out.push({ dir, group, exe });
  }
  return out;
}
function quiverLoose(appsDir, listed, names, grouped, cands) {
  const out = [];
  for (const { dir, group, exe } of cands || quiverLooseDirs(appsDir, listed, grouped)) {
    const e = { name: path.basename(dir) };
    const clean = cleanPortTitle(e.name) || cleanPortTitle(titleFromExe(exe));
    let hit = names && (names.get(qKey(e.name)) || names.get(qBare(e.name)) || names.get(qKey(clean)));
    if (!hit && names && qKey(clean).length >= 8) { // "BreathOfTheWild-…" -> catalog/original "The Legend of Zelda: Breath of the Wild"
      for (const [k, v] of names) if (k.length > qKey(clean).length && k.endsWith(qKey(clean))) { hit = v; break; } }
    out.push({ key: e.name, title: hit ? cleanPortTitle(hit.title) : clean, exe, icon: hit ? hit.icon : '', coverUrl: hit ? hit.coverUrl || '' : '', tags: hit ? hit.tags : [], artTitle: hit && hit.noOrigBox ? '' : (hit && hit.artTitle) || clean, plat: (hit && hit.plat) || platOf(group), shelf: 'ports', ...(hit && hit.noOrigBox ? { noOrigBox: true } : {}) });
  }
  return out;
}
function quiverGames(chosen) {
  const out = [], seen = new Set();
  // (Shelvish, issue 16) moved from Quiver 3 to Quiver 4, both folders are read (Settings on the old one, Quiver 4 in
  // AppData using the same Apps folder). Every root's own list comes first, Quiver 4's ahead of Quiver 3's, then the apps
  // folders' loose apps with the names from every list: one root at a time, the Quiver 3 pass took an app only Quiver 4
  // knew from its folder, under the folder's name, and Quiver 4's proper entry was then dropped as a double
  const q4 = r => isFile(path.join(r, 'installs.json'));
  const roots = quiverRoots(chosen).sort((x, y) => q4(y) - q4(x)), lists = new Map(), datas = new Map();
  for (const root of roots) {
    let data = null; try { data = quiverData(root); } catch (e) { log('Quiver read', e.message); }
    datas.set(root, data);
    let list = []; try { list = data ? (data.q4 ? quiver4(root, data) : quiver3(root, data)) : []; } catch (e) { log('Quiver read', e.message); }
    lists.set(root, list);
  }
  const add = g => { const id = 'quiver-' + slug(g.key || g.title); if (seen.has(id) || seen.has(g.exe.toLowerCase())) return; seen.add(id); seen.add(g.exe.toLowerCase()); out.push({ id, source: 'quiver', ...g }); };
  for (const root of roots) lists.get(root).forEach(add);
  const listed = out.map(g => g.exe);
  // loose folders first, names only if there are any: the names map walks the whole catalog, and on a
  // settled library (nothing loose) that work bought nothing
  const looseByRoot = new Map(); let anyLoose = false;
  for (const root of roots) {
    const data = datas.get(root); if (!data) continue;
    try { const cands = quiverLooseDirs(data.appsDir, listed, data.q4); looseByRoot.set(root, cands); if (cands.length) anyLoose = true; }
    catch (e) { log('Quiver apps folder', e.message); }
  }
  const names = new Map();
  if (anyLoose) for (const root of roots) {
    try { for (const [k, v] of quiverNames(root, datas.get(root))) if (!names.has(k)) names.set(k, v); } catch (e) { log('Quiver names', e.message); }
  }
  for (const root of roots) {
    const data = datas.get(root), cands = looseByRoot.get(root); if (!data || !cands || !cands.length) continue;
    try { const loose = quiverLoose(data.appsDir, listed.concat(out.map(g => g.exe)), names, data.q4,
        cands.filter(c => !out.some(g => path.resolve(g.exe).toLowerCase().startsWith(c.dir.toLowerCase() + path.sep))))
        .filter(g => !seen.has(g.exe.toLowerCase()));
      if (loose.length) log('Quiver: ' + loose.length + ' app(s) in its apps folder that its list doesn\'t show'); loose.forEach(add); } catch (e) { log('Quiver apps folder', e.message); }
  }
  return out;
}


// ---------- RecompLauncher (Shelvish) ----------
// library.json in %APPDATA%\com.recomplauncher.app (its Tauri id; a chosen folder, or its data\ folder, too):
// the installed map is the library and the installed list in one (no added-but-not-downloaded state), each record
// naming its folder (path, usually under C:\Recomp Library) and its program (exe, relative to path). The cached
// catalog (cache\pc-catalog.json) names the original game (apps[].game) and console (apps[].origin) for the cover.
function recompStd() {
  const A = process.env.APPDATA || '', L = process.env.LOCALAPPDATA || '';
  if (process.platform === 'linux') return [...xdgDirs().map(d => path.join(d, 'com.recomplauncher.app')), path.join(A, 'com.recomplauncher.app'), path.join(L, 'com.recomplauncher.app')].filter(Boolean);
  return [path.join(A, 'com.recomplauncher.app'), path.join(L, 'com.recomplauncher.app')].filter(Boolean);
}
const isRecomp = d => { const j = readJson(path.join(d, 'library.json')); return !!(j && typeof j === 'object' && j.installed && typeof j.installed === 'object'); };
function recompRoots(chosen) { const r = []; if (chosen) { r.push(chosen); r.push(path.join(chosen, 'data')); r.push(path.dirname(chosen)); } for (const d of recompStd()) r.push(d); return [...new Set(r.map(p => path.resolve(p)))].filter(isRecomp); }
// Settings → Find RecompLauncher: the same search as Quiver's (a portable/external copy), recognised by a
// library.json with an installed map in a recomp-named folder (or beside a recomp-named program)
function recompFind(opts) {
  return findLauncher((d, files) => {
    if (!/recomp/i.test(path.basename(d)) && !files.some(f => /recomp.*(\.exe)?$/i.test(f))) return '';
    for (const r of [d, path.join(d, 'data')]) if (isRecomp(r)) return path.join(r, 'library.json');
    return '';
  }, opts);
}
function recompCatalog(root) {
  const c = readJson(path.join(root, 'cache', 'pc-catalog.json')) || readJson(path.join(root, 'pc-catalog.json')) || {};
  const apps = new Map(), titles = new Map();
  for (const a of (Array.isArray(c.apps) ? c.apps : []).slice(0, 20000)) if (a && a.id) apps.set(String(a.id), a);
  for (const t of (Array.isArray(c.titles) ? c.titles : []).slice(0, 20000)) if (t && t.id) titles.set(String(t.id), t);
  return { apps, titles };
}
function recompGames(chosen) {
  const out = [], seen = new Set();
  for (const root of recompRoots(chosen)) {
    const lib = readJson(path.join(root, 'library.json')) || {}, cat = recompCatalog(root);
    for (const [id, i] of Object.entries(lib.installed || {}).slice(0, 2000)) {
      if (!i || typeof i !== 'object') continue;
      const dir = typeof i.path === 'string' ? i.path : '';
      let exe = typeof i.exe === 'string' && i.exe ? (path.isAbsolute(i.exe) ? i.exe : path.join(dir, i.exe)) : '';
      if ((!exe || !isFile(exe)) && dir && isDir(dir)) exe = mainExe(dir) || '';
      if (!exe || !isProgram(exe) || !isFile(exe)) continue; // listed but its program isn't there: not downloaded (or moved)
      const a = cat.apps.get(String(id)) || {}, t = a.title ? cat.titles.get(String(a.title)) : null;
      const title = cleanPortTitle(i.name || a.name || id);
      const artTitle = String(a.game || (t && t.name) || i.game || '').trim() || title;
      const gid = 'recomp-' + slug(id); if (seen.has(gid) || seen.has(exe.toLowerCase())) continue; seen.add(gid); seen.add(exe.toLowerCase());
      const cover = [a.cover, a.hero, a.icon].find(u => typeof u === 'string' && /^https:\/\//.test(u)) || '';
      out.push({ id: gid, source: 'recomp', key: String(id), title, exe, dir, icon: cover, coverUrl: cover, tags: Array.isArray(a.tags) ? a.tags.map(String).slice(0, 20) : [], artTitle, plat: platOf(a.origin), shelf: 'ports' });
    }
  }
  return out.sort((a, b) => a.title.localeCompare(b.title));
}

// ---------- games added by hand (cfg.pc.custom: [{ id, title, exe, args }]) ----------
// (Shelvish, issue 24) as many as Settings keeps (2,000; the shelf stopped at 500), and each program looked for with
// fs.promises (a thousand checks on a network drive that had dropped held the app up for 25 s)
const CUSTOM_MAX = 2000;
async function customGames(list) {
  const L = (Array.isArray(list) ? list : []).filter(c => c && (typeof c.exe === 'string' && c.exe || isShellApp(c.shellApp))).slice(0, CUSTOM_MAX * 2), ok = new Array(L.length).fill(false);
  const isFileA = f => fs.promises.stat(f).then(s => s.isFile(), () => false);
  for (let i = 0; i < L.length; i += 32) await Promise.all(L.slice(i, i + 32).map(async (c, k) => { ok[i + k] = typeof c.exe === 'string' && c.exe ? await isFileA(c.exe) : isShellApp(c.shellApp); }));
  return customFrom(L.filter((c, i) => ok[i]).slice(0, CUSTOM_MAX));
}
// (beta discussion 39) or a Microsoft Store app added by hand (shellApp: <package family>!<app id>, started as the Windows
// app it is, like the Xbox games)
function customFrom(list) {
  return list
    .map(c => { const app = !(typeof c.exe === 'string' && c.exe) && isShellApp(c.shellApp), exe = app ? '' : c.exe;
      return { id: 'custom-' + slug(c.id || c.title || path.basename(exe || c.shellApp)), source: 'custom', title: String(c.title || path.basename(exe, '.exe') || 'Game').trim().slice(0, 120), exe, ...(app ? { shellApp: c.shellApp } : {}), args: typeof c.args === 'string' ? c.args.slice(0, 1000) : '', ...(ON_SHELF.has(c.shelf) ? { shelf: c.shelf } : {}) }; }); // (beta.10: shelf 'pc' = shown on the PC shelf instead of Custom; supalii: or a console's)
}
// a title from a program's name: "SoH-Ship-of-Harkinian.exe" → "SoH Ship of Harkinian"
const titleFromExe = exe => path.basename(String(exe || ''), path.extname(String(exe || ''))).replace(/[_\-.]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Game';

// ---------- the last lists, for starting a game by id ----------
let last = new Map();
function remember(games) { last = new Map(games.map(g => [g.id, g])); }
const byId = id => last.get(String(id || ''));
const all = () => [...last.values()]; // (beta.9: the batch cover finder)

// ---------- covers: a title → its Steam app, once ----------
// data\pc-steam.json: { "<lower title>": { id: 1234 | 0, at } }; a miss is tried again after a week
let map = null;
const mapFile = () => path.join(dataDir, 'pc-steam.json');
function steamIdOf(title) { if (!map) map = readJson(mapFile()) || {}; const e = map[String(title || '').toLowerCase()]; return e && e.id ? e.id : null; }
const norm = s => String(s || '').toLowerCase().replace(/[™®©]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
function getJson(url, ms = 12000) {
  return new Promise(res => {
    const rq = https.get(url, { headers: { 'User-Agent': 'Shelvish' }, timeout: ms }, r => { if (r.statusCode !== 200) { r.resume(); return res({ err: 'HTTP ' + r.statusCode }); } let b = ''; r.setEncoding('utf8'); r.on('data', c => { b += c; if (b.length > 2e6) rq.destroy(); }); r.on('end', () => { try { res({ data: JSON.parse(b) }); } catch { res({ err: 'bad reply' }); } }); });
    rq.on('timeout', () => rq.destroy(new Error('timeout'))); rq.on('error', e => res({ err: e.message }));
  });
}
// asks the store for the titles not matched yet (at most 40 a run, a pause between); returns how many were matched
async function matchSteam(titles) {
  if (!map) map = readJson(mapFile()) || {};
  const WEEK = 7 * 864e5; let n = 0, asked = 0;
  for (const t of [...new Set(titles.filter(Boolean))]) {
    const k = String(t).toLowerCase(), e = map[k]; if (e && (e.id || Date.now() - e.at < WEEK)) continue;
    if (++asked > 40) break;
    const r = await getJson('https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(t) + '&l=english&cc=US');
    if (r.err) { log('PC art: Steam search', r.err); break; } // offline or rate-limited: try again next time
    const items = r.data && Array.isArray(r.data.items) ? r.data.items : [], want = norm(t);
    const hit = items.find(x => norm(x.name) === want) || items.find(x => norm(x.name).startsWith(want + ' ') || want.startsWith(norm(x.name) + ' '));
    map[k] = { id: hit ? +hit.id : 0, at: Date.now() }; if (hit) n++;
    await new Promise(r => setTimeout(r, 400));
  }
  if (asked) { try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(mapFile() + '.tmp', JSON.stringify(map)); fs.renameSync(mapFile() + '.tmp', mapFile()); } catch {} }
  return n;
}

// (beta.9) the cover picker, without any key: Steam games with this name, for their official covers. exact: only the very
// same name, the game's own title ("Quarantine" never offers "Quarantine Zone: The Last Check"); otherwise (a name typed in
// Search by name) Steam's first few answers. Never a soundtrack, artbook, demo, pack or DLC. [{ id, name }] (at most 3); []
// offline. Answers kept for 10 minutes.
const searchMemo = new Map(), NOT_GAME = /\b(soundtrack|ost|artbook|art book|demo|dlc|season pass|expansion pass|wallpapers?|supporter pack|bundle)\b/i; // (not "pack" alone: The Jackbox Party Pack is a game)
async function steamSearch(term, exact) {
  const t = String(term || '').replace(/\s+/g, ' ').trim().slice(0, 120); if (!t) return [];
  const k = t.toLowerCase(), m = searchMemo.get(k);
  let items = m && Date.now() - m.at < 600000 ? m.items : null;
  if (!items) {
    const r = await getJson('https://store.steampowered.com/api/storesearch/?term=' + encodeURIComponent(t) + '&l=english&cc=US', 8000);
    if (r.err) { log('PC cover: Steam search', r.err); return []; }
    items = (r.data && Array.isArray(r.data.items) ? r.data.items : []).filter(x => x && /^\d{1,10}$/.test(String(x.id)) && x.name && x.type !== 'sub' && !NOT_GAME.test(x.name)).map(x => ({ id: String(x.id), name: String(x.name).slice(0, 120) }));
    searchMemo.set(k, { at: Date.now(), items }); while (searchMemo.size > 200) searchMemo.delete(searchMemo.keys().next().value);
  }
  if (!exact) return items.slice(0, 3);
  const want = norm(t); return items.filter(x => norm(x.name) === want).slice(0, 3);
}

module.exports = { init, _cleanPortTitle: cleanPortTitle, epicGames, quiverGames, quiverFind, quiverRoots, recompGames, recompFind, recompRoots, customGames, titleFromExe, mainExe, remember, byId, all, steamIdOf, matchSteam, steamSearch, EPIC_DIR,
  storeGames, storeApps, isShellApp, gogGames, ubisoftGames, eaGames, xboxGames, hoyoGames, hoyoFromTree, HOYO, parseReg, xboxRoots, eaFromDirs, xboxScan, publisherId, _xboxIo: xboxIo, _xboxReset: () => { xboxFam = null; } };
