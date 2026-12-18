/* DeckVault – images des cartes.
   Sources libres d'usage pour ce type d'appli : Scryfall (Magic), TCGdex (Pokémon),
   optcgapi.com + Limitless TCG (One Piece), Lorcast (Lorcana). Les autres jeux affichent une carte stylisée.
   Les images ne sont cherchées que pour les cartes affichées à l'écran, puis gardées en cache. */
{
const {esc, norm, GAMES} = App; const S = App.S; const LS = App.LS;
const CACHE_KEY = 'dv_img8'; const RETRY = 7 * 864e5;
let cache = LS.get(CACHE_KEY, {});
['dv_img2','dv_img3','dv_img4','dv_img5','dv_img6','dv_img7'].forEach(k => { try { localStorage.removeItem(k); } catch {} });
const saveCache = App.debounce(() => { try { LS.set(CACHE_KEY, cache); } catch { cache = {}; } }, 1500);
const key = (g, id) => g + ':' + id;
App.IMG_GAMES = ['magic', 'pokemon', 'onepiece', 'lorcana'];

/* file d'attente polie (une requête à la fois par source) */
const queues = {};
const enqueue = (src, fn, gap) => { const q = queues[src] = queues[src] || {p:Promise.resolve()}; const r = q.p.then(fn); q.p = r.catch(() => {}).then(() => new Promise(ok => setTimeout(ok, gap))); return r; };
const getJson = async url => { const r = await fetch(url); if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const vIndex = n => { const m = String(n).match(/\(V\.\s*(\d+)\)/); return m ? +m[1] : 1; };
const opCode = n => (String(n).match(/\(\s*([A-Z]{1,4}\d{0,3}-\d{2,4})\s*\)/) || [])[1];

/* rang d'une version parmi les cartes du même nom dans l'extension (du moins cher au plus cher).
   Les autres sources classent aussi leurs versions par prix : on associe les versions rang par rang. */
const rankOf = (g, c) => {
  const cat = S.cat[g]; const b = norm(App.baseName(c.n));
  const sib = (cat.expCards[c.e] || []).filter(x => norm(App.baseName(x.n)) === b);
  if (sib.length < 2) return {i:0, n:1};
  sib.sort((x, y) => (App.basePrice(g, x.id) ?? 0) - (App.basePrice(g, y.id) ?? 0) || x.id - y.id);
  return {i:sib.findIndex(x => x.id === c.id), n:sib.length};
};
const pickByRank = (list, rk, priceOf) => { // list = versions de l'autre source
  if (!list.length) return null;
  const s = list.slice().sort((a, b) => (priceOf(a) ?? 0) - (priceOf(b) ?? 0));
  const i = rk.n > 1 ? Math.round(rk.i * (s.length - 1) / (rk.n - 1)) : 0;
  return s[Math.max(0, Math.min(s.length - 1, i))];
};
const R = {
  magic: c => enqueue('scryfall', async () => {
    const d = await getJson('https://api.scryfall.com/cards/cardmarket/' + c.id);
    if (!d) return '';
    const iu = d.image_uris || (d.card_faces && d.card_faces[0] && d.card_faces[0].image_uris);
    return iu ? (iu.normal || iu.small || '') : '';
  }, 120),
  onepiece: async c => {
    // correspondance exacte construite chaque nuit depuis Limitless TCG (fiche Cardmarket -> impression)
    const pick = App.opPick(c.id);
    if (pick) return pickUrl(pick);
    const code = opCode(c.n); if (!code) return '';
    const om = await opMap();
    if (om && om.m && om.m[c.id]) return 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/' + om.m[c.id] + '_EN.webp';
    const ap = App.opApprox(c.id); if (ap) return 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/' + ap + '_EN.webp';
    return opGuess(c, code).then(u => u ? {u, tmp:1} : '');
  },
};
/* repli tant que la carte n'a pas encore été lue sur Limitless (devinée, revérifiée chaque jour) */
async function opGuess(c, code){
    const vs = await opCard(code);
    if (!vs || !vs.length) return '';
    // on ne garde que les impressions de la même extension que la fiche Cardmarket : sinon pas d'image plutôt qu'une mauvaise
    const exp = App.expName('onepiece', c.e); const ecode = (exp.match(/^([A-Z]{2,4}\d{1,3})\b/) || [])[1];
    const ne = norm(exp.replace(/^[A-Z0-9]+ · /, '')).replace(/[^a-z0-9 ]/g, '');
    const m = vs.filter(v => { const sid = norm(v.set_id || '').replace(/-(?=\d)/g, ''); const sn = norm(v.set_name || '').replace(/[^a-z0-9 ]/g, '');
      return (ecode && sid.split(/[^a-z0-9]+/).some(p => p === norm(ecode))) || (sn && ne && (ne.includes(sn) || sn.includes(ne))); });
    if (!m.length) return '';
    const rk = rankOf('onepiece', c);
    if (m.length === 1 && rk.i > 0) return ''; // version spéciale inconnue de la base : pas d'image plutôt qu'une fausse
    const p = pickByRank(m, rk, v => v.market_price);
    if (!p) return '';
    // images sans filigrane hébergées par Limitless TCG : <set>/<code>[_pN]_EN.webp
    const id = ((p.card_image_id || '').match(/^([A-Z]{1,4}\d{0,3}-\d{2,4}(?:_[pr]\d+)?)/) || [])[1] || code;
    return 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/' + code.split('-')[0] + '/' + id + '_EN.webp';
}
const R2 = {
  pokemon: async c => {
    const map = await pkMap();
    if (map && map[c.id]) return pkUrl(map[c.id]);
    if (map && !App.S.sub.pkFallback) return ''; // carte absente de TCGdex (souvent une édition asiatique)
    const setName = App.expName('pokemon', c.e).replace(/\s*\(.*\)$/, '').replace(/^[A-Z0-9]{2,6} · /, '');
    const set = await pkSet(setName);
    const base = norm(App.baseName(c.n));
    let list = set ? set[base] : null;
    if (!list) list = await pkByName(App.baseName(c.n));
    if (!list || !list.length) return '';
    const p = pickByRank(list, rankOf('pokemon', c), v => v.p);
    return p ? p.u : '';
  },
  lorcana: async c => {
    const nm = App.baseName(c.n); const [name, version] = nm.split(' - ');
    const res = await enqueue('lorcast', () => getJson('https://api.lorcast.com/v0/cards/search?q=' + encodeURIComponent('"' + name + '"')), 120);
    const cards = (res && res.results) || [];
    const setName = norm(App.expName('lorcana', c.e));
    let same = cards.filter(x => norm(x.name) === norm(name) && (!version || norm(x.version || '') === norm(version)));
    const inSet = same.filter(x => x.set && x.set.name && setName.includes(norm(x.set.name)));
    if (inSet.length) same = inSet;
    const pick = pickByRank(same, rankOf('lorcana', c), x => parseFloat(x.prices?.usd || x.prices?.usd_foil || 0));
    const iu = pick && pick.image_uris && (pick.image_uris.digital || pick.image_uris);
    return iu ? (iu.normal || iu.small || '') : '';
  },
};
Object.assign(R, R2);
let opMapP = null;
const opMap = () => S.cat.onepiece?.opi ? Promise.resolve(S.cat.onepiece.opi) : opMapP || (opMapP = fetch('data/op_img.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null));
/* One Piece : variantes PriceCharting (promos, coffrets… absents de Limitless) */
const PC_IMG = 'https://storage.googleapis.com/images.pricecharting.com/';
const PC_STD = /^(|alternate art|manga( art)?|parallel)$/i;
/* leaders Luffy « arc-en-ciel » (6 couleurs, sans numéro chez Cardmarket) : on ne propose que ceux-là */
const TCGP = n => 'O:https://tcgplayer-cdn.tcgplayer.com/product/' + n + '_in_1000x1000.jpg';
const RAINBOW = [['Sealed Battle 2023 Vol.1 – Leader Pack', 518691], ['Sealed Battle 2023 Vol.1 – Live Action', 518692], ['Sealed Battle 2024 Vol.2', 552137], ['4th Anniversary Leader Card', 712746]]
  .map(([label, n]) => ({label, set:'One Piece Promo', h:TCGP(n), jp:false}));
const RB_FIX = {746238:0, 746239:1, 780210:2, 923977:3}; // reconnus d'après leur date d'arrivée sur Cardmarket
const isRainbow = c => !!c && !opCode(c.n) && /^Monkey\.D\.Luffy\b/.test(c.n) && /^promos$/i.test(App.expName('onepiece', c.e));
App.opVariants = id => { const c = App.card('onepiece', id); if (isRainbow(c)) return RAINBOW.slice(); const code = c && (opCode(c.n) || '#' + c.n.replace(/\s*\(V\.\s*\d+\)/, '').trim().toLowerCase()); const o = S.cat.onepiece?.opi;
  return code && o && o.pc && o.pc[code] ? o.pc[code].filter(v => /^One Piece/i.test(v[1] || '')).map(([label, set, h]) => ({label, set, h, jp:/japanese|chinese/i.test(set)})) : []; };
/* choix de l'image PriceCharting d'une fiche sans image exacte (avec cache) */
let pkCache = new Map(), pkFor = null, pkUser = null;
/* choix d'image partagés entre amis : le choix le plus récent parmi les versions officielles s'applique pour tout le monde
   (les photos personnelles restent propres à chacun) */
let shared = null, sharedP = null;
const isPhoto = v => v && (Array.isArray(v) ? String(v[1]).startsWith('D:') : String(v).startsWith('data:'));
App.loadSharedPicks = () => sharedP || (sharedP = (async () => { if (!S.me || !App.Store?.list) return;
  try { const ps = await App.Store.list('u'); const best = {};
    for (const p of ps) { const ip = p.imgPick || {}, it = p.imgPickT || {};
      for (const k of new Set([...Object.keys(ip), ...Object.keys(it)])) { const v = ip[k] ?? ''; if (isPhoto(v)) continue; const t = it[k] || 0;
        if (!best[k] || t > best[k].t) best[k] = {v, t}; } }
    shared = best; Object.keys(best).forEach(k => k.startsWith('pk') ? App.forgetImg('pokemon', k.slice(2)) : App.forgetImg('onepiece', k)); pkCache = new Map(); App.rerender?.();
  } catch {} })());
setTimeout(() => App.loadSharedPicks(), 4000);
/* image choisie pour une fiche : ma photo d'abord, sinon le choix le plus récent (le mien ou celui d'un ami) */
App.pickOf = k => { const mine = S.prof?.imgPick?.[k]; if (isPhoto(mine)) return mine;
  const mt = S.prof?.imgPickT?.[k] || 0; const sh = shared?.[k];
  if (sh && sh.t > mt) return sh.v || null; return mine || null; };
App.savePick = async (k, v) => { const ip = {...(S.prof?.imgPick || {})}, it = {...(S.prof?.imgPickT || {})};
  if (v) ip[k] = v; else delete ip[k]; it[k] = Date.now();
  if (shared && !isPhoto(v)) shared[k] = {v:v || '', t:it[k]};
  await App.saveProf({imgPick:ip, imgPickT:it}); };
App.opPick = id => {
  const u = App.pickOf(id); if (u) return {label:u[0], h:u[1], set:u[2] || '', jp:/japanese|chinese/i.test(u[2] || ''), user:1};
  if (RB_FIX[id] != null) return RAINBOW[RB_FIX[id]];
  if (isRainbow(App.card('onepiece', id))) return {...RAINBOW[0], apx:1}; // version inconnue : image approchée, à choisir
  const o = S.cat.onepiece?.opi; if (!o || o.m?.[id]) return null;
  const of = o.off?.[id]; if (of) return {label:of.l, h:'O:' + of.p, set:'Liste officielle Bandai', jp:/japonaise/.test(of.l)}; // réimpressions trouvées sur les sites officiels
  if (pkFor !== o || pkUser !== S.prof?.imgPick) { pkCache = new Map(); pkFor = o; pkUser = S.prof?.imgPick; }
  if (pkCache.has(+id)) return pkCache.get(+id);
  // les fiches ajoutées en même temps dans une même extension « fourre-tout » viennent du même coffret :
  // si une voisine est identifiée (ex. « Base Shop »), on prend la variante du même nom
  let r = null; const c = App.card('onepiece', id);
  if (c) { const vs = App.opVariants(id); const nb = (S.cat.onepiece.expCards[c.e] || []).filter(x => x.id !== c.id && Math.abs(x.id - c.id) <= 12);
    const labs = {}; nb.forEach(x => { const l = S.cat.onepiece.src?.[x.id] || basePick(x.id)?.label; if (l) labs[norm(l)] = (labs[norm(l)] || 0) + 1; });
    const hit = vs.filter(v => v.label && labs[norm(v.label)]).sort((a, b) => labs[norm(b.label)] - labs[norm(a.label)] || a.jp - b.jp)[0];
    if (hit) r = {...hit, batch:1}; }
  if (!r) r = basePick(id);
  pkCache.set(+id, r); return r;
};
function basePick(id){
  const o = S.cat.onepiece?.opi; if (!o || o.m?.[id]) return null;
  const all = App.opVariants(id).filter(v => !PC_STD.test(v.label)); if (!all.length) return null;
  const c = App.card('onepiece', id); if (!c) return null;
  // d'abord la variante dont le nom correspond au coffret / à l'extension de la fiche (« Base Shop », « 2nd Anniversary »…)
  const STOP = new Set(['one', 'piece', 'card', 'cards', 'game', 'set', 'the', 'of', 'japanese', 'english', 'promo', 'promos', 'collection', 'version', 'non', 'coffrets', 'et', 'produits', 'speciaux', 'edition', 'vol', 'art', 'limited']);
  const toks = t => new Set(norm(t).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 1 && !STOP.has(w)));
  const mine = toks(App.expName('onepiece', c.e) + ' ' + (S.cat.onepiece?.src?.[id] || '') + (opCode(c.n) ? '' : ' ' + c.n.replace(/^don!!/i, '').replace(/\(V\.\d+\)/, '')));
  const jpWanted = /non-english|japanese/i.test(App.expName('onepiece', c.e) + ' ' + (S.cat.onepiece?.src?.[id] || ''));
  // « The Best » = Premium Booster PRB-01, « The Best Vol2 » = PRB-02 : PriceCharting les nomme ainsi
  const en = App.expName('onepiece', c.e);
  if (/the best/i.test(en)) { const vol = /vol\.?\s*2/i.test(en) ? 2 : 1;
    const re = vol === 2 ? /PRB-?0?2\b|Premium Booster 2\b/i : /PRB-?0?1\b|Premium Booster(?! ?2)/i;
    const hit = all.filter(v => re.test(v.label + ' ' + v.set)); const pref = hit.filter(v => v.jp === jpWanted);
    if (pref.length === 1) return {...pref[0], guess:1}; if (hit.length === 1) return {...hit[0], guess:1}; }
  const sc = all.map(v => { const t = toks(v.label + ' ' + v.set.replace(/^One Piece( Japanese)?/i, '')); let n = 0; t.forEach(w => { if (mine.has(w)) n++; }); return {v, n, k:n + (v.jp === jpWanted ? .5 : 0)}; }).sort((a, b) => b.k - a.k);
  if (sc[0].n >= 1 && (sc.length < 2 || sc[0].k > sc[1].k)) return {...sc[0].v, guess:1};
  const vs = all.filter(v => !v.jp); if (vs.length === 1) return vs[0]; // une seule variante spéciale possible
  const vj = all.filter(v => v.jp); if (!vs.length && vj.length === 1) return vj[0]; // exclusivité japonaise
  return null;
}
/* dernier recours : l'illustration de base de la carte (même numéro), marquée « image approchée » */
let apxFor = null, apxMap = null;
App.opApprox = id => { const c = App.card('onepiece', id); const code = c && opCode(c.n); const o = S.cat.onepiece?.opi; if (!code || !o?.m) return null;
  if (apxFor !== o) { apxFor = o; apxMap = {}; for (const [pid, p] of Object.entries(o.m)) { if (!p) continue; const k = (p.split('/')[1] || '').replace(/_p\d+$/, ''); if (!apxMap[k] || !/_p\d+$/.test(p)) apxMap[k] = p.replace(/_p\d+$/, ''); } }
  return apxMap[code] || (/^(OP|ST|EB|PRB)\d+$/.test(code.split('-')[0]) ? code.split('-')[0] + '/' + code : null); };
App.opIsApprox = id => { const o = S.cat.onepiece?.opi; if (!o || o.m?.[id]) return false; const p = App.opPick(id); return !!(p ? p.apx : App.opApprox(id)); };
/* nouvelle correspondance publiée cette nuit : on oublie les images One Piece mémorisées */
App.opStamp = o => { const t = o?.st?.t; if (!t || LS.get('dv_opt', 0) === t) return; Object.keys(cache).forEach(k => { if (k.startsWith('onepiece:')) delete cache[k]; }); saveCache(); LS.set('dv_opt', t); };
App.forgetImg = (g, id) => { delete cache[key(g, id)]; saveCache(); };
/* choix manuel de l'image parmi les variantes PriceCharting */
const LIM = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/';
const pickUrl = p => String(p.h).startsWith('D:') ? p.h.slice(2) : String(p.h).startsWith('O:') ? p.h.slice(2) : String(p.h).startsWith('L:') ? LIM + p.h.slice(2) + '_EN.webp' : PC_IMG + p.h + '/240.jpg';
/* choix manuel de l'image : variantes connues de la carte + recherche libre (nom, coffret ou numéro, ex. ST01-001) */
App.pickImg = (id, q='') => {
  const o = S.cat.onepiece?.opi || {}; const cur = App.pickOf(id); const c = App.card('onepiece', id);
  let vs = App.opVariants(id).map(v => ({...v, k:v.h}));
  const nq = norm(q).trim();
  if (nq) { const words = nq.split(/\s+/); const seen = new Set(); vs = [];
    const code = (q.toUpperCase().match(/[A-Z]{1,4}\d{0,3}-\d{2,4}/) || [])[0];
    if (code) { // toutes les impressions Limitless connues de ce numéro
      const paths = new Set(Object.values(o.m || {}).filter(p => p && p.split('/')[1]?.replace(/_p\d+$/, '') === code)); if (!paths.size && /^(OP|ST|EB|PRB|P)\d*$/.test(code.split('-')[0])) paths.add(code.split('-')[0] + '/' + code);
      const fo = (code.match(/^[A-Z]+\d*/) || [''])[0]; for (let i = 1; i <= 12; i++) paths.add(fo + '/' + code + '_p' + i); // impressions pas encore reliées (les images introuvables disparaissent)
      [...paths].sort().forEach(p => { vs.push({label:(p.match(/_p(\d+)$/) ? 'Impression ' + p.match(/_p(\d+)$/)[1] : 'Impression de base') + ' · ' + code, set:'Limitless TCG', h:'L:' + p, k:'L:' + p, jp:false}); }); }
    for (const [key, list] of Object.entries(o.pc || {})) for (const [label, set, h] of list) {
      if (seen.has(h)) continue; const t = norm(key + ' ' + label + ' ' + set); if (!words.every(w => t.includes(w))) continue;
      seen.add(h); vs.push({label:(label || 'Version normale') + (key.startsWith('#') ? '' : ' · ' + key), set, h, k:h, jp:/japanese|chinese/i.test(set)}); if (vs.length > 150) break; } }
  vs.sort((a, b) => a.jp - b.jp || PC_STD.test(a.label) - PC_STD.test(b.label));
  App.modal(`<h2>Choisir l'image</h2><p class="mute">${esc(c?.n || '')} : touche la version que tu possèdes. Si elle n'est pas là, cherche-la par nom, coffret ou numéro de carte (ex. « rainbow », « flagship », « ST01-001 »).</p>
  <input id="piQ" placeholder="Chercher une autre version…" value="${esc(q)}" style="width:100%;margin:6px 0 10px">
  <div class="cgrid">${vs.map((v, i) => `<button class="ccard${cur && cur[1] === v.h ? ' on' : ''}" data-i="${i}"><img class="cimg" src="${esc(pickUrl(v))}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="if(!this.dataset.fb&&this.src.includes('_EN.webp')){this.dataset.fb=1;this.src=this.src.replace('_EN.webp','_JP.webp')}else if(this.dataset.fb||this.src.includes('limitless'))this.closest('button').remove()"><b>${esc(v.label || 'Version normale')}</b><small class="mute">${esc(v.set)}</small></button>`).join('') || '<div class="empty">Aucune version trouvée. Essaie un autre mot ou le numéro de la carte.</div>'}</div>
  <div class="row" style="margin-top:12px"><button class="b" id="piPh">📷 Utiliser ma propre photo</button>${cur ? '<button class="b" id="piClr">Retirer mon choix</button>' : ''}<button class="b" id="piX">Annuler</button></div>`);
  const save = async val => { await App.savePick(String(id), val); pkCache = new Map(); App.forgetImg('onepiece', id); App.close(); App.render(); if (val && !String(val[1]).startsWith('D:')) App.toast('Image changée pour toi et tes amis'); };
  document.querySelectorAll('#mbody .ccard[data-i]').forEach(b => b.onclick = () => { const v = vs[+b.dataset.i]; save([v.label || 'Version normale', v.h, v.set || '']); });
  const clr = document.getElementById('piClr'); if (clr) clr.onclick = () => save(null);
  document.getElementById('piPh').onclick = async () => { const d = await App.photoPick(); if (d) { await save(['Ma photo', 'D:' + d, '']); App.toast('Photo enregistrée'); } };
  document.getElementById('piX').onclick = () => App.close();
  let tm; const qi = document.getElementById('piQ'); qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { App.pickImg(id, qi.value); const n = document.getElementById('piQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 300); };
};
/* photo personnelle d'une carte : réduite (≈ 30 Ko) et gardée dans le profil */
App.photoPick = () => new Promise(ok => { const inp = Object.assign(document.createElement('input'), {type:'file', accept:'image/*'});
  inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return ok(null); const img = new Image(); const u = URL.createObjectURL(f);
    img.onload = () => { const W = 320, H = Math.round(W * img.naturalHeight / img.naturalWidth); const cv = Object.assign(document.createElement('canvas'), {width:W, height:H});
      cv.getContext('2d').drawImage(img, 0, 0, W, H); URL.revokeObjectURL(u); ok(cv.toDataURL('image/jpeg', 0.8)); };
    img.onerror = () => { URL.revokeObjectURL(u); App.toast('Image illisible'); ok(null); }; img.src = u; };
  inp.click(); });
/* adresse d'image TCGdex : « serie/set/num » (anglais) ou « @ja/serie/set/num » (éditions asiatiques) */
const pkUrl = v => v.startsWith('U:') ? v.slice(2) : v.startsWith('P:') ? 'https://images.pokemontcg.io/' + v.slice(2) + '.png' : v.startsWith('L:') ? 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/' + v.slice(2) : 'https://assets.tcgdex.net/' + (v[0] === '@' ? v.slice(1) : 'en/' + v) + '/low.webp';
/* Pokémon : choisir soi-même l'image dans TCGdex (recherche par nom) */
App.pickPk = async (id, q) => {
  const c = App.card('pokemon', id); if (!c) return;
  if (q == null) q = App.baseName(c.n).replace(/\s*\[.*$/, '').replace(/\bGold Star\b/i, 'Star').trim();
  const cur = App.pickOf('pk' + id);
  App.modal(`<h2>Changer l’image</h2><p class="mute" style="font-size:14px">${esc(c.n)} · ${esc(App.expName('pokemon', c.e))}</p>
    <div class="search"><input id="ppQ" value="${esc(q)}" placeholder="Nom de la carte (en anglais)"></div>
    <div id="ppR" class="cgrid" style="margin-top:12px"><div class="empty" style="grid-column:1/-1">Recherche…</div></div>
    <div class="row" style="margin-top:12px"><button class="b" id="ppPh">📷 Utiliser ma propre photo</button>${cur ? '<button class="b" id="ppClr">Revenir à l’image automatique</button>' : ''}<button class="b" id="ppX">Fermer</button></div>`);
  const save = async u => { await App.savePick('pk' + id, u); App.forgetImg('pokemon', id); App.close(); App.render(); App.toast(u && !u.startsWith('data:') ? 'Image changée pour toi et tes amis' : 'Image enregistrée'); };
  document.getElementById('ppX').onclick = () => App.close();
  const clr = document.getElementById('ppClr'); if (clr) clr.onclick = () => save(null);
  document.getElementById('ppPh').onclick = async () => { const d = await App.photoPick(); if (d) await save(d); };
  const run = async qq => { const box = document.getElementById('ppR'); if (!box) return;
    let list = [];
    try { list = await fetch('https://api.tcgdex.net/v2/en/cards?name=' + encodeURIComponent(qq)).then(r => r.ok ? r.json() : []); } catch {}
    list = (list || []).filter(x => x.image).slice(0, 120);
    const box2 = document.getElementById('ppR'); if (!box2) return;
    box2.innerHTML = list.length ? list.map((x, i) => `<button class="ccard" data-i="${i}"><img class="cimg" loading="lazy" referrerpolicy="no-referrer" src="${esc(x.image)}/low.webp" alt=""><b>${esc(x.name)}</b><small class="mute">${esc(x.id)}</small></button>`).join('') : '<div class="empty" style="grid-column:1/-1">Aucune carte trouvée. Essaie le nom anglais seul (ex. « Pikachu »).</div>';
    box2.querySelectorAll('.ccard').forEach(b => b.onclick = () => save(list[+b.dataset.i].image)); };
  let tm; const qi = document.getElementById('ppQ'); qi.oninput = () => { clearTimeout(tm); tm = setTimeout(() => run(qi.value.trim()), 350); };
  run(q);
};
let pkMapP = null, pkApxV = null;
App.pkPath = id => pkMapV?.[id] || '';
App.pkLoad = () => pkMap();
fetch('data/pk_apx.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : []).then(a => { pkApxV = new Set(a.map(String)); }).catch(() => {});
let pkMapV = null;
const pkMap = () => pkMapP || (pkMapP = fetch('data/pk_img.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null).then(m => { pkMapV = m; if (m) { const n = Object.keys(m).length; if (LS.get('dv_pkn', 0) !== n) { for (const k in cache) if (k.startsWith('pokemon') && !cache[k].u) delete cache[k]; saveCache(); LS.set('dv_pkn', n); } } if (m && document.querySelector('span.cimg[data-img^="pokemon:"]')) App.rerender(); return m; }));
const opCards = {};
const opCard = code => opCards[code] || (opCards[code] = enqueue('optcg', () => getJson('https://optcgapi.com/api/sets/card/' + code + '/').catch(() => null), 150)
  .then(d => Array.isArray(d) ? d.filter(x => x.card_image) : null));
/* Pokémon : une requête par extension, mise en cache */
const pkSets = {}; const PK_KEY = 'dv_pkset2';
const pkStore = LS.get(PK_KEY, {});
function pkSet(name){
  if (!name) return Promise.resolve(null);
  if (pkStore[name] && Date.now() - pkStore[name].t < 30 * 864e5) return Promise.resolve(pkStore[name].m);
  if (pkSets[name]) return pkSets[name];
  pkSets[name] = enqueue('ptcg', async () => {
    const out = {}; let page = 1, total = 1;
    while ((page - 1) * 250 < total && page < 5) {
      const d = await getJson('https://api.pokemontcg.io/v2/cards?q=' + encodeURIComponent('set.name:"' + name + '"') + '&select=name,number,images,cardmarket&pageSize=250&page=' + page);
      if (!d || !d.data) break; total = d.totalCount || 0;
      d.data.forEach(x => { const k = norm(x.name); (out[k] = out[k] || []).push({u:x.images.large || x.images.small, p:x.cardmarket?.prices?.trendPrice ?? x.cardmarket?.prices?.averageSellPrice ?? null}); });
      page++;
    }
    const m = out;
    if (Object.keys(m).length) { pkStore[name] = {t:Date.now(), m}; try { LS.set(PK_KEY, pkStore); } catch {} }
    return Object.keys(m).length ? m : null;
  }, 400);
  return pkSets[name];
}
const pkNames = {};
function pkByName(name){
  if (pkNames[name]) return pkNames[name];
  return pkNames[name] = enqueue('ptcg', async () => {
    const d = await getJson('https://api.pokemontcg.io/v2/cards?q=' + encodeURIComponent('name:"' + name + '"') + '&select=name,images&orderBy=-set.releaseDate&pageSize=1');
    return d && d.data ? d.data.map(x => ({u:x.images.large || x.images.small, p:null})) : [];
  }, 400);
}

/* ---------- API pour l'interface ---------- */
const pending = {};
App.imgUrl = (g, id) => { const e = cache[key(g, id)]; return e && e.u ? e.u : null; };
App.resolveImg = (g, id) => {
  const k = key(g, id); const e = cache[k];
  if (e && ((e.u && !e.tmp) || Date.now() - e.t < RETRY)) return Promise.resolve(e.u || '');
  if (!R[g]) return Promise.resolve('');
  if (pending[k]) return pending[k];
  const c = App.card(g, id); if (!c) return Promise.resolve('');
  return pending[k] = R[g](c).catch(() => null).then(u => { delete pending[k];
    if (u === null) { cache[k] = {u:'', t:Date.now() - RETRY + 864e5}; saveCache(); return ''; } // erreur réseau : on réessaiera demain
    if (u && u.tmp) { cache[k] = {u:u.u, t:Date.now() - RETRY + 864e5, tmp:1}; saveCache(); return u.u; } // image devinée : revérifiée demain
    cache[k] = {u, t:Date.now()}; saveCache(); return u; });
};
/* vignette : <img> si connue, sinon carte stylisée remplacée dès que l'image est trouvée */
/* version japonaise de l'image One Piece pour les cartes en japonais (repli sur l'anglaise si absente) */
/* une impression peut n'exister qu'en japonais (ou qu'en anglais) chez Limitless : on essaie l'autre langue */
let pkAltV = null; fetch('data/pk_alt.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { pkAltV = j; }).catch(() => {});
const pkAlt = u => { const m = /^https:\/\/assets\.tcgdex\.net\/(?!en\/)(.+)\/low\.webp$/.exec(u); const a = m && pkAltV?.['@' + m[1]]; return a ? 'https://assets.tcgdex.net/en/' + a + '/low.webp' : ''; };
const altUrl = u => /\/tpci\/.*_R_FR_SM\.png$/.test(u) ? u.replace(/_R_FR_SM\.png$/, '_R_EN_SM.png') : pkAlt(u) || /\/one-piece\/.*_EN\.webp$/.test(u) ? u.replace(/_EN\.webp$/, '_JP.webp') : /\/one-piece\/.*_JP\.webp$/.test(u) ? u.replace(/_JP\.webp$/, '_EN.webp') : '';
const langUrl = (u, lang) => lang === 'FR' && /\/tpci\/.*_R_EN_SM\.png$/.test(u) ? u.replace(/_R_EN_SM\.png$/, '_R_FR_SM.png') : lang === 'JP' && /\/one-piece\/.*_EN\.webp$/.test(u) ? u.replace(/_EN\.webp$/, '_JP.webp') : u;
/* adresse connue tout de suite (sans attendre) : évite l'affichage provisoire */
const syncUrl = (g, id) => {
  if (g === 'onepiece') { const p = App.opPick?.(id); if (p) return pickUrl(p); const m = S.cat.onepiece?.opi?.m?.[id] || App.opApprox?.(id); return m ? 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/' + m + '_EN.webp' : null; }
  if (g === 'pokemon' && !pkMapP) pkMap();
  if (g === 'pokemon') { const pk = App.pickOf('pk' + id); if (pk) return pk.startsWith('data:') ? pk : pk + '/low.webp'; }
  if (g === 'pokemon' && pkMapV && pkMapV[id]) return pkUrl(pkMapV[id]);
  return null;
};
App.thumb = (g, id, name, cls='', lang='') => {
  if (S.prof?.noImg) return '';
  if (!lang && g === 'onepiece') { const c = App.card(g, id); if (c && /non-english|japanese/i.test(App.expName(g, c.e))) lang = 'JP'; } // fiche des éditions asiatiques
  const u0 = (((g === 'pokemon' && (App.pickOf('pk' + id) || pkMapV?.[id])) || (g === 'onepiece' && App.pickOf(String(id)))) && syncUrl(g, id)) || App.imgUrl(g, id) || syncUrl(g, id);
  if (u0) { const u = langUrl(u0, lang);
    const alt = altUrl(u); const fb = alt ? `if(!this.dataset.fb){this.dataset.fb=1;this.src='${esc(alt)}';return;}` : '';
    const apx = (g === 'onepiece' && App.opIsApprox(id)) || (g === 'pokemon' && pkApxV?.has(String(id)) && !App.pickOf('pk' + id)) ? `<i class="apx" title="Image approchée : cette version précise n’a pas d’image connue. Ouvre la carte puis « Changer l’image » pour choisir la bonne.">≈</i>` : '';
    return apx + `<img class="cimg ${cls}" src="${esc(u)}" alt="${esc(name || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="--gc:${GAMES[g]?.c || '#888'}" onerror="${fb}this.replaceWith(Object.assign(document.createElement('span'),{className:'cimg ph ${cls}',textContent:this.alt,style:this.getAttribute('style')}))">`; }
  return `<span class="cimg ph ${cls}" data-img="${esc(g)}:${esc(id)}"${lang ? ` data-lang="${esc(lang)}"` : ''} style="--gc:${GAMES[g]?.c || '#888'}">${esc(App.baseName(name || '').slice(0, 40))}</span>`;
};
/* observe les vignettes visibles et charge leur image */
const io = 'IntersectionObserver' in window ? new IntersectionObserver(ents => ents.forEach(en => { if (!en.isIntersecting) return; io.unobserve(en.target); load(en.target); }), {rootMargin:'300px'}) : null;
function load(el){
  const [g, id] = el.dataset.img.split(':'); if (!R[g]) return;
  App.resolveImg(g, id).then(u => { if (!u || !el.isConnected) return; const img = new Image(); img.className = el.className.replace(/\bph\b/, '').trim(); img.alt = el.textContent; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
    img.onload = () => { if (el.isConnected) el.replaceWith(img); };
    const lu = langUrl(u, el.dataset.lang); const alt = altUrl(lu); if (alt) img.onerror = () => { img.onerror = null; img.src = alt; };
    img.src = lu; });
}
App.scanImgs = root => { (root || document).querySelectorAll('span.cimg[data-img]:not([data-seen])').forEach(el => { el.dataset.seen = 1; if (!App.IMG_GAMES.includes(el.dataset.img.split(':')[0])) return; io ? io.observe(el) : load(el); }); };
let raf = 0; new MutationObserver(() => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; App.scanImgs(); }); }).observe(document.body, {childList:true, subtree:true});
/* image en grand */
const bigUrl = u => String(u || '').replace(/(images\.pricecharting\.com\/[^/]+\/)\d+\.jpg/, '$11600.jpg').replace(/\/low\.webp$/, '/high.webp').replace('/normal/', '/large/');
App.zoom = src => { if (!src) return; let z = document.getElementById('zoomV');
  if (!z) { z = document.createElement('div'); z.id = 'zoomV'; z.innerHTML = '<img alt=""><button class="ib" aria-label="Fermer">✕</button>'; document.body.appendChild(z); z.onclick = () => { z.hidden = true; }; }
  const im = z.querySelector('img'); im.src = src; const b = bigUrl(src); if (b !== src) { const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.onload = () => { if (im.src === src || im.src.endsWith(src)) im.src = b; }; pre.src = b; }
  im.referrerPolicy = 'no-referrer'; z.hidden = false; };
App.act.zoomCard = el => { const u = App.imgUrl(el.dataset.g, el.dataset.p) || syncUrl(el.dataset.g, el.dataset.p); if (u) App.zoom(u); else App.toast('Pas d’image pour cette carte'); };
document.addEventListener('click', e => { const im = e.target.closest && e.target.closest('#mbody img.cimg'); if (im) { e.preventDefault(); e.stopPropagation(); App.zoom(im.currentSrc || im.src); } }, true);
document.addEventListener('keydown', e => { const z = document.getElementById('zoomV'); if (e.key === 'Escape' && z && !z.hidden) { z.hidden = true; e.stopPropagation(); } }, true);
App.clearImgCache = () => { cache = {}; LS.set(CACHE_KEY, {}); LS.set(PK_KEY, {}); ['dv_img2','dv_img3','dv_img4','dv_img5','dv_img6','dv_img7'].forEach(k => localStorage.removeItem(k)); };
}
