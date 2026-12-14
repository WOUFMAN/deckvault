/* DeckVault – regroupements thématiques pour les classeurs :
   One Piece par équipage (ordre pensé par affinités entre équipages), Pokémon par Pokédex ou par type. */
{
const S = App.S; const norm = App.norm;
/* Équipages et factions, dans un ordre où les alliés se suivent dans le classeur.
   [libellé affiché, mots-clés de « type » officiels, personnages] */
const CREWS = [
  ['Équipage du Chapeau de paille', ['straw hat crew'], ['luffy','zoro','nami','usopp','sogeking','sanji','chopper','robin','franky','brook','jinbe','vivi','carue','karoo','sunny','going merry','kaya','merry']],
  ['Alliance des Supernovas', ['supernovas','worst generation','heart pirates','kid pirates','hawkins','drake','apoo','bonney','capone','urouge','killer'], ['law','trafalgar','bepo','shachi','penguin','eustass','kid','killer','basil hawkins','x drake','scratchmen apoo','jewelry bonney','capone','urouge','heat','wire']],
  ['Grande Flotte du Chapeau de paille', ['straw hat grand fleet','barto club','beautiful pirates','new giant','yonta maria','tontatta'], ['bartolomeo','cavendish','sai','ideo','leo','orlumbus','hajrudin','gambia','mansherry']],
  ['Pirates du Roux', ['red-haired pirates','red haired'], ['shanks','benn beckman','lucky roux','lucky.roux','yasopp','rockstar','uta','monster','limejuice','building snake','bonk punch','howling gab','hongo']],
  ['Pirates de Barbe Blanche', ['whitebeard pirates','whitebeard'], ['edward.newgate','newgate','marco','ace','portgas','vista','jozu','izo','thatch','atmos','curiel','namur','whitey bay','squard','haruta','blamenco','rakuyo','kingdew','fossa','oars']],
  ['Armée révolutionnaire', ['revolutionary army'], ['sabo','dragon','ivankov','koala','hack','inazuma','belo betty','morley','karasu','lindbergh','kuma','bartholomew']],
  ['Wano & fourreaux rouges', ['land of wano','kouzuki clan','the akazaya nine','akazaya','minks','mink tribe'], ['oden','momonosuke','kin\'emon','kinemon','denjiro','kawamatsu','kikunojo','raizo','inuarashi','nekomamushi','ashura doji','izo','hiyori','yamato','tama','otama','carrot','pedro','wanda','sicilion','shinobu','tenguyama','toki','yasuie','hyogoro','komurasaki','orochi']],
  ['Hommes-poissons', ['fish-man','merfolk','fish-man island','sun pirates'], ['arlong','hody','shirahoshi','neptune','fukaboshi','ryuboshi','manboshi','fisher tiger','camie','hachi','hatchan','otohime','madam shyarly','vander decken','kuroobi','chew','wadatsumi']],
  ['Pirates de Big Mom', ['big mom pirates'], ['charlotte','linlin','big mom','katakuri','cracker','smoothie','perospero','pudding','oven','daifuku','zeus','prometheus','napoleon','bobbin','tamago','pekoms','opera','brulee','compote','mont-d\'or','galette','flampe']],
  ['Équipage aux Cent Bêtes', ['animal kingdom pirates','beasts pirates','tobiroppo','smile','gifters'], ['kaido','king','queen','jack','ulti','page one','who\'s-who','black maria','sasaki','x.drake','holdem','speed','scratchmen']],
  ['Pirates de Barbe Noire', ['blackbeard pirates'], ['teach','marshall.d.teach','blackbeard','van augur','jesus burgess','doc q','laffitte','shiryu','avalo pizarro','catarina devon','sanjuan wolf','vasco shot','kuzan']],
  ['Famille Don Quichotte', ['donquixote pirates','dressrosa'], ['doflamingo','donquixote','rosinante','trebol','diamante','pica','vergo','sugar','baby 5','buffalo','monet','dellinger','gladius','lao g','machvise','senor pink','violet','viola','riku','rebecca','kyros']],
  ['Baroque Works', ['baroque works'], ['crocodile','mr.0','mr.1','mr.2','mr.3','mr.4','mr.5','miss','nico robin (miss all sunday)','bon clay','galdino','daz bonez','paula','marianne','babe']],
  ['Grands Corsaires', ['the seven warlords of the sea','warlords'], ['mihawk','dracule','boa hancock','hancock','gecko moria','moria','buggy','weevil','perona','marguerite','sandersonia','marigold','kuja']],
  ['Pirates de Buggy & Cross Guild', ['buggy pirates','cross guild'], ['buggy','alvida','mohji','cabaji','richie','galdino']],
  ['Marine', ['navy','marines','sword'], ['garp','sengoku','akainu','sakazuki','kizaru','borsalino','aokiji','issho','fujitora','ryokugyu','aramaki','smoker','tashigi','coby','koby','helmeppo','hina','tsuru','kong','momonga','onigumo','doberman','strawberry','vegapunk','sentomaru','prince grus','kujaku','hibari','bogard','zephyr','fullbody','jango','t-bone','yamakaji','komille','attach']],
  ['Gouvernement mondial & CP', ['world government','cp9','cp0','cp-9','cp-0','five elders','celestial dragons','holy knights'], ['rob lucci','lucci','kaku','jabra','blueno','kalifa','fukuro','kumadori','spandam','stussy','gorosei','saturn','mars','warcury','nusjuro','ju peter','imu','charlos','rosward','shalria','mjosgard','figarland','garling','shamrock','spandine']],
  ['Germa 66', ['germa 66','the vinsmoke family','vinsmoke'], ['judge','reiju','ichiji','niji','yonji','sora']],
  ['Île céleste & Thriller Bark', ['sky island','thriller bark pirates','shandian warrior','skypiea'], ['enel','eneru','wyper','gan fall','conis','aisa','satori','shura','gedatsu','ohm','absalom','hogback','ryuma','kumashi']],
  ['Impel Down & autres', ['impel down','film','east blue','alabasta','drum kingdom','water seven','egghead','foxy pirates','krieg pirates','kuro pirates','arlong pirates'], ['magellan','hannyabal','sadi','shiliew','domino','don krieg','kuro','gin','pearl','foxy','wapol','dalton','kureha','hiriluk','iceburg','paulie','kokoro','chimney','lilith','edison','pythagoras','atlas','york','shaka']],
];
const dots = s => s.replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
const crewIdx = {}; CREWS.forEach((c, i) => c[2].forEach(n => { n = dots(n); if (!(n in crewIdx)) crewIdx[n] = i; }));
const charNames = Object.keys(crewIdx).sort((a, b) => b.length - a.length);
const opCode = n => (String(n).match(/\(\s*([A-Z]{1,4}\d{0,3}-\d{2,4})\s*\)/) || [])[1];
App.opCrew = c => {
  const tr = S.cat.onepiece?.traits?.[opCode(c.n) || ''];
  if (tr) { const t = norm(tr); for (let i = 0; i < CREWS.length; i++) if (CREWS[i][1].some(k => t.includes(k))) return {i, label:CREWS[i][0], sub:tr}; }
  const nm = dots(norm(App.baseName(c.n).replace(/\([^)]*\)/g, '')));
  for (const ch of charNames) { if ((' ' + nm + ' ').includes(' ' + ch + ' ') || (ch.length > 5 && nm.includes(ch))) return {i:crewIdx[ch], label:CREWS[crewIdx[ch]][0]}; }
  return {i:CREWS.length, label:'Autres personnages, événements et lieux'};
};
App.opChar = c => norm(App.baseName(c.n).replace(/\([^)]*\)/g, '')).trim();

/* Pokédex */
let DEX = null, dexP = null;
App.loadDex = () => dexP || (dexP = fetch('data/pokedex.json').then(r => r.json()).then(d => { DEX = d; App.rerender(); }).catch(() => {}));
App.dex = c => {
  if (!DEX) { App.loadDex(); return null; }
  const w = norm(App.baseName(c.n)).replace(/\([^)]*\)/g, ' ').replace(/[’']/g, "'").split(/[\s]+/).filter(Boolean);
  let best = null;
  for (let i = 0; i < w.length; i++) for (let j = Math.min(w.length, i + 3); j > i; j--) {
    const k = w.slice(i, j).join(' '); const k2 = k.replace(/[^a-z0-9 .'\-♀♂:]/g, '');
    const hit = DEX.n[k] || DEX.n[k2]; if (hit && (!best || k.length > best.len)) best = {dex:hit[0], type:hit[1], len:k.length};
  }
  if (!best) { const t = norm(c.n); return {dex:99999, type:99, label:/energy|energie/.test(t) ? 'Énergies' : 'Dresseurs, objets et stades'}; }
  return {dex:best.dex, type:best.type, typeName:DEX.t[best.type] || 'Autre'};
};
}
