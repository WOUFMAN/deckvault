/* DeckVault – noyau : utilitaires, jeux, stockage, catalogues, prix, navigation */
const App = window.App = {views:{}, act:{}, after:[]};
const S = App.S = {me:null, prof:null, coll:{}, wish:{}, decks:{}, tours:{}, notes:{}, alerts:{}, hist:{}, trades:{}, groups:{}, cat:{}, histData:null, meta:null, ready:{}, view:'accueil', sub:{}};

/* ---------- utilitaires ---------- */
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };
const dayStr = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
const parseDay = s => { const [y,m,d] = String(s).slice(0,10).split('-').map(Number); return new Date(y, (m||1)-1, d||1); };
const fmtDate = s => { if (!s) return ''; try { return parseDay(s).toLocaleDateString(S.prof?.lang === 'en' ? 'en-GB' : 'fr-FR', {day:'numeric', month:'short', year:'numeric'}); } catch { return s; } };
const norm = s => String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
const debounce = (f, ms=250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
Object.assign(App, {$, $$, esc, rid, today, dayStr, parseDay, fmtDate, norm, debounce, pct, sum});

const CURS = {EUR:{s:'€', r:1}, USD:{s:'$', r:1.05}, GBP:{s:'£', r:0.84}, CHF:{s:'CHF', r:0.94}, CAD:{s:'CA$', r:1.47}};
App.money = (v, opt={}) => {
  if (v == null || isNaN(v)) return '–';
  const p = S.prof || {}; const cur = p.cur || 'EUR'; const rate = (p.rates && p.rates[cur]) || CURS[cur]?.r || 1;
  const x = v * rate; const dig = opt.round ? 0 : (Math.abs(x) >= 1000 ? 0 : 2);
  const s = x.toLocaleString(p.lang === 'en' ? 'en-GB' : 'fr-FR', {minimumFractionDigits: dig, maximumFractionDigits: dig});
  return (opt.sign && x > 0 ? '+' : '') + (cur === 'EUR' ? s + ' €' : (CURS[cur]?.s || cur) + ' ' + s);
};

/* ---------- traduction FR/EN (libellés principaux) ---------- */
const EN = {'Accueil':'Home','Collection':'Collection','Decks':'Decks','Tournois':'Tournaments','Social':'Social','Stats':'Stats','Valeur de la collection':'Collection value','Ajouter':'Add','Enregistrer':'Save','Annuler':'Cancel','Supprimer':'Delete','Modifier':'Edit','Rechercher une carte':'Search a card','Wishlist':'Wishlist','Échanges':'Trades','Classeurs':'Binders','Extensions':'Sets','Scellé':'Sealed','Amis':'Friends','Fil d’actu':'Feed','Groupes':'Groups','Classement':'Leaderboard','Succès':'Achievements','Réglages':'Settings','Profil':'Profile','Victoires':'Wins','Défaites':'Losses','Nuls':'Draws','Matchups':'Matchups','Ronde':'Round','Nouveau tournoi':'New tournament','Nouveau deck':'New deck','Plus grosses hausses':'Top gainers','Plus grosses baisses':'Top losers','Alertes de prix':'Price alerts','Tous les jeux':'All games','Premier':'First','Second':'Second','Cartes':'Cards','Exporter':'Export','Importer':'Import','Scanner':'Scan','Partager':'Share','Fermer':'Close','Mes jeux':'My games','Langue':'Language','Devise':'Currency','Thème':'Theme','Confidentialité':'Privacy','Évolution':'Evolution','Progression':'Progress','Manquantes':'Missing','Proposer un échange':'Propose a trade','Correspondances':'Matches'};
App.t = s => (S.prof?.lang === 'en' && EN[s]) || s;
const t = App.t;

/* ---------- jeux ---------- */
const GAMES = App.GAMES = {
  pokemon: {name:'Pokémon', short:'PKM', c:'#e9b800', cm:'Pokemon', zones:['main'], fmts:['Standard','Étendu','Libre'], max:4, size:[60,60],
    exempt: n => /(^|\s)(basic\s+)?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy)\s+energy$|énergie\s+(de base\s+)?(plante|feu|eau|électrique|psy|combat|obscurité|métal|fée)$/i.test(n)},
  onepiece: {name:'One Piece', short:'OP', c:'#d4213d', cm:'OnePiece', zones:['leader','main'], fmts:['Standard','Libre'], max:4, size:[50,50], need:{leader:1}},
  magic: {name:'Magic', short:'MTG', c:'#c2662d', cm:'Magic', zones:['commander','main','side'], fmts:['Standard','Pionnier','Moderne','Legacy','Pauper','Commander','Libre'], max:4, size:[60,null], side:15,
    exempt: n => /^(snow-covered\s+)?(plains|island|swamp|mountain|forest|wastes|plaine|île|marais|montagne|forêt|terres désolées)$/i.test(n.replace(/\s*\(V\.\d+\)/,''))},
  yugioh: {name:'Yu-Gi-Oh!', short:'YGO', c:'#6b3fa0', cm:'YuGiOh', zones:['main','extra','side'], fmts:['Avancé','TCG','OCG','Libre'], max:3, size:[40,60], extra:15, side:15},
  swu: {name:'Star Wars Unlimited', short:'SWU', c:'#2a6fd6', cm:'StarWarsUnlimited', zones:['leader','base','main','side'], fmts:['Premier','Twin Suns','Libre'], max:3, size:[50,null], side:10, need:{leader:1, base:1}},
  riftbound: {name:'Riftbound', short:'RB', c:'#0f9a8e', cm:'Riftbound', zones:['legend','champion','main','runes','battlefields','side'], fmts:['Constructed','Libre'], max:3, size:[40,null], side:8, need:{legend:1, champion:1, runes:12, battlefields:3}},
  lorcana: {name:'Lorcana', short:'LOR', c:'#7a4fc9', cm:'Lorcana', zones:['main'], fmts:['Core','Infinity','Libre'], max:4, size:[60,null]},
  cyberpunk: {name:'Cyberpunk', short:'CP', c:'#00a9bd', cm:'Cyberpunk', zones:['legends','main','side'], fmts:['Constructed','Libre'], max:3, size:[40,50], side:7, need:{legends:3}},
  gundam: {name:'Gundam', short:'GCG', c:'#5d6d7e', cm:'Gundam', zones:['main','resources','side'], fmts:['Standard','Libre'], max:4, size:[50,50], side:10, need:{resources:10}},
};
App.ZONES = {main:'Deck principal', leader:'Leader', base:'Base', side:'Side deck', extra:'Extra deck', commander:'Commandant', legend:'Légende', champion:'Champion choisi', runes:'Deck de runes', battlefields:'Champs de bataille', legends:'Légendes', resources:'Deck de ressources'};
App.CONDS = [['MT','Mint'],['NM','Near Mint'],['EX','Excellent'],['GD','Good'],['LP','Light Played'],['PL','Played'],['PO','Poor']];
App.CCOEF = {MT:1, NM:1, EX:.85, GD:.7, LP:.6, PL:.45, PO:.3};
App.LANGS = ['FR','EN','JP','DE','IT','ES','PT','KO','ZH','TW'];
App.LANG_N = {FR:'Français', EN:'Anglais', JP:'Japonais', DE:'Allemand', IT:'Italien', ES:'Espagnol', PT:'Portugais', KO:'Coréen', ZH:'Chinois simplifié', TW:'Chinois traditionnel', TH:'Thaï', ID:'Indonésien'};
/* cartes exclusives asiatiques enregistrées dans une langue impossible : on corrige une fois */
App.fixLangs = async g => { S._lf = S._lf || {}; if (S._lf[g] || !S.cat[g]) return; S._lf[g] = 1; const docs = {}; if (g === 'pokemon') { await S.pkRegP; await App.pkLoad?.(); }
  App.lines(g).forEach(l => { if (l.s) return; const c = App.card(g, l.p); if (!c) return; const al = App.langsFor(g, c); if (al.includes('EN') || al.includes(l.l)) return;
    (docs[l.doc] = docs[l.doc] || []).push([l.lid, al[0]]); });
  for (const d in docs) { const doc = S.coll[d]; const items = {...doc.items}; docs[d].forEach(([lid, lg]) => { items[lid] = {...items[lid], l:lg}; }); S.coll[d] = {...doc, items}; await Store.set(App.uPath(S.me, 'coll/' + d), S.coll[d]); }
  const n = Object.values(docs).flat().length; if (n) { App.toast(n + ' carte(s) exclusive(s) asiatique(s) passée(s) en ' + Object.values(docs)[0][0][1]); App.rerender(); } };
/* un coffret dont les cartes identifiées sont toutes japonaises est un exclu japonais */
App.boxIsJP = id => { const cat = S.cat.onepiece; const src = cat?.src?.[id]; if (!src || !App.opPick) return false;
  cat._boxjp = cat._boxjp || {}; if (src in cat._boxjp) return cat._boxjp[src];
  let jp = 0, en = 0; for (const [k, v] of Object.entries(cat.src)) { if (v !== src) continue; const p = App.opPick(+k); if (p) p.jp ? jp++ : en++; }
  return cat._boxjp[src] = jp >= 1 && jp >= 2 * en; };
App.langOpts = (cur, list=App.LANGS) => list.map(x => `<option value="${x}" ${cur === x ? 'selected' : ''}>${x} · ${App.LANG_N[x] || x}</option>`).join('');
/* langues dans lesquelles une carte existe, d'après son extension Cardmarket */
S.pkRegP = fetch('data/pk_reg.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { S.pkReg = j || {}; }).catch(() => {});
App.langsFor = (g, c) => {
  // variante PriceCharting (ex. « One Piece Japanese Promo ») : ne compte que pour les extensions fourre-tout (promos, coffrets…),
  // pas pour une vraie extension européenne comme « The Best Vol2 » (PRB-02) dont l'image a pu venir de l'édition japonaise
  const catchAll = c && /promo|coffret|premium bandai|misc|special|unnumbered|prize|produits/i.test(App.expName(g, c.e));
  const pk = g === 'onepiece' && c && catchAll && App.opPick ? App.opPick(c.id) : null;
  const n = (c ? App.expName(g, c.e) + ' ' + (S.cat[g]?.src?.[c.id] || '') + ' ' + (c.n || '') + ' ' + (pk ? pk.label + ' ' + (pk.set || '') + (pk.jp ? ' japanese' : '') : '') : '');
  const en = c ? App.expName(g, c.e) : '';
  if (/indonesian|thai\b/i.test(en)) return ['ID', 'TH'];
  if (/chinese|simplified/i.test(n)) return ['ZH', 'TW'];
  if (/\bJP$/.test(en)) return ['JP']; // « Forbidden Light JP »
  if (/asia region/i.test(en)) return ['JP', 'EN', 'ZH', 'TW', 'KO', 'TH']; // One Piece « (Asia Region Legal) »
  if (g === 'yugioh' && /\(OCG\)|\bOCG\b/.test(en)) return ['JP', 'EN', 'KO', 'ZH'];
  if (/korean/i.test(n)) return ['KO'];
  if (/non-english|japanese|japan/i.test(n)) return g === 'onepiece' ? ['JP', 'ZH', 'TW', 'KO'] : ['JP'];
  if (g === 'onepiece' && c && catchAll && App.boxIsJP(c.id)) return ['JP', 'ZH', 'TW', 'KO']; // coffret exclusif japonais (Base Shop…)
  if (g === 'onepiece') return ['EN', 'FR'];
  if (g === 'pokemon' && c) { // éditions asiatiques : Cardmarket ne le dit pas dans le nom (« VMAX Climax », « CS4bC: … »)
    if (/^C[A-Z]*[\d.]+[a-z]?[A-Z]?C\s*:/.test(App.expName(g, c.e))) return ['ZH'];
    const rg = S.pkReg?.[c.e]; // par extension (une image d'appoint japonaise ne rend pas une carte japonaise)
    const R = {ja: ['JP'], 'zh-tw': ['TW', 'ZH'], 'zh-cn': ['ZH'], ko: ['KO'], th: ['TH'], id: ['ID']};
    if (R[rg]) return R[rg];
  }
  if (g === 'pokemon') return ['FR', 'EN', 'DE', 'IT', 'ES', 'PT'];
  if (g === 'lorcana') return ['FR', 'EN', 'DE', 'IT', 'JP', 'ZH'];
  return App.LANGS;
};
App.FINISH = ['Normale','Holo','Reverse','Foil','Alt art','Manga','Parallèle','SP / SEC','Promo','Full art'];
App.FOILISH = ['Reverse','Foil'];
App.GRADERS = ['PSA','BGS','CGC','PCA','SGC','Collect Aura'];
/* petit cadre de gradation sur l'image (PSA, BGS…), désactivable carte par carte */
App.gradeBadge = l => { const gr = l && l.gr; if (!gr || !gr.co || gr.badge === false) return '';
  const k = String(gr.co).toLowerCase().replace(/[^a-z]/g, '');
  return `<span class="gbadge g-${k}" title="${esc(gr.co + ' ' + (gr.no || ''))}"><i>${esc(gr.co === 'Collect Aura' ? 'AURA' : gr.co)}</i>${gr.no ? `<b>${esc(gr.no)}</b>` : ''}</span>`; };
App.TTYPES = ['Local','Store Championship','Treasure Cup','Regional','Championnat national','International','Worlds','Online','Ligue','Playtest'];
App.gameList = () => (S.prof?.games?.length ? S.prof.games : Object.keys(GAMES)).filter(g => GAMES[g]);
App.gdot = g => `<span class="gdot" style="--gc:${GAMES[g]?.c || '#888'}"></span>`;
App.baseName = n => String(n||'').replace(/\s*\(V\.\s*\d+\)\s*$/, '').replace(/\s*\[[^\]]*\]\s*$/, '').trim();

/* ---------- toast / modal ---------- */
let toastT;
App.toast = msg => { const el = $('#toast'); el.textContent = msg; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); };
App.modal = (html, onOpen) => { $('#mbody').innerHTML = html; $('#modal').hidden = false; document.body.style.overflow = 'hidden'; onOpen && onOpen($('#mbody')); const f = $('#mbody input:not([type=hidden]),#mbody select'); if (f && matchMedia('(min-width:700px)').matches) f.focus(); };
App.close = () => { $('#modal').hidden = true; $('#mbody').innerHTML = ''; document.body.style.overflow = ''; };
App.confirm = (msg, yes='Confirmer') => new Promise(res => {
  App.modal(`<h2>${esc(msg)}</h2><div class="row" style="margin-top:16px"><button class="b p" id="cfY">${esc(yes)}</button><button class="b" id="cfN">${t('Annuler')}</button></div>`);
  $('#cfY').onclick = () => { App.close(); res(true); }; $('#cfN').onclick = () => { App.close(); res(false); };
});

/* ---------- stockage : Supabase (en ligne) ou mode local (démo sans configuration) ---------- */
const LS = {get(k, d){ try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }};
App.LS = LS;
const splitPath = p => { const i = p.lastIndexOf('/'); return [p.slice(0, i), p.slice(i + 1)]; };
const isNetErr = e => !e || !e.code || /fetch|network|timeout|Load failed/i.test(e.message || '') || e.code === 'timeout';
const Store = App.Store = {
  sb:null, uid:null, local:true, chains:{}, lsubs:[], colls:{}, docs:{},
  async init(){
    const cfg = window.DV_CONFIG || {};
    if (cfg.url && cfg.key && window.supabase) {
      this.sb = window.supabase.createClient(cfg.url, cfg.key, {auth:{persistSession:true, autoRefreshToken:true}});
      this.sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') S.recovery = true; });
      sessionStorage.removeItem('dv_fix');
      let {data} = await this.sb.auth.getSession();
      if (!data.session) { await App.loginScreen(); ({data} = await this.sb.auth.getSession()); }
      this.uid = data.session.user.id; this.email = data.session.user.email; this.local = false;
      this.sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
      this.sb.channel('dv-del').on('postgres_changes', {event:'DELETE', schema:'public', table:'docs'}, p => this._onDel(p.old?.path)).subscribe();
      const refresh = () => { Object.values(this.colls).forEach(c => c.load()); Object.values(this.docs).forEach(d => d.load()); this.flush(); };
      addEventListener('online', refresh);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
    } else {
      // sur le vrai site, une configuration manquante = fichier mal chargé (cache, réseau) : on répare au lieu de passer en démo
      if (/github\.io$/.test(location.hostname)) {
        const n = +(sessionStorage.getItem('dv_fix') || 0);
        if (n < 2) { sessionStorage.setItem('dv_fix', n + 1);
          try { const rs = await navigator.serviceWorker?.getRegistrations?.() || []; await Promise.all(rs.map(r => r.unregister())); const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch {}
          location.reload(); await new Promise(() => {}); }
        document.getElementById('view').innerHTML = '<div class="empty" style="margin-top:40px">Impossible de se connecter au serveur DeckVault.<br>Vérifie ta connexion internet puis <button class="b p" onclick="sessionStorage.removeItem(\'dv_fix\');location.reload()">Réessayer</button></div>';
        await new Promise(() => {});
      }
      this.uid = LS.get('dv_localid') || (LS.set('dv_localid', 'local-' + rid()), LS.get('dv_localid'));
    }
    S.me = this.uid;
    setInterval(() => this.flush(), 30000);
  },
  _onDel(path){ if (!path) return; const [c, id] = splitPath(path);
    const w = this.colls[c]; if (w && id in w.map) { delete w.map[id]; w.emit(); }
    const d = this.docs[path]; if (d) { d.val = null; d.emit(); } },
  /* mode local */
  _all(){ return LS.get('dv_local', {}); },
  _save(a){ LS.set('dv_local', a); this.lsubs.forEach(s => s()); },
  watch(coll, cb, onErr){
    if (this.local) { const run = () => { const a = this._all(), out = {}; const pre = coll + '/'; for (const k in a) if (k.startsWith(pre) && !k.slice(pre.length).includes('/')) out[k.slice(pre.length)] = a[k]; cb(out, {fromCache:false}); }; this.lsubs.push(run); run(); return () => {}; }
    const ck = 'dv_c_' + coll; const w = {map:LS.get(ck, null) || {}, cbs:[cb]};
    w.emit = (fc=false) => { LS.set(ck, w.map); w.cbs.forEach(f => f({...w.map}, {fromCache:fc})); };
    w.load = async () => { const {data, error} = await this.sb.from('docs').select('id,data').eq('coll', coll); if (error) { onErr && onErr(error); return; } w.map = {}; data.forEach(r => w.map[r.id] = r.data); w.emit(); };
    if (LS.get(ck, null)) cb({...w.map}, {fromCache:true});
    this.colls[coll] = w; w.load();
    this.sb.channel('c-' + rid()).on('postgres_changes', {event:'*', schema:'public', table:'docs', filter:'coll=eq.' + coll}, p => {
      if (p.eventType === 'DELETE') return this._onDel(p.old?.path);
      w.map[p.new.id] = p.new.data; w.emit(); }).subscribe();
    return () => {};
  },
  watchDoc(path, cb, onErr){
    if (this.local) { const run = () => cb(this._all()[path] || null, {fromCache:false}); this.lsubs.push(run); run(); return () => {}; }
    const ck = 'dv_d_' + path; const d = {val:LS.get(ck, null), cb};
    d.emit = (fc=false) => { LS.set(ck, d.val); cb(d.val, {fromCache:fc}); };
    d.load = async () => { const {data, error} = await this.sb.from('docs').select('data').eq('path', path).maybeSingle(); if (error) { onErr && onErr(error); return; } d.val = data ? data.data : null; d.emit(); };
    if (d.val) cb(d.val, {fromCache:true});
    this.docs[path] = d; d.load();
    this.sb.channel('d-' + rid()).on('postgres_changes', {event:'*', schema:'public', table:'docs', filter:'path=eq.' + path}, p => { if (p.eventType !== 'DELETE') { d.val = p.new.data; d.emit(); } }).subscribe();
    return () => {};
  },
  async get(path){
    if (this.local) return this._all()[path] || null;
    const {data, error} = await this.sb.from('docs').select('data').eq('path', path).maybeSingle(); if (error) throw error; return data ? data.data : null;
  },
  async list(coll, q={}){
    if (this.local) { const a = this._all(), pre = coll + '/'; let r = Object.keys(a).filter(k => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map(k => ({id:k.slice(pre.length), ...a[k]}));
      if (q.where) r = r.filter(d => q.where.every(([f, op, v]) => op === '==' ? d[f] === v : op === 'array-contains' ? (d[f]||[]).includes(v) : op === 'in' ? v.includes(d[f]) : true));
      if (q.orderBy) r.sort((x, y) => (x[q.orderBy[0]] > y[q.orderBy[0]] ? 1 : -1) * (q.orderBy[1] === 'desc' ? -1 : 1));
      return q.limit ? r.slice(0, q.limit) : r; }
    let ref = this.sb.from('docs').select('id,data').eq('coll', coll);
    (q.where || []).forEach(([f, op, v]) => {
      if (op === '==') ref = ref.contains('data', {[f]:v});
      else if (op === 'array-contains') ref = ref.contains('data', {[f]:[v]});
      else if (op === 'in') ref = ref.in('data->>' + f, v);
    });
    if (q.orderBy) ref = ref.order('data->>' + q.orderBy[0], {ascending:q.orderBy[1] !== 'desc'});
    if (q.limit) ref = ref.limit(q.limit);
    const {data, error} = await ref; if (error) throw error; return data.map(r => ({id:r.id, ...r.data}));
  },
  set(path, data){ return this._w({op:'set', path, data}); },
  del(path){ return this._w({op:'del', path}); },
  _w(job){
    if (this.local) { const a = this._all(); if (job.op === 'set') a[job.path] = JSON.parse(JSON.stringify(job.data)); else delete a[job.path]; this._save(a); return Promise.resolve(); }
    const prev = this.chains[job.path] || Promise.resolve();
    const p = prev.catch(() => {}).then(() => this._run(job)).catch(e => {
      if (!isNetErr(e)) { App.toast('Enregistrement refusé : ' + (e.message || e.code)); throw e; }
      this.queue(job); });
    this.chains[job.path] = p; return p;
  },
  async _run(job){
    const [coll, id] = splitPath(job.path);
    const call = job.op === 'set'
      ? this.sb.from('docs').upsert({path:job.path, coll, id, data:job.data, updated_at:new Date().toISOString()}, {onConflict:'path'})
      : this.sb.from('docs').delete().eq('path', job.path);
    const r = await Promise.race([call, new Promise(res => setTimeout(() => res({error:{code:'timeout', message:'timeout'}}), 20000))]);
    if (r.error) throw r.error;
  },
  queue(job){ const q = LS.get('dv_queue', []).filter(j => j.path !== job.path); q.push(job); LS.set('dv_queue', q); App.banner(); },
  async flush(){
    if (this.local || !navigator.onLine) return; const q = LS.get('dv_queue', []); if (!q.length) return;
    const left = [];
    for (const j of q) { try { await this._run(j); } catch (e) { if (isNetErr(e)) left.push(j); } }
    LS.set('dv_queue', left); App.banner();
  },
  async logout(){ if (this.sb) { Object.keys(localStorage).filter(k => k.startsWith('dv_')).forEach(k => localStorage.removeItem(k)); await this.sb.auth.signOut(); } },
};

/* ---------- nouveau mot de passe (lien « mot de passe oublié ») ---------- */
App.newPassword = () => {
  App.modal(`<h2>Nouveau mot de passe</h2><form id="npF" class="form"><label class="full">Nouveau mot de passe<input name="pw" type="password" minlength="6" required autocomplete="new-password"></label><button class="b p full">Enregistrer</button><p id="npE" class="full"></p></form>`);
  $('#npF').onsubmit = async e => { e.preventDefault(); const r = await Store.sb.auth.updateUser({password:String(new FormData(e.target).get('pw'))}); if (r.error) $('#npE').textContent = r.error.message; else { App.close(); App.toast('Mot de passe modifié'); S.recovery = false; } };
};

/* ---------- écran de connexion ---------- */
App.loginScreen = () => new Promise(resolve => {
  const v = $('#view'); $('#nav').hidden = true;
  const draw = (mode) => {
    v.innerHTML = `<section style="max-width:440px;margin:6vh auto 0"><div class="hero" style="margin:0 0 18px;border-radius:var(--r)"><div class="big" style="font-size:44px">DeckVault</div><small>Ta collection, tes decks et tes tournois, avec tes potes.</small></div>
    <div class="seg" style="margin-bottom:14px"><button class="${mode === 'in' ? 'on' : ''}" data-m="in">Se connecter</button><button class="${mode === 'up' ? 'on' : ''}" data-m="up">Créer un compte</button></div>
    <form id="lgF" class="form"><label class="full">Email<input name="em" type="email" required autocomplete="email"></label>
    ${mode === 'reset' ? '' : `<label class="full">Mot de passe<input name="pw" type="password" required minlength="6" autocomplete="${mode === 'up' ? 'new-password' : 'current-password'}"></label>`}
    ${mode === 'reset' ? '' : ''}<button class="b p full">${mode === 'up' ? 'Créer mon compte' : mode === 'reset' ? 'Recevoir un lien par email' : 'Se connecter'}</button><p id="lgE" class="full" style="color:var(--loss);font-weight:600" role="alert"></p>
    ${mode === 'in' ? '<button type="button" class="b s full" id="lgR">Mot de passe oublié ?</button>' : ''}</form></section>`;
    $$('[data-m]', v).forEach(b => b.onclick = () => draw(b.dataset.m));
    if ($('#lgR')) $('#lgR').onclick = () => draw('reset');
    $('#lgF').onsubmit = async e => {
      e.preventDefault(); const f = new FormData(e.target); const em = String(f.get('em')).trim(), pw = String(f.get('pw') || '');
      $('#lgE').textContent = '…';
      if (mode === 'reset') { const r = await Store.sb.auth.resetPasswordForEmail(em, {redirectTo:location.origin + location.pathname}); $('#lgE').textContent = r.error ? r.error.message : 'Si un compte existe, un email avec un lien vient de partir. Ouvre-le sur cet appareil.'; return; }
      const r = mode === 'up' ? await Store.sb.auth.signUp({email:em, password:pw}) : await Store.sb.auth.signInWithPassword({email:em, password:pw});
      if (r.error) { $('#lgE').textContent = /Invalid login/i.test(r.error.message) ? 'Email ou mot de passe incorrect.' : /registered/i.test(r.error.message) ? 'Ce compte existe déjà : connecte-toi.' : r.error.message; return; }
      if (!r.data.session) { $('#lgE').textContent = 'Compte créé. Ouvre le lien reçu par email pour le confirmer, puis connecte-toi.'; return; }
      $('#nav').hidden = false; v.innerHTML = '<section class="boot"><p>Chargement…</p></section>'; resolve();
    };
  };
  draw('in');
});

/* ---------- catalogues Cardmarket ---------- */
App.loadMeta = async () => {
  try { S.meta = await (await fetch('data/meta.json', {cache:'no-cache'})).json(); } catch { S.meta = null; }
  try { S.histData = await (await fetch('data/hist.json', {cache:'no-cache'})).json(); } catch { S.histData = {h:{}}; }
  App.banner();
};
const loading = {};
App.cat = g => S.cat[g];
App.loadCat = g => {
  if (S.cat[g]) return Promise.resolve(S.cat[g]);
  if (loading[g]) return loading[g];
  loading[g] = (async () => {
    const opiP = g === 'onepiece' ? fetch('data/op_img.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null) : null;
    const res = await fetch('data/g_' + g + '.json', {cache:'no-cache'});
    if (!res.ok) throw new Error('catalogue indisponible');
    let txt;
    if (res.body && res.body.getReader) {
      const rd = res.body.getReader(), parts = []; let got = 0;
      for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length; App.progress(g, got); }
      const all = new Uint8Array(got); let o = 0; parts.forEach(p => { all.set(p, o); o += p.length; });
      txt = new TextDecoder().decode(all);
    } else txt = await res.text();
    App.progress(g, null);
    const d = JSON.parse(txt);
    const cat = {g, date:d.date, exps:d.exps || {}, traits:d.traits || {}, src:d.src || {}, art:d.art || {}, kinds:d.kinds || {}, lcol:d.lcol || {}, ocol:d.ocol || {}, otype:d.otype || {}, orar:d.orar || {}, orarp:d.orarp || {}, byId:new Map(), list:[], sealed:[], prices:d.prices || {}, keys:d.priceKeys || ['trend','low','avg1','avg7','avg30','avg','trendf','lowf','avg30f'], expCards:{}};
    for (const r of d.cards) { const c = {id:r[0], n:r[1], e:r[2], nr:r[3] || '', ra:r[4] || '', k:norm(r[1])}; cat.byId.set(c.id, c); cat.list.push(c); (cat.expCards[c.e] = cat.expCards[c.e] || []).push(c); }
    for (const r of d.sealed || []) { const c = {id:r[0], n:r[1], e:r[2], cat:r[3] || '', k:norm(r[1]), s:1}; cat.byId.set(c.id, c); cat.sealed.push(c); }
    cat.expName = {};
    for (const e in cat.expCards) {
      if (cat.exps[e]) { cat.expName[e] = cat.exps[e]; continue; }
      const votes = {}; for (const c of cat.expCards[e].slice(0, 60)) { const m = c.n.match(/\(([A-Z]{1,5}\d{0,3}[a-z]?)[-\s]?\d+[a-z]?\)/) || (c.nr && c.nr.match(/^([A-Z]{1,5}\d{0,3})/)); if (m) votes[m[1]] = (votes[m[1]] || 0) + 1; }
      const best = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
      cat.expName[e] = best ? best[0] : 'Extension n°' + e;
    }
    cat.expOrder = Object.keys(cat.expCards).sort((a, b) => b - a);
    if (opiP) { cat.opi = await opiP; App.opStamp?.(cat.opi); }
    S.cat[g] = cat; return cat;
  })().catch(e => { delete loading[g]; throw e; });
  return loading[g];
};
App.progress = (g, n) => { const el = document.getElementById('prog-' + g); if (el) el.textContent = n == null ? '' : '(' + (n / 1e6).toFixed(1) + ' Mo)'; };
App.card = (g, id) => S.cat[g]?.byId.get(+id) || null;
App.expName = (g, e) => { const n = S.cat[g]?.expName[e]; if (g === 'pokemon' && S.pkExpN) { const x = S.pkExpN[e];
    if (x) { const generic = !n || /^Coffrets et produits|^Extension n°/.test(n); if (x.fr || x.en) return x.fr || x.en; if (generic && x.ja) return x.ja; } }
  return n || ('Extension n°' + e); };
fetch('data/pk_expn.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { S.pkExpN = j || {}; App.render?.(); }).catch(() => {});
/* One Piece : code d'une carte, leaders et cartes sans limite d'exemplaires */
App.cardCode = c => ((c && c.n || '').match(/\(\s*([A-Z]{1,4}\d{0,3}-\d{2,4})\s*\)/) || [])[1] || '';
App.opKind = c => { const k = S.cat.onepiece?.kinds?.[App.cardCode(c)]; return k || (c && /^l(eader)?$/i.test(c.ra || '') ? 'L' : ''); };
App.leaders = () => { const cat = S.cat.onepiece; if (!cat) return []; if (cat._leaders) return cat._leaders; const m = {};
  cat.list.forEach(c => { if (App.opKind(c) !== 'L') return; const code = App.cardCode(c); if (!m[code] || c.n.length < m[code].n.length) m[code] = c; });
  return cat._leaders = Object.values(m).sort((a, b) => App.baseName(a.n).localeCompare(App.baseName(b.n))); };
/* cartes déclarées possédées sans être saisies dans la collection */
App.ownedMark = (g, c) => S.prof?.own?.[g]?.[norm(App.baseName(c.n || c))] || 0;
/* illustrateur d'une carte (One Piece : Limitless TCG, Pokémon : TCGdex) */
App.artistOf = (g, id) => S.cat[g]?.art?.[id] || (g === 'pokemon' ? S.pkArt?.[id] : '') || '';
App.loadHue = () => { if (S.hue || App._hueP) return; App._hueP = fetch('data/hue.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { S.hue = j; App.render(); }); };
App.loadArt = g => { if (g !== 'pokemon' || S.pkArt || App._pkArtP) return; App._pkArtP = fetch('data/pk_art.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { S.pkArt = j; App.render(); }); };
/* rareté : One Piece (optcgapi, par impression) et Pokémon (TCGdex) */
App.loadRar = g => { if (g !== 'pokemon' && g !== 'onepiece') { S.rarG = S.rarG || {}; if (S.rarG[g] === undefined) { S.rarG[g] = null;
    fetch('data/rar_' + g + '.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).catch(() => null).then(j => { S.rarG[g] = (j && j.r) || {}; App.render(); }); } return; }
  if (g !== 'pokemon' || S.pkRar || App._pkRarP) return; App._pkRarP = fetch('data/pk_rar.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { S.pkRar = j; App.render(); }); };
const OP_RN = {'SP CARD':'SP', 'SPECIAL':'SP', 'PROMO':'P', 'TREASURE RARE':'TR', 'SECRET RARE':'SEC', 'SUPER RARE':'SR', 'RARE':'R', 'UNCOMMON':'UC', 'COMMON':'C', 'LEADER':'L'};
App.rarOf = (g, id) => { const cat = S.cat[g]; if (!cat) return '';
  if (g === 'pokemon') { App.loadRar(g); const r = S.pkRar?.[id]; return r && r !== 'None' ? r : ''; }
  if (g === 'onepiece') { const c = App.card(g, id); const code = c && App.cardCode(c); if (!code) return /^don/i.test(c?.n || '') ? 'DON!!' : '';
    const fix = r => { r = String(r || '').toUpperCase().trim(); return OP_RN[r] || r; };
    const base = fix(cat.orar?.[code]); const path = cat.opi?.m?.[id]; const img = path ? path.split('/').pop().toUpperCase() : '';
    const pr = img && cat.orarp?.[img] ? fix(cat.orarp[img]) : '';
    return pr || base; }
  App.loadRar(g); return S.rarG?.[g]?.[id] || App.card(g, id)?.ra || ''; };
const RAR_ORD = {C:1, UC:2, R:3, P:3.5, PR:3.5, 'DON!!':0.5, L:4, SR:5, SEC:7, SP:8, TR:9};
App.rarRank = r => { if (!r) return 0; const par = / parallèle$/.test(r); const b = r.replace(/ parallèle$/, '');
  if (RAR_ORD[b] != null) return RAR_ORD[b] + (par ? .5 : 0);
  const n = b.toLowerCase(); const kw = [['mega hyper', 9.5], ['hyper', 9], ['special illustration', 8.5], ['secret', 8], ['gold', 8], ['shiny ultra', 7.8], ['ultra', 7], ['illustration', 6.5], ['shiny', 6.3], ['ace spec', 6], ['radiant', 6], ['amazing', 6], ['triple', 5.8], ['double', 5.5], ['vmax', 5.2], ['vstar', 5.2], ['holo', 4.5], ['promo', 3.5], ['rare', 4], ['uncommon', 2], ['common', 1]];
  for (const [k, v] of kw) if (n.includes(k)) return v; return 3; };
/* provenance précise d'une carte (coffret, starter, lot promo…) si connue, sinon son extension */
App.setOf = (g, id, e) => S.cat[g]?.src?.[id] || (g === 'onepiece' && App.opPick?.(id)?.label) || App.expName(g, e ?? App.card(g, id)?.e);
/* noms français (chargés à la première recherche ; la recherche en cours est relancée quand ils arrivent) */
App.frNames = g => { if (!['onepiece', 'pokemon'].includes(g)) return null; S.frN = S.frN || {};
  if (S.frN[g] === undefined) { S.frN[g] = null;
    fetch(g === 'onepiece' ? 'data/op_fr.json' : 'data/pk_fr.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { if (!j) return; S.frN[g] = g === 'onepiece' ? (j.n || {}) : j;
      const inp = document.activeElement; if (inp && inp.tagName === 'INPUT' && inp.value) inp.dispatchEvent(new Event('input', {bubbles:true})); }).catch(() => {}); }
  if (g === 'pokemon' && S.pkSets === undefined) { S.pkSets = null; fetch('data/pk_sets.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { S.pkSets = j; }).catch(() => {});
    fetch('data/pk_num.json', {cache:'no-cache'}).then(r => r.ok ? r.json() : null).then(j => { S.pkNum = j || {}; }).catch(() => {}); App.pkLoad?.(); }
  return S.frN[g]; };
/* nom français d'une carte (normalisé), pour filtrer la collection avec « Sylveroy » ou « Dracaufeu » */
App.frOf = (g, c) => { const FR = App.frNames(g); if (!FR || !c) return '';
  const base = App.baseName(c.n).replace(/\s*\[.*$/, '').replace(/\s*\(.*$/, '').trim();
  const f = g === 'onepiece' ? FR[App.cardCode(c)] : (FR[base] || FR[base.split(' ')[0]]); return f ? norm(f) : ''; };
App.search = (g, q, opt={}) => {
  const cat = S.cat[g]; if (!cat) return [];
  const words = norm(String(q).replace(/\b(\d{1,3}[a-z]?)\s*\/\s*[a-z]*\d{1,3}\b/gi, ' $1 ')).replace(/[()\[\]{},;|#]+/g, ' ').split(' ').filter(Boolean).map(w => w.replace(/^v\.?(\d{1,2})$/, 'v.$1')); if (!words.length) return []; // « V3 » trouve « (V.3) »
  const pool = opt.sealed ? cat.sealed : opt.all ? cat.list.concat(cat.sealed) : cat.list;
  const out = [];
  // on cherche aussi dans le nom de l'extension et la provenance (coffret, promo…) : « base shop », « anniversary », « romance dawn »…
  // One Piece : les leaders promo sans numéro de la catégorie « Promos » sont les leaders arc-en-ciel (rainbow) des tournois
  if (g === 'onepiece' && !cat._leadN) { cat._leadN = new Set(); for (const c of cat.list) { const code = App.cardCode(c); if (code && cat.kinds?.[code] === 'L') cat._leadN.add(norm(App.baseName(c.n).replace(/\s*\(.*$/, ''))); } }
  const rb = c => g === 'onepiece' && !App.cardCode(c) && /^promos$/i.test(cat.expName?.[c.e] || '') && cat._leadN.has(norm(App.baseName(c.n).replace(/\s*\(.*$/, ''))) ? ' rainbow arc en ciel leader' : '';
  const ext = c => c._x ?? (c._x = norm((cat.expName?.[c.e] || '') + ' ' + (cat.src?.[c.id] || '') + ' ' + (g === 'onepiece' && App.opPick ? (App.opPick(c.id)?.label || '') : '') + rb(c)));
  // noms français : « Dracaufeu » trouve Charizard, et inversement le nom anglais reste cherchable
  const FR = App.frNames(g); const frx = c => { if (!FR) return ''; if (c._fr !== undefined) return c._fr;
    const base = App.baseName(c.n).replace(/\s*\[.*$/, '').replace(/\s*\(.*$/, '').trim();
    const f = g === 'onepiece' ? FR[App.cardCode(c)] : (FR[base] || FR[base.split(' ')[0]]); return c._fr = f ? norm(f) : ''; };
  // noms façon Cardmarket « Rayquaza VMAX (CS4bC 156) » : le numéro de carte n'est pas dans le catalogue, il devient un simple bonus
  const sig = c => g === 'pokemon' && S.pkSets ? norm(S.pkSets[c.e] || '') : '';
  const isNum = w => /^\d{1,3}[a-z]?$/.test(w) && words.length > 1;
  const need = words.filter(w => !isNum(w)), nums = words.filter(isNum);
  const numOf = c => { if (c._no) return c._no; const p = g === 'pokemon' ? (S.pkNum?.[c.id] || App.pkPath?.(c.id)) : ''; return p ? (c._no = String(p).split('/').pop().replace(/^0+/, '').toLowerCase()) : ''; };
  const numHit = c => nums.length && nums.some(w => numOf(c) === w.replace(/^0+/, '') || (c.nr && norm(c.nr).replace(/^0+/, '') === w.replace(/^0+/, '')));
  for (const c of pool) { if (need.every(w => c.k.includes(w) || (c.nr && norm(c.nr).includes(w)) || ext(c).includes(w) || frx(c).includes(w) || sig(c).split(' ').includes(w)) && (!nums.length || need.length || numHit(c))) { out.push(c); if (out.length >= 2000) break; } }
  const q0 = norm(q); const alt = c => /non-english|asia|pre-release|prerelease|release event|jumbo|chinese|japanese|korean/i.test(cat.expName?.[c.e] || '') ? 1 : 0;
  const inName = c => need.every(w => c.k.includes(w) || frx(c).includes(w)) ? 0 : 1;
  out.sort((a, b) => (numHit(b) - numHit(a)) || (inName(a) - inName(b)) || (b.k.startsWith(q0) - a.k.startsWith(q0)) || (alt(a) - alt(b)) || (b.e - a.e) || (a.id - b.id));
  return out.slice(0, opt.limit || 80);
};
App.cardOrder = (a, b) => { const ca = (a.n.match(/\(([A-Z]{1,5}\d{0,3}[a-z]?-\d+[a-z]?)\)/) || [])[1] || a.nr, cb = (b.n.match(/\(([A-Z]{1,5}\d{0,3}[a-z]?-\d+[a-z]?)\)/) || [])[1] || b.nr;
  return (ca && cb) ? ca.localeCompare(cb, undefined, {numeric:true}) || a.id - b.id : a.id - b.id; };
App.expHint = (g, e, id) => { // pour les extensions « fourre-tout » : quelques produits qu'elles regroupent
  const cat = S.cat[g]; if (!cat || (id != null && cat.src?.[id]) || !/^Coffrets/.test(App.expName(g, e))) return '';
  const ps = cat.sealed.filter(s => s.e == e).map(s => s.n.replace(/\s*\((Non-English|Asia Region Legal|English Version)\)/g, '')); const u = [...new Set(ps)].slice(0, 5);
  return u.length ? 'Comprend : ' + u.join(' · ') + (ps.length > 5 ? '…' : '') : '';
};
App.cmUrl = (g, id) => 'https://www.cardmarket.com/' + (S.prof?.lang === 'en' ? 'en' : 'fr') + '/' + GAMES[g].cm + '/Products?idProduct=' + id;

/* ---------- prix ---------- */
App.priceArr = (g, id) => { const cat = S.cat[g]; if (!cat) return null; const a = cat.prices[id]; if (!a) return null; const o = {}; cat.keys.forEach((k, i) => o[k] = a[i] ?? null); return o; };
App.basePrice = (g, id, foil) => { const p = App.priceArr(g, id); if (!p) return null; return (foil ? (p.trendf || p.avg30f || p.lowf) : null) || p.trend || p.avg30 || p.avg7 || p.avg || p.low || null; };
App.unit = (g, line) => {
  if (line.v != null && line.v !== '') return +line.v;
  if (line.gr && line.gr.v != null && line.gr.v !== '') return +line.gr.v;
  const b = App.basePrice(g, line.p, App.FOILISH.includes(line.f)); if (b == null) return null;
  const pr = S.prof || {}; const cc = (pr.ccoef || App.CCOEF)[line.c || 'NM'] ?? 1; const lc = (pr.lcoef || {})[line.l || 'FR'] ?? 1;
  return line.gr ? b : b * cc * lc;
};
App.hist = (g, id) => S.histData?.h?.[g]?.[id] || null;
App.change = (g, id) => { // variation journalière (historique) sinon tendance vs moyenne 7 jours
  const h = App.hist(g, id);
  if (h && h.length > 1) { const a = h[h.length - 2][1], b = h[h.length - 1][1]; return {d:b - a, p:a ? (b - a) / a : 0, src:'1j'}; }
  const p = App.priceArr(g, id); if (!p || !p.trend || !p.avg7) return null;
  return {d:p.trend - p.avg7, p:(p.trend - p.avg7) / p.avg7, src:'7j'};
};

/* ---------- données de l'utilisateur ---------- */
App.lines = (g) => { const out = []; for (const id in S.coll) { const doc = S.coll[id]; if (g && doc.g !== g) continue; for (const lid in doc.items || {}) out.push({...doc.items[lid], lid, g:doc.g, e:doc.e, doc:id}); } return out; };
App.lineVal = l => { const u = App.unit(l.g, l); return u == null ? 0 : u * (l.q || 0); };
App.collValue = g => sum(App.lines(g).map(App.lineVal));
App.collCost = g => sum(App.lines(g).map(l => (l.b || 0) * (l.q || 0)));
App.uPath = (uid, sub) => 'u/' + uid + (sub ? '/' + sub : '');

App.saveLine = async (g, e, lid, line) => {
  const id = g + '-' + (e || 0); const cur = S.coll[id] || {g, e:+e || 0, items:{}};
  const items = {...cur.items}; if (line) items[lid] = line; else delete items[lid];
  const doc = {g, e:+e || 0, items}; S.coll[id] = doc;
  if (!Object.keys(items).length) { delete S.coll[id]; await Store.del(App.uPath(S.me, 'coll/' + id)); }
  else await Store.set(App.uPath(S.me, 'coll/' + id), doc);
  if (line) App.track(g, line.p);
  App.rerender();
};
App.saveWish = async (g, items) => { S.wish[g] = {g, items}; await Store.set(App.uPath(S.me, 'wish/' + g), {g, items}); items && Object.values(items).forEach(w => App.track(g, w.p)); App.rerender(); };
App.saveProf = async patch => { S.prof = {...(S.prof || {}), ...patch}; await Store.set(App.uPath(S.me), S.prof); App.applyTheme(); };
App.saveDeck = async d => { S.decks[d.id] = d; await Store.set(App.uPath(S.me, 'decks/' + d.id), d); };
App.delDeck = async id => { delete S.decks[id]; await Store.del(App.uPath(S.me, 'decks/' + id)); };
App.saveTour = async tr => { S.tours[tr.id] = tr; await Store.set(App.uPath(S.me, 'tours/' + tr.id), tr); };
App.delTour = async id => { delete S.tours[id]; await Store.del(App.uPath(S.me, 'tours/' + id)); };
App.saveMeta = async (k, v) => { S[k] = v; await Store.set(App.uPath(S.me, 'meta/' + k), v); };
/* cartes suivies pour l'historique quotidien des prix */
App.track = () => {}; // l'historique est calculé chaque nuit par GitHub Actions à partir des collections

/* ---------- graphique ligne (SVG) ---------- */
App.lineChart = (el, pts, opt={}) => {
  // pts: [[label/date, value]]
  const draw = () => {
    const w = el.clientWidth || 300, h = opt.h || 180, pad = {l:8, r:8, t:14, b:22};
    if (pts.length < 2) { el.innerHTML = `<text x="${w/2}" y="${h/2}" text-anchor="middle" fill="currentColor" opacity=".55" font-size="14">${esc(opt.empty || 'Pas encore assez de données')}</text>`; return; }
    const vs = pts.map(p => p[1]); let mn = Math.min(...vs), mx = Math.max(...vs); if (mn === mx) { mn -= 1; mx += 1; } if (opt.zero) mn = Math.min(0, mn);
    const X = i => pad.l + i * (w - pad.l - pad.r) / (pts.length - 1), Y = v => pad.t + (1 - (v - mn) / (mx - mn)) * (h - pad.t - pad.b);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('');
    const col = opt.color || 'var(--brand)';
    const lab = i => esc(opt.fmtX ? opt.fmtX(pts[i][0]) : pts[i][0]);
    el.setAttribute('viewBox', `0 0 ${w} ${h}`);
    el.innerHTML = `<path d="${d}L${X(pts.length-1)},${h-pad.b}L${X(0)},${h-pad.b}Z" fill="${col}" opacity=".12"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>`
      + `<circle cx="${X(pts.length-1)}" cy="${Y(vs[vs.length-1])}" r="4.5" fill="${col}"/>`
      + `<text x="${pad.l}" y="${h-6}" font-size="12" fill="currentColor" opacity=".6">${lab(0)}</text><text x="${w-pad.r}" y="${h-6}" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">${lab(pts.length-1)}</text>`
      + `<text x="${w-pad.r}" y="11" font-size="12" text-anchor="end" fill="currentColor" opacity=".6">${esc(opt.fmtY ? opt.fmtY(mx) : mx)}</text>`;
  };
  draw(); if (!el._ro) { el._ro = new ResizeObserver(draw); el._ro.observe(el); }
};

/* ---------- thème, bannière ---------- */
App.applyTheme = () => {
  const p = S.prof || {}; const r = document.documentElement;
  if (p.theme && p.theme !== 'auto') r.dataset.theme = p.theme; else delete r.dataset.theme;
  if (p.accent && p.accent !== 'red') r.dataset.accent = p.accent; else delete r.dataset.accent;
  App.paintMe = () => { const q = S.prof || {}; const b = $('#meBtn'); if (q.pp && /^data:image\//.test(q.pp)) { b.textContent = ''; b.style.background = `center/cover url("${q.pp}")`; } else { b.style.background = ''; b.textContent = (q.pseudo || '?').slice(0, 1).toUpperCase(); } };
  App.paintMe();
  $$('#nav a span').forEach((s, i) => s.textContent = t(['Accueil','Collection','Decks','Tournois','Social'][i]));
};
App.banner = () => {
  const b = $('#banner'); const msgs = [];
  const q = LS.get('dv_queue', []).length; if (q) msgs.push(`Hors ligne : ${q} modification(s) en attente d’envoi`);
  if (Store.local && S.ready.boot) msgs.push('Mode démo local : les données restent dans ce navigateur (Supabase non configuré)');
  if (S.meta?.demo) msgs.push('Catalogue de démonstration : la vraie base Cardmarket arrive à la prochaine mise à jour');
  b.hidden = !msgs.length; b.textContent = msgs.join(' · ');
};

/* ---------- navigation ---------- */
App.go = h => { if (location.hash === '#' + h) App.route(); else location.hash = h; };
App.route = () => {
  let h = (location.hash || '').slice(1) || 'accueil';
  const [v, ...rest] = h.split('-'); const arg = rest.join('-');
  const map = {accueil:'accueil', collection:'collection', decks:'decks', deck:'deck', tournois:'tournois', tournoi:'tournoi', stats:'stats', social:'social', ami:'ami', joueur:'joueur', groupe:'groupe', profil:'profil'};
  S.view = map[v] || 'accueil'; S.arg = arg;
  const navOf = {deck:'decks', tournoi:'tournois', stats:'tournois', ami:'social', joueur:'social', groupe:'social', profil:''};
  const nv = navOf[S.view] ?? S.view;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.v === nv));
  App.render(true);
};
App.render = (scroll) => {
  if (!S.ready.boot) return;
  const fn = App.views[S.view]; const el = $('#view');
  if (!fn) return;
  const keep = !scroll && document.activeElement && el.contains(document.activeElement) && document.activeElement.matches('input:not([type=checkbox]):not([type=radio]):not([type=number]),textarea');
  if (keep) return; // ne jamais reconstruire sous un champ en cours de saisie
  try { el.innerHTML = fn(el) || ''; } catch (e) { console.error(e); el.innerHTML = `<div class="empty">Oups, cet écran a planté : ${esc(e.message)}</div>`; }
  App.after.splice(0).forEach(f => { try { f(el); } catch (e) { console.error(e); } });
  if (scroll) scrollTo(0, 0);
};
App.rerender = debounce(() => App.render(false), 60);
App.onDraw = f => App.after.push(f);

/* délégation d'événements : data-act="nom" data-* */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const f = App.act[el.dataset.act]; if (f) { e.preventDefault(); f(el, e); }
});
document.addEventListener('change', e => { const el = e.target.closest('[data-chg]'); if (el && App.act[el.dataset.chg]) App.act[el.dataset.chg](el, e); });
document.addEventListener('input', e => { const el = e.target.closest('[data-inp]'); if (el && App.act[el.dataset.inp]) App.act[el.dataset.inp](el, e); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) App.close(); });

/* ---------- démarrage ---------- */
App.boot = async () => {
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('.mx')) App.close(); });
  $('#homeBtn').onclick = () => App.go('accueil');
  $('#meBtn').onclick = () => App.go('profil');
  $('#bellBtn').onclick = () => App.showNotifs && App.showNotifs();
  addEventListener('hashchange', App.route);
  App.loadMeta();
  await Store.init();
  const me = S.me;
  let first = true;
  const done = () => { if (first) { first = false; S.ready.boot = true; App.applyTheme(); App.banner(); if (S.recovery) App.newPassword(); else if (!S.prof || !S.prof.pseudo) App.onboarding(); App.route(); } };
  const slow = setTimeout(done, 9000);
  Store.watchDoc(App.uPath(me), (d, m) => { S.prof = d || S.prof || null; if (d || !m.fromCache) { clearTimeout(slow); done(); } App.applyTheme(); App.rerender(); }, () => { clearTimeout(slow); done(); });
  const w = (sub, key, fn) => Store.watch(App.uPath(me, sub), (d, m) => { S[key] = fn ? fn(d) : d; S.ready[key] = !m.fromCache || S.ready[key]; App.rerender(); App.afterData && App.afterData(key); });
  w('coll', 'coll'); w('wish', 'wish'); w('decks', 'decks'); w('tours', 'tours'); w('hist', 'hist');
  w('meta', 'metaDocs', d => { S.notes = d.notes || {}; S.alerts = d.alerts || {}; return d; });
  if (!Store.local) {
    Store.watch('trades', d => { S.trades = {}; for (const id in d) if (d[id].to === me || d[id].from === me) S.trades[id] = {id, ...d[id]}; App.rerender(); App.notifs && App.notifs(); });
    Store.watch('groups', d => { S.groups = {}; for (const id in d) if ((d[id].members || []).includes(me)) S.groups[id] = {id, ...d[id]}; App.rerender(); });
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
};
