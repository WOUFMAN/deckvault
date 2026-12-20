/* DeckVault – amis, fil d'actu, profils, correspondances, échanges, groupes, classements, succès */
{
const {$, $$, esc, t, money, GAMES, sum, today, norm} = App; const S = App.S; const Store = App.Store;
S.fr = {}; S.sub.so = S.sub.so || 'feed'; S.sub.lb = S.sub.lb || 'wr';
const COLORS = ['#d4213d','#1f5fd6','#13885a','#7a35c9','#e08a00','#0b8a7f','#c2662d','#6b3fa0'];
const avatar = (p, id) => { if (p?.pp && /^data:image\/(jpeg|png|webp);base64,/.test(p.pp)) return `<img class="avt" src="${p.pp}" alt="">`;
  let h = 0; for (const ch of String(id || p?.pseudo || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `<span class="avt" style="background:${COLORS[h % COLORS.length]}">${esc((p?.pseudo || '?').slice(0, 1).toUpperCase())}</span>`; };
App.avatar = avatar;

/* ---------- amitié réciproque : on est amis quand chacun a ajouté l'autre ---------- */
App.loadFans = async (force) => {
  if (Store.local) { S.fans = new Map(); return S.fans; }
  if (S.fans && !force && Date.now() - S.fansT < 60000) return S.fans;
  try { const fans = await Store.list('u', {where:[['friends', 'array-contains', S.me]]}); S.fans = new Map(fans.filter(f => f.id !== S.me).map(f => [f.id, f])); S.fansT = Date.now(); } catch { S.fans = S.fans || new Map(); }
  return S.fans; };
App.friendIds = () => (S.prof?.friends || []).filter(id => S.fans?.has(id));
App.isFriend = id => (S.prof?.friends || []).includes(id) && !!S.fans?.has(id);
App.requests = () => [...(S.fans?.values() || [])].filter(f => !(S.prof?.friends || []).includes(f.id) && !(S.prof?.declined || []).includes(f.id));

/* ---------- données des amis (lecture, cache 2 min) ---------- */
App.friendData = async (uid, full) => {
  const c = S.fr[uid]; if (c && Date.now() - c.t < 120000 && (!full || c.full)) return c;
  const d = {t:Date.now(), full, prof:await Store.get(App.uPath(uid))};
  d.tours = await Store.list(App.uPath(uid, 'tours')).catch(() => []);
  if (full) { const [coll, wish, decks] = await Promise.all([Store.list(App.uPath(uid, 'coll')), Store.list(App.uPath(uid, 'wish')), Store.list(App.uPath(uid, 'decks'))].map(p => p.catch(() => [])));
    d.coll = coll; d.wish = wish; d.decks = decks;
    d.lines = coll.flatMap(doc => Object.entries(doc.items || {}).map(([lid, l]) => ({...l, lid, g:doc.g, e:doc.e}))); }
  else if (c?.full) Object.assign(d, {coll:c.coll, wish:c.wish, decks:c.decks, lines:c.lines, full:true});
  S.fr[uid] = d; return d;
};
const byCode = async code => (await Store.list('u', {where:[['code', '==', String(code).toUpperCase()]]}))[0] || null;

/* ---------- vue Social ---------- */
App.views.social = () => {
  const tab = S.sub.so; const p = S.prof || {};
  const tabs = [['feed', t('Fil d’actu')], ['friends', t('Amis')], ['trades', t('Échanges')], ['groups', t('Groupes')], ['lb', t('Classement')]].map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-act="soTab" data-t="${k}">${l}${k === 'trades' && Object.values(S.trades).some(x => x.to === S.me && x.status === 'pending') ? ' •' : ''}</button>`).join('');
  if (Store.local) return `<h1>${t('Social')}</h1><div class="empty">Le mode social (amis, échanges, groupes) fonctionne une fois l’appli connectée à Supabase. Suis le guide de mise en ligne.</div>`;
  let body = '';
  if (tab === 'feed') { body = '<div id="feedL" class="list feed"><div class="empty">Chargement…</div></div>'; App.onDraw(() => App.fillFeed($('#feedL'), 40)); }
  if (tab === 'friends') { body = `<div class="g2" style="align-items:start"><div class="card"><h3>Mon code ami</h3><div style="font-size:34px;font-weight:900;letter-spacing:.08em">${esc(p.code || '…')}</div><p class="mute" style="font-size:14px">Tes amis le tapent ci-dessous, ou scannent ce QR code avec l’appareil photo de leur téléphone.</p><div class="qr" id="myQr"></div></div>
    <div class="card"><h3>Ajouter un ami</h3><form id="afF" class="form"><label class="full">Code ami ou pseudo<input name="q" required maxlength="24" autocapitalize="characters" placeholder="ex. K7M2QX"></label><button class="b p full">Ajouter</button></form><p id="afE" class="mute"></p></div></div>
    <div class="sec"><h2>Mes amis</h2></div><div id="frL" class="list"><div class="empty">Chargement…</div></div>`;
    App.onDraw(() => { drawQr(); bindAdd(); fillFriends(); }); }
  if (tab === 'trades') body = tradesView();
  if (tab === 'groups') { body = `<div class="row" style="margin-bottom:10px"><button class="b p" data-act="grNew">+ Créer un groupe</button><button class="b" data-act="grJoin">Rejoindre avec un code</button></div><div class="list">${Object.values(S.groups).map(gr => `<a class="li" href="#groupe-${esc(gr.id)}" style="text-decoration:none"><span class="t"><b>${esc(gr.name)}</b><small>${(gr.members || []).length} membres · code ${esc(gr.code)}</small></span></a>`).join('') || '<div class="empty">Crée un groupe pour ta boutique ou ta team et compare-vous dans un classement interne.</div>'}</div>`; }
  if (tab === 'lb') { body = `<div class="seg" style="margin-bottom:10px">${[['wr','Winrate'],['tours','Tournois'],['wins','Tournois gagnés'],['val','Collection'],['ach','Succès']].map(([k, l]) => `<button class="${S.sub.lb === k ? 'on' : ''}" data-act="lbM" data-m="${k}">${l}</button>`).join('')}</div><div id="lbL" class="list"><div class="empty">Chargement…</div></div>`;
    App.onDraw(async () => { await App.loadFans(); const ids = [S.me, ...App.friendIds()]; const ps = await Promise.all(ids.map(id => id === S.me ? {...S.prof, id} : Store.get(App.uPath(id)).then(x => x && {...x, id})));
      const el = $('#lbL'); if (el) el.innerHTML = leaderboard(ps.filter(Boolean), S.sub.lb); }); }
  const nf = App.friendIds ? App.friendIds().length : 0;
  return `${App.pageHero({kick:t('Social'), big:esc(p.pseudo || 'Moi'), sub:`${nf} ami${nf > 1 ? 's' : ''} · code ${esc(p.code || '…')}`, art:App.topArt(App.lines()), cls:'soc'})}<div class="tabs">${tabs}</div>${body}`;
};
App.act.soTab = el => { S.sub.so = el.dataset.t; App.render(); };
App.act.lbM = el => { S.sub.lb = el.dataset.m; App.render(); };

const leaderboard = (ps, m) => {
  const val = x => { const s = x.sum || {}; if (m === 'val') return x.privacy?.showValue === false ? null : s.val; if (m === 'wr') return (s.m || 0) >= 10 ? s.wr : null; return s[m] ?? 0; };
  const fmt = (x, v) => m === 'val' ? money(v, {round:true}) : m === 'wr' ? v + ' %' : v;
  const rows = ps.map(x => ({x, v:val(x)})).sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
  return rows.map((r, i) => `<a class="li" href="#joueur-${esc(r.x.code)}" style="text-decoration:none"><b style="width:28px;text-align:center;font-size:18px">${i + 1}</b>${avatar(r.x, r.x.id)}<span class="t"><b>${esc(r.x.pseudo || '?')}${r.x.id === S.me ? ' (moi)' : ''}</b><small>${r.x.sum?.m || 0} matchs · ${r.x.sum?.tours || 0} tournois</small></span><span class="v">${r.v == null ? '<small class="mute">' + (m === 'wr' ? 'moins de 10 matchs' : 'masqué') + '</small>' : fmt(r.x, r.v)}</span></a>`).join('');
};
App.leaderboard = leaderboard;
function drawQr(){ const el = $('#myQr'); if (!el || !window.qrcode || !S.prof?.code) return; const q = window.qrcode(0, 'M'); q.addData(location.origin + location.pathname + '#ami-' + S.prof.code); q.make(); el.innerHTML = q.createSvgTag({cellSize:5, margin:2, scalable:true}); }
function bindAdd(){ const f = $('#afF'); if (!f) return; f.onsubmit = async e => { e.preventDefault(); const q = String(new FormData(f).get('q')).trim(); $('#afE').textContent = 'Recherche…';
  let u = /^[A-Z0-9]{6}$/i.test(q) ? await byCode(q) : null; if (!u) u = (await Store.list('u', {where:[['pl', '==', norm(q)]]}))[0];
  if (!u) { $('#afE').textContent = 'Aucun joueur trouvé avec ce code ou ce pseudo.'; return; }
  await addFriend(u.id, u.pseudo); $('#afE').textContent = ''; f.reset(); }; }
async function addFriend(id, ps){ if (id === S.me) return App.toast('C’est toi !'); const fr = S.prof.friends || []; if (fr.includes(id)) return App.toast(App.isFriend(id) ? 'Déjà dans tes amis' : 'Demande déjà envoyée');
  await App.loadFans(true); const back = S.fans.has(id);
  await App.saveProf({friends:[...fr, id], declined:(S.prof.declined || []).filter(x => x !== id)});
  App.toast(back ? (ps || 'Ami') + ' est maintenant ton ami !' : 'Demande envoyée à ' + (ps || 'ce joueur') + ' : il doit l’accepter'); App.rerender(); App.notifs && App.notifs(); }
App.act.frDecline = async el => { const id = el.dataset.id; await App.saveProf({declined:[...new Set([...(S.prof.declined || []), id])]}); App.toast('Demande refusée'); App.close(); App.rerender(); App.notifs && App.notifs(); };
App.act.frRemove = async el => { if (!await App.confirm('Retirer cet ami (ou annuler la demande) ?', 'Retirer')) return; const id = el.dataset.id;
  const patch = {friends:(S.prof.friends || []).filter(x => x !== id)};
  if (id === App.FOUNDER) patch.noFounder = true; // on ne le remet pas automatiquement
  if (S.me === App.FOUNDER) patch.declined = [...new Set([...(S.prof.declined || []), id])];
  await App.saveProf(patch); App.rerender(); };
/* le fondateur est ami avec tout le monde : chaque compte l'ajoute, et son appli accepte toutes les demandes */
App.FOUNDER = '00796969-a602-4ee4-9cb1-f0fcf5ea33fd';
App.founderSync = async () => {
  if (Store.local || !S.me || !S.prof?.pseudo) return false;
  const fr = S.prof.friends || [];
  if (S.me !== App.FOUNDER) { if (!fr.includes(App.FOUNDER) && !S.prof.noFounder) await App.saveProf({friends:[...fr, App.FOUNDER]}); return true; }
  await App.loadFans(true); const dec = S.prof.declined || [];
  const add = [...S.fans.keys()].filter(id => !fr.includes(id) && !dec.includes(id));
  if (add.length) { await App.saveProf({friends:[...fr, ...add]}); App.rerender?.(); }
  return true; };
(() => { let n = 0; const tick = async () => { let ok = false; try { ok = await App.founderSync(); } catch {} if (!ok && ++n < 20) setTimeout(tick, 3000); }; setTimeout(tick, 3000); })();
App.act.addFriendCode = async el => { const u = await byCode(el.dataset.code); if (u) await addFriend(u.id, u.pseudo); App.close(); App.notifs(); };
async function fillFriends(){ const el = $('#frL'); if (!el) return; await App.loadFans(true); const ids = S.prof?.friends || [];
  const reqs = App.requests();
  const ps = await Promise.all(ids.map(id => S.fans.get(id) || Store.get(App.uPath(id)).then(p => p && {...p, id}).catch(() => null)));
  const row = (p, extra) => `<div class="li">${avatar(p, p.id)}<a class="t" href="#joueur-${esc(p.code)}" style="text-decoration:none;color:inherit"><b>${esc(p.pseudo || '?')}</b><small>${extra}</small></a>`;
  const fr = ps.filter(p => p && S.fans.has(p.id)), sent = ps.filter(p => p && !S.fans.has(p.id));
  el.innerHTML = (reqs.length ? `<h3 style="margin:4px 0 8px">Demandes reçues</h3>${reqs.map(p => row(p, 'veut t’ajouter en ami') + `<button class="b s p" data-act="addFriendCode" data-code="${esc(p.code)}">Accepter</button><button class="b s" data-act="frDecline" data-id="${esc(p.id)}">Refuser</button></div>`).join('')}<h3 style="margin:14px 0 8px">Mes amis</h3>` : '')
    + (fr.map(p => row(p, `${(p.games || []).map(g => GAMES[g]?.short).filter(Boolean).join(' · ')} · ${p.sum?.tours || 0} tournois${p.privacy?.showValue === false ? '' : ' · ' + money(p.sum?.val || 0, {round:true})}`) + '</div>').join('') || '<div class="empty">Ajoute tes potes avec leur code ami. Ils devront accepter ta demande.</div>')
    + (sent.length ? `<h3 style="margin:14px 0 8px">Demandes envoyées</h3>${sent.map(p => row(p, 'en attente de sa réponse') + `<button class="b s" data-act="frRemove" data-id="${esc(p.id)}">Annuler</button></div>`).join('')}` : ''); }

/* ---------- fil d'actu ---------- */
App.fillFeed = async (el, n) => {
  if (!el) return; if (Store.local) { el.innerHTML = '<div class="empty">Le fil d’actu s’active une fois l’appli en ligne.</div>'; return; }
  await App.loadFans(); const ids = App.friendIds(); if (!ids.length) { el.innerHTML = '<div class="empty">Ajoute des amis pour suivre leurs tournois et leurs nouvelles cartes. <a href="#social" data-act="soTab" data-t="friends">Ajouter un ami</a></div>'; return; }
  const items = [];
  await Promise.all(ids.map(async id => { try { const d = await App.friendData(id, true); const p = d.prof; if (!p) return;
    if (p.privacy?.showTours !== false) d.tours.filter(x => x.type !== 'Playtest' && (x.rounds || []).length).forEach(x => items.push({d:x.date, p, id, html:`a joué <b>${esc(x.name || x.type)}</b> (${esc(GAMES[x.g]?.name || '')}) avec ${esc(x.deckName || 'un deck')} : ${App.rec(x)}${x.rank ? `, ${x.rank}${x.rank === 1 ? 'er 🏆' : 'e'}${x.players ? ' sur ' + x.players : ''}` : ''}`}));
    if (p.privacy?.showColl !== false) { const lim = App.dayStr(new Date(Date.now() - 21 * 864e5)); const recent = (d.lines || []).filter(l => (l.d || '') >= lim && !l.s);
      const byDay = {}; recent.forEach(l => (byDay[l.d] = byDay[l.d] || []).push(l));
      for (const day in byDay) { const ls = byDay[day]; for (const l of ls) await App.loadCat(l.g).catch(() => {}); ls.sort((a, b) => (App.unit(b.g, b) || 0) - (App.unit(a.g, a) || 0)); const top = ls[0]; const c = App.card(top.g, top.p);
        items.push({d:day, p, id, html:`a ajouté ${sum(ls.map(l => l.q || 0))} carte(s), dont <b>${esc(c?.n || top.n)}</b>${p.privacy?.showValue === false ? '' : ' (' + money(App.unit(top.g, top)) + ')'}`}); } }
  } catch {} }));
  items.sort((a, b) => (b.d || '').localeCompare(a.d || ''));
  el.innerHTML = items.slice(0, n).map(it => `<a class="li" href="#joueur-${esc(it.p.code)}" style="text-decoration:none">${avatar(it.p, it.id)}<span class="t"><span style="display:block"><b>${esc(it.p.pseudo)}</b> ${it.html}</span><small>${App.fmtDate(it.d)}</small></span></a>`).join('') || '<div class="empty">Rien de neuf chez tes amis ces derniers temps.</div>';
};

/* ---------- lien QR : #ami-CODE ---------- */
App.views.ami = () => { App.onDraw(async () => { const u = await byCode(S.arg); const el = $('#amiB'); if (!el) return;
  if (!u) { el.innerHTML = '<div class="empty">Code ami inconnu.</div>'; return; }
  el.innerHTML = `<div class="card" style="text-align:center"><div style="display:flex;justify-content:center">${avatar(u, u.id)}</div><h2 style="margin-top:8px">${esc(u.pseudo)}</h2>${(S.prof?.friends || []).includes(u.id) ? '<p>Demande déjà envoyée ou déjà amis.</p>' : `<button class="b p" data-act="addFriendCode" data-code="${esc(u.code)}">Ajouter en ami</button>`}</div>`; });
  return `<h1>Ajouter un ami</h1><div id="amiB"><div class="empty">Recherche…</div></div>`; };

App.act.fbOpen = async el => { const f = S._fbin; const b = f?.binders[+el.dataset.i]; if (!b) return; const g = b.g || 'onepiece'; await App.loadCat(g).catch(() => {});
  let html = ''; try { html = App.friendBinderHTML(g, f.binders, f.coll, b.id); } catch (e) { html = '<div class="empty">Impossible d’afficher ce classeur.</div>'; }
  App.modal(`<div class="robin">${html}</div>`);
  const r = document.querySelector('#mbody .robin'); if (!r) return;
  r.querySelectorAll('[data-act]').forEach(e => { const a = e.dataset.act; if (a === 'bPkMenu') e.dataset.act = 'cardInfo'; else if (!['cardInfo', 'zoomCard'].includes(a)) e.remove(); });
  r.querySelectorAll('select, input, label, .note, .tips, [draggable]').forEach(e => { if (e.tagName === 'SELECT' || e.tagName === 'INPUT' || e.tagName === 'LABEL' || e.classList.contains('note') || e.classList.contains('tips')) e.remove(); else e.removeAttribute('draggable'); });
  App.scanImgs?.(); };
/* ---------- profil d'un joueur : #joueur-CODE ---------- */
S.sub.jt = S.sub.jt || 'res';
App.views.joueur = () => { App.onDraw(drawPlayer); return `<a href="#social" class="b s">← ${t('Social')}</a><div id="plB" style="margin-top:10px"><div class="empty">Chargement du profil…</div></div>`; };
async function drawPlayer(){
  const el = $('#plB'); if (!el) return; let u;
  if (S.prof?.code === S.arg) u = {...S.prof, id:S.me}; else u = await byCode(S.arg);
  if (!u) { el.innerHTML = '<div class="empty">Joueur introuvable.</div>'; return; }
  const me = u.id === S.me; await App.loadFans(true);
  if (!me && !App.isFriend(u.id)) { const sent = (S.prof?.friends || []).includes(u.id), asked = S.fans.has(u.id);
    el.innerHTML = `<div class="card" style="text-align:center"><div style="display:flex;justify-content:center">${avatar(u, u.id)}</div><h2 style="margin-top:8px">${esc(u.pseudo)}</h2><p class="mute">Son profil, sa collection et ses decks sont visibles une fois que vous êtes amis.</p>${sent ? '<p><b>Demande envoyée</b>, en attente de sa réponse.</p>' : `<button class="b p" data-act="addFriendCode" data-code="${esc(u.code)}">${asked ? 'Accepter sa demande' : 'Demander en ami'}</button>`}</div>`; return; }
  const d = me ? {prof:S.prof, tours:Object.values(S.tours), lines:App.lines(), wish:Object.values(S.wish), decks:Object.values(S.decks)} : await App.friendData(u.id, true);
  const pv = u.privacy || {}; const gs = [...new Set((d.lines || []).map(l => l.g))]; for (const g of gs) await App.loadCat(g).catch(() => {});
  const lv = l => l.s ? 0 : (App.unit(l.g, l) || 0) * (l.q || 0);
  const byG = {}; (d.lines || []).forEach(l => { byG[l.g] = (byG[l.g] || 0) + lv(l); });
  if (S.sub.fg && !byG[S.sub.fg] && byG[S.sub.fg] !== 0) S.sub.fg = '';
  const val = S.sub.fg ? byG[S.sub.fg] : sum(Object.values(byG)); // valeur d'un seul jeu quand on en choisit un
  const gChips = Object.keys(byG).length > 1 ? `<div class="row" style="gap:6px;margin-top:6px;flex-wrap:wrap"><button class="chip ${!S.sub.fg ? 'on' : ''}" data-act="fgSet" data-g="">Tous</button>${Object.entries(byG).sort((a, b) => b[1] - a[1]).map(([g, v]) => `<button class="chip ${S.sub.fg === g ? 'on' : ''}" data-act="fgSet" data-g="${g}">${esc(GAMES[g]?.name || g)} · ${money(v, {round:true})}</button>`).join('')}</div>` : '';
  const st = App.tourStats(d.tours || [], {});
  const isFriend = App.isFriend(u.id);
  // correspondances
  const myWish = Object.values(S.wish).flatMap(w => Object.values(w.items || {}).map(x => ({...x, g:w.g})));
  const theirWish = (d.wish || []).flatMap(w => Object.values(w.items || {}).map(x => ({...x, g:w.g})));
  const base = (g, p, n) => g + '|' + norm(App.baseName(App.card(g, p)?.n || n));
  const theirTrade = (d.lines || []).filter(l => l.t > 0), myTrade = App.lines().filter(l => l.t > 0);
  const mw = new Set(myWish.map(w => base(w.g, w.p, w.n))), tw = new Set(theirWish.map(w => base(w.g, w.p, w.n)));
  const forMe = theirTrade.filter(l => mw.has(base(l.g, l.p, l.n))), forThem = myTrade.filter(l => tw.has(base(l.g, l.p, l.n)));
  const tab = S.sub.jt;
  const tabs = [['res', 'Résultats', pv.showTours !== false], ['coll', 'Collection', pv.showColl !== false], ['wish', 'Wishlist', true], ['trade', 'À l’échange', true], ['decks', 'Decks', pv.showDecks !== false], ['binders', 'Classeurs', pv.showColl !== false && (d.prof?.binders || []).length]].filter(x => x[2] || (me && x[0] !== 'binders'));
  const lineL = ls => `<div class="list">${ls.slice(0, 300).map(l => { const c = App.card(l.g, l.p); return `<button class="li" data-act="cardInfo" data-g="${l.g}" data-p="${l.p}">${App.thumb(l.g, l.p, c?.n || l.n, 'sm', l.l) || App.gdot(l.g)}<span class="t"><b>${l.q > 1 ? l.q + '× ' : ''}${esc(c?.n || l.n)}</b><small>${esc(c ? App.expName(l.g, c.e) : '')} · ${esc(l.l || '')} ${esc(l.c || '')}</small></span><span class="v">${pv.showValue === false && !me ? '' : money(App.unit(l.g, l))}</span></button>`; }).join('') || '<div class="empty">Rien ici.</div>'}</div>`;
  let body = '';
  if (tab === 'res') body = `<div class="list">${(d.tours || []).filter(x => x.type !== 'Playtest').sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(x => `<div class="li">${App.gdot(x.g)}<span class="t"><b>${esc(x.name || x.type)}</b><small>${App.fmtDate(x.date)} · ${esc(x.deckName || '')}</small></span><span class="v">${App.rec(x)}${x.rank ? `<small class="mute" style="display:block">${x.rank}${x.players ? '/' + x.players : ''}</small>` : ''}</span></div>`).join('') || '<div class="empty">Aucun tournoi.</div>'}</div>`;
  if (tab === 'coll') { S._fcoll = {lines:d.lines || [], pv, me}; const gl = [...new Set((d.lines || []).map(l => l.g))];
    body = `<div class="filters" style="margin-top:4px"><div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" id="fcQ" placeholder="Filtrer sa collection" value="${esc(S.sub.fq || '')}"></div>
    <label>Jeu<select id="fcG"><option value="">Tous</option>${gl.map(g => `<option value="${g}" ${S.sub.fg === g ? 'selected' : ''}>${esc(GAMES[g]?.name || g)}</option>`).join('')}</select></label>
    <label>Trier<select id="fcS">${[['val','Valeur'],['name','Nom'],['date','Ajout récent'],['set','Extension']].map(([k, l]) => `<option value="${k}" ${(S.sub.fs || 'val') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="seg" style="align-self:end"><button class="${S.sub.cv !== 'list' ? 'on' : ''}" data-act="fcView" data-v="grid">Grille</button><button class="${S.sub.cv === 'list' ? 'on' : ''}" data-act="fcView" data-v="list">Liste</button></div></div><div id="fcT" class="mute" style="margin:4px 0 8px"></div><div id="fcL"></div>`;
    }
  if (tab === 'wish') body = `<div class="list">${theirWish.map(w => { const c = App.card(w.g, w.p); return `<button class="li" data-act="cardInfo" data-g="${w.g}" data-p="${w.p}">${App.gdot(w.g)}<span class="t"><b>${w.q > 1 ? w.q + '× ' : ''}${esc(c?.n || w.n)}</b><small>${esc(c ? App.expName(w.g, c.e) : '')}</small></span><span class="v">${money(App.basePrice(w.g, w.p))}</span></button>`; }).join('') || '<div class="empty">Wishlist vide.</div>'}</div>`;
  if (tab === 'trade') body = lineL(theirTrade);
  if (tab === 'binders') { S._fbin = {binders:d.prof?.binders || [], coll:Object.fromEntries((d.coll || []).map(x => [x.id || (x.g + '-' + x.e), x]))};
    body = `<div class="list">${S._fbin.binders.map((b, i) => `<button class="li" data-act="fbOpen" data-i="${i}">${App.gdot(b.g)}<span class="t"><b>${esc(b.name || 'Classeur')}</b><small>${esc(GAMES[b.g]?.name || '')} · ${b.fmt || 9} cases par page · ${b.sheets || 20} feuilles</small></span><span class="mute">Voir →</span></button>`).join('') || '<div class="empty">Aucun classeur.</div>'}</div>`; }
  if (tab === 'decks') body = `<div class="list">${(d.decks || []).map(dk => `<div class="li">${App.gdot(dk.g)}<span class="t"><b>${esc(dk.name)}</b><small>${esc(GAMES[dk.g]?.name || '')} · ${esc(dk.fmt || '')} · ${sum((dk.cards || []).map(c => c.q))} cartes</small></span><button class="b s p" data-act="viewDeck" data-uid="${esc(u.id)}" data-id="${esc(dk.id)}">Voir</button><button class="b s" data-act="copyDeck" data-uid="${esc(u.id)}" data-id="${esc(dk.id)}">Copier</button></div>`).join('') || '<div class="empty">Aucun deck.</div>'}</div>`;
  el.innerHTML = `<div class="hero" style="margin-top:0;border-radius:var(--r);margin-left:0;margin-right:0"><div class="row">${avatar(u, u.id)}<div><h1 style="margin:0">${esc(u.pseudo)}</h1><small>${(u.games || []).map(g => GAMES[g]?.name).filter(Boolean).join(' · ')}</small></div></div>
  <div class="row" style="margin-top:12px;gap:18px">${pv.showValue === false && !me ? '' : `<div><div class="big" style="font-size:30px">${money(val, {round:true})}</div><small>collection${S.sub.fg ? ' · ' + esc(GAMES[S.sub.fg]?.name || S.sub.fg) : ''}</small></div>`}<div><div class="big" style="font-size:30px">${st.m ? st.wr + ' %' : '–'}</div><small>${st.m} matchs</small></div><div><div class="big" style="font-size:30px">${st.tours}</div><small>tournois · ${st.firsts} gagnés</small></div></div></div>
  ${pv.showValue === false && !me ? '' : gChips}
  ${me ? '' : `<div class="row" style="margin:12px 0">${isFriend ? '' : `<button class="b p" data-act="addFriendCode" data-code="${esc(u.code)}">Ajouter en ami</button>`}<button class="b p" data-act="newTrade" data-uid="${esc(u.id)}">${t('Proposer un échange')}</button></div>
  <div class="g2"><div class="card"><h3>Il a ce que tu cherches (${forMe.length})</h3>${forMe.slice(0, 8).map(l => `<div class="row sp"><span>${esc(App.card(l.g, l.p)?.n || l.n)}</span><b>${money(App.unit(l.g, l))}</b></div>`).join('') || '<small class="mute">Aucune carte de ta wishlist dans sa liste d’échange.</small>'}</div>
  <div class="card"><h3>Tu as ce qu’il cherche (${forThem.length})</h3>${forThem.slice(0, 8).map(l => `<div class="row sp"><span>${esc(App.card(l.g, l.p)?.n || l.n)}</span><b>${money(App.unit(l.g, l))}</b></div>`).join('') || '<small class="mute">Aucune carte de sa wishlist dans ta liste d’échange.</small>'}</div></div>`}
  <div class="tabs" style="margin-top:12px">${tabs.map(([k, l]) => `<button class="tab ${k === tab ? 'on' : ''}" data-act="jTab" data-t="${k}">${l}</button>`).join('')}</div>${body}`;
  if (tab === 'coll') drawFColl();
}
App.act.jTab = el => { S.sub.jt = el.dataset.t; drawPlayer(); };
App.act.fgSet = el => { S.sub.fg = el.dataset.g; drawPlayer(); };
function drawFColl(){ const el = $('#fcL'); const F = S._fcoll; if (!el || !F) return;
  const bind = () => { const q = $('#fcQ'), g = $('#fcG'), so = $('#fcS'); if (q && !q.dataset.b) { q.dataset.b = 1; q.oninput = App.debounce(() => { S.sub.fq = q.value; drawFColl(); }, 200); g.onchange = () => { S.sub.fg = g.value; drawPlayer(); }; so.onchange = () => { S.sub.fs = so.value; drawFColl(); }; } };
  bind(); const q = norm(S.sub.fq || '');
  let L = F.lines.filter(l => !l.s && (!S.sub.fg || l.g === S.sub.fg) && (!q || norm((App.card(l.g, l.p)?.n || l.n) + ' ' + App.setOf(l.g, l.p, l.e)).includes(q)));
  const val = l => (App.unit(l.g, l) || 0) * (l.q || 0);
  L.sort({val:(a, b) => (App.unit(b.g, b) ?? -1) - (App.unit(a.g, a) ?? -1) || val(b) - val(a), name:(a, b) => (App.card(a.g, a.p)?.n || a.n || '').localeCompare(App.card(b.g, b.p)?.n || b.n || ''), date:(a, b) => (b.ts || 0) - (a.ts || 0) || (b.d || '').localeCompare(a.d || '') || String(b.lid).localeCompare(String(a.lid)), set:(a, b) => (b.e - a.e) || (a.n || '').localeCompare(b.n || '')}[S.sub.fs || 'val']);
  const showV = F.me || F.pv.showValue !== false;
  const tot = $('#fcT'); if (tot) tot.textContent = `${sum(L.map(l => l.q || 0))} cartes${showV ? ' · ' + money(sum(L.map(val)), {round:true}) : ''}${S.sub.fg ? ' · ' + (GAMES[S.sub.fg]?.name || S.sub.fg) : ''}`;
  L = L.slice(0, 400);
  const grid = S.sub.cv !== 'list' && !S.prof?.noImg;
  el.className = grid ? 'cgrid' : 'list';
  el.innerHTML = L.map(l => { const c = App.card(l.g, l.p); const nm = c?.n || l.n; const u = App.unit(l.g, l);
    return grid ? `<button class="ccard" data-act="cardInfo" data-g="${l.g}" data-p="${l.p}">${App.thumb(l.g, l.p, nm, '', l.l)}${l.q > 1 ? `<span class="qty">×${l.q}</span>` : ''}<b>${esc(App.baseName(nm))}</b><small class="mute">${esc(App.setOf(l.g, l.p, l.e))}${l.l ? ' · ' + esc(l.l) : ''}</small><span class="val">${showV ? money(u) : ''}${showV && l.q > 1 && u != null ? `<small>total ${money(u * l.q)}</small>` : ''}</span></button>`
      : `<button class="li" data-act="cardInfo" data-g="${l.g}" data-p="${l.p}">${App.thumb(l.g, l.p, nm, 'sm', l.l) || App.gdot(l.g)}<span class="t"><b>${l.q > 1 ? l.q + '× ' : ''}${esc(nm)}</b><small>${esc(App.setOf(l.g, l.p, l.e))} · ${esc(l.l || '')} ${esc(l.c || '')}</small></span><span class="v">${showV ? money(u) : ''}${showV && l.q > 1 && u != null ? `<small class="mute" style="display:block">total ${money(u * l.q)}</small>` : ''}</span></button>`; }).join('') || '<div class="empty" style="grid-column:1/-1">Aucune carte.</div>';
}
App.act.fcView = el => { S.sub.cv = el.dataset.v; App.LS.set('dv_cview', S.sub.cv); $$('[data-act=fcView]').forEach(b => b.classList.toggle('on', b === el)); drawFColl(); };
/* decklist d'un ami : affichage direct */
App.act.viewDeck = async el => { const fd = el.dataset.uid === S.me ? {decks:Object.values(S.decks)} : await App.friendData(el.dataset.uid, true); const d = (fd.decks || []).find(x => x.id === el.dataset.id); if (!d) return;
  await App.loadCat(d.g).catch(() => {}); const G = GAMES[d.g];
  const zones = G.zones.map(z => { const cs = (d.cards || []).filter(c => c.z === z); if (!cs.length) return '';
    return `<h3 style="margin:12px 0 6px">${App.ZONES[z]} <span class="mute">(${sum(cs.map(c => c.q))})</span></h3><div class="cgrid dkv">${cs.map(c => `<button class="ccard" data-act="cardInfo" data-g="${d.g}" data-p="${c.p}">${App.thumb(d.g, c.p, c.n)}${c.q > 1 ? `<span class="qty">×${c.q}</span>` : ''}<b>${esc(App.baseName(c.n))}</b><small class="mute">${esc(App.cardCode(App.card(d.g, c.p) || c) || '')}</small></button>`).join('')}</div>`; }).join('');
  const val = sum((d.cards || []).map(c => (App.basePrice(d.g, c.p) || 0) * c.q));
  App.modal(`<h2>${esc(d.name)}</h2><p class="mute">${esc(G.name)} · ${esc(d.fmt || '')} · ${sum((d.cards || []).map(c => c.q))} cartes · valeur ${money(val)}</p>
  <div class="row"><button class="b p" data-act="copyDeck" data-uid="${esc(el.dataset.uid)}" data-id="${esc(d.id)}">Copier dans mes decks</button></div>${zones}${d.notes ? `<h3 style="margin-top:14px">Notes</h3><p style="white-space:pre-wrap">${esc(d.notes)}</p>` : ''}`); };
App.act.copyDeck = async el => { App.close(); const d = (await App.friendData(el.dataset.uid, true)).decks.find(x => x.id === el.dataset.id); if (!d) return;
  const nd = {...d, id:App.rid(), name:d.name + ' (copie)', versions:[], created:today(), upd:new Date().toISOString()}; await App.saveDeck(nd); App.toast('Deck copié dans tes decks'); App.go('deck-' + nd.id); };

/* ---------- échanges ---------- */
function tradesView(){
  const all = Object.values(S.trades).sort((a, b) => (b.upd || b.date || '').localeCompare(a.upd || a.date || ''));
  const st = {pending:'En attente', accepted:'Accepté', refused:'Refusé', cancelled:'Annulé'};
  return `<p class="mute">Propose un échange depuis le profil d’un ami. L’appli compare la valeur des deux côtés avec la cote Cardmarket.</p><div class="list">${all.map(x => { const inc = x.to === S.me; const a = sum((x.give || []).map(c => (c.v || 0) * c.q)), b = sum((x.get || []).map(c => (c.v || 0) * c.q));
    return `<button class="li" data-act="openTrade" data-id="${esc(x.id)}"><span class="t"><b>${inc ? 'De ' + esc(x.fromName || '?') : 'À ' + esc(x.toName || '?')}</b><small>${App.fmtDate(x.date)} · ${(x.give || []).length + (x.get || []).length} cartes · ${st[x.status] || x.status}</small></span><span class="v">${money(inc ? b : a)} ⇄ ${money(inc ? a : b)}</span></button>`; }).join('') || '<div class="empty">Aucun échange pour l’instant.</div>'}</div>`;
}
App.act.newTrade = async el => {
  const uid = el.dataset.uid; const d = await App.friendData(uid, true); const give = {}, get = {};
  const mine = App.lines().filter(l => !l.s), theirs = (d.lines || []).filter(l => !l.s);
  const row = (l, side) => { const c = App.card(l.g, l.p); return `<label class="li" style="font-weight:500"><input type="checkbox" data-side="${side}" data-k="${esc(l.doc || l.g + '-' + l.e)}|${esc(l.lid)}" style="width:22px;min-height:22px"><span class="t"><b>${esc(c?.n || l.n)}</b><small>${esc(l.l || '')} ${esc(l.c || '')}${l.t ? ' · à l’échange' : ''}</small></span><span class="v">${money(App.unit(l.g, l))}</span></label>`; };
  const sort = ls => ls.sort((a, b) => (b.t > 0) - (a.t > 0) || (App.unit(b.g, b) || 0) - (App.unit(a.g, a) || 0)).slice(0, 200);
  App.modal(`<h2>${t('Proposer un échange')} à ${esc(d.prof?.pseudo || '')}</h2><div class="kpis" style="margin-bottom:10px"><div class="kpi"><b id="trA">0 €</b><span>je donne</span></div><div class="kpi"><b id="trB">0 €</b><span>je reçois</span></div></div>
  <input id="trQ" type="search" placeholder="Filtrer les cartes" style="margin-bottom:8px">
  <details open><summary style="font-weight:700;min-height:36px;cursor:pointer">Ce que je donne</summary><div class="list" id="trG">${sort(mine).map(l => row(l, 'give')).join('')}</div></details>
  <details open style="margin-top:8px"><summary style="font-weight:700;min-height:36px;cursor:pointer">Ce que je reçois</summary><div class="list" id="trR">${sort(theirs).map(l => row(l, 'get')).join('') || '<div class="empty">Sa collection est privée ou vide.</div>'}</div></details>
  <label style="margin-top:10px">Message<input id="trM" maxlength="200" placeholder="ex. On se voit vendredi à la boutique ?"></label><button class="b p" id="trS" style="margin-top:10px;width:100%">Envoyer la proposition</button>`);
  const find = (side, k) => { const [doc, lid] = k.split('|'); return side === 'give' ? mine.find(l => l.doc === doc && l.lid === lid) : theirs.find(l => (l.g + '-' + l.e) === doc && l.lid === lid); };
  const upd = () => { $('#trA').textContent = money(sum(Object.values(give).map(l => App.unit(l.g, l) || 0))); $('#trB').textContent = money(sum(Object.values(get).map(l => App.unit(l.g, l) || 0))); };
  $$('#mbody [data-side]').forEach(cb => cb.onchange = () => { const o = cb.dataset.side === 'give' ? give : get; if (cb.checked) o[cb.dataset.k] = find(cb.dataset.side, cb.dataset.k); else delete o[cb.dataset.k]; upd(); });
  $('#trQ').oninput = () => { const q = norm($('#trQ').value); $$('#mbody label.li').forEach(l => l.hidden = q && !norm(l.textContent).includes(q)); };
  $('#trS').onclick = async () => { const pack = o => Object.values(o).map(l => ({g:l.g, p:l.p, n:App.card(l.g, l.p)?.n || l.n, q:1, l:l.l, c:l.c, v:Math.round((App.unit(l.g, l) || 0) * 100) / 100}));
    if (!Object.keys(give).length && !Object.keys(get).length) return App.toast('Sélectionne au moins une carte');
    const id = App.rid(); const tr = {from:S.me, to:uid, fromName:S.prof.pseudo, toName:d.prof?.pseudo || '', give:pack(give), get:pack(get), msg:$('#trM').value.trim(), status:'pending', date:today(), upd:new Date().toISOString()};
    await Store.set('trades/' + id, tr); S.trades[id] = {id, ...tr}; App.close(); App.toast('Proposition envoyée'); S.sub.so = 'trades'; App.go('social'); };
};
App.act.openTrade = el => {
  const x = S.trades[el.dataset.id]; if (!x) return; const inc = x.to === S.me;
  const list = ls => (ls || []).map(c => `<div class="row sp"><span>${App.gdot(c.g)} ${esc(c.n)} <small class="mute">${esc(c.l || '')} ${esc(c.c || '')}</small></span><b>${money(c.v)}</b></div>`).join('') || '<small class="mute">Rien</small>';
  const a = sum((x.give || []).map(c => c.v * c.q)), b = sum((x.get || []).map(c => c.v * c.q));
  App.modal(`<h2>Échange ${inc ? 'proposé par ' + esc(x.fromName) : 'avec ' + esc(x.toName)}</h2>${x.msg ? `<p class="note">${esc(x.msg)}</p>` : ''}
  <div class="g2"><div class="card"><h3>${inc ? 'Tu reçois' : 'Tu donnes'} · ${money(a)}</h3>${list(x.give)}</div><div class="card"><h3>${inc ? 'Tu donnes' : 'Tu reçois'} · ${money(b)}</h3>${list(x.get)}</div></div>
  <p style="margin-top:10px">Écart : <b>${money(Math.abs(a - b))}</b> ${a === b ? '' : (inc ? (a > b ? 'en ta faveur' : 'en sa faveur') : (b > a ? 'en ta faveur' : 'en sa faveur'))}</p>
  <div class="row">${x.status === 'pending' ? (inc ? '<button class="b p" id="tA">Accepter</button><button class="b d" id="tR">Refuser</button>' : '<button class="b d" id="tC">Annuler la proposition</button>') : `<span class="chip">${esc(x.status)}</span>`}${x.status === 'accepted' && !(x.applied || []).includes(S.me) ? '<button class="b p" id="tU">Mettre à jour ma collection</button>' : ''}</div>`);
  const setSt = async s => { const nx = {...x, status:s, upd:new Date().toISOString()}; delete nx.id; await Store.set('trades/' + x.id, nx); S.trades[x.id] = {...nx, id:x.id}; App.close(); App.rerender(); App.notifs(); if (s === 'accepted') App.act.openTrade({dataset:{id:x.id}}); };
  if ($('#tA')) $('#tA').onclick = () => setSt('accepted'); if ($('#tR')) $('#tR').onclick = () => setSt('refused'); if ($('#tC')) $('#tC').onclick = () => setSt('cancelled');
  if ($('#tU')) $('#tU').onclick = async () => { // retire ce que je donne, ajoute ce que je reçois
    const out = inc ? x.get : x.give, inn = inc ? x.give : x.get;
    for (const c of out || []) { const l = App.lines(c.g).find(l => l.p === c.p && (l.q || 0) > 0); if (l) { const {lid, doc, g, e, ...rest} = l; await App.saveLine(g, e, lid, rest.q > 1 ? {...rest, q:rest.q - 1, t:Math.max(0, (rest.t || 0) - 1)} : null); } }
    for (const c of inn || []) { await App.loadCat(c.g).catch(() => {}); const card = App.card(c.g, c.p); await App.saveLine(c.g, card ? card.e : 0, App.rid(), {p:c.p, n:c.n, q:1, l:c.l || 'FR', c:c.c || 'NM', f:'Normale', d:today(), ts:Date.now()}); }
    const nx = {...S.trades[x.id], applied:[...(x.applied || []), S.me]}; delete nx.id; await Store.set('trades/' + x.id, nx); App.close(); App.toast('Collection mise à jour'); };
};

/* ---------- groupes ---------- */
App.act.grNew = () => { App.modal(`<h2>Créer un groupe</h2><form id="gnF" class="form"><label class="full">Nom du groupe<input name="n" required maxlength="40" placeholder="ex. Team de la boutique"></label><button class="b p full">Créer</button></form>`);
  $('#gnF').onsubmit = async e => { e.preventDefault(); const id = App.rid(); const gr = {name:String(new FormData(e.target).get('n')).trim(), code:App.genCode(), owner:S.me, members:[S.me], created:today()}; await Store.set('groups/' + id, gr); S.groups[id] = {id, ...gr}; App.close(); App.go('groupe-' + id); }; };
App.act.grJoin = () => { App.modal(`<h2>Rejoindre un groupe</h2><form id="gjF" class="form"><label class="full">Code du groupe<input name="c" required maxlength="6" autocapitalize="characters"></label><button class="b p full">Rejoindre</button></form><p id="gjE"></p>`);
  $('#gjF').onsubmit = async e => { e.preventDefault(); const c = String(new FormData(e.target).get('c')).trim().toUpperCase(); const gr = (await Store.list('groups', {where:[['code', '==', c]]}))[0];
    if (!gr) { $('#gjE').textContent = 'Code inconnu.'; return; } const {id, ...rest} = gr; if (!(rest.members || []).includes(S.me)) rest.members = [...(rest.members || []), S.me];
    await Store.set('groups/' + id, rest); S.groups[id] = {id, ...rest}; App.close(); App.go('groupe-' + id); }; };
App.views.groupe = () => { const gr = S.groups[S.arg]; if (!gr) return '<div class="empty">Groupe introuvable. <a href="#social">Retour</a></div>';
  App.onDraw(async () => { const ps = await Promise.all((gr.members || []).map(id => id === S.me ? {...S.prof, id} : Store.get(App.uPath(id)).then(x => x && {...x, id}))); const el = $('#grL'); if (el) el.innerHTML = leaderboard(ps.filter(Boolean), S.sub.lb); });
  return `<a href="#social" class="b s">← ${t('Groupes')}</a><h1 style="margin-top:12px">${esc(gr.name)}</h1><p class="mute">Code à partager : <b style="font-size:20px;color:var(--ink)">${esc(gr.code)}</b> · ${(gr.members || []).length} membres</p>
  <div class="seg" style="margin-bottom:10px">${[['wr','Winrate'],['tours','Tournois'],['wins','Tournois gagnés'],['val','Collection'],['ach','Succès']].map(([k, l]) => `<button class="${S.sub.lb === k ? 'on' : ''}" data-act="lbM" data-m="${k}">${l}</button>`).join('')}</div>
  <div id="grL" class="list"><div class="empty">Chargement…</div></div><button class="b d" data-act="grLeave" style="margin-top:16px">Quitter le groupe</button>`; };
App.act.grLeave = async () => { const gr = S.groups[S.arg]; if (!gr || !await App.confirm('Quitter ce groupe ?', 'Quitter')) return; const {id, ...rest} = gr; rest.members = (rest.members || []).filter(m => m !== S.me);
  if (rest.members.length) await Store.set('groups/' + id, rest); else await Store.del('groups/' + id); delete S.groups[id]; App.go('social'); };

/* ---------- succès ---------- */
App.achievements = () => {
  const st = App.tourStats(Object.values(S.tours), {}); const L = App.lines(); const v = App.collValue(); const nc = sum(L.filter(l => !l.s).map(l => l.q || 0));
  const allT = Object.values(S.tours); const perfect = allT.some(x => x.type !== 'Playtest' && (x.rounds || []).length >= 3 && (x.rounds || []).every(r => r.r === 'W'));
  const setDone = (() => { for (const g in S.cat) { const cat = S.cat[g]; const own = new Set(App.lines(g).map(l => App.baseName(App.card(g, l.p)?.n || l.n) + '|' + l.e)); for (const e in cat.expCards) { if (cat.expCards[e].length < 10) continue; const names = new Set(cat.expCards[e].map(c => App.baseName(c.n))); if ([...names].every(n => own.has(n + '|' + e))) return true; } } return false; })();
  const games = new Set(allT.map(x => x.g)).size;
  return [
    ['1er tournoi', 'Noter un premier tournoi', st.tours >= 1], ['Habitué', '10 tournois joués', st.tours >= 10], ['Vétéran', '50 tournois joués', st.tours >= 50],
    ['Première victoire', 'Gagner un match', st.w >= 1], ['Centurion', '100 matchs gagnés', st.w >= 100],
    ['Champion', 'Gagner un tournoi', st.firsts >= 1], ['Podium', 'Finir dans le top 3', st.tops >= 1], ['Sans faute', 'Un tournoi d’au moins 3 rondes sans défaite', perfect],
    ['Rentable', 'Lots supérieurs aux inscriptions', st.tours >= 3 && st.net > 0], ['Labo', '50 parties de test', st.pt.m >= 50], ['Polyvalent', 'Des tournois dans 2 jeux différents', games >= 2],
    ['Collectionneur', '100 cartes en collection', nc >= 100], ['Gros classeur', '1 000 cartes en collection', nc >= 1000], ['Trésor', 'Collection de plus de 1 000 €', v >= 1000], ['Set complet', 'Compléter une extension', setDone],
    ['Équipage', '5 amis', (S.prof?.friends || []).length >= 5], ['Troc', 'Un échange accepté', Object.values(S.trades).some(x => x.status === 'accepted')], ['Architecte', '5 decks créés', Object.keys(S.decks).length >= 5],
  ].map(([n, d, on]) => ({n, d, on:!!on}));
};
}
