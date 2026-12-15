/* DeckVault – decks : construction, règles, import/export, comparaison collection, versions */
{
const {$, $$, esc, t, money, GAMES, sum, today, norm} = App; const S = App.S;
S.sub.dg = S.sub.dg || '';

const minByBase = g => { const cat = S.cat[g]; if (!cat) return {}; if (cat._mb) return cat._mb; const m = {};
  for (const c of cat.list) { const k = norm(App.baseName(c.n)); const p = App.basePrice(g, c.id); if (p != null && (m[k] == null || p < m[k].p)) m[k] = {p, id:c.id}; }
  return cat._mb = m; };
const ownedByBase = g => { const m = {}; App.lines(g).forEach(l => { if (l.s) return; const c = App.card(g, l.p); const k = norm(App.baseName(c ? c.n : l.n)); m[k] = (m[k] || 0) + (l.q || 0); });
  Object.entries(S.prof?.own?.[g] || {}).forEach(([k, q]) => { m[k] = Math.max(m[k] || 0, q); }); return m; };
const count = (d, z) => sum((d.cards || []).filter(c => !z || c.z === z).map(c => c.q || 0));

App.validate = d => {
  const G = GAMES[d.g]; const err = [];
  const main = count(d, 'main') + (d.g === 'riftbound' ? count(d, 'champion') : 0); // Riftbound : le champion choisi compte dans les 40
  if (d.g === 'magic' && d.fmt === 'Commander') {
    const tot = count(d); if (tot !== 100) err.push(`Commander : 100 cartes au total (actuellement ${tot})`);
    if (count(d, 'commander') < 1) err.push('Il faut un commandant');
  } else if (d.fmt !== 'Libre') {
    const [mn, mx] = G.size;
    if (mn === mx && main !== mn) err.push(`Le deck principal doit faire ${mn} cartes (actuellement ${main})`);
    else { if (mn && main < mn) err.push(`Minimum ${mn} cartes dans le deck principal (actuellement ${main})`); if (mx && main > mx) err.push(`Maximum ${mx} cartes (actuellement ${main})`); }
    for (const [z, n] of Object.entries(G.need || {})) { const c = count(d, z); if (c !== n) err.push(`${App.ZONES[z]} : il en faut exactement ${n} (actuellement ${c})`); }
    if (G.side && count(d, 'side') > G.side) err.push(`Side deck : ${G.side} cartes maximum`);
    if (G.extra && count(d, 'extra') > G.extra) err.push(`Extra deck : ${G.extra} cartes maximum`);
  }
  const lim = d.g === 'magic' && d.fmt === 'Commander' ? 1 : G.max;
  const by = {}; (d.cards || []).filter(c => !['leader','base','commander','legend','runes','battlefields','legends','resources'].includes(c.z)).forEach(c => { const k = App.baseName(c.n); by[k] = (by[k] || 0) + c.q; });
  const uz = {riftbound:'battlefields', cyberpunk:'legends'}[d.g];
  if (uz && d.fmt !== 'Libre') { const bf = {}; (d.cards || []).filter(c => c.z === uz).forEach(c => { const k = App.baseName(c.n); bf[k] = (bf[k] || 0) + c.q; }); Object.entries(bf).forEach(([k, n]) => { if (n > 1) err.push(`${App.ZONES[uz]} : ${k} en ${n} exemplaires (ils doivent être tous différents)`); }); }
  const unl = new Set(d.unl || []); if (d.g === 'onepiece') (d.cards || []).forEach(c => { if (App.opKind(App.card('onepiece', c.p) || c) === 'U') unl.add(App.baseName(c.n)); });
  if (d.fmt !== 'Libre') Object.entries(by).forEach(([k, n]) => { if (n > lim && !(G.exempt && G.exempt(k)) && !unl.has(k)) err.push(`${k} : ${n} exemplaires (max ${lim})`); });
  return err;
};
App.deckNeeds = d => { // ce qu'il manque par rapport à la collection
  const own = ownedByBase(d.g), mb = minByBase(d.g); const need = {};
  (d.cards || []).forEach(c => { const k = norm(App.baseName(c.n)); need[k] = need[k] || {n:App.baseName(c.n), q:0, p:c.p}; need[k].q += c.q; });
  const miss = []; let have = 0, tot = 0, cost = 0;
  for (const k in need) { const n = need[k]; const o = Math.min(own[k] || 0, n.q); have += o; tot += n.q; if (o < n.q) { const pr = mb[k]?.p ?? App.basePrice(d.g, n.p); miss.push({...n, miss:n.q - o, pr}); cost += (pr || 0) * (n.q - o); } }
  return {miss, have, tot, cost, pct:App.pct(have, tot)};
};
App.deckValue = d => sum((d.cards || []).map(c => (App.basePrice(d.g, c.p) || 0) * c.q));

/* ---------- liste des decks ---------- */
App.views.decks = () => {
  const gl = App.gameList(); const g = S.sub.dg;
  let ds = Object.values(S.decks).filter(d => !g || d.g === g).sort((a, b) => (b.upd || '').localeCompare(a.upd || ''));
  ds.forEach(d => App.need(d.g));
  const st = App.tourStats ? App.tourStats(Object.values(S.tours), {}) : null;
  const all = Object.values(S.decks); const leadOf = d => (d.cards || []).find(c => ['leader','commander'].includes(c.z)) || (d.cards || [])[0];
  const art = ds.map(d => { const c = leadOf(d); return c && [d.g, c.p, c.n]; }).filter(Boolean);
  return `${App.pageHero({kick:t('Decks'), big:`${all.length} deck${all.length > 1 ? 's' : ''}`, sub:st?.m ? `${st.wr} % de victoires sur ${st.m} matchs` : 'Construis, importe, exporte vers OPTCGSim', art, btn:`<button class="b gl" data-act="newDeck">+ ${t('Nouveau deck')}</button>`})}
  <div class="tabs"><button class="tab ${!g ? 'on' : ''}" data-act="dGame" data-g="">${t('Tous les jeux')}</button>${gl.map(k => `<button class="tab ${k === g ? 'on' : ''}" data-act="dGame" data-g="${k}">${esc(GAMES[k].name)}</button>`).join('')}</div>
  <div class="grid">${ds.map(d => { const ok = S.cat[d.g]; const v = ok ? App.validate(d) : []; const nd = ok ? App.deckNeeds(d) : null; const ds2 = st?.byDeck?.[d.id];
    const lead = (d.cards || []).find(c => ['leader','commander'].includes(c.z));
    const la = lead || (d.cards || [])[0];
    return `<a class="card dk" href="#deck-${esc(d.id)}" style="--gc:${GAMES[d.g].c}">${la && !S.prof?.noImg ? `<span class="dkart" aria-hidden="true">${App.thumb(d.g, la.p, la.n)}</span>` : ''}<div class="row sp"><b style="font-size:18px">${esc(d.name)}</b><span class="chip">${esc(GAMES[d.g].short)} · ${esc(d.fmt || '')}</span></div>
    ${lead ? `<small>${esc(App.ZONES[lead.z])} : ${esc(App.baseName(lead.n))}</small>` : ''}
    <small>${count(d)} cartes · ${ok ? (v.length ? `<span class="L">${v.length} problème(s)</span>` : '<span class="W">valide</span>') : '…'}${ds2 ? ` · ${ds2.wr} % de victoires (${ds2.m} matchs)` : ''}</small>
    ${nd ? `<div class="bar"><i style="width:${nd.pct}%"></i></div><small>${nd.pct} % possédé${nd.cost ? ` · ${money(nd.cost)} pour compléter` : ''}</small>` : ''}</a>`; }).join('') || '<div class="empty">Aucun deck. Crée ton premier deck ou importe une decklist.</div>'}</div>`;
};
App.act.dGame = el => { S.sub.dg = el.dataset.g; App.render(); };
App.act.newDeck = () => {
  const gl = App.gameList(); const g0 = S.sub.dg || gl[0];
  App.modal(`<h2>${t('Nouveau deck')}</h2><form id="ndF" class="form"><label>Jeu<select name="g" id="ndG">${gl.map(k => `<option value="${k}" ${k === g0 ? 'selected' : ''}>${esc(GAMES[k].name)}</option>`).join('')}</select></label>
  <label>Format<select name="f" id="ndFm"></select></label><label class="full">Nom<input name="n" required maxlength="60" placeholder="ex. Luffy violet, Dragapult ex…"></label>
  <label class="full">Decklist à importer (optionnel)<textarea name="l" rows="5" placeholder="4 Monkey.D.Luffy (OP09-061)&#10;4xOP01-016"></textarea></label><button class="b p full">Créer</button></form>`);
  const fm = () => { $('#ndFm').innerHTML = GAMES[$('#ndG').value].fmts.map(f => `<option>${esc(f)}</option>`).join(''); }; fm(); $('#ndG').onchange = fm;
  $('#ndF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const g = f.get('g');
    const d = {id:App.rid(), g, name:String(f.get('n')).trim(), fmt:f.get('f'), cards:[], notes:'', created:today(), upd:new Date().toISOString(), versions:[]};
    const txt = String(f.get('l') || '').trim();
    App.close();
    if (txt) { await App.loadCat(g); const r = importList(g, txt); d.cards = r.cards; if (r.ko.length) App.toast(r.ko.length + ' ligne(s) non reconnue(s)'); }
    await App.saveDeck(d); App.go('deck-' + d.id); };
};

/* ---------- import / export de decklist ---------- */
function importList(g, txt){
  const cat = S.cat[g]; const out = []; const ko = []; let z = 'main';
  const zmap = {leader:'leader', main:'main', 'main deck':'main', deck:'main', mainboard:'main', extra:'extra', 'extra deck':'extra', side:'side', sideboard:'side', 'side deck':'side', commander:'commander', commandant:'commander', base:'base', legend:'legend', 'champion legend':'legend', legende:'legend', champion:'champion', 'chosen champion':'champion', 'champion choisi':'champion', runes:'runes', rune:'runes', 'rune deck':'runes', battlefields:'battlefields', battlefield:'battlefields', 'champs de bataille':'battlefields', legends:'legends', legendes:'legends', resources:'resources', 'resource deck':'resources', ressources:'resources'};
  for (let line of txt.split(/\r?\n/)) {
    line = line.trim(); if (!line || line.startsWith('//') || line.startsWith('#')) continue;
    if (/^(pok[eé]mon|trainers?|energy|dresseurs?|[ée]nergies?|total cards|cartes)\s*[:(-]?\s*\d*\)?$/i.test(line)) continue;
    const hz = norm(line.replace(/[:\-=]+$/, '').replace(/\(\d+\)$/, '').trim()); if (zmap[hz]) { z = zmap[hz]; continue; }
    let m = line.match(/^(\d+)\s*x?\s*(.+)$/i) || null; let q, name;
    if (m) { q = +m[1]; name = m[2]; } else if ((m = line.match(/^(.+?)\s+x?(\d+)$/i))) { q = +m[2]; name = m[1]; } else { q = 1; name = line; }
    name = name.replace(/\s+\[[^\]]*\]$/, '').trim();
    const code = (name.match(/\b([A-Z]{1,5}\d{0,3}[a-z]?-\d{2,4}[a-z]?)\b/i) || [])[1];
    let c = null;
    if (code) { const cu = code.toUpperCase(); c = cat.list.filter(x => x.n.toUpperCase().includes(cu) || (x.nr || '').toUpperCase() === cu).sort((a, b) => a.n.length - b.n.length)[0]; }
    if (!c) { const k = norm(name.replace(/\s+[A-Z]{2,5}\s+\d+[a-z]?$/i, '')); const cs = cat.list.filter(x => norm(App.baseName(x.n)) === k || x.k === k); c = cs.sort((a, b) => (App.basePrice(g, a.id) ?? 1e9) - (App.basePrice(g, b.id) ?? 1e9))[0]; }
    if (!c) { const k = norm(name); c = cat.list.find(x => x.k.startsWith(k)); }
    if (!c) { ko.push(line); continue; }
    let zz = z; if (g === 'onepiece' && z === 'main' && !out.some(x => x.z === 'leader') && (/leader/i.test(line) || App.opKind(c) === 'L' || (!out.length && q === 1 && !App.S.cat.onepiece?.kinds?.[App.cardCode(c)] && !Object.keys(App.S.cat.onepiece?.kinds || {}).length))) zz = 'leader';
    const ex = out.find(x => x.p === c.id && x.z === zz); if (ex) ex.q += q; else out.push({p:c.id, n:c.n, q, z:zz});
  }
  return {cards:out, ko};
}
const exportSim = d => ['leader', 'main'].flatMap(z => (d.cards || []).filter(c => c.z === z)).map(c => { const code = App.cardCode(App.card('onepiece', c.p) || c); return code ? `${c.q}x${code}` : `${c.q}x${c.n}`; }).join('\n');
const exportList = d => GAMES[d.g].zones.map(z => { const cs = (d.cards || []).filter(c => c.z === z); return cs.length ? `${App.ZONES[z]} (${sum(cs.map(c => c.q))})\n` + cs.map(c => `${c.q} ${c.n}`).join('\n') : ''; }).filter(Boolean).join('\n\n');

/* ---------- éditeur de deck ---------- */
App.views.deck = () => {
  const d = S.decks[S.arg]; if (!d) return S.ready.decks ? '<div class="empty">Deck introuvable. <a href="#decks">Retour aux decks</a></div>' : '<div class="boot">Chargement…</div>';
  if (!App.need(d.g)) return `<div class="empty">Chargement du catalogue ${esc(GAMES[d.g].name)} <span id="prog-${d.g}"></span>…</div>`;
  const G = GAMES[d.g]; const v = App.validate(d); const nd = App.deckNeeds(d);
  const own = ownedByBase(d.g);
  const st = App.tourStats ? App.tourStats(Object.values(S.tours).filter(x => x.deck === d.id), {}) : null;
  const zone = z => { const cs = (d.cards || []).filter(c => c.z === z); return `<div class="sec"><h3>${App.ZONES[z]} <span class="mute">(${sum(cs.map(c => c.q))})</span></h3><button class="b s" data-act="dkAdd" data-z="${z}">+ ${t('Ajouter')}</button></div>
    <div class="list">${cs.map(c => { const k = norm(App.baseName(c.n)); const o = own[k] || 0; return `<div class="li">${App.thumb(d.g, c.p, c.n, 'sm')}<span class="t"><b>${esc(c.n)}</b><small>${esc(App.setOf(d.g, c.p))} · ${money(App.basePrice(d.g, c.p))} · ${o >= c.q ? `<span class="W">possédée${o > c.q ? ` (${o})` : ''}</span>` : `<span class="L">${o}/${c.q} possédée(s)</span>`}${(() => { const m = App.ownedMark(d.g, c); return m ? ` <span class="ownq">déclarées sans saisie : <button class="lnk" data-act="dkOwnQ" data-n="${esc(c.n)}" data-d="-1" aria-label="une de moins">−</button><b>${m}</b><button class="lnk" data-act="dkOwnQ" data-n="${esc(c.n)}" data-d="1" aria-label="une de plus">+</button><button class="lnk" data-act="dkOwnQ" data-n="${esc(c.n)}" data-d="0">retirer</button></span>` : o < c.q ? ` <button class="lnk" data-act="dkOwn" data-p="${c.p}" data-z="${z}">Je l’ai</button>` : ''; })()}${(d.unl || []).includes(App.baseName(c.n)) ? ' · sans limite' : ''}</small><span class="row" style="gap:6px;margin-top:3px"><button class="lnk" data-act="dkVer" data-p="${c.p}" data-z="${z}">Version</button>${['main','side','extra'].includes(z) ? `<button class="lnk" data-act="dkUnl" data-n="${esc(App.baseName(c.n))}">${(d.unl || []).includes(App.baseName(c.n)) ? 'Limite normale' : 'Sans limite d’exemplaires'}</button>` : ''}</span></span><span class="cnt"><button data-act="dkQ" data-p="${c.p}" data-z="${z}" data-d="-1" aria-label="retirer">−</button><b>${c.q}</b><button data-act="dkQ" data-p="${c.p}" data-z="${z}" data-d="1" aria-label="ajouter">+</button></span></div>`; }).join('') || '<div class="empty" style="padding:14px">Vide</div>'}</div>`; };
  const vers = (d.versions || []).slice().reverse();
  return `<a href="#decks" class="b s" style="margin-bottom:10px">← ${t('Decks')}</a>
  <div class="hero" style="margin-top:0;background:${G.c};color:#fff"><small>${esc(G.name)} · ${esc(d.fmt || '')}</small><h1 style="margin:4px 0">${esc(d.name)}</h1><div class="chg">${count(d)} cartes · valeur ${money(App.deckValue(d))} · ${nd.pct} % possédé${st && st.m ? ` · ${st.wr} % de victoires sur ${st.m} matchs` : ''}</div></div>
  <div class="row"><button class="b" data-act="dkEdit">${t('Modifier')}</button><button class="b" data-act="dkImport">${t('Importer')}</button><button class="b" data-act="dkExport">${t('Exporter')}</button><button class="b" data-act="dkVersion">Enregistrer une version</button><button class="b d" data-act="dkDel">${t('Supprimer')}</button></div>
  ${v.length ? `<div class="note" style="margin-top:12px;border-color:var(--loss)"><b>Deck non valide :</b><br>${v.map(esc).join('<br>')}</div>` : `<div class="note" style="margin-top:12px;border-color:var(--win)">Deck valide pour le format ${esc(d.fmt || '')}.</div>`}
  ${G.zones.map(zone).join('')}
  <div class="sec"><h2>Comparaison avec ma collection</h2></div>
  <div class="kpis"><div class="kpi"><b>${nd.have}/${nd.tot}</b><span>cartes possédées</span></div><div class="kpi"><b>${money(nd.cost)}</b><span>pour compléter (prix les plus bas, toutes versions)</span></div></div>
  ${nd.miss.length ? `<div class="list" style="margin-top:8px">${nd.miss.map(m => `<button class="li" data-act="cardInfo" data-g="${d.g}" data-p="${m.p}"><span class="t"><b>${m.miss}× ${esc(m.n)}</b><small>manquante(s)</small></span><span class="v">${money(m.pr)}</span></button>`).join('')}</div><div class="row" style="margin-top:8px"><button class="b" data-act="dkWish">Ajouter les manquantes à ma wishlist</button><button class="b" data-act="dkOwnAll">J’ai déjà tout ce deck</button></div>` : ''}${(d.cards || []).some(c => App.ownedMark(d.g, c)) ? '<div class="row" style="margin-top:8px"><button class="b" data-act="dkOwnClr">Retirer les cartes déclarées « je l’ai »</button></div>' : ''}
  <div class="sec"><h2>Notes</h2></div><textarea id="dkNotes" placeholder="Plan de jeu, mulligans, choix de cartes…">${esc(d.notes || '')}</textarea><button class="b s" data-act="dkSaveNotes" style="margin-top:6px">Enregistrer les notes</button>
  <div class="sec"><h2>Historique des versions</h2></div>
  <div class="list">${vers.map(x => `<details class="card"><summary style="cursor:pointer;font-weight:700;min-height:32px">v${x.v} · ${App.fmtDate(x.date)}${x.note ? ' · ' + esc(x.note) : ''}</summary>${diffHtml(x.diff)}</details>`).join('') || '<div class="empty">Aucune version enregistrée. Clique sur « Enregistrer une version » après chaque changement de liste.</div>'}</div>`;
};
const diffHtml = df => !df || (!df.add.length && !df.rem.length) ? '<p class="mute" style="margin:8px 0 0">Version initiale ou sans changement.</p>' : `<div style="margin-top:8px">${df.add.map(x => `<div class="W">+${x.q} ${esc(x.n)}</div>`).join('')}${df.rem.map(x => `<div class="L">−${x.q} ${esc(x.n)}</div>`).join('')}</div>`;
const curDeck = () => S.decks[S.arg];
const save = async d => { d.upd = new Date().toISOString(); await App.saveDeck(d); App.rerender(); };
App.act.dkQ = async el => { const d = {...curDeck()}; d.cards = (d.cards || []).map(c => ({...c})); const c = d.cards.find(x => x.p === +el.dataset.p && x.z === el.dataset.z); if (!c) return; c.q += +el.dataset.d; if (c.q <= 0) d.cards = d.cards.filter(x => x !== c); await save(d); };
App.act.dkAdd = async el => { const d0 = curDeck(); const r = await App.pickCard(d0.g, {title:'Ajouter au ' + App.ZONES[el.dataset.z].toLowerCase()}); if (!r) return; App.close();
  const d = {...curDeck()}; d.cards = (d.cards || []).map(c => ({...c})); const z = el.dataset.z; const ex = d.cards.find(x => x.p === r.c.id && x.z === z);
  if (ex) ex.q++; else d.cards.push({p:r.c.id, n:r.c.n, q:['leader','base','commander','legend','champion','battlefields','legends'].includes(z) ? 1 : z === 'runes' ? 6 : z === 'resources' ? 10 : (GAMES[d.g].max || 4), z}); await save(d); App.toast('Ajoutée'); };
App.act.dkEdit = () => { const d = curDeck();
  App.modal(`<h2>${t('Modifier')}</h2><form id="deF" class="form"><label class="full">Nom<input name="n" value="${esc(d.name)}" required maxlength="60"></label><label>Format<select name="f">${GAMES[d.g].fmts.map(f => `<option ${f === d.fmt ? 'selected' : ''}>${esc(f)}</option>`).join('')}</select></label><button class="b p full">${t('Enregistrer')}</button></form>`);
  $('#deF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); App.close(); await save({...curDeck(), name:String(f.get('n')).trim(), fmt:f.get('f')}); }; };
App.act.dkImport = () => { const d = curDeck();
  App.modal(`<h2>Importer une decklist</h2><p class="mute">Une carte par ligne : « 4 Nom », « 4x Nom », « Nom x4 » ou un code (« 4xOP01-016 »). Les titres Leader / Main / Side / Extra changent de zone.</p><textarea id="diT" rows="10"></textarea>
  <div class="seg" style="margin:10px 0"><button class="on" data-m="rep">Remplacer la liste</button><button data-m="add">Ajouter à la liste</button></div><button class="b p" id="diGo">Importer</button><div id="diR"></div>`);
  let mode = 'rep'; $$('#mbody [data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; $$('#mbody [data-m]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#diGo').onclick = async () => { const r = importList(d.g, $('#diT').value); const nd = {...curDeck()}; nd.cards = mode === 'rep' ? r.cards : [...(nd.cards || []).map(c => ({...c}))];
    if (mode === 'add') r.cards.forEach(c => { const ex = nd.cards.find(x => x.p === c.p && x.z === c.z); if (ex) ex.q += c.q; else nd.cards.push(c); });
    await save(nd); if (r.ko.length) $('#diR').innerHTML = `<p class="L" style="margin-top:10px">Non reconnues :</p><ul>${r.ko.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`; else { App.close(); App.toast('Decklist importée'); } }; };
App.act.dkExport = () => { const d0 = curDeck(); const sim = d0.g === 'onepiece'; let txt = sim ? exportSim(d0) : exportList(d0);
  App.modal(`<h2>${t('Exporter')}</h2>${sim ? `<div class="seg" style="margin-bottom:10px"><button class="on" data-x="sim">OPTCG Sim</button><button data-x="txt">Liste lisible</button></div>` : ''}<textarea id="dxT" rows="14" readonly>${esc(txt)}</textarea><div class="row" style="margin-top:10px"><button class="b p" id="dxC">Copier</button><button class="b" id="dxD">Télécharger .txt</button></div>`);
  $$('#mbody [data-x]').forEach(b => b.onclick = () => { txt = b.dataset.x === 'sim' ? exportSim(d0) : exportList(d0); $('#dxT').value = txt; $$('#mbody [data-x]').forEach(x => x.classList.toggle('on', x === b)); });
  $('#dxC').onclick = async () => { try { await navigator.clipboard.writeText(txt); App.toast('Copié'); } catch { $('#dxT').select(); App.toast('Sélectionné : copie avec Ctrl+C'); } };
  $('#dxD').onclick = () => App.download(curDeck().name + '.txt', new Blob([txt], {type:'text/plain'})); };
App.act.dkVersion = () => { const d = curDeck();
  App.modal(`<h2>Enregistrer une version</h2><form id="dvF" class="form"><label class="full">Note (optionnel)<input name="n" maxlength="80" placeholder="ex. +2 Gordon pour le matchup Enel"></label><button class="b p full">${t('Enregistrer')}</button></form>`);
  $('#dvF').onsubmit = async e => { e.preventDefault(); const note = String(new FormData(e.target).get('n')).trim();
    const nd = {...curDeck()}; const vs = [...(nd.versions || [])]; const prev = vs.length ? vs[vs.length - 1].cards : [];
    const m = l => { const o = {}; l.forEach(c => o[c.p + c.z] = {n:c.n, q:(o[c.p + c.z]?.q || 0) + c.q}); return o; }; const a = m(prev), b = m(nd.cards || []);
    const df = {add:[], rem:[]}; new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => { const x = (b[k]?.q || 0) - (a[k]?.q || 0); if (x > 0) df.add.push({n:b[k].n, q:x}); if (x < 0) df.rem.push({n:a[k].n, q:-x}); });
    vs.push({v:(vs[vs.length - 1]?.v || 0) + 1, date:today(), note, cards:(nd.cards || []).map(c => ({...c})), diff:df}); nd.versions = vs.slice(-30);
    App.close(); await save(nd); App.toast('Version enregistrée'); }; };
App.act.dkOwn = async el => { const d = curDeck(); const c = (d.cards || []).find(x => x.p === +el.dataset.p && x.z === el.dataset.z); if (!c) return;
  const k = norm(App.baseName(c.n)); const need = sum((d.cards || []).filter(x => norm(App.baseName(x.n)) === k).map(x => x.q));
  const own = {...(S.prof?.own || {})}; own[d.g] = {...(own[d.g] || {}), [k]:Math.max(need, own[d.g]?.[k] || 0)}; await App.saveProf({own}); App.toast('Notée comme possédée (sans l’ajouter à la collection)'); App.rerender(); };
App.act.dkOwnQ = async el => { const g = curDeck().g; const k = norm(App.baseName(el.dataset.n)); const d = +el.dataset.d;
  const own = {...(S.prof?.own || {})}; const m = {...(own[g] || {})}; const v = d === 0 ? 0 : Math.max(0, (m[k] || 0) + d);
  if (v) m[k] = v; else delete m[k]; own[g] = m; await App.saveProf({own}); App.rerender(); };
App.act.dkOwnClr = async () => { const d = curDeck(); if (!await App.confirm('Retirer les cartes de ce deck que tu avais déclarées possédées (sans les saisir) ?', 'Retirer')) return;
  const own = {...(S.prof?.own || {})}; const m = {...(own[d.g] || {})}; (d.cards || []).forEach(c => delete m[norm(App.baseName(c.n))]); own[d.g] = m; await App.saveProf({own}); App.rerender(); };
App.act.dkOwnAll = async () => { const d = curDeck(); const own = {...(S.prof?.own || {})}; const m = {...(own[d.g] || {})};
  (d.cards || []).forEach(c => { const k = norm(App.baseName(c.n)); m[k] = Math.max(m[k] || 0, sum((d.cards || []).filter(x => norm(App.baseName(x.n)) === k).map(x => x.q))); });
  own[d.g] = m; await App.saveProf({own}); App.toast('Tout le deck est noté comme possédé'); App.rerender(); };
App.act.dkUnl = async el => { const d = {...curDeck()}; const n = el.dataset.n; const u = new Set(d.unl || []); u.has(n) ? u.delete(n) : u.add(n); d.unl = [...u]; await save(d); };
App.act.dkVer = el => { const d = curDeck(); const c0 = (d.cards || []).find(x => x.p === +el.dataset.p && x.z === el.dataset.z); if (!c0) return;
  const cat = S.cat[d.g]; const code = App.cardCode(App.card(d.g, c0.p) || c0); const b = norm(App.baseName(c0.n));
  const vs = cat.list.filter(x => code ? App.cardCode(x) === code : norm(App.baseName(x.n)) === b).sort((a, b2) => (App.basePrice(d.g, a.id) ?? 1e9) - (App.basePrice(d.g, b2.id) ?? 1e9)).slice(0, 60);
  App.modal(`<h2>Quelle version ?</h2><p class="mute">${esc(App.baseName(c0.n))} : choisis la version de ta liste (normale, alt, manga, promo…).</p>
  <div class="cgrid">${vs.map(x => `<button class="ccard${x.id === c0.p ? ' on' : ''}" data-v="${x.id}">${App.thumb(d.g, x.id, x.n)}<b>${esc(x.n.replace(/^.*?\(/, '('))}</b><small class="mute">${esc(App.setOf(d.g, x.id, x.e))}</small><span class="val">${money(App.basePrice(d.g, x.id))}</span></button>`).join('')}</div>`);
  /* plusieurs versions d'une même carte : on peut n'en passer qu'une partie dans la version choisie */
  const apply = async (vid, n) => { const nd = {...curDeck()}; nd.cards = (nd.cards || []).map(c => ({...c})); const c = nd.cards.find(x => x.p === c0.p && x.z === c0.z); const nc = App.card(d.g, vid); if (!c || !nc || nc.id === c.p) return App.close();
    n = Math.max(1, Math.min(c.q, n || c.q)); const ex = nd.cards.find(x => x.p === nc.id && x.z === c.z && x !== c);
    if (ex) ex.q += n; else nd.cards.splice(nd.cards.indexOf(c) + 1, 0, {...c, p:nc.id, n:nc.n, q:n});
    c.q -= n; if (c.q <= 0) nd.cards = nd.cards.filter(x => x !== c);
    App.close(); await save(nd); if (n < c0.q) App.toast(`${n} exemplaire(s) passé(s) dans cette version`); };
  $$('#mbody [data-v]').forEach(bt => bt.onclick = () => { const vid = bt.dataset.v; if (c0.q <= 1 || +vid === c0.p) return apply(vid, c0.q);
    App.modal(`<h2>Combien dans cette version ?</h2><p class="mute">Tu as ${c0.q} × ${esc(App.baseName(c0.n))}. Choisis combien d’exemplaires utilisent cette version ; les autres gardent la leur. Recommence pour une troisième version.</p>
      <div class="row" style="flex-wrap:wrap;gap:8px;margin:12px 0">${Array.from({length:c0.q}, (_, i) => `<button class="b ${i + 1 === c0.q ? 'p' : ''}" data-n="${i + 1}">${i + 1 === c0.q ? `Les ${c0.q}` : i + 1}</button>`).join('')}</div>`);
    $$('#mbody [data-n]').forEach(x => x.onclick = () => apply(vid, +x.dataset.n)); }); };
App.act.dkSaveNotes = async () => { await save({...curDeck(), notes:$('#dkNotes').value}); App.toast('Notes enregistrées'); };
App.act.dkDel = async () => { if (!await App.confirm('Supprimer ce deck ?', t('Supprimer'))) return; await App.delDeck(S.arg); App.go('decks'); };
App.act.dkWish = async () => { const d = curDeck(); const nd = App.deckNeeds(d); const it = {...(S.wish[d.g]?.items || {})}; const mb = minByBase(d.g);
  nd.miss.forEach(m => { const id = mb[norm(m.n)]?.id || m.p; const c = App.card(d.g, id); if (!Object.values(it).some(w => w.p === id)) it[App.rid()] = {p:id, n:c ? c.n : m.n, q:m.miss, d:today()}; });
  await App.saveWish(d.g, it); App.toast('Ajoutées à la wishlist'); };

App.download = (name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/[^\w\-. ]+/g, '_'); document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); };
}
