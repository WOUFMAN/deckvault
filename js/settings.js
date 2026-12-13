/* DeckVault – profil, réglages, succès, exports, notifications push */
{
const {$, $$, esc, t, money, GAMES, sum, today} = App; const S = App.S; const Store = App.Store;
App.act.soTab = el => { S.sub.so = el.dataset.t; if (S.view !== 'social') App.go('social'); else App.render(); };

App.views.profil = () => {
  const p = S.prof || {}; const pv = p.privacy || {}; const ach = App.achievements(); const cc = p.ccoef || App.CCOEF; const lc = p.lcoef || {};
  const tog = (k, l) => `<label class="row" style="font-weight:600;min-height:40px"><input type="checkbox" data-chg="pPriv" data-k="${k}" ${pv[k] !== false ? 'checked' : ''} style="width:22px;min-height:22px"> ${l}</label>`;
  const push = 'PushManager' in window && (window.DV_CONFIG || {}).vapid;
  return `<div class="row"><label class="ppw" title="Changer ma photo de profil">${App.avatar(p, S.me)}<input type="file" accept="image/*" data-chg="pPic" hidden><span class="ppe">✎</span></label><div><h1 style="margin:0">${esc(p.pseudo || 'Mon profil')}</h1><small class="mute">${Store.email ? esc(Store.email) + ' · ' : ''}code ami <b>${esc(p.code || '')}</b></small></div></div>
  <div class="row" style="margin-top:8px"><label class="b s" style="cursor:pointer">Changer ma photo de profil<input type="file" accept="image/*" data-chg="pPic" hidden></label>${p.pp ? '<button class="b s" data-act="pPicDel">Retirer la photo</button>' : ''}</div>
  <div class="sec"><h2>${t('Succès')} <span class="mute">${ach.filter(a => a.on).length}/${ach.length}</span></h2></div>
  <div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">${ach.map(a => `<div class="badge ${a.on ? 'on' : ''}"><span class="med">${a.on ? '★' : '☆'}</span><b style="font-size:14px">${esc(a.n)}</b><small>${esc(a.d)}</small></div>`).join('')}</div>

  <div class="sec"><h2>${t('Profil')}</h2></div>
  <form id="pfF" class="form card"><label>Pseudo<input name="ps" value="${esc(p.pseudo || '')}" maxlength="24" required></label>
  <label>Langue des cartes par défaut<select name="dl">${App.LANGS.map(x => `<option ${(p.deflang || 'FR') === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
  <fieldset class="full" style="border:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 16px"><legend style="font-weight:700;font-size:14px;padding:0 0 4px">${t('Mes jeux')}</legend>${Object.entries(GAMES).map(([k, g]) => `<label class="row" style="font-weight:600"><input type="checkbox" name="g" value="${k}" ${App.gameList().includes(k) ? 'checked' : ''} style="width:22px;min-height:22px"> ${esc(g.name)}</label>`).join('')}</fieldset>
  <button class="b p full">${t('Enregistrer')}</button></form>

  <div class="sec"><h2>${t('Confidentialité')}</h2></div>
  <div class="card">${tog('showColl', 'Mes amis voient ma collection')}${tog('showValue', 'Mes amis voient la valeur de ma collection')}${tog('showTours', 'Mes amis voient mes résultats de tournoi')}${tog('showDecks', 'Mes amis voient mes decks')}
  <p class="mute" style="font-size:13px;margin:6px 0 0">Ces réglages masquent les informations dans l’appli. Ta wishlist et ta liste d’échange restent visibles pour permettre les échanges.</p></div>

  <div class="sec"><h2>Affichage</h2></div>
  <div class="form card"><label>${t('Thème')}<select data-chg="pSet" data-k="theme">${[['auto','Automatique'],['light','Clair'],['dark','Sombre']].map(([k, l]) => `<option value="${k}" ${(p.theme || 'auto') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Couleur<select data-chg="pSet" data-k="accent">${[['red','Rouge'],['blue','Bleu'],['green','Vert'],['purple','Violet'],['black','Noir'],['yellow','Jaune']].map(([k, l]) => `<option value="${k}" ${(p.accent || 'red') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  <label>Images des cartes<select data-chg="pImg"><option value="1" ${!p.noImg ? 'selected' : ''}>Afficher</option><option value="0" ${p.noImg ? 'selected' : ''}>Masquer (économise les données)</option></select></label>
  <label>${t('Langue')}<select data-chg="pSet" data-k="lang"><option value="fr" ${p.lang !== 'en' ? 'selected' : ''}>Français</option><option value="en" ${p.lang === 'en' ? 'selected' : ''}>English</option></select></label>
  <label>${t('Devise')}<select data-chg="pSet" data-k="cur">${Object.keys({EUR:1, USD:1, GBP:1, CHF:1, CAD:1}).map(c => `<option ${(p.cur || 'EUR') === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
  ${(p.cur || 'EUR') !== 'EUR' ? `<label>Taux 1 € = ? ${esc(p.cur)}<input type="number" step="0.0001" min="0" value="${(p.rates || {})[p.cur] ?? ({USD:1.05, GBP:0.84, CHF:0.94, CAD:1.47})[p.cur]}" data-chg="pRate"></label>` : ''}</div>

  <div class="sec"><h2>Calcul de la cote</h2></div>
  <div class="card"><p class="mute" style="font-size:14px;margin-top:0">Cardmarket publie un prix « tendance » par carte, tous états et langues confondus. Ces coefficients ajustent la cote de tes cartes selon leur état et leur langue.</p>
  <div class="form">${App.CONDS.map(([k]) => `<label>État ${k}<input type="number" step="0.05" min="0" max="3" value="${cc[k] ?? 1}" data-chg="pCoef" data-t="ccoef" data-k="${k}"></label>`).join('')}</div>
  <div class="form" style="margin-top:10px">${App.LANGS.map(k => `<label>Langue ${k}<input type="number" step="0.05" min="0" max="5" value="${lc[k] ?? 1}" data-chg="pCoef" data-t="lcoef" data-k="${k}"></label>`).join('')}</div></div>

  <div class="sec"><h2>Notifications</h2></div>
  <div class="card">${push ? `<p style="margin-top:0">Reçois une notification quand une de tes alertes de prix se déclenche (vérification chaque nuit).</p><button class="b p" data-act="pushOn">${(S.metaDocs?.push?.subs || []).length ? 'Ajouter cet appareil' : 'Activer les notifications'}</button>${(S.metaDocs?.push?.subs || []).length ? ` <button class="b" data-act="pushOff">Désactiver partout</button><p class="mute" style="font-size:13px">${S.metaDocs.push.subs.length} appareil(s) inscrit(s).</p>` : ''}<p class="mute" style="font-size:13px">Sur iPhone : ajoute d’abord l’appli à l’écran d’accueil (Partager → Sur l’écran d’accueil), puis ouvre-la depuis l’icône.</p>`
    : '<p class="mute" style="margin:0">Les notifications push ne sont pas disponibles sur ce navigateur ou ne sont pas configurées sur ce site. Les alertes s’affichent dans la cloche en haut.</p>'}</div>

  <div class="sec"><h2>Mes données</h2></div>
  <div class="row"><button class="b" data-act="expColl">${t('Exporter')} collection (CSV)</button><button class="b" data-act="expTours">${t('Exporter')} tournois (CSV)</button><button class="b" data-act="expPdf">Inventaire PDF (assurance)</button></div>
  <p class="mute" style="font-size:13px;margin-top:10px">Images des cartes : Scryfall (Magic), TCGdex (Pokémon), Limitless TCG (One Piece), Lorcast (Lorcana). Les autres jeux affichent une carte stylisée. Images © leurs éditeurs respectifs.</p>
  <p class="mute" style="font-size:13px;margin-top:10px">${S.meta?.updated ? `Prix Cardmarket mis à jour le ${App.fmtDate(S.meta.updated)}.` : ''} ${S.meta?.games ? Object.entries(S.meta.games).map(([g, m]) => `${esc(GAMES[g]?.name || g)} : ${m.cards} cartes`).join(' · ') : ''}</p>

  <div class="sec"><h2>Installer l’appli</h2></div>
  <div class="card"><p style="margin:0">Sur iPhone : bouton Partager de Safari → « Sur l’écran d’accueil ». Sur Android : menu ⋮ de Chrome → « Installer l’application ». L’appli s’ouvre alors en plein écran, marche hors ligne et note tes rondes même sans réseau.</p></div>
  ${Store.local ? '' : `<div class="row" style="margin-top:20px"><button class="b" data-act="logout">Se déconnecter</button><button class="b d" data-act="wipe">Supprimer toutes mes données</button></div>`}`;
};

document.addEventListener('submit', async e => { if (e.target.id !== 'pfF') return; e.preventDefault(); const f = new FormData(e.target); const gs = f.getAll('g');
  await App.saveProf({pseudo:String(f.get('ps')).trim(), pl:App.norm(f.get('ps')), deflang:f.get('dl'), games:gs.length ? gs : Object.keys(GAMES)}); App.toast('Profil enregistré'); App.render(); });
App.act.pPriv = async el => { await App.saveProf({privacy:{...(S.prof.privacy || {}), [el.dataset.k]:el.checked}}); App.toast('Enregistré'); };
App.act.pSet = async el => { await App.saveProf({[el.dataset.k]:el.value}); App.render(); };
App.act.pImg = async el => { await App.saveProf({noImg:el.value === '0'}); App.render(); };
App.act.pRate = async el => { await App.saveProf({rates:{...(S.prof.rates || {}), [S.prof.cur]:+el.value || 1}}); App.toast('Taux enregistré'); };
App.act.pCoef = async el => { const k = el.dataset.t; const base = k === 'ccoef' ? {...App.CCOEF, ...(S.prof.ccoef || {})} : {...(S.prof.lcoef || {})}; base[el.dataset.k] = Math.max(0, +el.value || 0); await App.saveProf({[k]:base}); App.toast('Coefficient enregistré'); };
App.act.logout = async () => { if (await App.confirm('Se déconnecter ?', 'Déconnexion')) await Store.logout(); };
App.act.wipe = async () => {
  if (!await App.confirm('Supprimer définitivement ta collection, tes decks, tes tournois et ton profil ?', 'Tout supprimer')) return;
  const paths = [...Object.keys(S.coll).map(id => 'coll/' + id), ...Object.keys(S.wish).map(id => 'wish/' + id), ...Object.keys(S.decks).map(id => 'decks/' + id), ...Object.keys(S.tours).map(id => 'tours/' + id), ...Object.keys(S.hist).map(id => 'hist/' + id), ...Object.keys(S.metaDocs || {}).map(id => 'meta/' + id)];
  for (const p of paths) await Store.del(App.uPath(S.me, p)); await Store.del(App.uPath(S.me)); App.toast('Données supprimées'); await Store.logout();
};

/* ---------- exports ---------- */
const csv = rows => rows.map(r => r.map(v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\n');
const ensureCats = async () => { for (const g of new Set(App.lines().map(l => l.g))) await App.loadCat(g).catch(() => {}); };
App.act.expColl = async () => { await ensureCats();
  const rows = [['Jeu','idProduct','Nom','Extension','Numéro','Quantité','Langue','État','Version','Gradée','Prix achat (u)','Cote (u)','Valeur','Classeur','À l’échange','Ajoutée le']];
  const bd = Object.fromEntries((S.prof?.binders || []).map(b => [b.id, b.name]));
  App.lines().forEach(l => { const c = App.card(l.g, l.p); const u = App.unit(l.g, l); rows.push([GAMES[l.g].name, l.p, c?.n || l.n, App.expName(l.g, l.e), c?.nr || '', l.q, l.l || '', l.c || '', l.f || '', l.gr ? l.gr.co + ' ' + l.gr.no : '', l.b ?? '', u == null ? '' : u.toFixed(2), u == null ? '' : (u * l.q).toFixed(2), bd[l.bd] || '', l.t || 0, l.d || '']); });
  App.download('collection-' + today() + '.csv', new Blob(['﻿' + csv(rows)], {type:'text/csv'})); };
App.act.expTours = () => {
  const rows = [['Jeu','Date','Tournoi','Type','Lieu','Format','Deck','Classement','Joueurs','Inscription','Lots (€)','Ronde','Résultat','Deck adverse','Adversaire','Score','Premier/Second','Dé','Commentaire']];
  Object.values(S.tours).sort((a, b) => (a.date || '').localeCompare(b.date || '')).forEach(x => (x.rounds?.length ? x.rounds : [{}]).forEach((r, i) => rows.push([GAMES[x.g]?.name, x.date, x.name, x.type, x.place, x.fmt, x.deckName, x.rank, x.players, x.fee, sum((x.prizes || []).map(p => +p.v || 0)), x.rounds?.length ? i + 1 : '', r.r || '', r.od || '', r.opp || '', r.s || '', r.fs === 'F' ? 'Premier' : r.fs === 'S' ? 'Second' : '', r.dice === 'W' ? 'Gagné' : r.dice === 'L' ? 'Perdu' : '', r.note || ''])));
  App.download('tournois-' + today() + '.csv', new Blob(['﻿' + csv(rows)], {type:'text/csv'})); };
App.act.expPdf = async () => { await ensureCats(); const {jsPDF} = window.jspdf || {}; if (!jsPDF) return App.toast('Export PDF indisponible');
  const doc = new jsPDF({unit:'mm', format:'a4'}); let y = 18; const line = (txt, x, opt) => doc.text(String(txt), x, y, opt);
  doc.setFontSize(18); doc.setFont(undefined, 'bold'); line('Inventaire de collection – ' + (S.prof?.pseudo || ''), 14); y += 8;
  doc.setFontSize(10); doc.setFont(undefined, 'normal'); line(`Établi le ${App.fmtDate(today())} · cotes Cardmarket (prix tendance) du ${App.fmtDate(S.meta?.updated || today())}`, 14); y += 6;
  line(`Valeur totale estimée : ${money(App.collValue())}`, 14); y += 10;
  for (const g of new Set(App.lines().map(l => l.g))) {
    const ls = App.lines(g).sort((a, b) => App.lineVal(b) - App.lineVal(a));
    doc.setFont(undefined, 'bold'); doc.setFontSize(13); line(`${GAMES[g].name} – ${money(App.collValue(g))}`, 14); y += 6; doc.setFontSize(8.5);
    const hd = () => { doc.setFont(undefined, 'bold'); line('Qté', 14); line('Carte', 24); line('Extension', 104); line('Lang./État', 150); line('Unité', 178, {align:'right'}); line('Total', 196, {align:'right'}); y += 4.5; doc.setFont(undefined, 'normal'); };
    hd();
    for (const l of ls) { if (y > 284) { doc.addPage(); y = 16; hd(); } const c = App.card(g, l.p); const u = App.unit(g, l);
      line(l.q, 14); line(doc.splitTextToSize(c?.n || l.n, 78)[0], 24); line(doc.splitTextToSize(App.expName(g, l.e), 44)[0], 104); line(`${l.l || ''} ${l.c || ''}${l.gr ? ' ' + l.gr.co + ' ' + l.gr.no : ''}`, 150); line(u == null ? '–' : u.toFixed(2) + ' €', 178, {align:'right'}); line(u == null ? '–' : (u * l.q).toFixed(2) + ' €', 196, {align:'right'}); y += 4.5; }
    y += 6; }
  App.download('inventaire-' + today() + '.pdf', doc.output('blob')); };

/* ---------- notifications push ---------- */
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
App.act.pushOn = async () => {
  try { const perm = await Notification.requestPermission(); if (perm !== 'granted') return App.toast('Notifications refusées dans le navigateur');
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64(window.DV_CONFIG.vapid)});
    const subs = (S.metaDocs?.push?.subs || []).filter(x => x.endpoint !== sub.endpoint); subs.push(sub.toJSON());
    await App.saveMeta('push', {subs}); S.metaDocs = {...(S.metaDocs || {}), push:{subs}}; App.toast('Notifications activées'); App.render();
  } catch (e) { App.toast('Impossible d’activer : ' + (e.message || e)); } };
App.act.pushOff = async () => { try { const reg = await navigator.serviceWorker.ready; const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch {} await App.saveMeta('push', {subs:[]}); S.metaDocs = {...(S.metaDocs || {}), push:{subs:[]}}; App.render(); };
}

/* photo de profil : recadrée en carré et réduite (128 px) avant d'être enregistrée dans le profil */
App.act.pPic = async el => { const f = el.files && el.files[0]; if (!f) return;
  try { const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(f); });
    const n = Math.min(img.naturalWidth, img.naturalHeight); const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    cv.getContext('2d').drawImage(img, (img.naturalWidth - n) / 2, (img.naturalHeight - n) / 2, n, n, 0, 0, 128, 128);
    const pp = cv.toDataURL('image/jpeg', .82); await App.saveProf({pp}); App.toast('Photo de profil enregistrée'); App.render(); App.paintMe && App.paintMe(); }
  catch { App.toast('Image illisible'); } };
App.act.pPicDel = async () => { await App.saveProf({pp:null}); App.render(); App.paintMe && App.paintMe(); };
