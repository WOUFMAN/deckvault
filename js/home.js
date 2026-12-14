/* DeckVault – accueil, notifications, inscription, tâches de fond */
{
const {$, esc, t, money, GAMES, sum, today} = App; const S = App.S;

App.genCode = () => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };

/* ---------- première visite ---------- */
App.onboarding = () => {
  const gs = Object.entries(GAMES).map(([k, g]) => `<label class="row" style="font-weight:600"><input type="checkbox" name="g" value="${k}" style="width:22px;min-height:22px" ${['pokemon','onepiece'].includes(k) ? 'checked' : ''}> ${esc(g.name)}</label>`).join('');
  App.modal(`<h2>Bienvenue sur DeckVault</h2><p class="mute">Choisis ton pseudo (visible par tes amis) et les jeux que tu veux afficher.</p>
    <form id="obF" class="form"><label class="full">Pseudo<input name="ps" required maxlength="24" autocomplete="nickname" placeholder="ex. Zoro_du_74"></label>
    <fieldset class="full card" style="border:0;display:grid;gap:8px"><legend style="font-weight:700;padding:0">Mes jeux</legend>${gs}</fieldset>
    <button class="b p full">C’est parti</button></form>`);
  $('#obF').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const ps = String(f.get('ps')).trim(); if (!ps) return;
    const games = f.getAll('g'); App.close();
    await App.saveProf({pseudo:ps, pl:App.norm(ps), code:S.prof?.code || App.genCode(), games:games.length ? games : Object.keys(GAMES), friends:S.prof?.friends || [], privacy:{showColl:true, showValue:true, showTours:true, showDecks:true}, binders:[], created:today(), lang:'fr', cur:'EUR', theme:'auto', accent:'red'});
    App.toast('Profil créé !'); App.render(true);
  };
};

/* ---------- tâches après chargement des données ---------- */
let bgBusy = false;
App.afterData = async () => {
  if (bgBusy || !S.ready.coll || !S.prof?.pseudo) return; bgBusy = true;
  try {
    const gs = [...new Set([...App.lines().map(l => l.g), ...Object.keys(S.wish || {}), ...Object.values(S.alerts.items || {}).map(a => a.g)])].filter(g => GAMES[g]);
    for (const g of gs) { try { await App.loadCat(g); } catch {} }
    if (gs.every(g => S.cat[g])) { await snapshotValue(); App.checkAlerts(); }
    await App.updateSummary(); App.notifs(); App.rerender();
  } finally { bgBusy = false; }
};
async function snapshotValue(){
  if (!S.ready.hist) return;
  const v = Math.round(App.collValue() * 100) / 100; const d = today(); const y = d.slice(0, 4);
  const doc = {...(S.hist[y] || {})}; if (doc[d] === v) return; doc[d] = v; S.hist[y] = doc;
  await App.Store.set(App.uPath(S.me, 'hist/' + y), doc);
}
App.valueSeries = () => { const all = {}; for (const y in S.hist) Object.assign(all, S.hist[y]); return Object.keys(all).sort().map(k => [k, all[k]]); };

/* ---------- résumé public (classements entre amis) ---------- */
App.updateSummary = async () => {
  if (!S.prof?.pseudo) return;
  const st = App.tourStats ? App.tourStats(Object.values(S.tours), {}) : null;
  const ach = App.achievements ? App.achievements().filter(a => a.on).length : 0;
  const sm = {val:Math.round(App.collValue()), cards:sum(App.lines().filter(l => !l.s).map(l => l.q || 0)), m:st?.m || 0, w:st?.w || 0, wr:st?.wr || 0, tours:st?.tours || 0, tops:st?.tops || 0, wins:st?.firsts || 0, ach, upd:today()};
  const old = S.prof.sum || {}; if (Object.keys(sm).every(k => sm[k] === old[k]) && Object.keys(old).length === Object.keys(sm).length) return; // (l'ordre des clés peut changer côté base)
  await App.saveProf({sum:sm});
};

/* ---------- alertes et notifications ---------- */
App.checkAlerts = () => {
  const items = S.alerts.items || {}; let ch = false;
  for (const id in items) { const a = items[id]; if (!S.cat[a.g]) continue;
    const p = App.basePrice(a.g, a.p); if (p == null) continue;
    const hit = a.dir === 'above' ? p >= a.price : p <= a.price;
    if (hit && !a.hit) { items[id] = {...a, hit:today(), last:p}; ch = true; }
    else if (!hit && a.hit) { items[id] = {...a, hit:null, last:p}; ch = true; } }
  if (ch) App.saveMeta('alerts', {items});
};
App.notifList = async () => {
  const out = [];
  Object.entries(S.alerts.items || {}).filter(([, a]) => a.hit && !a.seen).forEach(([id, a]) => out.push({k:'alert', id, txt:`${a.n} est ${a.dir === 'above' ? 'passée au-dessus de' : 'passée sous'} ${money(a.price)} (${money(a.last)})`, g:a.g}));
  Object.values(S.trades).filter(x => x.to === S.me && x.status === 'pending').forEach(x => out.push({k:'trade', id:x.id, txt:`Nouvelle proposition d’échange de ${x.fromName || 'un ami'}`}));
  if (!App.Store.local && S.prof?.pseudo) { try { await App.loadFans(true); App.requests().forEach(f => out.push({k:'friend', id:f.id, code:f.code, txt:`${f.pseudo || 'Quelqu’un'} veut t’ajouter en ami`})); } catch {} }
  return out;
};
App.notifs = App.debounce(async () => { const l = await App.notifList(); $('#bellDot').hidden = !l.length; }, 800);
App.showNotifs = async () => {
  const l = await App.notifList();
  App.modal(`<h2>Notifications</h2>${l.length ? `<div class="list">${l.map(n => `<div class="li"><div class="t"><b style="white-space:normal">${esc(n.txt)}</b></div>${n.k === 'friend' ? `<button class="b s p" data-act="addFriendCode" data-code="${esc(n.code)}">Accepter</button><button class="b s" data-act="frDecline" data-id="${esc(n.id)}">Refuser</button>` : n.k === 'trade' ? `<button class="b s p" data-act="openTrade" data-id="${esc(n.id)}">Voir</button>` : `<button class="b s" data-act="seenAlert" data-id="${esc(n.id)}">OK</button>`}</div>`).join('')}</div>` : '<div class="empty">Rien de neuf pour l’instant.</div>'}
  <p class="mute" style="margin-top:12px;font-size:13px">Les alertes sont vérifiées à chaque ouverture de l’appli, avec les prix Cardmarket du jour.</p>`);
};
App.act.seenAlert = async el => { const items = {...(S.alerts.items || {})}; if (items[el.dataset.id]) items[el.dataset.id] = {...items[el.dataset.id], seen:true}; await App.saveMeta('alerts', {items}); App.close(); App.notifs(); };

/* ---------- vue Accueil ---------- */
S.sub.homeP = S.sub.homeP || 30;
/* vitrine : les cartes les plus précieuses de la collection, en éventail */
App.topCards = (lines, n) => { const seen = new Set(); return lines.filter(l => !l.s && S.cat[l.g]).map(l => ({l, u:App.unit(l.g, l) || 0})).sort((a, b) => b.u - a.u)
    .filter(x => { const k = x.l.g + x.l.p; if (seen.has(k) || !x.u) return false; seen.add(k); return true; }).slice(0, n); };
/* bandeau de page : titre, chiffre clé, éventail de cartes à droite */
App.pageHero = ({kick = '', big = '', sub = '', art = [], btn = '', cls = ''}) => {
  const imgs = S.prof?.noImg ? [] : art.filter(Boolean).slice(0, 3);
  return `<div class="hero ph2 ${cls}">${imgs.length ? `<div class="hart" aria-hidden="true">${imgs.map((a, i) => `<span style="--k:${i - (imgs.length - 1) / 2}">${App.thumb(a[0], a[1], a[2] || '', '', a[3] || '')}</span>`).join('')}</div>` : ''}
  <div class="hin">${kick ? `<small>${kick}</small>` : ''}<div class="big">${big}</div>${sub ? `<div class="chg">${sub}</div>` : ''}${btn ? `<div class="row" style="margin-top:12px">${btn}</div>` : ''}</div></div>`;
};
App.topArt = (lines, n = 3) => App.topCards(lines, n).map(x => [x.l.g, x.l.p, x.l.n, x.l.l]);
function vitrine(lines){
  if (S.prof?.noImg) return '';
  const top = App.topCards(lines, 10);
  if (top.length < 3) return '';
  return `<div class="sec"><h2>Ta vitrine</h2><small class="mute">tes cartes les plus précieuses</small></div>
  <div class="vitrine">${top.map((x, i) => { const c = App.card(x.l.g, x.l.p); return `<button class="vc" style="--i:${i}" data-act="cardInfo" data-g="${x.l.g}" data-p="${x.l.p}" title="${esc(c?.n || x.l.n)}">${App.thumb(x.l.g, x.l.p, c?.n || x.l.n, '', x.l.l)}<span class="holo"></span><span class="vv">${money(x.u, {round:x.u >= 100})}</span></button>`; }).join('')}</div>`;
}
/* extensions qui pèsent le plus dans la collection */
function topSets(lines){
  const by = {}; for (const l of lines) { if (l.s || !S.cat[l.g]) continue; const c = App.card(l.g, l.p); if (!c) continue; const k = l.g + '|' + c.e; const v = App.lineVal(l) || 0; by[k] = by[k] || {g:l.g, e:c.e, v:0, n:0, best:null}; by[k].v += v; by[k].n += l.q || 0; if (!by[k].best || v > by[k].bv) { by[k].best = l; by[k].bv = v; } }
  const top = Object.values(by).filter(x => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 5); if (top.length < 2) return '';
  const mx = top[0].v;
  return `<div class="sec"><h2>Extensions phares</h2><small class="mute">là où dort ta valeur</small></div><div class="sets5">${top.map(x => `<button class="setr" data-act="cardInfo" data-g="${x.g}" data-p="${x.best.p}">${App.thumb(x.g, x.best.p, x.best.n, 'sm', x.best.l)}<span class="t"><b>${esc(App.expName(x.g, x.e))}</b><small>${x.n} carte${x.n > 1 ? 's' : ''}</small><span class="bar"><i style="width:${x.v / mx * 100}%"></i></span></span><span class="v">${money(x.v, {round:x.v >= 100})}</span></button>`).join('')}</div>`;
}
App.views.accueil = () => {
  const p = S.prof || {};
  const lines = App.lines(); const val = App.collValue(); const cost = App.collCost();
  const ser = App.valueSeries(); const prev = ser.length > 1 ? ser[ser.length - 2][1] : null;
  const ch = prev != null ? val - prev : null;
  const loadingGames = [...new Set(lines.map(l => l.g))].filter(g => !S.cat[g]);
  const per = App.gameList().map(g => ({g, v:App.collValue(g)})).filter(x => x.v > 0 || lines.some(l => l.g === x.g));
  const mx = Math.max(1, ...per.map(x => x.v));
  // variations de la collection
  const mv = [];
  const seen = new Set();
  for (const l of lines) { if (!S.cat[l.g] || l.v != null) continue; const k = l.g + l.p; if (seen.has(k)) continue; seen.add(k); const c = App.change(l.g, l.p); const u = App.basePrice(l.g, l.p, App.FOILISH.includes(l.f)); if (c && u >= 0.5) mv.push({l, c, u}); }
  const ups = mv.filter(x => x.c.d > 0).sort((a, b) => b.c.p - a.c.p).slice(0, 5), dns = mv.filter(x => x.c.d < 0).sort((a, b) => a.c.p - b.c.p).slice(0, 5);
  const mvRow = x => { const c = App.card(x.l.g, x.l.p); return `<button class="li" data-act="cardInfo" data-g="${x.l.g}" data-p="${x.l.p}">${App.thumb(x.l.g, x.l.p, c ? c.n : x.l.n, 'sm', x.l.l) || App.gdot(x.l.g)}<span class="t"><b>${esc(c ? c.n : x.l.n)}</b><small>${esc(c ? App.expName(x.l.g, c.e) : '')}</small></span><span class="v">${money(x.u)}<small class="${x.c.d > 0 ? 'up' : 'dn'}" style="display:block">${x.c.d > 0 ? '+' : ''}${(x.c.p * 100).toFixed(1)} % <span class="mute">${x.c.src}</span></small></span></button>`; };
  const st = App.tourStats ? App.tourStats(Object.values(S.tours), {}) : null;
  const lastT = Object.values(S.tours).filter(x => !x.playtest).sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 3);
  const P = S.sub.homeP;
  const cut = P ? App.dayStr(new Date(Date.now() - P * 864e5)) : '';
  const pts = ser.filter(x => !cut || x[0] >= cut);
  App.onDraw(() => { const el = document.getElementById('valChart'); if (el) App.lineChart(el, pts, {fmtX:App.fmtDate, fmtY:v => money(v, {round:true}), empty:'La courbe se remplit chaque jour où tu ouvres l’appli'}); });
  return `<div class="hero"><small>${t('Valeur de la collection')}${p.pseudo ? ' · ' + esc(p.pseudo) : ''}</small>
    <div class="big">${money(val, {round:val >= 1000})}</div>
    ${ch != null || cost ? `<div class="chg">${ch != null ? `${ch >= 0 ? '▲' : '▼'} ${money(ch, {sign:true})} depuis le ${App.fmtDate(ser[ser.length - 2][0])}` : ''}${ch != null && cost ? ' · ' : ''}${cost ? `plus-value ${money(val - cost, {sign:true})}` : ''}</div>` : ''}
    ${loadingGames.length ? `<small>Chargement des prix ${loadingGames.map(g => esc(GAMES[g].name) + ` <span id="prog-${g}"></span>`).join(', ')}…</small>` : S.meta?.updated ? `<small>Prix Cardmarket du ${App.fmtDate(S.meta.updated)}</small>` : ''}
  </div>
  ${vitrine(lines)}
  <div class="sec"><h2>${t('Évolution')}</h2><div class="seg">${[[7,'7 j'],[30,'1 mois'],[365,'1 an'],[0,'Tout']].map(([d, l]) => `<button class="${P === d ? 'on' : ''}" data-act="homeP" data-d="${d}">${l}</button>`).join('')}</div></div>
  <svg id="valChart" class="chart" role="img" aria-label="Évolution de la valeur"></svg>
  ${per.length ? `<div class="sec"><h2>Par jeu</h2></div><div class="list">${per.map(x => `<a class="li" href="#collection" data-act="pickGame" data-g="${x.g}" style="text-decoration:none">${App.gdot(x.g)}<span class="t"><b>${esc(GAMES[x.g].name)}</b><span class="bar" style="margin-top:6px"><i style="width:${x.v / mx * 100}%;background:${GAMES[x.g].c}"></i></span></span><span class="v">${money(x.v)}</span></a>`).join('')}</div>` : `<div class="empty" style="margin-top:16px">Ta collection est vide. <a href="#collection">Ajoute tes premières cartes</a>.</div>`}
  ${ups.length || dns.length ? `<div class="g2" style="margin-top:8px"><div><div class="sec"><h3>${t('Plus grosses hausses')}</h3></div><div class="list">${ups.map(mvRow).join('') || '<div class="empty">Aucune hausse aujourd’hui</div>'}</div></div>
  <div><div class="sec"><h3>${t('Plus grosses baisses')}</h3></div><div class="list">${dns.map(mvRow).join('') || '<div class="empty">Aucune baisse aujourd’hui</div>'}</div></div></div>` : `<div class="calm">📈 Aucune variation de prix notable sur tes cartes depuis la dernière mise à jour.</div>`}
  ${topSets(lines)}
  <div class="sec"><h2>Mes tournois</h2><a class="b s" href="#stats">${t('Stats')}</a></div>
  ${st && st.m ? `<div class="kpis"><div class="kpi"><b>${st.wr} %</b><span>winrate (${st.w}V ${st.l}D ${st.d}N)</span></div><div class="kpi"><b>${st.tours}</b><span>tournois joués</span></div><div class="kpi"><b>${st.tops}</b><span>podiums</span></div><div class="kpi"><b>${money(st.net, {sign:true, round:true})}</b><span>bilan lots − inscriptions</span></div></div>` : ''}
  <div class="list" style="margin-top:8px">${lastT.map(App.tourRow || (() => '')).join('') || `<div class="empty">Aucun tournoi noté. <a href="#tournois">Ajoute ton prochain tournoi</a>.</div>`}</div>
  <div class="sec"><h2>${t('Fil d’actu')}</h2><a class="b s" href="#social">Voir tout</a></div><div id="homeFeed" class="list feed"><div class="empty">Chargement…</div></div>`;
};
App.act.homeP = el => { S.sub.homeP = +el.dataset.d; App.render(); };
App.act.pickGame = el => { S.sub.cg = el.dataset.g; App.go('collection'); };
App.after.push(() => {});
const origHome = App.views.accueil;
App.views.accueil = el => { App.onDraw(() => App.fillFeed && App.fillFeed(document.getElementById('homeFeed'), 5)); return origHome(el); };
}
