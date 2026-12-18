/* DeckVault – collection, prix, wishlist, échanges, classeurs, extensions, import, alertes */
{
const {$, $$, esc, t, money, GAMES, sum, today, norm} = App; const S = App.S;
S.sub.cg = S.sub.cg || null; S.sub.cv = App.LS.get('dv_cview', 'grid'); S.sub.ct = S.sub.ct || 'cards'; S.sub.cq = ''; S.sub.cs = S.sub.cs || 'val'; S.sub.cb = ''; S.sub.cl = ''; S.sub.cn = 200;

const curGame = () => { const gl = App.gameList(); if (!S.sub.cg || !gl.includes(S.sub.cg)) S.sub.cg = gl[0]; return S.sub.cg; };
const need = g => { if (S.cat[g]) return true; App.loadCat(g).then(() => App.rerender()).catch(() => { S.sub.catErr = g; App.rerender(); }); return false; };
App.need = need;
const loadingBox = g => S.sub.catErr === g ? `<div class="empty">Le catalogue ${esc(GAMES[g].name)} n’a pas pu être chargé. Vérifie ta connexion.</div>` : `<div class="empty">Chargement du catalogue ${esc(GAMES[g].name)} <span id="prog-${g}"></span>…</div>`;
const chips = l => [l.l, l.c, l.f && l.f !== 'Normale' ? l.f : '', l.gr ? `${l.gr.co} ${l.gr.no}` : '', l.t ? `${l.t} à l’échange` : ''].filter(Boolean).map(x => `<span class="chip">${esc(x)}</span>`).join(' ');

/* ---------- vue Collection ---------- */
App.views.collection = () => {
  const g = curGame(); const tab = S.sub.ct;
  const gtabs = App.gameList().map(k => `<button class="tab ${k === g ? 'on' : ''}" data-act="cGame" data-g="${k}">${esc(GAMES[k].name)}</button>`).join('');
  const sub = [['cards', t('Cartes')], ['sealed', t('Scellé')], ['sets', t('Extensions')], ['wish', t('Wishlist')], ['trade', t('Échanges')], ['binders', t('Classeurs')], ['alerts', t('Alertes de prix')]]
    .map(([k, l]) => `<button class="tab ${k === tab ? 'on' : ''}" data-act="cTab" data-t="${k}">${l}</button>`).join('');
  const ok = need(g); if (ok && !S._lf?.[g]) setTimeout(() => App.fixLangs(g), 0);
  const v = ok ? App.collValue(g) : 0, cost = ok ? App.collCost(g) : 0;
  const lines = App.lines(g);
  const head = `${App.pageHero({kick:`${esc(GAMES[g].name)} · ${sum(lines.filter(l => !l.s).map(l => l.q || 0))} cartes · ${sum(lines.filter(l => l.s).map(l => l.q || 0))} scellés`, big:ok ? money(v) : '…', sub:cost ? `Payé ${money(cost)} · plus-value ${money(v - cost, {sign:true})}` : '', art:ok ? App.topArt(lines) : []})}
  <div class="tabs">${gtabs}</div><div class="tabs">${sub}</div>`;
  if (!ok) return head + loadingBox(g);
  const body = {cards:viewCards, sealed:viewCards, sets:viewSets, wish:viewWish, trade:viewTrade, alerts:viewAlerts, binders:App.viewBinders}[tab](g);
  return head + body;
};
App.act.cGame = el => { S.sub.cg = el.dataset.g; S.sub.cn = 200; S.sub.bid = null; S.sub.bset = null; App.render(); };
App.act.cTab = el => { S.sub.ct = el.dataset.t; S.sub.cn = 200; S.sub.bid = null; App.render(); };

function viewCards(g){
  const sealed = S.sub.ct === 'sealed';
  let L = App.lines(g).filter(l => !!l.s === sealed);
  const q = norm(S.sub.cq); if (q) { const ws = q.split(' ').filter(Boolean); // noms anglais ou français, extension, chaque mot compte
    L = L.filter(l => { const c = App.card(g, l.p); const t = norm((c?.n || l.n) + ' ' + App.expName(g, l.e)) + ' ' + App.frOf(g, c); return ws.every(w => t.includes(w)); }); }
  if (S.sub.cb) L = L.filter(l => (l.bd || '') === S.sub.cb);
  if (S.sub.cl) L = L.filter(l => l.l === S.sub.cl);
  const arch = l => { if (l.g === 'onepiece' && App.opCrew) { const c = App.card(l.g, l.p); const k = c && App.opCrew(c); return k ? String(k.i).padStart(4, '0') + ' ' + (k.label || '') : '~'; } return '~' + norm(App.baseName(l.n || '')); };
  const srt = {arch:(a, b) => arch(a).localeCompare(arch(b)) || (App.unit(b.g, b) ?? -1) - (App.unit(a.g, a) ?? -1), val:(a, b) => (App.unit(b.g, b) ?? -1) - (App.unit(a.g, a) ?? -1) || App.lineVal(b) - App.lineVal(a), rar:(a, b) => App.rarRank(App.rarOf(a.g, b.p)) - App.rarRank(App.rarOf(a.g, a.p)) || App.lineVal(b) - App.lineVal(a), qty:(a, b) => (qtyOf[b.g + b.p] || 0) - (qtyOf[a.g + a.p] || 0) || (b.q || 0) - (a.q || 0) || App.lineVal(b) - App.lineVal(a), name:(a, b) => (a.n || '').localeCompare(b.n || ''), date:(a, b) => (b.ts || 0) - (a.ts || 0) || (b.d || '').localeCompare(a.d || '') || String(b.lid).localeCompare(String(a.lid)), set:(a, b) => (b.e - a.e) || (a.n || '').localeCompare(b.n || '')}[S.sub.cs];
  const qtyOf = {}; App.lines(g).forEach(l => { qtyOf[l.g + l.p] = (qtyOf[l.g + l.p] || 0) + (l.q || 0); }); // même carte sur plusieurs lignes (langues, états) : total
  L.sort(srt);
  const binders = S.prof?.binders || [];
  const shown = L.slice(0, S.sub.cn);
  return `<div class="row" style="margin:6px 0 10px"><button class="b p" data-act="addCard" data-s="${sealed ? 1 : ''}">+ ${t('Ajouter')}</button>${sealed ? '' : `<button class="b" data-act="bulkAdd">Ajout par extension</button><button class="b" data-act="importCsv">${t('Importer')} CSV</button>`}<button class="b" data-act="cTab" data-t="binders">${t('Classeurs')}</button></div>
  <div class="filters"><div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" placeholder="Filtrer ma collection" value="${esc(S.sub.cq)}" data-inp="cFilter" aria-label="Filtrer ma collection"></div>
  <label>Trier<select data-chg="cSort">${[['val','Valeur (à l’unité)'],['rar','Rareté'],['arch','Archétype (équipage)'],['qty','Nombre d’exemplaires'],['name','Nom'],['date','Ajout récent'],['set','Extension']].map(([k, l]) => `<option value="${k}" ${S.sub.cs === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Classeur<select data-chg="cBinder"><option value="">Tous</option>${binders.map(b => `<option value="${esc(b.id)}" ${S.sub.cb === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
  <label>Langue<select data-chg="cLang"><option value="">Toutes</option>${App.langOpts(S.sub.cl)}</select></label></div>
  <div class="row sp" style="margin-bottom:8px"><span class="mute" style="font-size:14px">${L.length} ligne(s)</span><div class="seg"><button class="${S.sub.cv !== 'list' ? 'on' : ''}" data-act="cView" data-v="grid">Grille</button><button class="${S.sub.cv === 'list' ? 'on' : ''}" data-act="cView" data-v="list">Liste</button></div></div>
  <div class="${S.sub.cv === 'list' || S.prof?.noImg ? 'list' : 'cgrid'}" id="cList">${shown.map(l => S.sub.cv === 'list' || S.prof?.noImg ? lineRow(g, l) : gridItem(g, l)).join('') || `<div class="empty" style="grid-column:1/-1">${q ? 'Aucun résultat.' : sealed ? 'Aucun produit scellé. Ajoute tes boosters, displays et coffrets.' : 'Aucune carte ici pour l’instant.'}</div>`}</div>
  ${L.length > shown.length ? `<button class="b" style="margin-top:10px;width:100%" data-act="cMore">Afficher plus (${L.length - shown.length} restantes)</button>` : ''}
  <p class="mute" style="font-size:13px;margin-top:12px">Cote : prix « tendance » Cardmarket, ajusté selon l’état et la langue (coefficients réglables dans ton profil). Les prix d’un produit Cardmarket ne distinguent pas l’état ni la langue.</p>`;
}
const lineRow = (g, l) => { const c = App.card(g, l.p); const u = App.unit(g, l);
  return `<button class="li" data-act="editLine" data-doc="${esc(l.doc)}" data-lid="${esc(l.lid)}">${App.thumb(g, l.p, c ? c.n : l.n, 'sm', l.l)}<span class="t"><b>${l.q > 1 ? `<span class="mute">${l.q}×</span> ` : ''}${esc(c ? c.n : l.n)}</b><small>${esc(App.setOf(g, l.p, l.e))}${c?.nr ? ' · ' + esc(c.nr) : ''} ${chips(l)}</small></span><span class="v">${money(u)}${l.q > 1 && u != null ? `<small class="mute" style="display:block">total ${money(u * l.q)}</small>` : ''}</span></button>`; };
App.lineRow = lineRow;
const gridItem = (g, l) => { const c = App.card(g, l.p); const u = App.unit(g, l); const nm = c ? c.n : l.n;
  return `<button class="ccard" data-act="editLine" data-doc="${esc(l.doc)}" data-lid="${esc(l.lid)}">${S.prof?.noImg ? '' : `<span class="zb" data-act="zoomCard" data-g="${g}" data-p="${l.p}" role="button" aria-label="Voir l’image en grand" title="Voir en grand">⤢</span>`}${App.thumb(g, l.p, nm, '', l.l)}${App.gradeBadge(l)}${l.q > 1 ? `<span class="qty">×${l.q}</span>` : ''}<b>${esc(App.baseName(nm))}</b><small class="mute">${esc(App.setOf(g, l.p, l.e))}${(() => { const r = App.rarOf(g, l.p); return r ? ' · ' + esc(r) : ''; })()}${l.l ? ' · ' + esc(l.l) : ''}${l.c && l.c !== 'NM' ? ' · ' + esc(l.c) : ''}${l.gr ? ' · ' + esc(l.gr.co + ' ' + l.gr.no) : ''}</small><span class="val">${money(u)}${l.q > 1 && u != null ? `<small>total ${money(u * l.q)}</small>` : ''}</span></button>`; };
App.gridItem = gridItem;
App.act.cView = el => { S.sub.cv = el.dataset.v; App.LS.set('dv_cview', S.sub.cv); App.render(); };
App.act.cFilter = App.debounce(el => { S.sub.cq = el.value; S.sub.cn = 200; const l = $('#cList'); if (!l) return; const tmp = document.createElement('div'); tmp.innerHTML = viewCards(curGame()); l.replaceWith(tmp.querySelector('#cList')); $('[data-act=cMore]')?.remove(); const more = tmp.querySelector('[data-act=cMore]'); if (more) $('#cList').after(more); }, 200);
App.act.cSort = el => { S.sub.cs = el.value; App.render(); };
App.act.cBinder = el => { S.sub.cb = el.value; App.render(); };
App.act.cLang = el => { S.sub.cl = el.value; App.render(); };
App.act.cMore = () => { S.sub.cn += 300; App.render(); };

/* ---------- recherche dans le catalogue (modale) ---------- */
App.pickCard = (g, opt={}) => new Promise(resolve => {
  App.modal(`<h2>${esc(opt.title || 'Rechercher une carte')}</h2><div class="tabs" id="pkG">${(opt.games || [g]).map(k => `<button class="tab ${k === g ? 'on' : ''}" data-g="${k}">${esc(GAMES[k].name)}</button>`).join('')}</div>
  <div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="pkQ" type="search" placeholder="${opt.sealed ? 'Booster, display, coffret…' : 'Nom de la carte ou code (ex. OP09-001)'}" autocomplete="off"></div>
  <div class="res" id="pkR"><div class="empty">${S.cat[g] ? 'Tape au moins 2 lettres.' : 'Chargement du catalogue… <span id="prog-' + g + '"></span>'}</div></div>`);
  let cg = g; let alive = true;
  const run = () => { if (!alive) return; const q = $('#pkQ').value; const R = $('#pkR'); if (!R) return;
    if (!S.cat[cg]) { R.innerHTML = '<div class="empty">Chargement du catalogue…</div>'; App.loadCat(cg).then(run); return; }
    if (q.trim().length < 2) { R.innerHTML = '<div class="empty">Tape au moins 2 lettres.</div>'; return; }
    const res = App.search(cg, q, {sealed:opt.sealed, limit:60});
    R.innerHTML = res.map(c => { const pr = App.basePrice(cg, c.id); return `<button class="li" data-pid="${c.id}">${c.s ? '' : App.thumb(cg, c.id, c.n, 'sm')}<span class="t"><b>${esc(c.n)}</b><small>${esc(App.setOf(cg, c.id, c.e))}${c.nr ? ' · ' + esc(c.nr) : ''}${c.cat ? ' · ' + esc(c.cat) : ''}</small></span><span class="v">${money(pr)}</span></button>`; }).join('') || '<div class="empty">Aucune carte trouvée.</div>';
    $$('[data-pid]', R).forEach(b => b.onclick = () => { alive = false; resolve({g:cg, c:App.card(cg, b.dataset.pid)}); });
  };
  $('#pkQ').addEventListener('input', App.debounce(run, 180));
  $$('#pkG [data-g]').forEach(b => b.onclick = () => { cg = b.dataset.g; $$('#pkG .tab').forEach(x => x.classList.toggle('on', x === b)); run(); });
  if (!S.cat[g]) App.loadCat(g).then(run);
  const obs = new MutationObserver(() => { if ($('#modal').hidden) { alive = false; obs.disconnect(); resolve(null); } }); obs.observe($('#modal'), {attributes:true});
  setTimeout(() => $('#pkQ')?.focus(), 50);
});

/* ---------- ajout / édition d'une ligne de collection ---------- */
App.act.addCard = async el => {
  const g = curGame(); const r = await App.pickCard(g, {sealed:!!el.dataset.s, title:el.dataset.s ? 'Ajouter un produit scellé' : 'Ajouter une carte'}); if (!r) return;
  lineForm(r.g, r.c, null);
};
/* toutes les versions d'une carte (comme sur Cardmarket) */
App.showVersions = (g, c) => {
  const cat = S.cat[g]; const code = App.cardCode(c); const b = App.norm(App.baseName(c.n));
  const vs = cat.list.filter(x => code ? App.cardCode(x) === code : App.norm(App.baseName(x.n)) === b).sort((a, b2) => (b2.e - a.e) || (App.basePrice(g, a.id) ?? 1e9) - (App.basePrice(g, b2.id) ?? 1e9)).slice(0, 120);
  const own = {}; App.lines(g).forEach(l => { own[l.p] = (own[l.p] || 0) + (l.q || 0); });
  App.modal(`<h2>${esc(App.baseName(c.n))} : ${vs.length} version${vs.length > 1 ? 's' : ''}</h2><p class="mute">Chaque version a sa fiche et son prix Cardmarket. Touche une version pour la voir en détail.</p>
  <div class="cgrid">${vs.map(x => `<button class="ccard${x.id === c.id ? ' on' : ''}" data-act="cardInfo" data-g="${g}" data-p="${x.id}">${App.thumb(g, x.id, x.n)}${own[x.id] ? `<span class="qty">×${own[x.id]}</span>` : ''}<b>${esc((x.n.match(/\(V\.\d+\)/) || [''])[0] || 'Version unique')}</b><small class="mute">${esc(App.setOf(g, x.id, x.e))}</small><span class="val">${money(App.basePrice(g, x.id))}</span></button>`).join('')}</div>`);
};
/* changer la fiche Cardmarket d'une ligne (normale, alt, manga, coffret…) : prix et image suivent */
function versionPicker(g, c, l, lid){
  const cat = S.cat[g]; const code = App.cardCode(c); const b = App.norm(App.baseName(c.n));
  const vs = cat.list.filter(x => code ? App.cardCode(x) === code : App.norm(App.baseName(x.n)) === b).sort((a, b2) => (App.basePrice(g, a.id) ?? 1e9) - (App.basePrice(g, b2.id) ?? 1e9)).slice(0, 80);
  App.modal(`<h2>Quelle version as-tu ?</h2><p class="mute">${esc(App.baseName(c.n))} : chaque version a sa propre fiche Cardmarket et son propre prix. Choisis celle qui correspond à ta carte.</p>
  <div class="cgrid">${vs.map(x => `<button class="ccard${x.id === c.id ? ' on' : ''}" data-v="${x.id}">${App.thumb(g, x.id, x.n)}<b>${esc((x.n.match(/\(V\.\d+\)/) || [''])[0] || 'Version unique')}</b><small class="mute">${esc(App.setOf(g, x.id, x.e))}</small><span class="val">${money(App.basePrice(g, x.id))}</span></button>`).join('')}</div>`);
  $$('#mbody [data-v]').forEach(bt => bt.onclick = async () => { const nc = App.card(g, bt.dataset.v); if (!nc || nc.id === c.id) return App.close();
    const {lid:_l, doc:_d, g:_g, e:_e, ...rest} = l; App.close();
    await App.saveLine(g, c.e, lid, null); await App.saveLine(g, nc.e, lid, {...rest, p:nc.id, n:nc.n});
    App.toast('Version changée : ' + money(App.basePrice(g, nc.id))); });
}
function lineForm(g, c, l, doc, lid){
  const isNew = !l; l = l || {p:c.id, n:c.n, q:1, l:S.prof?.deflang || 'FR', c:'NM', f:'Normale', d:today(), s:c.s ? 1 : 0};
  if (isNew && !c.s) { const al = App.langsFor(g, c); if (!al.includes(l.l)) l = {...l, l:al[0]}; }
  const binders = S.prof?.binders || [];
  const pr = App.priceArr(g, c.id);
  App.modal(`<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:12px"><div style="width:86px;flex:none">${App.thumb(g, c.id, c.n, '', l.l)}${!isNew && !c.s ? `<button type="button" class="b" id="lnVer" style="width:100%;margin-top:6px;padding:4px;font-size:12px">Changer de version</button>` : ''}${g === 'onepiece' || g === 'pokemon' ? `<button type="button" class="b" id="lnImg" style="width:100%;margin-top:6px;padding:4px;font-size:12px">Changer l’image</button>` : ''}${!isNew && !c.s ? `<button type="button" class="b" id="lnBd" style="width:100%;margin-top:6px;padding:4px;font-size:12px">📁 Classeur</button>` : ''}</div><div><h2>${esc(c.n)}</h2><p class="mute">${esc(GAMES[g].name)} · ${esc(App.setOf(g, c.id, c.e))}${c.nr ? ' · ' + esc(c.nr) : ''}</p>${App.expHint(g, c.e, c.id) ? `<p class="mute" style="font-size:13px">${esc(App.expHint(g, c.e, c.id))}</p>` : ''}</div></div>
  <div class="cm" style="margin-bottom:12px"><div><b>${money(pr?.trend)}</b><span>tendance</span></div><div><b>${money(pr?.low)}</b><span>prix bas</span></div><div><b>${money(pr?.avg30)}</b><span>moy. 30 j</span></div>${pr?.trendf ? `<div><b>${money(pr.trendf)}</b><span>foil / reverse</span></div>` : ''}</div>
  <form id="lnF" class="form">
   <label>Quantité<input name="q" type="number" min="1" step="1" value="${l.q}" required></label>
   ${c.s ? '' : `<label>Langue<select name="l">${App.langOpts(l.l, [...new Set([...App.langsFor(g, c), ...(isNew || !l.l ? [] : [l.l])])])}</select></label>
   <label>État<select name="c">${App.CONDS.map(([k, n]) => `<option value="${k}" ${l.c === k ? 'selected' : ''}>${k} – ${n}</option>`).join('')}</select></label>
   <label>Version / finition<select name="f">${App.FINISH.map(x => `<option ${l.f === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`}
   <label>Prix d’achat (unité, €)<input name="b" type="number" min="0" step="0.01" value="${l.b ?? ''}" inputmode="decimal"></label>
   <label>Classeur<select name="bd"><option value="">Aucun</option>${binders.map(b => `<option value="${esc(b.id)}" ${l.bd === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
   ${c.s ? '' : `<label>À l’échange (quantité)<input name="t" type="number" min="0" step="1" value="${l.t || 0}"></label>
   <details class="full card"><summary style="font-weight:700;cursor:pointer;min-height:32px">Carte gradée${l.gr ? ' · ' + esc(l.gr.co + ' ' + l.gr.no) : ''}</summary><div class="form" style="margin-top:10px">
    <label>Société<select name="gco"><option value="">Non gradée</option>${App.GRADERS.map(x => `<option ${l.gr?.co === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label>Note<input name="gno" value="${esc(l.gr?.no || '')}" placeholder="10, 9.5…"></label>
    <label>Valeur estimée (€)<input name="gv" type="number" min="0" step="0.01" value="${l.gr?.v ?? ''}"></label>
    <label class="row full" style="font-weight:600"><input type="checkbox" name="gbadge" ${l.gr?.badge === false ? '' : 'checked'} style="width:22px;min-height:22px"> Afficher le petit cadre de gradation sur l’image</label></div><p class="mute" style="font-size:13px;margin:8px 0 0">Cardmarket ne publie pas de cote pour les cartes gradées : indique ta propre estimation.</p></details>`}
   <label>Valeur manuelle (remplace la cote, €)<input name="v" type="number" min="0" step="0.01" value="${l.v ?? ''}"></label>
   <label class="full">Note<input name="o" value="${esc(l.o || '')}" maxlength="200"></label>
   <div class="row full"><button class="b p">${isNew ? t('Ajouter') : t('Enregistrer')}</button>${isNew ? '' : `<button type="button" class="b d" id="lnDel">${t('Supprimer')}</button>`}<a class="b" href="${App.cmUrl(g, c.id)}" target="_blank" rel="noopener">Voir sur Cardmarket</a></div>
  </form>`);
  if ($('#lnBd')) $('#lnBd').onclick = () => App.binderAddPick(g, doc, lid);
  if ($('#lnImg')) $('#lnImg').onclick = () => g === 'pokemon' ? App.pickPk(c.id) : App.pickImg(c.id);
  if ($('#lnVer')) $('#lnVer').onclick = () => versionPicker(g, c, l, lid);
  $('#lnF').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const n = k => { const v = f.get(k); return v === '' || v == null ? null : +v; };
    const nl = {...l, q:Math.max(1, n('q') || 1), b:n('b'), v:n('v'), bd:f.get('bd') || '', o:String(f.get('o') || '').trim()};
    if (!c.s) { nl.l = f.get('l'); nl.c = f.get('c'); nl.f = f.get('f'); nl.t = Math.min(nl.q, n('t') || 0); const co = f.get('gco'); nl.gr = co ? {co, no:String(f.get('gno') || ''), v:n('gv'), ...(f.get('gbadge') ? {} : {badge:false})} : null; }
    Object.keys(nl).forEach(k => (nl[k] == null || nl[k] === '') && delete nl[k]);
    App.close();
    if (isNew) { // carte déjà dans la collection : on demande s'il faut l'ajouter aux exemplaires existants ou à part
      const have = App.lines(g).filter(x => x.p === nl.p && !x.s);
      nl.ts = Date.now();
      let same = null;
      if (have.length) {
        const desc = x => [`×${x.q || 1}`, x.l, x.c, x.f && x.f !== 'Normale' ? x.f : '', x.gr ? x.gr.co + ' ' + x.gr.no : '', x.bd ? '📁 ' + ((S.prof?.binders || []).find(b => b.id === x.bd)?.name || 'classeur') : ''].filter(Boolean).join(' · ');
        const pick = await new Promise(ok => { App.modal(`<h2>Tu as déjà cette carte</h2><p class="mute">${esc(c.n)} est déjà dans ta collection. Tu ajoutes ${nl.q} exemplaire(s) (${esc([nl.l, nl.c].filter(Boolean).join(' · '))}${nl.gr ? ' · ' + esc(nl.gr.co + ' ' + nl.gr.no) : ''}).</p>
          <div class="list" style="margin:10px 0">${have.map((x, i) => `<button class="li" data-i="${i}" style="text-align:left"><span class="t"><b>Ajouter à cette ligne</b><small>${esc(desc(x))}</small></span><span>＋${nl.q}</span></button>`).join('')}</div>
          <div class="row"><button class="b p" id="dupApart">Ajouter à part (nouvelle ligne)</button><button class="b" id="dupNo">Annuler</button></div>`);
          document.querySelectorAll('#mbody [data-i]').forEach(b => b.onclick = () => { App.close(); ok(have[+b.dataset.i]); });
          document.getElementById('dupApart').onclick = () => { App.close(); ok('apart'); };
          document.getElementById('dupNo').onclick = () => { App.close(); ok(null); }; });
        if (!pick) return;
        if (pick !== 'apart') same = pick; }
      if (same) { const {lid:sl, doc:sd, g:_g, e:_e, ...rest} = same; await App.saveLine(g, c.e, sl, {...rest, q:(rest.q || 0) + nl.q, t:(rest.t || 0) + (nl.t || 0), ts:nl.ts}); }
      else await App.saveLine(g, c.e, App.rid(), nl);
      App.toast('Ajouté à ta collection');
      // retire de la wishlist si présent
      const w = S.wish[g]?.items || {}; const wid = Object.keys(w).find(k => w[k].p === nl.p); if (wid && await App.confirm('Retirer cette carte de ta wishlist ?', 'Retirer')) { const it = {...w}; delete it[wid]; App.saveWish(g, it); }
    } else { await App.saveLine(g, c.e, lid, nl); App.toast('Enregistré'); }
  };
  if (!isNew) $('#lnDel').onclick = async () => { if (await App.confirm('Supprimer cette ligne de ta collection ?', t('Supprimer'))) { await App.saveLine(g, c.e, lid, null); App.toast('Supprimé'); } };
}
App.act.editLine = el => {
  const doc = S.coll[el.dataset.doc]; const l = doc?.items[el.dataset.lid]; if (!l) return;
  const c = App.card(doc.g, l.p) || {id:l.p, n:l.n, e:doc.e, s:l.s};
  lineForm(doc.g, c, l, el.dataset.doc, el.dataset.lid);
};

/* ---------- fiche carte (prix + historique) ---------- */
App.act.cardInfo = async el => {
  const g = el.dataset.g, id = +el.dataset.p; await App.loadCat(g).catch(() => {}); App.loadArt(g); const c = App.card(g, id); if (!c) return App.toast('Carte introuvable dans le catalogue');
  const pr = App.priceArr(g, id) || {}; const h = App.hist(g, id);
  const owned = sum(App.lines(g).filter(l => l.p === id).map(l => l.q || 0));
  const pts = h && h.length > 1 ? h : [['−30 j', pr.avg30], ['−7 j', pr.avg7], ['−1 j', pr.avg1], ['tendance', pr.trend]].filter(x => x[1] != null);
  App.modal(`<h2>${esc(c.n)}</h2><p class="mute">${esc(GAMES[g].name)} · ${esc(App.setOf(g, c.id, c.e))}${c.nr ? ' · ' + esc(c.nr) : ''}${App.artistOf(g, id) ? ' · illustrée par ' + esc(App.artistOf(g, id)) : ''}${owned ? ` · <b>${owned} en collection</b>` : ''}</p>${App.expHint(g, c.e, c.id) ? `<p class="mute" style="font-size:13px;margin-top:-6px">${esc(App.expHint(g, c.e, c.id))}</p>` : ''}
  <div class="cinfo">${S.prof?.noImg ? '' : `<div>${App.thumb(g, id, c.n)}</div>`}<div>
  <div class="cm">${[['trend','Tendance'],['low','Prix bas'],['avg1','Moy. 1 j'],['avg7','Moy. 7 j'],['avg30','Moy. 30 j'],['trendf','Foil / reverse']].filter(([k]) => pr[k] != null).map(([k, n]) => `<div><b>${money(pr[k])}</b><span>${n}</span></div>`).join('') || '<div>Pas de prix publié</div>'}</div>
  <h3 style="margin-top:14px">${h && h.length > 1 ? 'Historique de la tendance' : 'Moyennes récentes'}</h3><svg id="ciC" class="chart" style="height:150px"></svg>
  <div class="row" style="margin-top:12px"><button class="b p" id="ciAdd">+ Collection</button><button class="b" id="ciWish">+ Wishlist</button><button class="b" id="ciAl">Créer une alerte</button>${c.s ? '' : '<button class="b" id="ciVer">Toutes les versions</button>'}${g === 'onepiece' ? '<button class="b" id="ciImg">Choisir l’image</button>' : ''}<span class="row" style="gap:4px" id="ciOwnW"><button class="b" id="ciOwn">Je l’ai (sans la saisir)${App.ownedMark(g, c) ? ' · ' + App.ownedMark(g, c) : ''}</button>${App.ownedMark(g, c) ? '<button class="b" id="ciOwnM" aria-label="une de moins">−</button>' : ''}</span><a class="b" href="${App.cmUrl(g, id)}" target="_blank" rel="noopener">Cardmarket</a></div></div></div>`, () => {
    App.lineChart($('#ciC'), pts, {h:150, fmtX:x => /^\d{4}-/.test(x) ? App.fmtDate(x) : x, fmtY:v => money(v)});
  });
  $('#ciAdd').onclick = () => lineForm(g, c, null);
  $('#ciWish').onclick = () => wishForm(g, c);
  $('#ciAl').onclick = () => alertForm(g, c);
  if ($('#ciVer')) $('#ciVer').onclick = () => App.showVersions(g, c);
  if ($('#ciImg')) $('#ciImg').onclick = () => App.pickImg(id);
  const ownSet = async d => { const k = App.norm(App.baseName(c.n)); const own = {...(S.prof?.own || {})}; own[g] = {...(own[g] || {})}; const v = Math.max(0, (own[g][k] || 0) + d);
    if (v) own[g][k] = v; else delete own[g][k]; await App.saveProf({own});
    $('#ciOwnW').innerHTML = `<button class="b" id="ciOwn">Je l’ai (sans la saisir)${v ? ' · ' + v : ''}</button>${v ? '<button class="b" id="ciOwnM" aria-label="une de moins">−</button>' : ''}`; bindOwn();
    App.toast(v ? `Notée possédée (${v} ex.), sans valeur ajoutée à la collection` : 'Plus notée comme possédée'); };
  const bindOwn = () => { $('#ciOwn').onclick = () => ownSet(1); if ($('#ciOwnM')) $('#ciOwnM').onclick = () => ownSet(-1); }; bindOwn();
};

/* ---------- ajout par extension ---------- */
App.act.bulkAdd = () => {
  const g = curGame(); const cat = S.cat[g];
  App.modal(`<h2>Ajout par extension</h2><p class="mute">Choisis une extension, puis indique les quantités.</p><label>Extension<select id="bkE"><option value="">—</option>${cat.expOrder.map(e => `<option value="${e}">${esc(App.expName(g, e))} (${cat.expCards[e].length})</option>`).join('')}</select></label>
  <div id="bkL" style="margin-top:10px"></div>`);
  $('#bkE').onchange = () => {
    const e = $('#bkE').value; const L = $('#bkL'); if (!e) { L.innerHTML = ''; return; }
    const cards = cat.expCards[e].slice().sort(App.cardOrder);
    L.innerHTML = `<div class="row" style="margin-bottom:8px"><button class="b s" id="bkAll">1 de chaque</button><button class="b s" id="bkNone">Tout à 0</button><label class="row" style="font-weight:600">Langue <select id="bkLg" style="width:auto">${App.LANGS.map(x => `<option ${x === (S.prof?.deflang || 'FR') ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div class="list">${cards.map(c => `<div class="li"><span class="t"><b>${esc(c.n)}</b><small>${esc(c.nr || '')} ${money(App.basePrice(g, c.id))}</small></span><span class="cnt"><button type="button" data-d="-1" data-id="${c.id}" aria-label="moins">−</button><b id="bk${c.id}">0</b><button type="button" data-d="1" data-id="${c.id}" aria-label="plus">+</button></span></div>`).join('')}</div>
    <button class="b p" id="bkGo" style="margin-top:12px;width:100%">Ajouter à ma collection</button>`;
    const q = {}; const upd = id => $('#bk' + id).textContent = q[id] || 0;
    $$('[data-d]', L).forEach(b => b.onclick = () => { const id = b.dataset.id; q[id] = Math.max(0, (q[id] || 0) + +b.dataset.d); upd(id); });
    $('#bkAll').onclick = () => cards.forEach(c => { q[c.id] = Math.max(1, q[c.id] || 0); upd(c.id); });
    $('#bkNone').onclick = () => cards.forEach(c => { q[c.id] = 0; upd(c.id); });
    $('#bkGo').onclick = async () => {
      const lg = $('#bkLg').value; const id = g + '-' + e; const cur = S.coll[id] || {g, e:+e, items:{}}; const items = {...cur.items}; let n = 0;
      for (const c of cards) { const k = q[c.id]; if (!k) continue; n += k;
        const ex = Object.entries(items).find(([, x]) => x.p === c.id && x.l === lg && x.c === 'NM' && x.f === 'Normale' && !x.gr && !x.bd);
        if (ex) items[ex[0]] = {...ex[1], q:ex[1].q + k, ts:Date.now()}; else items[App.rid()] = {p:c.id, n:c.n, q:k, l:lg, c:'NM', f:'Normale', d:today(), ts:Date.now()}; }
      if (!n) return App.toast('Aucune quantité indiquée');
      S.coll[id] = {g, e:+e, items}; App.close(); await App.Store.set(App.uPath(S.me, 'coll/' + id), S.coll[id]); App.toast(n + ' cartes ajoutées'); App.rerender();
    };
  };
};

/* ---------- import CSV ---------- */
const parseCsv = txt => {
  const first = txt.split(/\r?\n/)[0] || ''; const sep = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < txt.length; i++) { const ch = txt[i];
    if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch; }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
};
App.act.importCsv = () => {
  const g = curGame();
  App.modal(`<h2>Importer un CSV</h2><p class="mute">Export Cardmarket, Collectr, Dragon Shield, ou ton propre tableur. Colonnes reconnues : nom, quantité, extension, numéro, langue, état, prix d’achat, idProduct.</p>
  <label>Fichier<input type="file" id="imF" accept=".csv,.txt,text/csv"></label><label style="margin-top:8px">ou colle le contenu<textarea id="imT" rows="5" placeholder="Quantité;Nom;Extension&#10;2;Monkey.D.Luffy (OP09-061);OP09"></textarea></label>
  <button class="b p" id="imGo" style="margin-top:10px">Analyser</button><div id="imR"></div>`);
  $('#imF').onchange = async () => { const f = $('#imF').files[0]; if (f) $('#imT').value = await f.text(); };
  $('#imGo').onclick = () => {
    const rows = parseCsv($('#imT').value); if (rows.length < 2) return App.toast('Il faut une ligne d’en-tête et au moins une ligne');
    const H = rows[0].map(norm); const col = (...ks) => H.findIndex(h => ks.some(k => h === k || h.includes(k)));
    const ci = {id:col('idproduct', 'product id', 'cardmarket id'), n:col('name', 'nom', 'card', 'carte'), q:col('quantity', 'quantite', 'qty', 'count', 'amount', 'nombre'), e:col('expansion', 'extension', 'set', 'edition'), nr:col('number', 'numero', 'collector', 'no.'), l:col('language', 'langue', 'lang'), c:col('condition', 'etat'), b:col('purchase', 'achat', 'price', 'prix'), f:col('foil', 'finish', 'finition', 'reverse')};
    const cat = S.cat[g]; const res = [];
    for (const r of rows.slice(1)) {
      let c = null; const nm = ci.n >= 0 ? r[ci.n] : ''; const ex = ci.e >= 0 ? norm(r[ci.e]) : '';
      if (ci.id >= 0 && r[ci.id]) c = cat.byId.get(+r[ci.id]);
      if (!c && nm) { const k = norm(nm); let cands = cat.list.filter(x => x.k === k || App.norm(App.baseName(x.n)) === k);
        if (!cands.length) cands = cat.list.filter(x => x.k.startsWith(k)).slice(0, 20);
        const nr = ci.nr >= 0 ? norm(r[ci.nr]) : '';
        if (ex) { const f = cands.filter(x => norm(App.expName(g, x.e)).includes(ex) || ex.includes(norm(App.expName(g, x.e)))); if (f.length) cands = f; }
        if (nr) { const f = cands.filter(x => norm(x.nr) === nr || x.k.includes(nr)); if (f.length) cands = f; }
        c = cands[0] || null; }
      const lang = ci.l >= 0 ? String(r[ci.l]).toUpperCase().slice(0, 2).replace('FR', 'FR') : (S.prof?.deflang || 'FR');
      const L2 = {EN:'EN', FR:'FR', JA:'JP', JP:'JP', DE:'DE', IT:'IT', ES:'ES', PT:'PT', KO:'KO', ZH:'ZH', AN:'EN', AL:'DE', IN:'EN', FA:'FR'};
      const cond = ci.c >= 0 ? (App.CONDS.find(([k, n]) => norm(r[ci.c]).startsWith(norm(k)) || norm(r[ci.c]) === norm(n)) || ['NM'])[0] : 'NM';
      const foil = ci.f >= 0 && /^(1|true|yes|oui|foil|reverse|x)$/i.test(String(r[ci.f]).trim());
      res.push({raw:nm || r.join(' '), c, q:Math.max(1, parseInt(ci.q >= 0 ? r[ci.q] : 1) || 1), l:L2[lang] || 'FR', cond, f:foil ? 'Reverse' : 'Normale', b:ci.b >= 0 ? parseFloat(String(r[ci.b]).replace(',', '.').replace(/[^\d.]/g, '')) || null : null});
    }
    const ok = res.filter(x => x.c), ko = res.filter(x => !x.c);
    $('#imR').innerHTML = `<p style="margin-top:12px"><b>${ok.length}</b> lignes reconnues, <b>${ko.length}</b> non trouvées.</p>${ko.length ? `<details><summary>Voir les lignes non trouvées</summary><ul>${ko.slice(0, 50).map(x => `<li>${esc(x.raw)}</li>`).join('')}</ul></details>` : ''}
    <div class="list" style="max-height:30vh;overflow:auto;margin:8px 0">${ok.slice(0, 100).map(x => `<div class="li"><span class="t"><b>${x.q}× ${esc(x.c.n)}</b><small>${esc(App.expName(g, x.c.e))} · ${x.l} · ${x.cond}</small></span></div>`).join('')}</div>
    ${ok.length ? `<button class="b p" id="imOk" style="width:100%">Importer ${ok.length} lignes</button>` : ''}`;
    if (ok.length) $('#imOk').onclick = async () => {
      const byDoc = {};
      for (const x of ok) { const id = g + '-' + x.c.e; const d = byDoc[id] = byDoc[id] || {g, e:x.c.e, items:{...(S.coll[id]?.items || {})}};
        const line = {p:x.c.id, n:x.c.n, q:x.q, l:x.l, c:x.cond, f:x.f, d:today(), ts:Date.now()}; if (x.b) line.b = x.b; d.items[App.rid()] = line; }
      App.close(); App.toast('Import en cours…');
      for (const id in byDoc) { S.coll[id] = byDoc[id]; await App.Store.set(App.uPath(S.me, 'coll/' + id), byDoc[id]); }
      App.toast(ok.length + ' lignes importées'); App.rerender();
    };
  };
};

/* ---------- extensions : progression ---------- */
function viewSets(g){
  const cat = S.cat[g]; const owned = new Set(App.lines(g).filter(l => !l.s).map(l => l.p));
  const ownedBase = new Set(App.lines(g).filter(l => !l.s).map(l => App.baseName(App.card(g, l.p)?.n || l.n) + '|' + l.e));
  const rows = cat.expOrder.map(e => { const cs = cat.expCards[e]; const n = cs.filter(c => owned.has(c.id)).length; const nb = new Set(cs.map(c => App.baseName(c.n))).size; const ob = new Set(cs.filter(c => ownedBase.has(App.baseName(c.n) + '|' + e)).map(c => App.baseName(c.n))).size; return {e, n, tot:cs.length, nb, ob}; }).filter(r => r.n > 0 || S.sub.allSets);
  return `<div class="row sp" style="margin:6px 0 10px"><p class="mute" style="margin:0">Progression par extension : toutes versions / cartes uniques (hors variantes).</p><button class="b s" data-act="allSets">${S.sub.allSets ? 'Seulement mes extensions' : 'Toutes les extensions'}</button></div>
  <div class="list">${rows.map(r => `<button class="li" data-act="setDetail" data-e="${r.e}"><span class="t"><b>${esc(App.expName(g, r.e))}</b><span class="bar" style="margin:6px 0 2px"><i style="width:${App.pct(r.ob, r.nb)}%"></i></span><small>${r.ob}/${r.nb} cartes uniques · ${r.n}/${r.tot} avec variantes</small></span><span class="v">${App.pct(r.ob, r.nb)} %</span></button>`).join('') || '<div class="empty">Aucune extension commencée.</div>'}</div>`;
}
App.act.allSets = () => { S.sub.allSets = !S.sub.allSets; App.render(); };
App.act.setDetail = el => {
  const g = curGame(), e = el.dataset.e; const cs = S.cat[g].expCards[e].slice().sort(App.cardOrder);
  const own = {}; App.lines(g).forEach(l => own[l.p] = (own[l.p] || 0) + (l.q || 0));
  const miss = cs.filter(c => !own[c.id]); const cost = sum(miss.map(c => App.basePrice(g, c.id) || 0));
  App.modal(`<h2>${esc(App.expName(g, e))}</h2><p class="mute">${cs.length - miss.length}/${cs.length} possédées · compléter coûterait environ <b>${money(cost)}</b></p>
  <div class="seg" style="margin-bottom:10px"><button class="on" data-f="miss">${t('Manquantes')} (${miss.length})</button><button data-f="all">Toutes</button></div>
  <div class="list" id="sdL"></div>${miss.length ? `<button class="b" id="sdW" style="margin-top:10px">Ajouter les manquantes à ma wishlist</button>` : ''}`);
  const draw = f => { $('#sdL').innerHTML = (f === 'miss' ? miss : cs).map(c => `<button class="li" data-act="cardInfo" data-g="${g}" data-p="${c.id}"><span class="t"><b>${own[c.id] ? '✓ ' : ''}${esc(c.n)}</b><small>${esc(c.nr || '')}${own[c.id] ? ` · ${own[c.id]} possédée(s)` : ''}</small></span><span class="v">${money(App.basePrice(g, c.id))}</span></button>`).join(''); };
  draw('miss'); $$('#mbody .seg button').forEach(b => b.onclick = () => { $$('#mbody .seg button').forEach(x => x.classList.toggle('on', x === b)); draw(b.dataset.f); });
  if (miss.length) $('#sdW').onclick = async () => { const it = {...(S.wish[g]?.items || {})}; const have = new Set(Object.values(it).map(w => w.p)); miss.forEach(c => { if (!have.has(c.id)) it[App.rid()] = {p:c.id, n:c.n, q:1, d:today()}; }); await App.saveWish(g, it); App.close(); App.toast('Ajoutées à la wishlist'); };
};

/* ---------- wishlist ---------- */
function wishForm(g, c, wid){
  const it = S.wish[g]?.items || {}; const w = wid ? it[wid] : {p:c.id, n:c.n, q:1};
  App.modal(`<h2>${wid ? 'Modifier' : 'Ajouter'} à la wishlist</h2><p><b>${esc(c.n)}</b><br><span class="mute">${esc(App.setOf(g, c.id, c.e))} · cote ${money(App.basePrice(g, c.id))}</span></p>
  <form id="wF" class="form"><label>Quantité voulue<input name="q" type="number" min="1" value="${w.q || 1}"></label><label>Prix max visé (€)<input name="mx" type="number" min="0" step="0.01" value="${w.mx ?? ''}"></label>
  <label>Langue souhaitée<select name="l"><option value="">Peu importe</option>${App.langOpts(w.l, App.langsFor(g, c))}</select></label>
  <div class="row full"><button class="b p">${t('Enregistrer')}</button>${wid ? `<button type="button" class="b d" id="wDel">${t('Supprimer')}</button>` : ''}</div></form>`);
  $('#wF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const nw = {...w, q:+f.get('q') || 1, d:w.d || today()}; const mx = f.get('mx'); if (mx !== '') nw.mx = +mx; else delete nw.mx; const l = f.get('l'); if (l) nw.l = l; else delete nw.l;
    await App.saveWish(g, {...it, [wid || App.rid()]:nw}); App.close(); App.toast('Wishlist mise à jour'); };
  if (wid) $('#wDel').onclick = async () => { const n = {...it}; delete n[wid]; await App.saveWish(g, n); App.close(); };
}
function viewWish(g){
  const it = S.wish[g]?.items || {}; const ws = Object.entries(it).map(([id, w]) => ({id, ...w, pr:App.basePrice(g, w.p)})).sort((a, b) => (b.pr || 0) - (a.pr || 0));
  const tot = sum(ws.map(w => (w.pr || 0) * (w.q || 1)));
  return `<div class="row sp" style="margin:6px 0 10px"><button class="b p" data-act="addWish">+ ${t('Ajouter')}</button><span class="mute">Budget total : <b>${money(tot)}</b></span></div>
  <div class="list">${ws.map(w => { const c = App.card(g, w.p); const ok = w.mx != null && w.pr != null && w.pr <= w.mx;
    return `<button class="li" data-act="editWish" data-id="${esc(w.id)}">${App.thumb(g, w.p, c?.n || w.n, 'sm')}<span class="t"><b>${w.q > 1 ? w.q + '× ' : ''}${esc(c?.n || w.n)}</b><small>${esc(c ? App.expName(g, c.e) : '')}${w.l ? ' · ' + w.l : ''}${w.mx != null ? ' · max ' + money(w.mx) : ''} ${ok ? '<span class="chip W">dans ton budget</span>' : ''}</small></span><span class="v">${money(w.pr)}</span></button>`; }).join('') || '<div class="empty">Ta wishlist est vide. Tes amis verront les cartes que tu cherches.</div>'}</div>`;
}
App.act.addWish = async () => { const g = curGame(); const r = await App.pickCard(g, {title:'Ajouter à la wishlist'}); if (r) wishForm(r.g, r.c); };
App.act.editWish = el => { const g = curGame(); const w = S.wish[g]?.items?.[el.dataset.id]; if (!w) return; wishForm(g, App.card(g, w.p) || {id:w.p, n:w.n}, el.dataset.id); };

/* ---------- liste d'échange ---------- */
function viewTrade(g){
  const L = App.lines(g).filter(l => l.t > 0).sort((a, b) => App.lineVal(b) - App.lineVal(a));
  return `<p class="mute" style="margin:6px 0 10px">Cartes que tu acceptes de céder (réglable dans chaque carte, champ « À l’échange »). Tes amis les voient et l’appli les croise avec leur wishlist.</p>
  <div class="list">${L.map(l => { const c = App.card(g, l.p); return `<button class="li" data-act="editLine" data-doc="${esc(l.doc)}" data-lid="${esc(l.lid)}">${App.thumb(g, l.p, c?.n || l.n, 'sm', l.l)}<span class="t"><b>${l.t}× ${esc(c?.n || l.n)}</b><small>${esc(App.expName(g, l.e))} · ${l.l} · ${l.c}</small></span><span class="v">${money(App.unit(g, l))}</span></button>`; }).join('') || '<div class="empty">Aucune carte à l’échange.</div>'}</div>`;
}

/* ---------- alertes de prix ---------- */
function alertForm(g, c){
  const pr = App.basePrice(g, c.id);
  App.modal(`<h2>Alerte de prix</h2><p><b>${esc(c.n)}</b><br><span class="mute">Cote actuelle ${money(pr)}</span></p>
  <form id="alF" class="form"><label>Me prévenir si le prix passe<select name="dir"><option value="below">sous</option><option value="above">au-dessus de</option></select></label><label>Prix (€)<input name="p" type="number" min="0" step="0.01" required value="${pr ? (pr * .9).toFixed(2) : ''}"></label><button class="b p full">Créer l’alerte</button></form>
  <p class="mute" style="font-size:13px;margin-top:10px">Vérifiée chaque nuit après la mise à jour Cardmarket. Active les notifications dans ton profil pour être prévenu même appli fermée.</p>`);
  $('#alF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const items = {...(S.alerts.items || {})}; items[App.rid()] = {g, p:c.id, n:c.n, dir:f.get('dir'), price:+f.get('p'), d:today()}; await App.saveMeta('alerts', {items}); App.close(); App.toast('Alerte créée'); App.checkAlerts && App.checkAlerts(); };
}
function viewAlerts(g){
  const items = Object.entries(S.alerts.items || {}).filter(([, a]) => a.g === g);
  return `<div class="row" style="margin:6px 0 10px"><button class="b p" data-act="addAlert">+ Nouvelle alerte</button></div>
  <div class="list">${items.map(([id, a]) => { const p = App.basePrice(g, a.p); return `<div class="li"><span class="t"><b>${esc(a.n)}</b><small>${a.dir === 'above' ? 'au-dessus de' : 'sous'} ${money(a.price)} · actuel ${money(p)} ${a.hit ? '<span class="chip W">déclenchée</span>' : ''}</small></span><button class="b s d" data-act="delAlert" data-id="${esc(id)}">${t('Supprimer')}</button></div>`; }).join('') || '<div class="empty">Aucune alerte. Exemple : « préviens-moi si cette carte passe sous 20 € ».</div>'}</div>`;
}
App.act.addAlert = async () => { const g = curGame(); const r = await App.pickCard(g, {title:'Carte à surveiller'}); if (r) alertForm(r.g, r.c); };
App.act.delAlert = async el => { const items = {...(S.alerts.items || {})}; delete items[el.dataset.id]; await App.saveMeta('alerts', {items}); App.rerender(); };
}
