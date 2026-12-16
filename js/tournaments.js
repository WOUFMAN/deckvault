/* DeckVault – tournois, rondes, stats et matchups */
{
const {$, $$, esc, t, money, GAMES, sum, today, norm} = App; const S = App.S;
S.sub.tg = S.sub.tg || ''; S.sub.sg = S.sub.sg || ''; S.sub.sd = S.sub.sd || ''; S.sub.sp = S.sub.sp || 0; S.sub.spt = S.sub.spt || false;

/* ---------- calculs ---------- */
App.tourStats = (tours, f={}) => {
  const st = {m:0, w:0, l:0, d:0, tours:0, tops:0, firsts:0, net:0, byDeck:{}, byOpp:{}, byGame:{}, first:{m:0, w:0}, second:{m:0, w:0}, dice:{m:0, w:0}, months:{}, pt:{m:0, w:0}};
  for (const tr of tours) {
    if (f.g && tr.g !== f.g) continue; if (f.deck && tr.deck !== f.deck) continue; if (f.since && (tr.date || '') < f.since) continue;
    const pt = tr.type === 'Playtest';
    if (pt && !f.pt) { (tr.rounds || []).forEach(r => { if (r.r) { st.pt.m++; if (r.r === 'W') st.pt.w++; } }); continue; }
    const rs = (tr.rounds || []).filter(r => r.r); if (!rs.length && !tr.rank) continue;
    if (!pt) { st.tours++; if (tr.rank && tr.rank <= 3) st.tops++; if (tr.rank === 1) st.firsts++; st.net += sum((tr.prizes || []).map(p => +p.v || 0)) - (+tr.fee || 0); }
    const dk = tr.deck || ('_' + (tr.deckName || '?')); const D = st.byDeck[dk] = st.byDeck[dk] || {m:0, w:0, l:0, d:0, name:tr.deckName, g:tr.g};
    const G = st.byGame[tr.g] = st.byGame[tr.g] || {m:0, w:0};
    const mo = (tr.date || '').slice(0, 7); const M = st.months[mo] = st.months[mo] || {m:0, w:0};
    for (const r of rs) {
      st.m++; D.m++; G.m++; M.m++;
      const W = r.r === 'W'; if (W) { st.w++; D.w++; G.w++; M.w++; } else if (r.r === 'L') { st.l++; D.l++; } else { st.d++; D.d++; }
      const ok = norm(r.od || '') || '(inconnu)'; const O = st.byOpp[tr.g + '|' + ok] = st.byOpp[tr.g + '|' + ok] || {name:r.od || 'Inconnu', g:tr.g, m:0, w:0, l:0, d:0};
      O.m++; if (W) O.w++; else if (r.r === 'L') O.l++; else O.d++;
      if (r.fs === 'F') { st.first.m++; if (W) st.first.w++; } if (r.fs === 'S') { st.second.m++; if (W) st.second.w++; }
      if (r.dice) { st.dice.m++; if (r.dice === 'W') st.dice.w++; }
    }
  }
  st.wr = App.pct(st.w, st.m); for (const k in st.byDeck) st.byDeck[k].wr = App.pct(st.byDeck[k].w, st.byDeck[k].m); for (const k in st.byOpp) st.byOpp[k].wr = App.pct(st.byOpp[k].w, st.byOpp[k].m);
  return st;
};
const rec = tr => { const rs = (tr.rounds || []).filter(r => r.r); return `${rs.filter(r => r.r === 'W').length}-${rs.filter(r => r.r === 'L').length}${rs.some(r => r.r === 'D') ? '-' + rs.filter(r => r.r === 'D').length : ''}`; };
App.rec = rec;
App.tourRow = tr => `<a class="li" href="#tournoi-${esc(tr.id)}" style="text-decoration:none">${App.gdot(tr.g)}<span class="t"><b>${tr.won ? '🏆 ' : ''}${esc(tr.name || tr.type || 'Tournoi')}</b><small>${App.fmtDate(tr.date)} · ${esc(tr.type || '')} · ${esc(tr.deckName || 'deck ?')}</small></span><span class="v">${rec(tr)}${tr.rank ? `<small class="mute" style="display:block">${tr.rank}${tr.players ? '/' + tr.players : ''}</small>` : ''}</span></a>`;

/* ---------- leaders One Piece (liste, image) ---------- */
const DICE = '<svg class="ico-die" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.4"/><circle cx="15.5" cy="15.5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="15.5" cy="8.5" r="1.4"/><circle cx="8.5" cy="15.5" r="1.4"/></svg>';
App.DICE = DICE;
const leaderOpts = g => g !== 'onepiece' ? '' : (App.need('onepiece'), App.leaders().map(c => { const code = App.cardCode(c); const col = S.cat.onepiece.lcol?.[code] || ''; return `<option value="${esc(App.baseName(c.n).replace(/\s*\([A-Z]{1,4}\d{0,3}-\d{2,4}\)\s*$/, ''))} (${code})">${esc(col)}</option>`; }).join(''));
const leaderOf = (g, txt) => { if (g !== 'onepiece' || !txt) return null; const code = (String(txt).match(/\(([A-Z]{1,4}\d{0,3}-\d{2,4})\)/) || [])[1]; if (!code) return null; const L = App.leaders().find(c => App.cardCode(c) === code); if (L) return L;
  // liste des leaders indisponible (source optcgapi muette) : n'importe quelle fiche de ce numéro, la plus simple
  const set = code.split('-')[0]; const score = c => { const en = App.expName('onepiece', c.e); return (en.startsWith(set) ? 0 : 4) + (/non-english/i.test(en) ? 2 : 0) + (/\(V\.[2-9]\)/.test(c.n) ? 1 : 0); };
  let best = null; for (const c of (S.cat.onepiece?.list || [])) if (App.cardCode(c) === code && (!best || score(c) < score(best) || (score(c) === score(best) && c.id < best.id))) best = c; return best; };
const myLeader = tr => { if (tr.g !== 'onepiece') return null; const d = tr.deck && S.decks[tr.deck]; const lc = d && (d.cards || []).find(c => c.z === 'leader'); if (lc) return App.card('onepiece', lc.p) || {id:lc.p, n:lc.n}; return leaderOf(tr.g, tr.lead); };
const ldThumb = c => c ? `<span class="ldr">${App.thumb('onepiece', c.id, c.n, 'sm')}</span>` : '<span class="ldr ldr-x">?</span>';
App.leaderOf = leaderOf;

/* ---------- liste ---------- */
App.views.tournois = () => {
  const gl = App.gameList(); const g = S.sub.tg;
  const all = Object.values(S.tours).filter(x => !g || x.g === g).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const real = all.filter(x => x.type !== 'Playtest'), pt = all.filter(x => x.type === 'Playtest');
  const st = App.tourStats(all, {});
  const seenL = new Set(); const art = real.map(myLeader).filter(c => c && !seenL.has(c.id) && seenL.add(c.id)).map(c => ['onepiece', c.id, c.n]);
  return `${App.pageHero({kick:t('Tournois'), big:st.m ? `${st.wr} %` : real.length ? `${real.length} tournoi${real.length > 1 ? 's' : ''}` : 'Journal', sub:st.m ? `de victoires · ${st.tours} tournois · ${st.firsts} gagné${st.firsts > 1 ? 's' : ''}` : 'Note tes rondes, tes leaders et tes lots', art, btn:`<button class="b gl" data-act="newTour">+ ${t('Nouveau tournoi')}</button>`})}
  <div class="tabs"><a class="tab on" href="#tournois">Journal</a><a class="tab" href="#stats">${t('Stats')} et matchups</a></div>
  <div class="tabs"><button class="tab ${!g ? 'on' : ''}" data-act="tGame" data-g="">${t('Tous les jeux')}</button>${gl.map(k => `<button class="tab ${k === g ? 'on' : ''}" data-act="tGame" data-g="${k}">${esc(GAMES[k].name)}</button>`).join('')}</div>
  ${st.m ? `<div class="kpis" style="margin-bottom:12px"><div class="kpi"><b>${st.wr} %</b><span>${st.w}V · ${st.l}D · ${st.d}N</span></div><div class="kpi"><b>${st.tours}</b><span>tournois</span></div><div class="kpi"><b>${st.firsts}</b><span>victoires de tournoi</span></div><div class="kpi"><b>${money(st.net, {sign:true, round:true})}</b><span>lots − inscriptions</span></div></div>` : ''}
  <div class="list">${real.map(App.tourRow).join('') || '<div class="empty">Aucun tournoi. Ajoute ton prochain local ou ta Treasure Cup.</div>'}</div>
  ${pt.length ? `<div class="sec"><h2>Sessions de test</h2></div><div class="list">${pt.map(App.tourRow).join('')}</div>` : ''}`;
};
App.act.tGame = el => { S.sub.tg = el.dataset.g; App.render(); };

const tourForm = (tr) => {
  const gl = App.gameList(); const isNew = !tr; tr = tr || {g:S.sub.tg || gl[0], date:today(), type:'Local', rounds:[]};
  const deckOpts = g => Object.values(S.decks).filter(d => d.g === g).map(d => `<option value="${esc(d.id)}" ${tr.deck === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
  App.modal(`<h2>${isNew ? t('Nouveau tournoi') : 'Infos du tournoi'}</h2><form id="tF" class="form">
  <label>Jeu<select name="g" id="tG">${gl.map(k => `<option value="${k}" ${k === tr.g ? 'selected' : ''}>${esc(GAMES[k].name)}</option>`).join('')}</select></label>
  <label>Type<select name="type">${App.TTYPES.map(x => `<option ${x === tr.type ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <label class="full">Nom<input name="name" value="${esc(tr.name || '')}" maxlength="80" placeholder="ex. Locale du vendredi – Ma boutique"></label>
  <label>Date<input name="date" type="date" value="${esc(tr.date)}" required></label><label>Lieu / boutique<input name="place" value="${esc(tr.place || '')}" maxlength="80"></label>
  <label>Format<input name="fmt" value="${esc(tr.fmt || '')}" list="fmtL" maxlength="40"><datalist id="fmtL">${[...new Set(gl.flatMap(k => GAMES[k].fmts))].map(f => `<option>${esc(f)}</option>`).join('')}</datalist></label>
  <label>Nombre de joueurs<input name="players" type="number" min="0" value="${tr.players ?? ''}"></label>
  <label>Deck joué<select name="deck" id="tD"><option value="">— Saisie libre —</option>${deckOpts(tr.g)}</select></label>
  <label>Nom du deck (si libre)<input name="deckName" value="${esc(tr.deck ? '' : tr.deckName || '')}" maxlength="60"></label>
  <label class="full" id="tLw" ${tr.g === 'onepiece' ? '' : 'hidden'}>Mon leader (si deck libre)<input name="lead" value="${esc(tr.lead || '')}" list="ldL" maxlength="80" placeholder="Tape le nom du leader…" autocomplete="off"><datalist id="ldL">${leaderOpts(tr.g)}</datalist></label>
  <label>Inscription (€)<input name="fee" type="number" min="0" step="0.5" value="${tr.fee ?? ''}"></label>
  <button class="b p full">${isNew ? 'Créer et ajouter les rondes' : t('Enregistrer')}</button></form>`);
  $('#tG').onchange = () => { tr.g = $('#tG').value; $('#tD').innerHTML = '<option value="">— Saisie libre —</option>' + deckOpts(tr.g); $('#tLw').hidden = tr.g !== 'onepiece'; if (tr.g === 'onepiece') App.loadCat('onepiece').then(() => { $('#ldL').innerHTML = leaderOpts('onepiece'); }); };
  $('#tF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const n = k => f.get(k) === '' ? null : +f.get(k);
    const deck = f.get('deck'); const nt = {...tr, id:tr.id || App.rid(), g:f.get('g'), type:f.get('type'), name:String(f.get('name')).trim(), date:f.get('date'), place:String(f.get('place')).trim(), fmt:String(f.get('fmt')).trim(), players:n('players'), fee:n('fee'), deck:deck || null, deckName:deck ? S.decks[deck]?.name : String(f.get('deckName')).trim() || String(f.get('lead') || '').replace(/\s*\([^)]*\)$/, '').trim(), lead:String(f.get('lead') || '').trim()};
    Object.keys(nt).forEach(k => nt[k] == null && delete nt[k]);
    App.close(); await App.saveTour(nt); if (isNew) App.go('tournoi-' + nt.id); else App.rerender(); };
};
App.act.newTour = () => tourForm(null);

/* ---------- fiche tournoi ---------- */
App.views.tournoi = () => {
  const tr = S.tours[S.arg]; if (!tr) return S.ready.tours ? '<div class="empty">Tournoi introuvable. <a href="#tournois">Retour</a></div>' : '<div class="boot">Chargement…</div>';
  const rs = tr.rounds || []; const prizes = tr.prizes || [];
  const pv = sum(prizes.map(p => +p.v || 0));
  return `<a href="#tournois" class="b s" style="margin-bottom:10px">← ${t('Tournois')}</a>
  <div class="hero" style="margin-top:0;background:${GAMES[tr.g].c};color:#fff"><small>${esc(GAMES[tr.g].name)} · ${esc(tr.type || '')} · ${App.fmtDate(tr.date)}${tr.place ? ' · ' + esc(tr.place) : ''}</small><h1 style="margin:4px 0">${esc(tr.name || tr.type)}</h1>
  <div class="chg">${tr.won ? '🏆 Tournoi gagné · ' : ''}${esc(tr.deckName || 'Deck non renseigné')} · bilan ${rec(tr)}${tr.rank ? ` · ${tr.rank}${tr.rank === 1 ? 'er' : 'e'}${tr.players ? ' sur ' + tr.players : ''}` : ''}</div></div>
  <div class="row"><button class="b" data-act="tEdit">${t('Modifier')}</button><button class="b ${tr.done ? '' : 'p'}" data-act="tFinish">${tr.done ? 'Résultat et lots' : 'Terminer le tournoi'}</button><button class="b" data-act="tShare">${t('Partager')} en image</button><button class="b d" data-act="tDel">${t('Supprimer')}</button></div>
  <div class="sec"><h2>Rondes</h2><button class="b p" data-act="tRound" data-i="-1">+ ${t('Ronde')} ${rs.length + 1}</button></div>
  <div class="list">${rs.map((r, i) => `<button class="round r-${r.r || 'x'}" data-act="tRound" data-i="${i}"><span class="rn">${i + 1}</span>${tr.g === 'onepiece' ? `<span class="vs">${ldThumb(myLeader(tr))}<i>vs</i>${ldThumb(leaderOf(tr.g, r.od))}</span>` : ''}<span class="t" style="min-width:0"><b>${esc(r.od || 'Deck adverse ?')}</b><span class="rtags">${r.dice ? `<span class="rtag ${r.dice === 'W' ? 'W' : 'L'}">${DICE} Dé ${r.dice === 'W' ? 'gagné' : 'perdu'}</span>` : ''}${r.fs ? `<span class="rtag">${r.fs === 'F' ? '1er à jouer' : '2e à jouer'}</span>` : ''}${r.s ? `<span class="rtag">${esc(r.s)}</span>` : ''}${r.opp ? `<span class="rtag o">vs ${esc(r.opp)}</span>` : ''}</span>${r.note ? `<small class="rnote">${esc(r.note)}</small>` : ''}</span><span class="chip ${r.r || ''}" style="font-size:15px;padding:4px 12px">${r.r === 'W' ? 'V' : r.r === 'L' ? 'D' : r.r === 'D' ? 'N' : '…'}</span></button>`).join('') || '<div class="empty">Ajoute ta première ronde dès qu’elle est finie. Ça marche aussi sans réseau.</div>'}</div>
  ${tr.rank || prizes.length || tr.fee ? `<div class="sec"><h2>Résultat</h2></div><div class="kpis">${tr.rank ? `<div class="kpi"><b>${tr.rank}${tr.players ? '/' + tr.players : ''}</b><span>classement final</span></div>` : ''}<div class="kpi"><b>${money(pv)}</b><span>valeur des lots</span></div><div class="kpi"><b>${money(pv - (+tr.fee || 0), {sign:true})}</b><span>bilan (inscription ${money(+tr.fee || 0)})</span></div></div>
  ${prizes.length ? `<div class="list" style="margin-top:8px">${prizes.map(p => `<div class="li"><span class="t"><b>${esc(p.n)}</b></span><span class="v">${money(+p.v || 0)}</span></div>`).join('')}</div>` : ''}` : ''}`;
};
const curT = () => S.tours[S.arg];
App.act.tEdit = () => tourForm(curT());
App.act.tDel = async () => { if (!await App.confirm('Supprimer ce tournoi ?', t('Supprimer'))) return; await App.delTour(S.arg); App.go('tournois'); };
App.act.tRound = el => {
  const tr = curT(); const i = +el.dataset.i; const r = i >= 0 ? {...tr.rounds[i]} : {r:'', fs:'', dice:''};
  const known = [...new Set(Object.values(S.tours).filter(x => x.g === tr.g).flatMap(x => (x.rounds || []).map(y => y.od)).filter(Boolean))].sort();
  const seg = (k, opts, cls='') => `<div class="seg ${cls}" data-k="${k}">${opts.map(([v, l, c]) => `<button type="button" data-v="${v}" class="${r[k] === v ? 'on' : ''} ${c || ''}">${l}</button>`).join('')}</div>`;
  App.modal(`<h2>${t('Ronde')} ${i >= 0 ? i + 1 : (tr.rounds || []).length + 1}</h2><form id="rF" class="form">
  <div class="full"><b style="font-size:14px">Résultat</b><br>${seg('r', [['W','Victoire','W'],['L','Défaite','L'],['D','Nul','D']], 'res3')}</div>
  <label class="full">${tr.g === 'onepiece' ? 'Leader adverse' : 'Deck / leader adverse'}<input name="od" value="${esc(r.od || '')}" list="odL" maxlength="80" autocomplete="off" placeholder="${tr.g === 'onepiece' ? 'Tape le nom du leader…' : 'ex. Dragapult ex, Snake-Eye…'}"><datalist id="odL">${known.map(x => `<option>${esc(x)}</option>`).join('')}${leaderOpts(tr.g)}</datalist></label>
  <label>Adversaire (optionnel)<input name="opp" value="${esc(r.opp || '')}" maxlength="40"></label>
  <label>Score (BO3)<input name="s" value="${esc(r.s || '')}" maxlength="7" placeholder="2-1"></label>
  <div><b style="font-size:14px">J’ai commencé</b><br>${seg('fs', [['F','Premier'],['S','Second']])}</div>
  <div><b style="font-size:14px">${DICE} Jet de dé</b><br>${seg('dice', [['W','Gagné'],['L','Perdu']])}</div>
  <label class="full">Commentaire<textarea name="note" rows="3" placeholder="ex. il a sorti un counter au dernier tour, mulligan raté…">${esc(r.note || '')}</textarea></label>
  <div class="row full"><button class="b p">${t('Enregistrer')}</button>${i >= 0 ? `<button type="button" class="b d" id="rDel">${t('Supprimer')}</button>` : ''}</div></form>`);
  $$('#rF .seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => { const k = sg.dataset.k; r[k] = r[k] === b.dataset.v ? '' : b.dataset.v; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === r[k])); }));
  $('#rF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target);
    const nr = {r:r.r, fs:r.fs, dice:r.dice, od:String(f.get('od')).trim(), opp:String(f.get('opp')).trim(), s:String(f.get('s')).trim(), note:String(f.get('note')).trim()};
    Object.keys(nr).forEach(k => !nr[k] && delete nr[k]);
    const nt = {...curT(), rounds:[...(curT().rounds || [])]}; if (i >= 0) nt.rounds[i] = nr; else nt.rounds.push(nr);
    App.close(); await App.saveTour(nt); App.rerender(); App.toast('Ronde enregistrée'); };
  if (i >= 0) $('#rDel').onclick = async () => { const nt = {...curT(), rounds:(curT().rounds || []).filter((_, j) => j !== i)}; App.close(); await App.saveTour(nt); App.rerender(); };
};
App.act.tFinish = () => openFinish(curT());
App.tFinishReopen = (tr, prizes, won, st) => openFinish(tr, prizes, won, st);
function openFinish(tr, prizes0, won0, st0){
  let prizes = prizes0 || (tr.prizes || []).map(p => ({...p}));
  const draw = () => { $('#pzL').innerHTML = prizes.map((p, i) => `<div class="row" style="flex-wrap:nowrap"><input value="${esc(p.n)}" data-i="${i}" data-k="n" placeholder="ex. 3 boosters OP10, playmat" style="flex:2"><input type="number" min="0" step="0.5" value="${p.v ?? ''}" data-i="${i}" data-k="v" placeholder="€" style="flex:1"><button type="button" class="b s d" data-rm="${i}" aria-label="retirer">×</button></div>`).join('');
    $$('#pzL input').forEach(inp => inp.oninput = () => prizes[inp.dataset.i][inp.dataset.k] = inp.dataset.k === 'v' ? (inp.value === '' ? null : +inp.value) : inp.value);
    $$('#pzL [data-rm]').forEach(b => b.onclick = () => { prizes.splice(+b.dataset.rm, 1); draw(); }); };
  let won = won0 !== undefined ? won0 : tr.won ?? (tr.rank === 1 ? true : null);
  App.modal(`<h2>${tr.done ? 'Résultat et lots' : 'Fin du tournoi'}</h2><form id="fnF" class="form"><div class="full"><b style="font-size:14px">As-tu gagné le tournoi ?</b><br><div class="seg" id="fnW"><button type="button" data-v="1" class="${won === true ? 'on' : ''}">🏆 Oui</button><button type="button" data-v="0" class="${won === false ? 'on' : ''}">Non</button></div></div><label>Classement final<input name="rank" type="number" min="1" value="${tr.rank ?? ''}"></label><label>Nombre de joueurs<input name="players" type="number" min="1" value="${tr.players ?? ''}"></label><label>Inscription (€)<input name="fee" type="number" min="0" step="0.5" value="${tr.fee ?? ''}"></label>
  <div class="full"><b style="font-size:14px">Lots gagnés (boosters, promos, playmats…)</b><div id="pzL" style="display:grid;gap:6px;margin:6px 0"></div><div class="row"><button type="button" class="b s" id="pzA">+ Lot</button><button type="button" class="b s" id="pzC">+ Carte du catalogue</button><button type="button" class="b s" id="pzS">+ Booster / produit scellé</button></div>
  <label class="row" style="font-weight:600;margin-top:8px"><input type="checkbox" name="addc" checked style="width:22px;min-height:22px"> Ajouter les cartes et produits du catalogue à ma collection</label></div>
  <button class="b p full">${t('Enregistrer')}</button></form>`);
  draw(); $('#pzA').onclick = () => { prizes.push({n:'', v:null}); draw(); };
  $$('#fnW button').forEach(b => b.onclick = () => { won = b.dataset.v === '1'; $$('#fnW button').forEach(x => x.classList.toggle('on', x === b)); if (won && !$('#fnF [name=rank]').value) $('#fnF [name=rank]').value = 1; });
  const fromCat = async sealed => { const st = {rank:$('#fnF [name=rank]').value, players:$('#fnF [name=players]').value, fee:$('#fnF [name=fee]').value};
    const r = await App.pickCard(tr.g, {title:sealed ? 'Produit gagné' : 'Carte gagnée', sealed}); if (r && r.c) prizes.push({n:r.c.n, v:App.basePrice(r.g, r.c.id) ?? null, g:r.g, p:r.c.id}); openFinish(tr, prizes, won, st); };
  $('#pzC').onclick = () => fromCat(false); $('#pzS').onclick = () => fromCat(true);
  $('#fnF').onsubmit = async e => { e.preventDefault(); const f = new FormData(e.target); const n = k => f.get(k) === '' ? null : +f.get(k);
    const nt = {...curT(), rank:n('rank'), players:n('players'), fee:n('fee'), prizes:prizes.filter(p => p.n), done:true, won:won ?? (n('rank') === 1)}; Object.keys(nt).forEach(k => nt[k] == null && delete nt[k]);
    const toAdd = f.get('addc') ? nt.prizes.filter(p => p.p && !p.added) : [];
    for (const p of toAdd) { await App.loadCat(p.g).catch(() => {}); const c = App.card(p.g, p.p); if (!c) continue;
      await App.saveLine(p.g, c.e, App.rid(), {p:c.id, n:c.n, q:1, l:S.prof?.deflang || 'FR', c:'NM', f:'Normale', d:today(), ts:Date.now(), s:c.s ? 1 : 0, src:'Lot : ' + (nt.name || nt.type || 'tournoi')}); p.added = 1; }
    App.close(); await App.saveTour(nt); App.rerender(); App.updateSummary && App.updateSummary(); if (toAdd.length) App.toast(toAdd.length + ' lot(s) ajouté(s) à ta collection'); };
  if (st0) ['rank', 'players', 'fee'].forEach(k => { $('#fnF [name=' + k + ']').value = st0[k]; });
}

/* ---------- partage en image ---------- */
App.act.tShare = async () => {
  const tr = curT(); const W = 1080, rs = tr.rounds || []; const H = 640 + rs.length * 96;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
  try { await document.fonts.load('900 60px Archivo'); } catch {}
  x.fillStyle = GAMES[tr.g].c; x.fillRect(0, 0, W, 420); x.fillStyle = '#121214'; x.fillRect(0, 420, W, H - 420);
  x.fillStyle = '#fff'; x.font = '700 36px Archivo, sans-serif'; x.fillText(`${GAMES[tr.g].name} · ${tr.type || ''} · ${App.fmtDate(tr.date)}`, 60, 90);
  x.font = '900 76px Archivo, sans-serif'; const nm = (tr.name || tr.type || 'Tournoi').slice(0, 26); x.fillText(nm, 60, 190);
  x.font = '600 40px Archivo, sans-serif'; x.fillText(tr.deckName || '', 60, 260);
  x.font = '900 110px Archivo, sans-serif'; x.fillText(rec(tr), 60, 380);
  if (tr.rank) { x.textAlign = 'right'; x.font = '900 110px Archivo, sans-serif'; x.fillText(`#${tr.rank}`, W - 60, 380); x.font = '600 34px Archivo, sans-serif'; if (tr.players) x.fillText(`sur ${tr.players}`, W - 60, 270); x.textAlign = 'left'; }
  rs.forEach((r, i) => { const y = 500 + i * 96; x.fillStyle = r.r === 'W' ? '#2cc4b4' : r.r === 'L' ? '#ff6b7d' : '#9c99a2'; x.beginPath(); x.roundRect ? x.roundRect(60, y - 50, 80, 72, 14) : x.rect(60, y - 50, 80, 72); x.fill();
    x.fillStyle = '#121214'; x.font = '900 40px Archivo, sans-serif'; x.textAlign = 'center'; x.fillText(r.r === 'W' ? 'V' : r.r === 'L' ? 'D' : 'N', 100, y); x.textAlign = 'left';
    x.fillStyle = '#fff'; x.font = '700 40px Archivo, sans-serif'; x.fillText(`R${i + 1}  ${(r.od || '?').slice(0, 30)}`, 170, y); x.fillStyle = '#a9a7ad'; x.font = '500 30px Archivo, sans-serif'; x.textAlign = 'right'; x.fillText([r.s, r.fs === 'F' ? '1er' : r.fs === 'S' ? '2nd' : ''].filter(Boolean).join(' · '), W - 60, y); x.textAlign = 'left'; });
  x.fillStyle = '#a9a7ad'; x.font = '600 28px Archivo, sans-serif'; x.fillText('DeckVault', 60, H - 40);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png')); const file = new File([blob], 'tournoi.png', {type:'image/png'});
  const url = URL.createObjectURL(blob);
  App.modal(`<h2>${t('Partager')}</h2><img src="${url}" alt="Résumé du tournoi" style="width:100%;border-radius:12px"><div class="row" style="margin-top:10px">${navigator.canShare && navigator.canShare({files:[file]}) ? '<button class="b p" id="shS">Partager</button>' : ''}<button class="b" id="shD">Télécharger</button><button class="b" id="shT">Copier le texte</button></div>`);
  if ($('#shS')) $('#shS').onclick = () => navigator.share({files:[file], title:tr.name || 'Tournoi'}).catch(() => {});
  $('#shD').onclick = () => App.download('tournoi-' + (tr.date || '') + '.png', blob);
  $('#shT').onclick = async () => { const txt = `${tr.name || tr.type} (${App.fmtDate(tr.date)}) – ${tr.deckName || ''} – ${rec(tr)}${tr.rank ? ` – ${tr.rank}${tr.players ? '/' + tr.players : ''}` : ''}\n` + rs.map((r, i) => `R${i + 1} ${r.r === 'W' ? 'V' : r.r === 'L' ? 'D' : 'N'} vs ${r.od || '?'}${r.s ? ' (' + r.s + ')' : ''}`).join('\n'); try { await navigator.clipboard.writeText(txt); App.toast('Texte copié'); } catch { App.toast('Copie impossible'); } };
};

/* ---------- stats et matchups ---------- */
App.views.stats = () => {
  const gl = App.gameList(); const g = S.sub.sg; const P = S.sub.sp;
  const since = P ? App.dayStr(new Date(Date.now() - P * 864e5)) : '';
  const tours = Object.values(S.tours);
  const st = App.tourStats(tours, {g, deck:S.sub.sd, since, pt:S.sub.spt});
  const decks = Object.values(S.decks).filter(d => !g || d.g === g);
  const opp = Object.entries(st.byOpp).sort((a, b) => b[1].m - a[1].m);
  const best = opp.filter(([, o]) => o.m >= 3).sort((a, b) => b[1].wr - a[1].wr);
  const months = Object.keys(st.months).filter(Boolean).sort();
  let cw = 0, cm = 0; const evo = months.map(m => { cw += st.months[m].w; cm += st.months[m].m; return [m, App.pct(cw, cm)]; });
  App.onDraw(() => { const el = document.getElementById('wrC'); if (el) App.lineChart(el, evo, {fmtX:m => m, fmtY:v => v + ' %', empty:'Joue des tournois sur plusieurs mois pour voir ta courbe'}); });
  const bar = o => `<span class="wbar" style="width:100%"><i style="width:${App.pct(o.w, o.m)}%;background:var(--win)"></i><i style="width:${App.pct(o.d || 0, o.m)}%;background:var(--draw)"></i><i style="width:${App.pct(o.l, o.m)}%;background:var(--loss)"></i></span>`;
  return `<div class="sec" style="margin-top:4px"><h1>${t('Stats')}</h1></div>
  <div class="tabs"><a class="tab" href="#tournois">Journal</a><a class="tab on" href="#stats">${t('Stats')} et matchups</a></div>
  <div class="filters" style="grid-template-columns:repeat(2,minmax(0,1fr))"><label>Jeu<select data-chg="sGame"><option value="">${t('Tous les jeux')}</option>${gl.map(k => `<option value="${k}" ${k === g ? 'selected' : ''}>${esc(GAMES[k].name)}</option>`).join('')}</select></label>
  <label>Deck<select data-chg="sDeck"><option value="">Tous</option>${decks.map(d => `<option value="${esc(d.id)}" ${S.sub.sd === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label>
  <label>Période<select data-chg="sPer">${[[0,'Depuis le début'],[30,'30 derniers jours'],[90,'3 derniers mois'],[365,'12 derniers mois']].map(([d, l]) => `<option value="${d}" ${P === d ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="row" style="align-self:end;min-height:44px"><input type="checkbox" data-chg="sPt" ${S.sub.spt ? 'checked' : ''} style="width:22px;min-height:22px"> Inclure les tests</label></div>
  ${!st.m ? '<div class="empty">Pas encore de match sur cette sélection.</div>' : `
  <div class="kpis"><div class="kpi"><b>${st.wr} %</b><span>winrate · ${st.w}V ${st.l}D ${st.d}N</span></div><div class="kpi"><b>${App.pct(st.first.w, st.first.m)} %</b><span>en premier (${st.first.m} matchs)</span></div><div class="kpi"><b>${App.pct(st.second.w, st.second.m)} %</b><span>en second (${st.second.m} matchs)</span></div><div class="kpi"><b>${App.pct(st.dice.w, st.dice.m)} %</b><span>dés gagnés (${st.dice.m})</span></div></div>
  ${!S.sub.spt && st.pt.m ? `<p class="mute" style="margin-top:8px">Sessions de test à part : ${App.pct(st.pt.w, st.pt.m)} % sur ${st.pt.m} parties.</p>` : ''}
  <div class="sec"><h2>${t('Évolution')} du winrate</h2></div><svg id="wrC" class="chart"></svg>
  ${best.length >= 2 ? `<div class="g2"><div class="card"><h3>Matchups favorables</h3>${best.slice(0, 3).map(([, o]) => `<div class="row sp"><span>${esc(o.name)}</span><b class="W">${o.wr} %</b></div>`).join('')}</div><div class="card"><h3>À travailler</h3>${best.slice(-3).reverse().map(([, o]) => `<div class="row sp"><span>${esc(o.name)}</span><b class="L">${o.wr} %</b></div>`).join('')}</div></div>` : ''}
  <div class="sec"><h2>${t('Matchups')}</h2></div>
  <table class="stack"><thead><tr><th>Deck adverse</th><th class="n">Matchs</th><th class="n">V-D-N</th><th class="n">Winrate</th><th>Notes</th></tr></thead><tbody>${opp.map(([k, o]) => `<tr><td data-l="Deck adverse"><b>${esc(o.name)}</b>${!g ? ` <span class="chip">${esc(GAMES[o.g].short)}</span>` : ''}<div style="margin-top:4px">${bar(o)}</div></td><td class="n" data-l="Matchs">${o.m}</td><td class="n" data-l="V-D-N">${o.w}-${o.l}-${o.d}</td><td class="n" data-l="Winrate"><b class="${o.wr >= 50 ? 'W' : 'L'}">${o.wr} %</b></td><td data-l="Notes"><button class="b s" data-act="mNote" data-k="${esc(k)}">${S.notes[k] ? 'Voir la note' : '+ Note'}</button>${S.notes[k] ? `<small style="display:block;margin-top:4px">${esc(S.notes[k].slice(0, 80))}</small>` : ''}</td></tr>`).join('')}</tbody></table>
  <div class="sec"><h2>Par deck</h2></div><div class="list">${Object.entries(st.byDeck).sort((a, b) => b[1].m - a[1].m).map(([k, d]) => `<div class="li">${App.gdot(d.g)}<span class="t"><b>${esc(S.decks[k]?.name || d.name || 'Deck ?')}</b>${bar(d)}</span><span class="v">${d.wr} %<small class="mute" style="display:block">${d.m} matchs</small></span></div>`).join('')}</div>
  ${!g ? `<div class="sec"><h2>Par jeu</h2></div><div class="list">${Object.entries(st.byGame).map(([k, o]) => `<div class="li">${App.gdot(k)}<span class="t"><b>${esc(GAMES[k].name)}</b></span><span class="v">${App.pct(o.w, o.m)} %<small class="mute" style="display:block">${o.m} matchs</small></span></div>`).join('')}</div>` : ''}`}`;
};
App.act.sGame = el => { S.sub.sg = el.value; S.sub.sd = ''; App.render(); };
App.act.sDeck = el => { S.sub.sd = el.value; App.render(); };
App.act.sPer = el => { S.sub.sp = +el.value; App.render(); };
App.act.sPt = el => { S.sub.spt = el.checked; App.render(); };
App.act.mNote = el => { const k = el.dataset.k; const name = k.split('|')[1];
  App.modal(`<h2>Note de matchup</h2><p class="mute">Contre ${esc(name)}</p><textarea id="mnT" rows="6" placeholder="ex. garder les counters pour la fin, mulliganer agressivement…">${esc(S.notes[k] || '')}</textarea><button class="b p" id="mnS" style="margin-top:10px">${t('Enregistrer')}</button>`);
  $('#mnS').onclick = async () => { const n = {...S.notes}; const v = $('#mnT').value.trim(); if (v) n[k] = v; else delete n[k]; await App.saveMeta('notes', n); App.close(); App.rerender(); }; };
}
