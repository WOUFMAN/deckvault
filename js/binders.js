/* DeckVault – classeurs et assistant de rangement */
{
const {$, $$, esc, t, money, GAMES, sum, today, norm} = App; const S = App.S;
const FMTS = {4:[2, 2], 9:[3, 3], 12:[4, 3], 16:[4, 4], 18:[3, 3]}; // 18 = 9 cases recto + 9 verso (pages « side-loading » comptées par face)
const SORTS_G = {onepiece:{leader:'Par leader (chaque leader suivi des cartes de ses couleurs)', ocolor:'Par couleur One Piece (rouge, vert, bleu…)', otype:'Par type (leaders, personnages, événements, lieux)', crew:'Par équipage (affinités entre personnages)', artist:'Par illustrateur'}, pokemon:{dex:'Par numéro de Pokédex', ptype:'Par type de Pokémon', artist:'Par illustrateur'}};
const SORTS = {set:'Par extension et numéro', master:'Master set (cases vides pour les manquantes)', value:'Par valeur', name:'Par nom / personnage', rarity:'Par rareté puis numéro', date:'Par date d’ajout', color:'Par couleur dominante (dégradé arc-en-ciel)'};
const SOURCES = {binder:'Les cartes déjà dans ce classeur', unsorted:'Mes cartes pas encore rangées', game:'Toute ma collection de ce jeu', set:'Une extension précise'};
const numKey = c => { const s = (c && (c.nr || (c.n.match(/\(([A-Z]{0,5}\d{0,3}[a-z]?-?\d+[a-z]?)\)/) || [])[1])) || ''; const m = s.match(/(\d+)\D*$/); return [s.replace(/\d+\D*$/, ''), m ? +m[1] : 1e6]; };
const cmpNum = (a, b) => { const x = numKey(a), y = numKey(b); return x[0].localeCompare(y[0]) || x[1] - y[1] || (a.id - b.id); };

/* ---------- liste des classeurs ---------- */
App.viewBinders = g => {
  if (S.sub.bid) return planner(g, S.sub.bid);
  const bs = (S.prof?.binders || []).filter(x => !x.g || x.g === g); const L = App.lines(g).filter(l => !l.s);
  const un = L.filter(l => !l.bd || !bs.some(b => b.id === l.bd));
  const row = (id, name, ls, extra='') => `<button class="li" data-act="bOpen" data-id="${esc(id)}"><span class="t"><b>${esc(name)}</b><small>${sum(ls.map(l => l.q || 0))} cartes${extra}</small></span><span class="v">${money(sum(ls.map(App.lineVal)))}</span></button>`;
  return `<div class="row" style="margin:6px 0 10px"><button class="b p" data-act="bNew">+ Nouveau classeur</button></div>
  <p class="mute" style="margin:0 0 10px">Valeur totale ${esc(GAMES[g].name)} : <b>${money(App.collValue(g))}</b>. Chaque classeur a son propre total ; ouvre-en un pour l’assistant de rangement.</p>
  <div class="list">${bs.map(b => { const ls = L.filter(l => l.bd === b.id); const cap = (b.fmt || 9) * (b.sheets || 20) * (b.ds === false ? 1 : 2); return row(b.id, b.name, ls, ` · ${b.fmt || 9} cases/page · ${b.sheets || 20} feuilles · ${App.pct(sum(ls.map(l => l.q || 0)), cap)} % rempli`); }).join('')}
  ${row('_none', 'Cartes pas encore rangées', un)}</div>`;
};
App.act.bOpen = el => { S.sub.bid = el.dataset.id; App.render(); };
App.act.bImg = () => { S.sub.bimg = S.sub.bimg === false; App.render(); };
App.act.bBack = () => { S.sub.bid = null; App.render(); };
App.act.bNew = () => {
  App.modal(`<h2>Nouveau classeur</h2><form id="bnF" class="form"><label class="full">Nom<input name="n" required maxlength="40" placeholder="ex. Classeur Luffy, Master set 151"></label>
  <label>Cases par page<select name="fmt">${[4, 9, 12, 16].map(x => `<option value="${x}" ${x === 9 ? 'selected' : ''}>${x} cases</option>`).join('')}</select></label>
  <label>Nombre de feuilles<input name="sheets" type="number" min="1" max="200" value="20"></label>
  <label class="row full" style="font-weight:600"><input type="checkbox" name="ds" checked style="width:22px;min-height:22px"> Recto-verso (une carte de chaque côté)</label>
  <button class="b p full">Créer</button></form>`);
  $('#bnF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const b = {id:App.rid(), g:S.sub.cg, name:String(f.get('n')).trim(), fmt:+f.get('fmt'), sheets:+f.get('sheets') || 20, ds:!!f.get('ds'), sort:'set', src:'unsorted', newPage:true};
    await App.saveProf({binders:[...(S.prof?.binders || []), b]}); App.close(); S.sub.bid = b.id; App.render(); };
};

/* ---------- calcul du plan ---------- */
/* ---------- rangement combiné : un critère principal (les groupes) puis d'autres pour l'ordre ---------- */
const GEN_ONLY = new Set(['leader', 'ocolor', 'otype']);
const OPC = ['Red', 'Green', 'Blue', 'Purple', 'Black', 'Yellow']; const OPC_FR = {Red:'Rouge', Green:'Vert', Blue:'Bleu', Purple:'Violet', Black:'Noir', Yellow:'Jaune'};
const opCols = c => { const s = S.cat.onepiece?.ocol?.[App.cardCode(c)] || S.cat.onepiece?.lcol?.[App.cardCode(c)] || ''; return OPC.filter(k => new RegExp(k, 'i').test(s)); };
const OTY = {L:[0, 'Leaders'], C:[1, 'Personnages'], E:[2, 'Événements'], S:[3, 'Lieux'], D:[4, 'DON!!']};
const cmpv = (a, b) => Array.isArray(a) ? a.reduce((r, x, i) => r || cmpv(x, b[i]), 0) : typeof a === 'number' && typeof b === 'number' ? a - b : String(a ?? '').localeCompare(String(b ?? ''));
const HUEG = h => { if (!h) return [99, 'Couleur pas encore analysée']; if (h[0] < 0) return h[2] < 30 ? [10, 'Noir'] : h[2] > 72 ? [12, 'Blanc'] : [11, 'Gris'];
  const T = [[15, 0, 'Rouge'], [45, 1, 'Orange'], [70, 2, 'Jaune'], [165, 3, 'Vert'], [200, 4, 'Cyan'], [255, 5, 'Bleu'], [290, 6, 'Violet'], [345, 7, 'Rose'], [361, 0, 'Rouge']]; const t = T.find(r => h[0] < r[0]); return [t[1], t[2]]; };
function keyFns(g, units){
  const nk = a => norm(a).replace(/[^a-z0-9]/g, ''); const H = S.hue?.[g] || {};
  // leaders de la collection, triés par couleur : chaque carte va au premier leader qui partage une de ses couleurs
  let leaders = [];
  if (g === 'onepiece') { const seen = new Set(); leaders = units.filter(x => (S.cat.onepiece?.otype?.[App.cardCode(x.c)] || App.opKind(x.c)) === 'L').filter(x => { const k = App.cardCode(x.c); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => cmpv(opCols(a.c).map(k => OPC.indexOf(k)), opCols(b.c).map(k => OPC.indexOf(k))) || App.baseName(a.c.n).localeCompare(App.baseName(b.c.n))); }
  const leadOf = x => { const k = App.cardCode(x.c); const li = leaders.findIndex(y => App.cardCode(y.c) === k); if (li >= 0) return [li, 0];
    const cs = opCols(x.c); const j = leaders.findIndex(y => opCols(y.c).some(c => cs.includes(c))); return j >= 0 ? [j, 1] : [999, 1]; };
  return {
    set:x => ({g:+x.c.e || 0, label:App.expName(g, x.c.e), o:numKey(x.c)}),
    master:x => ({g:+x.c.e || 0, label:App.expName(g, x.c.e), o:numKey(x.c)}),
    name:x => ({g:0, o:App.baseName(x.c.n)}),
    value:x => ({g:0, o:-x.u}),
    rarity:x => { const r = App.rarOf(g, x.c.id); return {g:-App.rarRank(r), label:r || 'Rareté inconnue', o:numKey(x.c)}; },
    date:x => ({g:0, o:x.l?.ts || x.l?.d || ''}),
    color:x => { const h = H[x.c.id]; const [i, lab] = HUEG(h); return {g:i, label:lab, o:h ? [((h[0] + 345) % 360), 100 - h[2]] : [999, 0]}; },
    artist:x => { const a = App.artistOf(g, x.c.id) || ''; return {g:a ? nk(a) : '~', label:a || 'Illustrateur inconnu', o:numKey(x.c)}; },
    crew:x => { const k = App.opCrew(x.c); return {g:k.i, label:k.label, o:App.opChar(x.c)}; },
    dex:x => { const i = App.dex(x.c) || {dex:99999}; return {g:i.dex < 99999 ? 0 : 1, label:i.dex < 99999 ? 'Pokémon (ordre du Pokédex)' : (i.label || 'Autres'), o:i.dex}; },
    ptype:x => { const i = App.dex(x.c) || {type:99}; return {g:i.type, label:i.typeName || i.label || 'Autre', o:i.dex || 99999}; },
    ocolor:x => { const cs = opCols(x.c); return {g:cs.length ? cs.map(k => OPC.indexOf(k)).join('.') : '9', label:cs.length ? cs.map(k => OPC_FR[k]).join(' / ') : 'Couleur inconnue', o:numKey(x.c)}; },
    otype:x => { const t = S.cat.onepiece?.otype?.[App.cardCode(x.c)] || App.opKind(x.c) || ''; const v = OTY[t] || [9, 'Autres']; return {g:v[0], label:v[1], o:numKey(x.c)}; },
    leader:x => { const [li, r] = leadOf(x); return {g:li, label:li < 999 ? 'Leader ' + App.baseName(leaders[li].c.n) : 'Cartes sans leader de leur couleur', o:[r, numKey(x.c)]}; },
  };
}
function genericSeq(g, b, units){
  if (['color'].some(k => [b.sort, b.sort2, b.sort3, b.sort4].includes(k))) App.loadHue();
  if ([b.sort, b.sort2, b.sort3, b.sort4].includes('artist')) App.loadArt(g);
  if ([b.sort, b.sort2, b.sort3, b.sort4].some(k => k === 'dex' || k === 'ptype')) App.loadDex();
  const F = keyFns(g, units); const k1 = F[b.sort] || F.set; const ks = [b.sort2, b.sort3, b.sort4].filter(k => k && F[k] && k !== b.sort).map(k => F[k]);
  const m = new Map(); units.forEach(x => { const a = k1(x); const id = JSON.stringify(a.g); if (!m.has(id)) m.set(id, {gk:a.g, label:a.label, xs:[]}); x._k = [...ks.map(f => { const r = f(x); return [r.g, r.o]; }), a.o]; m.get(id).xs.push(x); });
  return [...m.values()].sort((a, c) => cmpv(a.gk, c.gk)).map(gr => ({label:gr.label, xs:gr.xs.sort((x, y) => cmpv(x._k, y._k) || cmpNum(x.c, y.c))}));
}
/* « à côté du classeur » : cartes qui ne rentrent pas dans une case */
const rarOut = (g, b, id) => !!(b.rarEx || []).length && b.rarEx.includes(App.rarOf(g, id) || '?');
const isSide = (b, l) => (b.side || []).includes(l.doc + '|' + l.lid) || (b.gradedSide && !!l.gr && !(b.unside || []).includes(l.doc + '|' + l.lid));
const sideLines = (g, b, set) => { const bs = S.prof?.binders || []; let L = App.lines(g).filter(l => !l.s);
  if (b.src === 'binder' || b.sort === 'manual') L = L.filter(l => l.bd === b.id);
  else if (b.src === 'unsorted') L = L.filter(l => !l.bd || !bs.some(x => x.id === l.bd) || l.bd === b.id);
  else if (b.src === 'set') L = L.filter(l => String(l.e) === String(set));
  const ex = new Set(b.ex || []); return L.filter(l => !ex.has(l.doc + '|' + l.lid) && isSide(b, l)); };
const planItems = (g, b0, set) => {
  const b = {...b0}; if (!SORTS[b.sort] && !(SORTS_G[g] || {})[b.sort]) b.sort = 'set';
  const cat = S.cat[g]; const bs = S.prof?.binders || [];
  let L = App.lines(g).filter(l => !l.s);
  if (b.src === 'binder') L = L.filter(l => l.bd === b.id);
  else if (b.src === 'unsorted') L = L.filter(l => !l.bd || !bs.some(x => x.id === l.bd) || l.bd === b.id);
  else if (b.src === 'set') L = L.filter(l => String(l.e) === String(set));
  if (b.ex && b.ex.length) { const ex = new Set(b.ex); L = L.filter(l => !ex.has(l.doc + '|' + l.lid)); } // cartes retirées à la main
  L = L.filter(l => !isSide(b, l)); // cartes posées à côté du classeur (toploaders, gradées…)
  L = L.filter(l => !rarOut(g, b, l.p)); // raretés retirées du classeur (ex. C, UC)
  const units = []; const dups = [];
  const seenC = new Set(); // « doublons à la fin » : le premier exemplaire de chaque carte reste à sa place
  for (const l of L) { const c = App.card(g, l.p) || {id:l.p, n:l.n, e:l.e, nr:''}; const u = App.unit(g, l) || 0;
    for (let i = 0; i < (l.q || 0); i++) { const dup = b.dupApart && seenC.has(c.id); seenC.add(c.id); (dup ? dups : units).push({c, l, u}); } }
  let seq = [];
  const bySet = arr => { const m = {}; arr.forEach(x => (m[x.c.e] = m[x.c.e] || []).push(x)); return Object.keys(m).sort((a, b2) => a - b2).map(e => ({e, xs:m[e].sort((a, b2) => cmpNum(a.c, b2.c))})); };
  if ((b.sort2 || b.sort3 || b.sort4 || GEN_ONLY.has(b.sort)) && b.sort !== 'master') seq = genericSeq(g, b, units);
  else if (b.sort === 'master') {
    const exps = b.src === 'set' ? [String(set)] : [...new Set(units.map(x => String(x.c.e)))].sort((a, b2) => a - b2);
    for (const e of exps) { const own = {}; units.filter(x => String(x.c.e) === e).forEach(x => (own[x.c.id] = own[x.c.id] || []).push(x));
      const grp = []; (cat.expCards[e] || []).filter(c => !rarOut(g, b, c.id)).slice().sort(cmpNum).forEach(c => { const o = own[c.id]; if (o && o.length) { grp.push(o.shift()); } else grp.push({c, miss:true, u:App.basePrice(g, c.id) || 0}); });
      Object.values(own).forEach(rest => rest.forEach(x => dups.push(x)));
      seq.push({label:App.expName(g, e), xs:grp}); }
  } else if (b.sort === 'set') seq = bySet(units).map(s => ({label:App.expName(g, s.e), xs:s.xs}));
  else if (b.sort === 'crew' && g === 'onepiece') { const m = {}; units.forEach(x => { const k = App.opCrew(x.c); (m[k.i] = m[k.i] || {label:k.label, xs:[]}).xs.push(x); });
    seq = Object.keys(m).sort((a, c) => a - c).map(i => ({label:m[i].label, xs:m[i].xs.sort((a, c) => App.opChar(a.c).localeCompare(App.opChar(c.c)) || cmpNum(a.c, c.c))})); }
  else if ((b.sort === 'dex' || b.sort === 'ptype') && g === 'pokemon') { App.loadDex(); const info = x => x.dx || (x.dx = App.dex(x.c) || {dex:99999, type:99, label:'…'});
    if (b.sort === 'dex') { const pk = units.filter(x => info(x).dex < 99999).sort((a, c) => info(a).dex - info(c).dex || cmpNum(a.c, c.c)); const rest = units.filter(x => info(x).dex >= 99999);
      seq = [{label:'Pokémon (ordre du Pokédex)', xs:pk}]; const m = {}; rest.forEach(x => (m[info(x).label] = m[info(x).label] || []).push(x)); Object.entries(m).forEach(([l, xs]) => seq.push({label:l, xs:xs.sort((a, c) => a.c.n.localeCompare(c.c.n))})); }
    else { const m = {}; units.forEach(x => { const i = info(x); const k = i.type; (m[k] = m[k] || {label:i.typeName || i.label, xs:[]}).xs.push(x); });
      seq = Object.keys(m).sort((a, c) => a - c).map(k => ({label:m[k].label, xs:m[k].xs.sort((a, c) => info(a).dex - info(c).dex || cmpNum(a.c, c.c))})); } }
  else if (b.sort === 'color') { App.loadHue();
    const H = S.hue?.[g] || {}; const grpOf = h => { if (!h) return [99, 'Couleur pas encore analysée']; if (h[0] < 0) return h[2] < 30 ? [10, 'Noir'] : h[2] > 72 ? [12, 'Blanc'] : [11, 'Gris'];
      const x = h[0]; const T = [[15, 0, 'Rouge'], [45, 1, 'Orange'], [70, 2, 'Jaune'], [165, 3, 'Vert'], [200, 4, 'Cyan'], [255, 5, 'Bleu'], [290, 6, 'Violet'], [345, 7, 'Rose'], [361, 0, 'Rouge']];
      const t = T.find(r => x < r[0]); return [t[1], t[2]]; };
    const m = {}; units.forEach(x => { const h = H[x.c.id]; const [i, lab] = grpOf(h); (m[i] = m[i] || {label:lab, xs:[]}).xs.push(x); });
    const hv = x => { const h = H[x.c.id]; return h ? ((h[0] + 345) % 360) * 1000 + (100 - h[2]) : 1e9; };
    seq = Object.keys(m).sort((a, c) => a - c).map(i => ({label:m[i].label, xs:m[i].xs.sort((a, c) => hv(a) - hv(c) || cmpNum(a.c, c.c))})); }
  else if (b.sort === 'artist') { App.loadArt(g); const m = {};
    const nk = a => norm(a).replace(/[^a-z0-9]/g, ''); const disp = {};
    units.forEach(x => { const a0 = App.artistOf(g, x.c.id) || ''; const a = nk(a0); disp[a] = disp[a] || a0; (m[a] = m[a] || []).push(x); });
    seq = Object.keys(m).sort((a, c) => (!a) - (!c) || a.localeCompare(c)).map(a => ({label:disp[a] || 'Illustrateur inconnu', xs:m[a].sort((x, y) => cmpNum(x.c, y.c))})); }
  else if (b.sort === 'rarity') seq = [{xs:units.sort((a, b2) => App.rarRank(App.rarOf(g, b2.c.id)) - App.rarRank(App.rarOf(g, a.c.id)) || cmpNum(a.c, b2.c))}];
  else if (b.sort === 'name') seq = [{xs:units.sort((a, b2) => App.baseName(a.c.n).localeCompare(App.baseName(b2.c.n)) || cmpNum(a.c, b2.c))}];
  else if (b.sort === 'date') seq = [{xs:units.sort((a, b2) => (a.l.d || '').localeCompare(b2.l.d || ''))}];
  else { const vp = b.valPos || 'mid'; // les plus chères au début, au milieu ou à la fin du classeur
    seq = [{xs:units.sort((a, b2) => vp === 'end' ? a.u - b2.u : b2.u - a.u), center:vp === 'mid'}]; }
  if ((b.rarEnd || []).length) { const want = new Set(b.rarEnd); const apart = []; // raretés mises à part (ex. toutes les SEC à la fin)
    seq = seq.map(s2 => ({...s2, xs:s2.xs.filter(x => { if (x.miss || !want.has(App.rarOf(g, x.c.id))) return true; apart.push(x); return false; })})).filter(s2 => s2.xs.length);
    const by = {}; apart.forEach(x => (by[App.rarOf(g, x.c.id)] = by[App.rarOf(g, x.c.id)] || []).push(x));
    b.rarEnd.filter(r => by[r]).forEach(r => seq.push({label:'Toutes les ' + r, xs:by[r].sort((a, b2) => cmpNum(a.c, b2.c))})); }
  if (dups.length) seq.push({label:'Doubles et exemplaires en plus', xs:dups.sort((a, b2) => cmpNum(a.c, b2.c))});
  return seq;
};
/* ---------- disposition personnalisée : on part du rangement choisi, puis on déplace / empile à la main ---------- */
const totFaces = b => (b.sheets || 20) * (b.ds === false ? 1 : 2);
const lineOf = (d, lid) => { const it = S.coll[d]?.items?.[lid]; return it ? {...it, doc:d, lid, g:S.coll[d].g, e:it.e ?? S.coll[d].e} : null; };
const pkCount = pk => { const m = {}; Object.values(pk || {}).forEach(es => es.forEach(([d, lid, q]) => { m[d + '|' + lid] = (m[d + '|' + lid] || 0) + (q || 1); })); return m; };
const placed = (g, draft) => { const m = {}; (S.prof?.binders || []).forEach(b => { const c = pkCount(b.id === S.sub.bid && draft ? draft : (b.custom || b.sort === 'manual') ? b.pk : null); for (const k in c) m[k] = (m[k] || 0) + c[k]; }); return m; };
const lastFace = pk => { let last = -1; Object.keys(pk || {}).forEach(k => { if ((pk[k] || []).length) last = Math.max(last, +k.split('.')[0]); }); return last; };
/* disposition auto -> cases */
const autoPk = (g, b, set) => { const pk = {};
  layout(b, planItems(g, b, set)).forEach((fc, fi) => fc.slots.forEach((x, j) => { if (!x || !x.l || x.miss) return; const k = fi + '.' + j; const list = pk[k] = pk[k] || [];
    const e = list.find(y => y[0] === x.l.doc && y[1] === x.l.lid); if (e) e[2]++; else list.push([x.l.doc, x.l.lid, 1]); }));
  return pk; };
/* disposition enregistrée + cartes arrivées depuis (ajoutées à la suite, dans l'ordre du rangement choisi) */
const fullPk = (g, b, set) => { const pk = {}; Object.entries(b.pk || {}).forEach(([k, es]) => { const ok = es.filter(e => { const l = lineOf(e[0], e[1]); return l && !isSide(b, l) && !rarOut(g, b, l.p); }); if (ok.length) pk[k] = ok.map(e => [...e]); });
  const have = pkCount(pk); const P = b.fmt || 9; let f = lastFace(pk) + 1, j = 0;
  const src = {...b, sort:b.sort === 'manual' ? 'set' : b.sort, src:b.sort === 'manual' ? 'binder' : b.src};
  planItems(g, src, set).forEach(grp => grp.xs.forEach(x => { if (!x.l || x.miss) return; const k0 = x.l.doc + '|' + x.l.lid; if ((have[k0] || 0) > 0) { have[k0]--; return; }
    pk[f + '.' + j] = [[x.l.doc, x.l.lid, 1]]; if (++j >= P) { j = 0; f++; } }));
  return pk; };
const facesFromPk = (g, b, pk, extra) => {
  const P = b.fmt || 9; const last = lastFace(pk);
  const n = Math.min(totFaces(b), S.sub.ball ? totFaces(b) : Math.max(last + 1 + (extra ? 1 : 0), 1));
  const faces = [];
  for (let f = 0; f < n; f++) { const slots = [];
    for (let j = 0; j < P; j++) { const es = (pk[f + '.' + j] || []).map(([d, lid, q]) => ({l:lineOf(d, lid), q:q || 1})).filter(x => x.l);
      if (!es.length) { slots.push(null); continue; }
      const l = es[0].l; const c = App.card(g, l.p) || {id:l.p, n:l.n, e:l.e, nr:''};
      slots.push({c, l, u:App.unit(g, l) || 0, q:sum(es.map(x => x.q)), kinds:es.length}); }
    faces.push({slots, label:''}); }
  return faces;
};
const isCustom = b => !!(b.custom || b.sort === 'manual');
const layout = (b, seq) => {
  const P = b.fmt || 9; const faces = [];
  const newFace = label => { const f = {slots:[], label}; faces.push(f); return f; };
  let cur = null;
  for (const grp of seq) {
    if (grp.center) { // valeur : on remplit les faces du milieu d'abord
      const n = Math.max(1, Math.ceil(grp.xs.length / P)); const start = faces.length; for (let i = 0; i < n; i++) newFace(i ? null : grp.label);
      const order = [...Array(n).keys()].sort((a, c) => Math.abs(a - (n - 1) / 2) - Math.abs(c - (n - 1) / 2));
      const mid = [4, 1, 3, 5, 7, 0, 2, 6, 8]; // case centrale d'abord sur une page de 9
      let k = 0; for (const fi of order) { const f = faces[start + fi]; const chunk = grp.xs.slice(k, k + P); k += P;
        const pos = P === 9 ? mid : [...Array(P).keys()]; f.slots = Array(P).fill(null); chunk.forEach((x, j) => f.slots[pos[j]] = x); }
      cur = null; continue;
    }
    if (!cur || b.newPage !== false || cur.slots.length >= P) cur = newFace(grp.label);
    else if (grp.label && !cur.label) cur.label = grp.label;
    for (const x of grp.xs) { if (cur.slots.length >= P) cur = newFace(null); cur.slots.push(x); }
  }
  return faces;
};
const faceName = (b, i) => { const ds = b.ds !== false; const sheet = ds ? Math.floor(i / 2) + 1 : i + 1; return `Feuille ${sheet}${ds ? (i % 2 ? ' · verso' : ' · recto') : ''}`; };

/* classeur d'un ami, en lecture seule : on affiche son classeur avec ses cartes */
App.friendBinderHTML = (g, binders, coll, id) => {
  const save = {prof:S.prof, coll:S.coll, sub:S.sub};
  S.prof = {...(save.prof || {}), binders}; S.coll = coll; S.sub = {...save.sub, cg:g, bid:id, bedit:null, bdraft:null, bsel:null, ball:true};
  try { return planner(g, id); } finally { S.prof = save.prof; S.coll = save.coll; S.sub = save.sub; }
};
/* ---------- vue assistant ---------- */
function planner(g, id){
  const bs = S.prof?.binders || []; let b = bs.find(x => x.id === id);
  if (id === '_none') { const un = App.lines(g).filter(l => !l.s && (!l.bd || !bs.some(x => x.id === l.bd)));
    return `<button class="b s" data-act="bBack">← ${t('Classeurs')}</button><h2 style="margin-top:12px">Cartes pas encore rangées</h2><p class="mute">Crée un classeur puis choisis « Mes cartes pas encore rangées » comme source pour générer un plan.</p><div class="list">${un.slice(0, 300).map(l => App.lineRow(g, l)).join('') || '<div class="empty">Tout est rangé !</div>'}</div>`; }
  if (!b) { S.sub.bid = null; return App.viewBinders(g); }
  const cat = S.cat[g]; const set = S.sub.bset || cat.expOrder.find(e => App.lines(g).some(l => String(l.e) === e)) || cat.expOrder[0];
  const edit = !!(S.sub.bedit && S.sub.bdraft && S.sub.bedit === b.id); const custom = isCustom(b); const man = edit || custom;
  if (b.sort === 'manual') b = {...b, sort:'set'};
  const seq = planItems(g, b, set); const faces = edit ? facesFromPk(g, b, S.sub.bdraft, true) : custom ? facesFromPk(g, b, fullPk(g, b, set)) : layout(b, seq);
  const [cols] = FMTS[b.fmt || 9] || [3]; const capFaces = (b.sheets || 20) * (b.ds === false ? 1 : 2);
  const cards = sum(seq.map(s => s.xs.filter(x => !x.miss).length)), miss = sum(seq.map(s => s.xs.filter(x => x.miss).length));
  const needSheets = Math.ceil(faces.length / (b.ds === false ? 1 : 2));
  const inBinder = App.lines(g).filter(l => l.bd === b.id);
  const sel = (k, opts, v) => `<select data-chg="bSet" data-k="${k}">${Object.entries(opts).map(([o, l]) => `<option value="${o}" ${String(v) === String(o) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const imgOn = !S.prof?.noImg && App.IMG_GAMES.includes(g) && S.sub.bimg !== false;
  const selk = S.sub.bsel;
  const mpk = (x, i, f) => !x ? `<button class="pk empty-pk mpk${selk ? ' tgt' : ''}" data-act="bPk" data-f="${f}" data-s="${i}" aria-label="case ${i + 1} vide">${selk ? '' : ''}</button>`
    : `<button class="pk ${imgOn ? 'wimg' : ''} mpk${selk === f + '.' + i ? ' sel' : ''}" data-act="bPk" data-f="${f}" data-s="${i}" title="${esc(x.c.n)}"><small>${i + 1}</small>${x.q > 1 ? `<em class="pkq">×${x.q}</em>` : ''}${imgOn ? App.thumb(g, x.c.id, x.c.n, '', x.l.l) + App.gradeBadge(x.l) : `<b>${esc(App.baseName(x.c.n).slice(0, 34))}</b><span>${esc(x.c.nr || '')} ${x.l?.l || ''}${x.kinds > 1 ? ` · +${x.kinds - 1} autre(s)` : ''}</span>`}</button>`;
  const pocket = (x, i, fi) => !x ? `<div class="pk empty-pk" data-f="${fi}" data-s="${i}" aria-label="case ${i + 1} vide"></div>` : imgOn
    ? `<button class="pk wimg ${x.miss ? 'miss' : ''}" data-act="${x.miss ? 'cardInfo' : 'bPkMenu'}" data-g="${g}" data-p="${x.c.id}" data-f="${fi}" data-s="${i}" title="${esc(x.c.n)}${x.miss ? ' (manquante)' : ''}"><small>${i + 1}</small>${App.thumb(g, x.c.id, x.c.n, '', x.l?.l)}${App.gradeBadge(x.l)}</button>`
    : x.miss
    ? `<div class="pk miss"><small>${i + 1}</small><b>${esc(App.baseName(x.c.n).slice(0, 34))}</b><span>${esc(x.c.nr || numKey(x.c)[0] + (numKey(x.c)[1] < 1e6 ? numKey(x.c)[1] : ''))} · manquante</span></div>`
    : `<button class="pk" data-act="bPkMenu" data-g="${g}" data-p="${x.c.id}" data-f="${fi}" data-s="${i}"><small>${i + 1}</small><b>${esc(App.baseName(x.c.n).slice(0, 34))}</b><span>${esc(x.c.nr || '')} ${x.l?.l || ''} · ${money(x.u)}</span></button>`;
  return `<style>.pages{display:grid;gap:14px;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))}.face{background:var(--bg2);border-radius:var(--r);padding:10px}.face h4{margin:0 0 6px;font-size:14px;display:flex;justify-content:space-between;gap:6px}.pkg{display:grid;gap:5px;grid-template-columns:repeat(var(--c),minmax(0,1fr))}.pk{aspect-ratio:63/88;border-radius:7px;background:var(--bg);border:1.5px solid var(--line);padding:5px;display:flex;flex-direction:column;gap:2px;text-align:left;overflow:hidden;font-size:11px;line-height:1.2}.pk b{font-size:11.5px;font-weight:700;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}.pk span{color:var(--mute);margin-top:auto}.pk small{color:var(--mute);font-size:10px}.pk.miss{border-style:dashed;background:transparent;opacity:.75}.empty-pk{border-style:dotted;background:transparent}.mpk{position:relative;cursor:pointer}.empty-pk.mpk{align-items:center;justify-content:center;font-size:22px;color:var(--mute)}.pkq{position:absolute;right:4px;bottom:4px;z-index:2;font-style:normal;font-weight:800;font-size:12px;background:var(--ink);color:var(--bg);border-radius:8px;padding:1px 6px}</style>
  <button class="b s" data-act="bBack">← ${t('Classeurs')}</button>
  <div class="sec"><h2>${esc(b.name)}</h2><span class="mute">${man ? (() => { const xs = faces.flatMap(f => f.slots).filter(Boolean); return `${sum(xs.map(x => x.q))} cartes · ${money(sum(xs.map(x => x.u * x.q)))}`; })() : `${sum(inBinder.map(l => l.q || 0))} cartes · ${money(sum(inBinder.map(App.lineVal)))}`}</span></div>
  <div class="form card" style="margin-bottom:12px">
   <label>Cases par page${sel('fmt', {4:'4 cases (2×2)', 9:'9 cases (3×3)', 12:'12 cases (4×3)', 16:'16 cases (4×4)'}, b.fmt || 9)}</label>
   <label>Feuilles<input type="number" min="1" max="200" value="${b.sheets || 20}" data-chg="bSet" data-k="sheets"></label>
   <label>Faces${sel('ds', {1:'Recto-verso', 0:'Recto seulement'}, b.ds === false ? 0 : 1)}</label>
   <label>Cartes à ranger${sel('src', SOURCES, b.src || 'binder')}</label>
   ${b.src === 'set' || b.sort === 'master' && b.src === 'set' ? `<label>Extension${sel('bset', Object.fromEntries(cat.expOrder.map(e => [e, App.expName(g, e)])), set)}</label>` : ''}
   <label class="full">Rangement${sel('sort', {...SORTS, ...(SORTS_G[g] || {})}, b.sort || 'set')}</label>
   ${b.sort === 'value' ? `<label>Les plus chères${sel('valPos', {start:'Au début du classeur', mid:'Au milieu du classeur', end:'À la fin du classeur'}, b.valPos || 'mid')}</label>` : ''}
   ${b.sort !== 'master' ? `<label>Puis par${sel('sort2', {'':'—', ...Object.fromEntries(Object.entries({...SORTS, ...(SORTS_G[g] || {})}).filter(([k]) => !['master', b.sort].includes(k)).map(([k, v]) => [k, v.replace(/\s*\(.*\)$/, '')]))}, b.sort2 || '')}</label>
   ${b.sort2 ? `<label>Puis par${sel('sort3', {'':'—', ...Object.fromEntries(Object.entries({...SORTS, ...(SORTS_G[g] || {})}).filter(([k]) => !['master', b.sort, b.sort2].includes(k)).map(([k, v]) => [k, v.replace(/\s*\(.*\)$/, '')]))}, b.sort3 || '')}</label>` : ''}
   ${b.sort2 && b.sort3 ? `<label>Puis par${sel('sort4', {'':'—', ...Object.fromEntries(Object.entries({...SORTS, ...(SORTS_G[g] || {})}).filter(([k]) => !['master', b.sort, b.sort2, b.sort3].includes(k)).map(([k, v]) => [k, v.replace(/\s*\(.*\)$/, '')]))}, b.sort4 || '')}</label>` : ''}` : ''}
   ${`<label class="row" style="font-weight:600"><input type="checkbox" data-chg="bSet" data-k="newPage" ${b.newPage !== false ? 'checked' : ''} style="width:22px;min-height:22px"> Nouvelle page à chaque groupe (extension, équipage, type…)</label>
   <label class="row" style="font-weight:600"><input type="checkbox" data-chg="bSet" data-k="dupApart" ${b.dupApart ? 'checked' : ''} style="width:22px;min-height:22px"> Doublons à la fin (un exemplaire reste à sa place)</label>
   ${rarExPick(g, b, set)}
   ${rarPick(g, b, set)}
   <label class="row" style="font-weight:600"><input type="checkbox" data-chg="bSet" data-k="gradedSide" ${b.gradedSide ? 'checked' : ''} style="width:22px;min-height:22px"> Cartes gradées à côté du classeur</label>`}
  </div>
  ${man ? editHead(g, b, edit) : ''}${edit ? '' : `<div class="kpis"><div class="kpi"><b>${cards}</b><span>cartes à placer${miss ? ` + ${miss} cases réservées` : ''}</span></div><div class="kpi"><b>${faces.length}</b><span>faces utilisées</span></div><div class="kpi"><b class="${needSheets > (b.sheets || 20) ? 'L' : 'W'}">${needSheets}/${b.sheets || 20}</b><span>feuilles nécessaires</span></div></div>
  ${needSheets > (b.sheets || 20) ? `<div class="note" style="margin-top:10px;border-color:var(--loss)">Ton classeur est trop petit : il te manque ${needSheets - (b.sheets || 20)} feuille(s). Passe en ${(b.fmt || 9) < 12 ? '12' : '16'} cases par page ou prends un 2e classeur.</div>` : `<div class="note" style="margin-top:10px">${tips(b, faces.length, capFaces)}</div>`}`}
  ${edit ? '' : `<p class="mute bhint">✋ Glisse une carte vers une autre case pour la déplacer (sur téléphone : appui long puis glisse). Touche une carte pour l’empiler avec ses doublons ou la retirer du classeur.</p>`}
  <div class="row" style="margin:12px 0">${edit ? '' : `<button class="b ${custom ? '' : 'p'}" data-act="bCustom">${custom ? 'Modifier ma disposition' : 'Déplacer des cartes à la main'}</button><button class="b" data-act="bAddCards">+ Ajouter des cartes</button><button class="b" data-act="bStackAll">Empiler tous les doublons</button>`}${custom && !edit ? '<button class="b" data-act="bAuto">Revenir au rangement automatique</button>' : ''}${b.src !== 'binder' && !man ? `<button class="b p" data-act="bAssign">Ranger ces cartes dans « ${esc(b.name)} »</button>` : ''}<button class="b" data-act="bPdf">Exporter le plan en PDF</button>${App.IMG_GAMES.includes(g) && !S.prof?.noImg ? `<button class="b" data-act="bImg">${S.sub.bimg === false ? 'Afficher les images' : 'Afficher les noms'}</button>` : ''}<button class="b" data-act="bEdit">Renommer</button><button class="b d" data-act="bDel">${t('Supprimer')}</button></div>
  ${shelf(g, b, set, imgOn, edit)}
  <div class="pages">${faces.map((f, i) => `<section class="face"><h4><span>${faceName(b, i)}</span>${edit ? `<span class="pgmv"><button class="lnk" data-act="bPgMv" data-f="${i}" data-d="-1" ${i ? '' : 'disabled'} title="Reculer la page">◀</button><select data-chg="bPgTo" data-f="${i}" title="Déplacer la page">${faces.map((_, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${k === i ? 'Déplacer…' : '→ ' + faceName(b, k)}</option>`).join('')}</select><button class="lnk" data-act="bPgMv" data-f="${i}" data-d="1" ${i < faces.length - 1 ? '' : 'disabled'} title="Avancer la page">▶</button></span>` : `<span class="mute">${esc(f.label || '')}</span>`}</h4><div class="pkg" style="--c:${cols}">${Array.from({length:b.fmt || 9}, (_, j) => edit ? mpk(f.slots[j], j, i) : man && f.slots[j] && f.slots[j].q > 1 ? pocket(f.slots[j], j, i).replace('</small>', `</small><em class="pkq">×${f.slots[j].q}</em>`) : pocket(f.slots[j], j, i)).join('')}</div></section>`).join('') || '<div class="empty">Aucune carte à ranger avec ces réglages.</div>'}</div>`;
}
/* raretés à ne pas mettre dans le classeur (ex. toutes les C, UC, R pour un classeur de cartes rares) */
const rarExPick = (g, b, set) => { const seen = new Map(); planItems(g, {...b, rarEx:[], rarEnd:[]}, set).forEach(s2 => s2.xs.forEach(x => { if (x.miss) return; const r = App.rarOf(g, x.c.id) || '?'; seen.set(r, (seen.get(r) || 0) + 1); }));
  (b.rarEx || []).forEach(r => { if (!seen.has(r)) seen.set(r, 0); });
  if (!seen.size || (seen.size === 1 && seen.has('?'))) return '';
  const on = new Set(b.rarEx || []);
  return `<div class="full"><b style="font-size:14px">Retirer des raretés du classeur</b> <small class="mute">(touche pour retirer, ex. C, UC)</small><div class="row" style="flex-wrap:wrap;gap:6px;margin-top:6px">${[...seen].sort((a, c) => App.rarRank(a[0] === '?' ? '' : a[0]) - App.rarRank(c[0] === '?' ? '' : c[0])).map(([r, n]) => `<button class="chip${on.has(r) ? ' on off' : ''}" data-act="bRarEx" data-r="${esc(r)}">${on.has(r) ? '✕ ' : ''}${esc(r === '?' ? 'Rareté inconnue' : r)} <span class="mute">${n}</span></button>`).join('')}</div></div>`; };
App.act.bRarEx = async el => { const b0 = curB(); if (!b0) return; const r = el.dataset.r; const set = new Set(b0.rarEx || []); set.has(r) ? set.delete(r) : set.add(r);
  const bs = (S.prof?.binders || []).map(x => x.id !== b0.id ? x : {...x, rarEx:[...set]}); await App.saveProf({binders:bs}); App.render(); };
/* choix des raretés à regrouper à la fin du classeur */
const rarPick = (g, b, set) => { const seen = new Map(); planItems(g, {...b, rarEnd:[]}, set).forEach(s2 => s2.xs.forEach(x => { if (x.miss) return; const r = App.rarOf(g, x.c.id); if (r) seen.set(r, (seen.get(r) || 0) + 1); }));
  (b.rarEnd || []).forEach(r => { if (!seen.has(r)) seen.set(r, 0); });
  if (!seen.size) return '';
  const on = new Set(b.rarEnd || []);
  return `<div class="full"><b style="font-size:14px">Regrouper à la fin du classeur</b> <small class="mute">(ex. toutes les SEC ensemble)</small><div class="row" style="flex-wrap:wrap;gap:6px;margin-top:6px">${[...seen].sort((a, c) => App.rarRank(a[0]) - App.rarRank(c[0])).map(([r, n]) => `<button class="chip${on.has(r) ? ' on' : ''}" data-act="bRarEnd" data-r="${esc(r)}">${on.has(r) ? '✓ ' : ''}${esc(r)} <span class="mute">${n}</span></button>`).join('')}</div></div>`; };
App.act.bRarEnd = async el => { const b0 = curB(); if (!b0) return; const r = el.dataset.r; const set = new Set(b0.rarEnd || []); set.has(r) ? set.delete(r) : set.add(r);
  if (isCustom(b0) && !await App.confirm('Changer ce réglage refait le rangement automatique : ta disposition personnalisée sera effacée.', 'Changer')) return;
  const bs = (S.prof?.binders || []).map(x => x.id !== b0.id ? x : {...x, rarEnd:[...set], ...(isCustom(x) ? {custom:false, pk:null, sort:x.sort === 'manual' ? 'set' : x.sort} : {})}); await App.saveProf({binders:bs}); App.render(); };
const shelf = (g, b, set, imgOn, edit) => { const L = sideLines(g, b, set);
  const items = L.map(l => { const c = App.card(g, l.p) || {id:l.p, n:l.n}; return `<button class="sdc" data-act="bSideMenu" data-doc="${esc(l.doc)}" data-lid="${esc(l.lid)}" title="${esc(c.n)}">${imgOn ? App.thumb(g, c.id, c.n, '', l.l) + App.gradeBadge(l) : `<b>${esc(App.baseName(c.n).slice(0, 30))}</b>`}${l.q > 1 ? `<em class="pkq">×${l.q}</em>` : ''}<small>${esc(App.baseName(c.n).slice(0, 22))}</small></button>`; }).join('');
  if (!L.length && !edit) return `<div class="shelf empty" data-drop="side"><span>📦 À côté du classeur : glisse ici une carte en toploader ou gradée qui ne rentre pas dans une case.</span></div>`;
  return `<div class="shelf" data-drop="side"><div class="row sp"><b>📦 À côté du classeur <span class="mute">(${sum(L.map(l => l.q || 1))})</span></b><small class="mute">toploaders, cartes gradées… Touche une carte pour la remettre dans le classeur.</small></div><div class="sdrow">${items || '<span class="mute">Glisse une carte ici pour la poser à côté du classeur.</span>'}</div></div>`; };
/* poser une ligne à côté / la remettre dans le classeur */
const setSide = async (b, ids, on) => { const g = S.sub.cg; const bs = (S.prof?.binders || []).map(x => x.id !== b.id ? x : (() => { const y = {...x};
    const side = new Set(y.side || []), uns = new Set(y.unside || []);
    ids.forEach(id => { if (on) { side.add(id); uns.delete(id); } else { side.delete(id); uns.add(id); } });
    y.side = [...side]; y.unside = [...uns];
    if (on && y.pk) { const D = JSON.parse(JSON.stringify(y.pk)); Object.keys(D).forEach(k => { D[k] = D[k].filter(e => !ids.includes(e[0] + '|' + e[1])); if (!D[k].length) delete D[k]; }); y.pk = D; }
    return y; })());
  await App.saveProf({binders:bs}); };
App.act.bSideMenu = async el => { const b = curB(); if (!b) return; const id = el.dataset.doc + '|' + el.dataset.lid; const l = lineOf(el.dataset.doc, el.dataset.lid); if (!l) return;
  if (!await App.confirm('Remettre cette carte dans le classeur ? Elle reprend sa place dans le rangement (ou se place à la suite si ta disposition est personnalisée).', 'Remettre')) return;
  await setSide(b, [id], false); App.render(); App.toast('Carte remise dans le classeur'); };
const editHead = (g, b, edit) => {
  if (!edit) return `<div class="note" style="margin-top:10px">Disposition personnalisée enregistrée. Les nouvelles cartes de ce classeur se placent à la suite. ${S.sub.ball ? '' : 'Pages vides masquées.'} <button class="lnk" data-act="bAll">${S.sub.ball ? 'Masquer les pages vides' : 'Afficher toutes les pages'}</button></div>`;
  const m = S.sub.bmode || 'insert'; const nrm = (S.sub.brm || []).length;
  const help = {insert:'Glisse une carte (ou touche-la puis touche une case) : elle s’insère à cet endroit et les suivantes se décalent, comme dans un vrai classeur.', swap:'Glisse une carte sur une autre : les deux échangent leur place. Sur une case vide, la carte s’y déplace.', stack:'Glisse une carte sur une autre : elle s’empile dans la même case.', remove:'Touche une carte pour la retirer du classeur (elle reste dans ta collection).', detail:'Touche une case pour voir et régler son contenu.'}[m];
  return `<div class="note bedit"><div class="row sp" style="gap:6px"><b>Mode déplacement</b><span class="row" style="gap:6px"><button class="b s" data-act="bUndo" ${(S.sub.bhist || []).length ? '' : 'disabled'} title="Annuler la dernière action">↶ Annuler</button><button class="b s p" data-act="bSave">Enregistrer</button><button class="b s" data-act="bCancel">Quitter</button></span></div>
  <div class="seg" style="margin:8px 0">${[['insert','Insérer'],['swap','Échanger'],['stack','Empiler'],['remove','Retirer'],['detail','Détail']].map(([k, l]) => `<button class="${m === k ? 'on' : ''}" data-act="bMode" data-m="${k}">${l}</button>`).join('')}</div>
  <small class="mute">${help} Les flèches ◀ ▶ en haut de chaque page déplacent la page entière.</small>
  <div class="row" style="margin-top:8px;gap:6px"><button class="b s" data-act="bStackAll">Empiler tous les doublons</button><button class="lnk" data-act="bAll">${S.sub.ball ? 'Masquer les pages vides' : 'Afficher toutes les pages'}</button>${nrm ? `<span class="mute">${nrm} carte(s) retirée(s) à l’enregistrement</span>` : ''}${(S.sub.bsd || []).length ? `<span class="mute">${S.sub.bsd.length} carte(s) posée(s) à côté à l’enregistrement</span>` : ''}</div>
  <div class="bdrop" data-drop="rm">🗑 Glisse une carte ici pour la retirer du classeur</div></div>`;
};
App.act.bAll = () => { S.sub.ball = !S.sub.ball; App.render(); };
App.act.bMode = el => { S.sub.bmode = el.dataset.m; S.sub.bsel = null; App.render(); };
/* historique pour « Annuler » */
const snap = () => { const h = S.sub.bhist = S.sub.bhist || []; h.push(JSON.stringify({d:S.sub.bdraft, r:S.sub.brm || [], s:S.sub.bsd || []})); if (h.length > 40) h.shift(); };
App.act.bUndo = () => { const h = S.sub.bhist || []; const x = h.pop(); if (!x) return; const o = JSON.parse(x); S.sub.bdraft = o.d; S.sub.brm = o.r; S.sub.bsd = o.s || []; S.sub.bsel = null; App.render(); };
/* retirer du classeur toutes les cartes d'une case (la ligne de collection entière) */
const rmKey = (D, k) => { const es = D[k] || []; if (!es.length) return []; const ids = new Set(es.map(e => e[0] + '|' + e[1]));
  Object.keys(D).forEach(kk => { const left = D[kk].filter(e => !ids.has(e[0] + '|' + e[1])); if (left.length) D[kk] = left; else delete D[kk]; });
  return [...ids]; };
/* enregistre le retrait : la carte n'appartient plus au classeur et n'y revient pas automatiquement */
const persistRm = async (b, ids) => { if (!ids.length) return;
  const docs = {}; ids.forEach(x => { const [d, lid] = x.split('|'); const it = S.coll[d]?.items?.[lid]; if (it && it.bd === b.id) (docs[d] = docs[d] || []).push(lid); });
  for (const d in docs) { const doc = S.coll[d]; const items = {...doc.items}; docs[d].forEach(lid => { const it = {...items[lid]}; delete it.bd; items[lid] = it; }); S.coll[d] = {...doc, items}; await App.Store.set(App.uPath(S.me, 'coll/' + d), S.coll[d]); }
  return (b.src && b.src !== 'binder') ? [...new Set([...(b.ex || []), ...ids])] : (b.ex || []); };
/* empiler tous les doublons : chaque carte rejoint sa première case */
const stackAll = (D, P) => { let n = 0;
  for (let guard = 0; guard < 2000; guard++) { const first = {}; let hit = null;
    const keys = Object.keys(D).sort((a, c) => posOf(a, P) - posOf(c, P));
    for (const k of keys) for (const e of D[k]) { const l = lineOf(e[0], e[1]); if (!l) continue; if (first[l.p] == null) first[l.p] = k; else if (first[l.p] !== k) { hit = first[l.p]; break; } if (hit) break; }
    if (!hit) break; const di = dupInfo(D, hit, P); if (!di.avail) break; stackInto(D, hit, di.have + di.avail, P); n += di.avail; }
  return n; };
App.act.bStackAll = async () => { const g = S.sub.cg; const b = curB(); if (!b) return; const P = b.fmt || 9;
  if (S.sub.bedit === b.id && S.sub.bdraft) { snap(); const n = stackAll(S.sub.bdraft, P); if (!n) { S.sub.bhist.pop(); return App.toast('Aucun doublon à empiler'); } App.render(); return App.toast(n + ' doublon(s) empilé(s) — pense à enregistrer'); }
  const D = isCustom(b) ? fullPk(g, b, bSetOf(g)) : autoPk(g, b, bSetOf(g)); const n = stackAll(D, P);
  if (!n) return App.toast('Aucun doublon à empiler');
  if (!await App.confirm(`Empiler ${n} doublon(s) dans la case de leur premier exemplaire ? Les cases libérées seront resserrées et la disposition deviendra personnalisée.`, 'Empiler')) return;
  S.sub.bdraft = D; S.sub.bedit = b.id; await App.act.bSave(); App.toast(n + ' doublon(s) empilé(s)'); };
const curB = () => (S.prof?.binders || []).find(x => x.id === S.sub.bid);
/* ranger des lignes de la collection dans un classeur sans refaire le rangement */
App.binderAssign = async (b, items) => { const docs = {}; items.forEach(([d, lid]) => (docs[d] = docs[d] || []).push(lid));
  for (const d in docs) { const doc = S.coll[d]; if (!doc) continue; const it = {...doc.items}; docs[d].forEach(lid => { if (it[lid]) it[lid] = {...it[lid], bd:b.id}; }); S.coll[d] = {...doc, items:it}; await App.Store.set(App.uPath(S.me, 'coll/' + d), S.coll[d]); }
  const ids = items.map(x => x[0] + '|' + x[1]);
  const bs = (S.prof?.binders || []).map(x => x.id !== b.id ? x : {...x, ex:(x.ex || []).filter(i => !ids.includes(i)), side:(x.side || []).filter(i => !ids.includes(i))});
  await App.saveProf({binders:bs}); };
/* ouvrir le classeur en mode déplacement avec la carte ajoutée déjà sélectionnée : on touche la case où la mettre */
App.binderPlace = (g, bid, doc, lid) => { S.sub.cg = g; S.sub.ct = 'binders'; S.sub.bid = bid; S.sub.bmode = 'insert'; startEdit();
  const k = Object.keys(S.sub.bdraft || {}).find(k2 => S.sub.bdraft[k2].some(e => e[0] === doc && e[1] === lid)); S.sub.bsel = k || null;
  if (location.hash !== '#collection') location.hash = '#collection'; App.render();
  setTimeout(() => { document.querySelector('.pages .pk.sel')?.scrollIntoView({block:'center', behavior:'smooth'}); }, 300);
  App.toast(k ? 'Touche la case où tu veux la mettre (les suivantes se décalent), puis « Enregistrer »' : 'Carte ajoutée au classeur'); };
/* depuis la fiche d'une carte : choisir le classeur */
App.binderAddPick = (g, doc, lid) => { const bs = (S.prof?.binders || []).filter(b => (b.g || g) === g); const l = S.coll[doc]?.items?.[lid];
  if (!bs.length) return App.toast('Crée d’abord un classeur dans l’onglet Classeurs');
  App.modal(`<h2>Ranger dans un classeur</h2><p class="mute">${esc(l?.n || '')}</p><div class="list">${bs.map(b => `<button class="li" data-b="${esc(b.id)}"><span class="t"><b>${esc(b.name)}</b><small>${l?.bd === b.id ? 'déjà dedans' : ''}</small></span><span>›</span></button>`).join('')}</div>`);
  $$('#mbody [data-b]').forEach(bt => bt.onclick = async () => { const b = bs.find(x => x.id === bt.dataset.b); await App.binderAssign(b, [[doc, lid]]);
    App.modal(`<h2>Ajoutée à « ${esc(b.name)} »</h2><p class="mute">${isCustom(b) ? 'Ta disposition est personnalisée : la carte se place à la suite des autres. Tu peux la mettre tout de suite à la bonne case.' : 'Elle prend sa place automatiquement selon le rangement du classeur.'}</p>
      <div class="row">${isCustom(b) ? '<button class="b p" id="bpNow">Placer la carte maintenant</button>' : '<button class="b p" id="bpNow">Voir dans le classeur</button>'}<button class="b" id="bpLater">Plus tard</button></div>`);
    $('#bpLater').onclick = () => { App.close(); App.render(); };
    $('#bpNow').onclick = () => { App.close(); if (isCustom(b)) App.binderPlace(g, b.id, doc, lid); else { S.sub.cg = g; S.sub.ct = 'binders'; S.sub.bid = b.id; location.hash = '#collection'; App.render(); } }; }); };
/* depuis le classeur : ajouter des cartes de la collection qui n'y sont pas */
App.act.bAddCards = () => { const g = S.sub.cg; const b = curB(); if (!b) return; const set = bSetOf(g);
  const inB = new Set(); planItems(g, b, set).forEach(s2 => s2.xs.forEach(x => x.l && inB.add(x.l.doc + '|' + x.l.lid)));
  const cand = App.lines(g).filter(l => !l.s && !inB.has(l.doc + '|' + l.lid));
  const added = new Set();
  const draw = q => { const n = App.norm(q || ''); const L = cand.filter(l => !n || App.norm(l.n).includes(n) || App.norm(App.setOf(g, l.p, l.e)).includes(n)).slice(0, 120);
    $('#baR').innerHTML = L.length ? L.map(l => { const k = l.doc + '|' + l.lid; return `<button class="ccard${added.has(k) ? ' on' : ''}" data-k="${esc(k)}">${App.thumb(g, l.p, l.n, '', l.l)}<b>${esc(App.baseName(l.n))}</b><small class="mute">${esc(App.setOf(g, l.p, l.e))} · ×${l.q || 1}${l.bd ? ' · 📁 ' + esc((S.prof?.binders || []).find(x => x.id === l.bd)?.name || '') : ''}</small>${added.has(k) ? '<span class="val">✓ ajoutée</span>' : ''}</button>`; }).join('') : '<div class="empty" style="grid-column:1/-1">Aucune carte de ta collection hors de ce classeur.</div>';
    $$('#baR [data-k]').forEach(bt => bt.onclick = async () => { const k = bt.dataset.k; if (added.has(k)) return; const [d, lid] = k.split('|'); await App.binderAssign(curB(), [[d, lid]]); added.add(k); draw($('#baQ').value); }); };
  App.modal(`<h2>Ajouter des cartes à « ${esc(b.name)} »</h2><p class="mute">Touche les cartes de ta collection à ranger dans ce classeur.${isCustom(b) ? ' Ta disposition est conservée : elles se placent à la suite, tu pourras ensuite les glisser où tu veux.' : ''}</p>
    <div class="search"><input id="baQ" placeholder="Chercher une carte de ta collection"></div><div id="baR" class="cgrid" style="margin-top:10px"></div>
    <div class="row" style="margin-top:12px"><button class="b p" id="baOk">Terminé</button></div>`);
  $('#baQ').oninput = e => draw(e.target.value); draw('');
  $('#baOk').onclick = () => { App.close(); App.render(); if (added.size && isCustom(curB())) App.toast(added.size + ' carte(s) ajoutée(s) à la fin : glisse-les à leur place'); }; };
const bSetOf = g => S.sub.bset || S.cat[g].expOrder.find(e => App.lines(g).some(l => String(l.e) === e)) || S.cat[g].expOrder[0];
const startEdit = () => { const g = S.sub.cg; const b0 = curB(); const b = b0.sort === 'manual' ? {...b0, sort:'set'} : b0;
  S.sub.bdraft = isCustom(b0) ? fullPk(g, b, bSetOf(g)) : autoPk(g, b, bSetOf(g)); S.sub.bedit = b0.id; S.sub.bsel = null; S.sub.bhist = []; S.sub.brm = []; S.sub.bsd = []; S.sub.bmode = S.sub.bmode || 'insert'; };
App.act.bCustom = () => { startEdit(); App.render(); };
App.act.bCancel = async () => { if ((S.sub.bhist || []).length && !await App.confirm('Quitter sans enregistrer tes changements ?', 'Quitter')) return; S.sub.bedit = null; S.sub.bdraft = null; S.sub.bsel = null; S.sub.bhist = []; S.sub.brm = []; S.sub.bsd = []; App.render(); };
App.act.bAuto = async () => { if (!await App.confirm('Revenir au rangement automatique ? Ta disposition personnalisée sera effacée.', 'Revenir')) return;
  const bs = (S.prof?.binders || []).map(x => x.id === S.sub.bid ? {...x, custom:false, pk:null, sort:x.sort === 'manual' ? 'set' : x.sort} : x); await App.saveProf({binders:bs}); App.render(); };
App.act.bSave = async () => { const g = S.sub.cg; const pk = {}; Object.entries(S.sub.bdraft || {}).forEach(([k, es]) => { if (es && es.length) pk[k] = es; });
  const b0 = curB(); const ex = await persistRm(b0, S.sub.brm || []) || b0.ex || [];
  if ((S.sub.bsd || []).length) { await setSide(b0, S.sub.bsd, true); S.sub.bsd = []; }
  const bs = (S.prof?.binders || []).map(x => x.id === S.sub.bid ? {...x, pk, ex, custom:true, sort:x.sort === 'manual' ? 'set' : x.sort} : x); await App.saveProf({binders:bs});
  const docs = {}; Object.values(pk).forEach(es => es.forEach(([d, lid]) => { const it = S.coll[d]?.items?.[lid]; if (it && it.bd !== S.sub.bid) (docs[d] = docs[d] || []).push(lid); }));
  for (const d in docs) { const doc = S.coll[d]; const items = {...doc.items}; docs[d].forEach(lid => items[lid] = {...items[lid], bd:S.sub.bid}); S.coll[d] = {...doc, items}; await App.Store.set(App.uPath(S.me, 'coll/' + d), S.coll[d]); }
  S.sub.bedit = null; S.sub.bdraft = null; S.sub.bsel = null; S.sub.bhist = []; S.sub.brm = []; App.toast('Disposition enregistrée'); App.render(); };
/* déplacer une page entière (les autres se décalent) */
const movePage = (from, to) => { const D = S.sub.bdraft; if (!D || from === to) return; const nd = {};
  const map = f => { if (f === from) return to; if (from < to && f > from && f <= to) return f - 1; if (from > to && f >= to && f < from) return f + 1; return f; };
  Object.entries(D).forEach(([k, es]) => { const [f, j] = k.split('.').map(Number); nd[map(f) + '.' + j] = es; }); S.sub.bdraft = nd; S.sub.bsel = null; };
App.act.bPgMv = el => { const f = +el.dataset.f; snap(); movePage(f, Math.max(0, f + +el.dataset.d)); App.render(); };
App.act.bPgTo = el => { snap(); movePage(+el.dataset.f, +el.value); App.render(); };
const movePk = (from, to, mode) => { const D = S.sub.bdraft; if (!D || from === to) return; const A = D[from] || [], B = D[to] || [];
  if (mode === 'insert' && B.length) { const P = curB()?.fmt || 9; const a = posOf(from, P), z = posOf(to, P); // la carte prend la place, les autres glissent d'une case
    const get = n => D[keyOf(n, P)], put = (n, v) => { if (v && v.length) D[keyOf(n, P)] = v; else delete D[keyOf(n, P)]; };
    if (a < z) { for (let n = a; n < z; n++) put(n, get(n + 1)); } else { for (let n = a; n > z; n--) put(n, get(n - 1)); }
    put(z, A); return; }
  if (mode === 'stack' && B.length) { const m = B.map(e => [...e]); A.forEach(e => { const x = m.find(y => y[0] === e[0] && y[1] === e[1]); if (x) x[2] += e[2]; else m.push([...e]); }); D[to] = m; delete D[from]; }
  else { if (B.length) D[from] = B; else delete D[from]; if (A.length) D[to] = A; else delete D[to]; } };
App.act.bPk = el => { if (justDragged()) return; const k = el.dataset.f + '.' + el.dataset.s; const m = S.sub.bmode || 'insert';
  if (m === 'detail') return pocketModal(S.sub.cg, +el.dataset.f, +el.dataset.s);
  if (m === 'remove') { if (!(S.sub.bdraft[k] || []).length) return; snap(); const ids = rmKey(S.sub.bdraft, k); S.sub.brm = [...new Set([...(S.sub.brm || []), ...ids])]; App.render(); return App.toast('Retirée — enregistre pour valider'); }
  if (!S.sub.bsel) { if ((S.sub.bdraft[k] || []).length) { S.sub.bsel = k; App.render(); } return; }
  if (S.sub.bsel !== k) { snap(); movePk(S.sub.bsel, k, m); } S.sub.bsel = null; App.render(); };
/* glisser-déposer (souris et doigt) : marche aussi hors du mode déplacement, qui s'ouvre tout seul */
let drag = null, lastDrop = 0;
const justDragged = () => Date.now() - lastDrop < 400;
const pkAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && (el.closest('[data-drop]') || el.closest('.pages .pk[data-f]')); };
const clearOver = () => document.querySelectorAll('.pages .over, .bdrop.over').forEach(e => e.classList.remove('over'));
const dragStart = () => { if (!drag || drag.on) return; drag.on = true; const r = drag.el.getBoundingClientRect();
  const gh = drag.el.cloneNode(true); gh.className += ' pkghost'; gh.removeAttribute('data-act'); gh.style.width = r.width + 'px'; gh.style.height = r.height + 'px'; document.body.appendChild(gh); drag.gh = gh; drag.ox = drag.x - r.left; drag.oy = drag.y - r.top;
  drag.el.classList.add('sel'); document.body.classList.add('pkdragging'); dragMove(drag.x, drag.y); try { navigator.vibrate?.(15); } catch {}
  const loop = () => { if (!drag || !drag.on) return; const y = drag.y, H = innerHeight; if (y < 90) scrollBy(0, -Math.ceil((90 - y) / 6)); else if (y > H - 90) scrollBy(0, Math.ceil((y - H + 90) / 6)); requestAnimationFrame(loop); }; requestAnimationFrame(loop); };
const dragMove = (x, y) => { drag.x = x; drag.y = y; if (!drag.on) return; drag.gh.style.transform = `translate(${x - drag.ox}px,${y - drag.oy}px) rotate(-3deg) scale(1.06)`;
  const t = pkAt(x, y); clearOver(); if (t && t !== drag.el) t.classList.add('over'); };
const dragEnd = async (x, y) => { const d = drag; drag = null; clearTimeout(d.tm); if (!d.on) return; d.gh.remove(); document.body.classList.remove('pkdragging'); d.el.classList.remove('sel'); clearOver(); lastDrop = Date.now();
  const t = pkAt(x, y); if (!t || t === d.el) return;
  const b = curB(); if (!b) return; const fresh = !(S.sub.bedit === b.id && S.sub.bdraft); if (fresh) startEdit();
  snap();
  if (t.dataset.drop === 'side') { const ids = [...new Set((S.sub.bdraft[d.k] || []).map(e => e[0] + '|' + e[1]))]; rmKey(S.sub.bdraft, d.k); S.sub.bsd = [...new Set([...(S.sub.bsd || []), ...ids])]; App.toast('Posée à côté — enregistre pour valider'); }
  else if (t.dataset.drop === 'rm') { const ids = rmKey(S.sub.bdraft, d.k); S.sub.brm = [...new Set([...(S.sub.brm || []), ...ids])]; App.toast('Retirée — enregistre pour valider'); }
  else { const m = S.sub.bmode || 'insert'; movePk(d.k, t.dataset.f + '.' + t.dataset.s, ['swap', 'stack'].includes(m) ? m : 'insert'); }
  S.sub.bsel = null; App.render(); if (fresh) App.toast('Carte déplacée — clique sur « Enregistrer » quand tu as fini'); };
document.addEventListener('pointerdown', e => { if (e.button > 0 || drag) return; const el = e.target.closest && e.target.closest('.pages .pk[data-f]:not(.empty-pk)');
  if (!el || el.closest('.robin, #mbox') || e.target.closest('.zb')) return;
  drag = {el, k:el.dataset.f + '.' + el.dataset.s, x:e.clientX, y:e.clientY, x0:e.clientX, y0:e.clientY, touch:e.pointerType !== 'mouse', on:false};
  if (drag.touch) drag.tm = setTimeout(dragStart, 320); });
document.addEventListener('pointermove', e => { if (!drag) return; const far = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
  if (!drag.on) { if (drag.touch) { if (far > 10) { clearTimeout(drag.tm); drag = null; } return; } if (far > 6) dragStart(); }
  if (drag) dragMove(e.clientX, e.clientY); });
document.addEventListener('touchmove', e => { if (drag && drag.on) { e.preventDefault(); const t = e.touches[0]; if (t) dragMove(t.clientX, t.clientY); } }, {passive:false});
document.addEventListener('pointerup', e => { if (drag) dragEnd(e.clientX, e.clientY); });
document.addEventListener('touchend', e => { if (drag && drag.on) { const t = e.changedTouches[0]; dragEnd(t.clientX, t.clientY); } });
document.addEventListener('pointercancel', () => { if (drag && !drag.on) { clearTimeout(drag.tm); drag = null; } });
document.addEventListener('click', e => { if (justDragged() && e.target.closest && e.target.closest('.pages')) { e.stopPropagation(); e.preventDefault(); } }, true);
document.addEventListener('dragstart', e => { if (e.target.closest && e.target.closest('.pages')) e.preventDefault(); });
document.addEventListener('contextmenu', e => { if (drag || (e.target.closest && e.target.closest('.pages .pk'))) e.preventDefault(); });
/* empiler les doublons d'une carte dans une case (les cases vidées sont resserrées) */
const posOf = (k, P) => { const [f, j] = k.split('.').map(Number); return f * P + j; };
const keyOf = (n, P) => Math.floor(n / P) + '.' + (n % P);
const dupInfo = (D, k, P) => { const e0 = (D[k] || [])[0]; if (!e0) return {have:0, avail:0}; const l0 = lineOf(e0[0], e0[1]); const p0 = l0?.p;
  let have = 0, avail = 0; Object.entries(D).forEach(([kk, es]) => es.forEach(e => { const l = lineOf(e[0], e[1]); if (!l || l.p !== p0) return; if (kk === k) have += e[2] || 1; else avail += e[2] || 1; })); return {have, avail, p0}; };
function stackInto(D, k, want, P){
  const {have, p0} = dupInfo(D, k, P); let need = Math.max(0, want - have); const emptied = [];
  const keys = Object.keys(D).filter(kk => kk !== k).sort((a, b) => posOf(b, P) - posOf(a, P)); // depuis la fin du classeur
  for (const kk of keys) { if (!need) break; const es = D[kk].map(e => [...e]);
    for (let i = es.length - 1; i >= 0 && need; i--) { const l = lineOf(es[i][0], es[i][1]); if (!l || l.p !== p0) continue;
      while (es[i][2] > 0 && need) { es[i][2]--; need--; const t = D[k].find(y => y[0] === es[i][0] && y[1] === es[i][1]); if (t) t[2]++; else D[k].push([es[i][0], es[i][1], 1]); } }
    const left = es.filter(e => e[2] > 0); if (left.length) D[kk] = left; else { delete D[kk]; emptied.push(posOf(kk, P)); } }
  // resserre : chaque case vidée est comblée par les suivantes
  emptied.sort((a, b) => b - a).forEach(pe => { const nd = {}; Object.entries(D).forEach(([kk, es]) => { const n = posOf(kk, P); nd[keyOf(n > pe ? n - 1 : n, P)] = es; }); Object.keys(D).forEach(x => delete D[x]); Object.assign(D, nd); });
}
App.act.bPkMenu = el => { const g = S.sub.cg; const b = curB(); if (!b) return; const P = b.fmt || 9; const k = el.dataset.f + '.' + el.dataset.s;
  const D = isCustom(b) ? fullPk(g, b, bSetOf(g)) : autoPk(g, b, bSetOf(g)); const di = dupInfo(D, k, P); const c = App.card(g, el.dataset.p) || {id:+el.dataset.p, n:''};
  App.modal(`<div class="row" style="flex-wrap:nowrap;gap:12px;align-items:flex-start"><div style="width:90px;flex:none">${App.thumb(g, c.id, c.n)}</div><div><h2 style="margin:0 0 4px">${esc(c.n)}</h2><p class="mute">${faceName(b, +el.dataset.f)} · case ${+el.dataset.s + 1} · ${di.have} exemplaire(s) dans cette case</p></div></div>
  ${di.avail ? `<div class="card" style="margin:12px 0"><b>Empiler les doublons dans cette case</b><p class="mute" style="margin:4px 0 8px">Tu as ${di.avail} autre(s) exemplaire(s) de cette carte ailleurs dans le classeur. Les cases libérées sont resserrées.</p>
  <div class="row"><label style="margin:0">Nombre de cartes dans la pile<input id="stN" type="number" min="${di.have}" max="${di.have + di.avail}" value="${di.have + di.avail}" style="width:90px"></label><button class="b p" id="stGo">Empiler</button></div></div>` : '<p class="mute" style="margin:12px 0">Pas d’autre exemplaire de cette carte dans ce classeur.</p>'}
  <div class="row"><button class="b" data-act="cardInfo" data-g="${g}" data-p="${c.id}">Voir la fiche de la carte</button><button class="b" id="stMv">Déplacer des cartes à la main</button><button class="b" id="stSd">Mettre à côté du classeur</button><button class="b d" id="stRm">Retirer du classeur</button></div>`);
  $('#stMv').onclick = () => { App.close(); App.act.bCustom(); };
  $('#stSd').onclick = async () => { App.close(); const ids = [...new Set((D[k] || []).map(e => e[0] + '|' + e[1]))]; await setSide(b, ids, true); App.render(); App.toast('Carte posée à côté du classeur'); };
  $('#stRm').onclick = async () => { const n = sum((D[k] || []).map(e => { const l = lineOf(e[0], e[1]); return l ? l.q || 1 : 0; }));
    App.close(); if (!await App.confirm(`Retirer cette carte du classeur « ${b.name} »${n > 1 ? ` (${n} exemplaires)` : ''} ? Elle reste dans ta collection, dans « Cartes pas encore rangées ».`, 'Retirer')) return;
    const ids = rmKey(D, k); const ex = await persistRm(b, ids) || b.ex || [];
    const bs = (S.prof?.binders || []).map(x => x.id === b.id ? {...x, ex, ...(isCustom(b) ? {pk:D} : {})} : x); await App.saveProf({binders:bs}); App.render(); App.toast('Carte retirée du classeur'); };
  if ($('#stGo')) $('#stGo').onclick = async () => { const n = Math.max(di.have, Math.min(di.have + di.avail, +$('#stN').value || 0)); stackInto(D, k, n, P);
    S.sub.bdraft = D; S.sub.bedit = b.id; App.close(); await App.act.bSave(); App.toast(n + ' exemplaires empilés'); };
};
function pocketModal(g, f, sl, q=''){
  const b = curB(); if (!b || !S.sub.bdraft) return; const k = f + '.' + sl; const D = S.sub.bdraft;
  const es = (D[k] || []).map(([d, lid, n]) => ({d, lid, n:n || 1, l:lineOf(d, lid)})).filter(x => x.l);
  const pl = placed(g, D); const nq = norm(q);
  const cands = App.lines(g).filter(l => !l.s).map(l => ({l, rest:(l.q || 0) - (pl[l.doc + '|' + l.lid] || 0), c:App.card(g, l.p)}))
    .filter(x => x.rest > 0 && (!nq || norm((x.c?.n || x.l.n) + ' ' + App.setOf(g, x.l.p, x.l.e)).includes(nq)))
    .sort((a, b2) => App.cardOrder(a.c || {n:a.l.n, id:a.l.p}, b2.c || {n:b2.l.n, id:b2.l.p})).slice(0, 60);
  const nm = l => esc(App.card(g, l.p)?.n || l.n);
  App.modal(`<h2>${faceName(b, f)} · case ${sl + 1}</h2>
  ${es.length ? `<div class="list">${es.map((x, i) => `<div class="li">${App.thumb(g, x.l.p, x.l.n, 'sm', x.l.l)}<span class="t"><b>${nm(x.l)}</b><small>${esc(App.setOf(g, x.l.p, x.l.e))} · ${esc(x.l.l || '')} ${esc(x.l.c || '')}</small></span><span class="row" style="gap:4px;flex:none"><button class="b s" data-pm="${i}" data-d="-1">−</button><b style="min-width:26px;text-align:center">${x.n}</b><button class="b s" data-pm="${i}" data-d="1">+</button></span></div>`).join('')}</div>
  <div class="row" style="margin:8px 0 14px"><button class="b" id="pkClr">Vider la case</button><button class="b d" id="pkRm">Retirer du classeur</button>${(() => { const di = dupInfo(D, k, b.fmt || 9); return di.avail ? `<label style="margin:0">Pile de<input id="pkStN" type="number" min="${di.have}" max="${di.have + di.avail}" value="${di.have + di.avail}" style="width:70px"></label><button class="b" id="pkSt">Empiler les doublons ici</button>` : ''; })()}</div>` : '<p class="mute">Case vide.</p>'}
  <h3>Ajouter une carte pas encore placée</h3><input id="pkS" placeholder="Rechercher" value="${esc(q)}" style="width:100%;margin-bottom:8px">
  <div class="list" style="max-height:42vh;overflow:auto">${cands.map((x, i) => `<button class="li" data-pa="${i}">${App.thumb(g, x.l.p, x.l.n, 'sm', x.l.l)}<span class="t"><b>${nm(x.l)}</b><small>${esc(App.setOf(g, x.l.p, x.l.e))} · ${esc(x.l.l || '')} · ${x.rest} à placer</small></span></button>`).join('') || '<div class="empty">Toutes tes cartes correspondantes sont déjà placées.</div>'}</div>
  <p class="mute" style="font-size:13px;margin-top:8px">Les changements sont enregistrés quand tu cliques sur « Enregistrer la disposition ».</p>`);
  const redo = () => { App.render(); pocketModal(g, f, sl, $('#pkS')?.value || ''); };
  const setEs = list => { if (list.length) D[k] = list; else delete D[k]; };
  $$('#mbody [data-pm]').forEach(bt => bt.onclick = () => { const i = +bt.dataset.pm, d = +bt.dataset.d; const x = es[i];
    if (d > 0 && ((x.l.q || 0) - (pl[x.d + '|' + x.lid] || 0)) <= 0) return App.toast('Tu n’as pas d’autre exemplaire de cette carte à placer');
    const list = es.map(y => [y.d, y.lid, y.n]); list[i][2] += d; setEs(list.filter(y => y[2] > 0)); redo(); });
  if ($('#pkSt')) $('#pkSt').onclick = () => { const di = dupInfo(D, k, b.fmt || 9); stackInto(D, k, Math.max(di.have, Math.min(di.have + di.avail, +$('#pkStN').value || 0)), b.fmt || 9); redo(); };
  const clr = $('#pkClr'); if (clr) clr.onclick = () => { snap(); setEs([]); redo(); };
  const prm = $('#pkRm'); if (prm) prm.onclick = () => { snap(); const ids = rmKey(D, k); S.sub.brm = [...new Set([...(S.sub.brm || []), ...ids])]; App.close(); App.render(); App.toast('Retirée — enregistre pour valider'); };
  $$('#mbody [data-pa]').forEach(bt => bt.onclick = () => { const x = cands[+bt.dataset.pa]; const list = es.map(y => [y.d, y.lid, y.n]);
    const j = list.findIndex(y => y[0] === x.l.doc && y[1] === x.l.lid); if (j >= 0) list[j][2]++; else list.push([x.l.doc, x.l.lid, 1]); setEs(list); redo(); });
  let tm; $('#pkS').oninput = e => { clearTimeout(tm); tm = setTimeout(() => { pocketModal(g, f, sl, e.target.value); const i = $('#pkS'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); };
}
const tips = (b, used, cap) => {
  const tp = [];
  tp.push(`Le plan utilise ${used} face(s) sur ${cap} disponibles${cap > used ? `, il te reste ${cap - used} face(s) pour les prochaines sorties` : ''}.`);
  if (b.sort === 'value') tp.push((b.valPos || 'mid') === 'mid' ? 'Les cartes les plus chères sont placées au milieu du classeur et au centre des pages, là où elles subissent le moins de frottements et de chocs.' : b.valPos === 'start' ? 'Les cartes les plus chères ouvrent le classeur, puis la valeur diminue page après page.' : 'La valeur augmente page après page : les cartes les plus chères ferment le classeur.');
  if (b.sort === 'color') tp.push('Les couleurs sont calculées chaque nuit à partir de l’illustration des cartes de ta collection : une carte ajoutée aujourd’hui sera classée demain.');
  if (b.sort === 'artist') tp.push('Chaque illustrateur commence sur une nouvelle page (si l’option est cochée). Les cartes dont l’illustrateur n’est pas encore connu sont regroupées à la fin.');
  if (b.sort === 'crew') tp.push('Chaque équipage commence sur une nouvelle page, et les équipages alliés se suivent (Chapeau de paille, Supernovas, Roux, Barbe Blanche, Révolutionnaires…), pour feuilleter le classeur comme l’histoire.');
  if (b.sort === 'dex' || b.sort === 'ptype') tp.push('Les dresseurs, objets et énergies sont regroupés à la fin.');
  if (b.sort === 'master') tp.push('Les cases en pointillés sont réservées aux cartes qui te manquent : laisse-les vides pour voir ce qu’il te reste à trouver.');
  if (b.ds !== false) tp.push('En recto-verso, une double page ouverte montre le verso d’une feuille et le recto de la suivante.');
  if ((b.fmt || 9) >= 12) tp.push('Les pages de 12 ou 16 cases sont pratiques pour les gros sets, mais garde tes cartes de valeur dans un classeur de 9 cases, mieux protégées.');
  return tp.map(esc).join('<br>');
};
App.act.bSet = async el => {
  const k = el.dataset.k; const bs = (S.prof?.binders || []).map(x => ({...x})); const b = bs.find(x => x.id === S.sub.bid); if (!b && k !== 'bset') return;
  if (k === 'bset') { S.sub.bset = el.value; return App.render(); }
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (k === 'fmt' || k === 'sheets') v = Math.max(1, +v || 1); if (k === 'ds') v = v === '1';
  if (['sort', 'valPos', 'src', 'fmt', 'newPage', 'dupApart'].includes(k) && isCustom(b)) {
    if (!await App.confirm('Changer ce réglage refait le rangement automatique : ta disposition personnalisée sera effacée.', 'Changer')) return App.render();
    b.custom = false; b.pk = null; if (b.sort === 'manual') b.sort = 'set'; }
  b[k] = v; if (k === 'sort2' && !v) { b.sort3 = ''; b.sort4 = ''; } if (k === 'sort3' && !v) b.sort4 = ''; if (k === 'sort' && [b.sort2, b.sort3, b.sort4].includes(v)) { b.sort2 = ''; b.sort3 = ''; b.sort4 = ''; }
  await App.saveProf({binders:bs}); App.render();
};
App.act.bAssign = async () => {
  const g = S.sub.cg; const bs = S.prof?.binders || []; const b = bs.find(x => x.id === S.sub.bid); const set = S.sub.bset || S.cat[g].expOrder[0];
  const ids = new Set(); planItems(g, b, set).forEach(s => s.xs.forEach(x => x.l && ids.add(x.l.doc + '|' + x.l.lid)));
  if (!ids.size || !await App.confirm(`Ranger ${ids.size} ligne(s) de cartes dans « ${b.name} » ?`, 'Ranger')) return;
  const docs = {}; ids.forEach(k => { const [d, lid] = k.split('|'); (docs[d] = docs[d] || []).push(lid); });
  for (const d in docs) { const doc = S.coll[d]; const items = {...doc.items}; docs[d].forEach(lid => items[lid] = {...items[lid], bd:b.id}); S.coll[d] = {...doc, items}; await App.Store.set(App.uPath(S.me, 'coll/' + d), S.coll[d]); }
  const nb = bs.map(x => x.id === b.id ? {...x, src:'binder'} : x); await App.saveProf({binders:nb}); App.toast('Cartes rangées'); App.render();
};
App.act.bEdit = () => { const bs = S.prof?.binders || []; const b = bs.find(x => x.id === S.sub.bid);
  App.modal(`<h2>Renommer</h2><form id="beF" class="form"><label class="full">Nom<input name="n" value="${esc(b.name)}" maxlength="40" required></label><button class="b p full">${t('Enregistrer')}</button></form>`);
  $('#beF').onsubmit = async e => { e.preventDefault(); const n = String(new FormData(e.target).get('n')).trim(); App.close(); await App.saveProf({binders:bs.map(x => x.id === b.id ? {...x, name:n} : x)}); App.render(); }; };
App.act.bDel = async () => { if (!await App.confirm('Supprimer ce classeur ? Les cartes restent dans ta collection.', t('Supprimer'))) return;
  await App.saveProf({binders:(S.prof?.binders || []).filter(x => x.id !== S.sub.bid)}); S.sub.bid = null; App.render(); };
App.act.bPdf = () => {
  const g = S.sub.cg; const b = (S.prof?.binders || []).find(x => x.id === S.sub.bid); const set = S.sub.bset || S.cat[g].expOrder[0];
  const bb = b.sort === 'manual' ? {...b, sort:'set'} : b; const faces = isCustom(b) ? facesFromPk(g, bb, fullPk(g, bb, set)) : layout(bb, planItems(g, bb, set)); const [cols, rows] = FMTS[b.fmt || 9];
  const {jsPDF} = window.jspdf || {}; if (!jsPDF) return App.toast('Export PDF indisponible hors ligne');
  const doc = new jsPDF({unit:'mm', format:'a4'}); const W = 210, M = 12; const cw = (W - 2 * M) / cols, ch = Math.min(cw * 88 / 63, 120 / rows);
  faces.forEach((f, i) => { if (i % 2 === 0 && i) doc.addPage(); const y0 = (i % 2) * 140 + 14;
    doc.setFontSize(12); doc.setFont(undefined, 'bold'); doc.text(`${b.name} – ${faceName(b, i)}${f.label ? ' – ' + f.label : ''}`, M, y0);
    doc.setFont(undefined, 'normal');
    for (let j = 0; j < (b.fmt || 9); j++) { const x = f.slots[j]; const cx = M + (j % cols) * cw, cy = y0 + 4 + Math.floor(j / cols) * ch;
      doc.setLineDashPattern(x && x.miss ? [1.5, 1.5] : [], 0); doc.rect(cx + 1, cy + 1, cw - 2, ch - 2);
      if (x) { doc.setFontSize(7); doc.text(String(j + 1), cx + 2.5, cy + 4.5); doc.setFontSize(8.5); doc.text(doc.splitTextToSize((x.q > 1 ? x.q + '× ' : '') + App.baseName(x.c.n), cw - 6).slice(0, 4), cx + 3, cy + 9); doc.setFontSize(7); doc.text(`${x.c.nr || ''}${x.miss ? ' (manquante)' : ''}`, cx + 3, cy + ch - 4); } }
  });
  App.download(b.name + ' - plan.pdf', doc.output('blob'));
};
}
