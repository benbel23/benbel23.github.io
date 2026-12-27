/* Calculs des cinq jeux. Repris tels quels de l’ancienne version du site. */
(function (root) {
  'use strict';
  const L = {};
  let D = null;

  // ---------- Texte ----------
  L.norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[’']/g, '').replace(/[^a-z0-9♀♂]+/g, ' ').trim();
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }

  // ---------- Initialisation ----------
  const REGIONS = ['', 'Kanto', 'Johto', 'Hoenn', 'Sinnoh', 'Unys', 'Kalos', 'Alola', 'Galar', 'Paldea'];
  L.REGIONS = REGIONS;
  L.init = function (data) {
    D = data; L.D = D;
    // Coffre Étincelant de Destinées Radieuses : le jeu affiche les V et VMAX chromatiques en « Rare Chromatique »
    { const rs = D.rarities.indexOf('Rare Shiny'), rv = D.rarities.indexOf('Rare Holo V'), rm = D.rarities.indexOf('Rare Holo VMAX');
      const sv = D.sets.findIndex(x => x[0] === 'swsh45sv');
      if (rs >= 0 && sv >= 0) D.cards.forEach(c => { if (c[1] === sv && (c[7] === rv || c[7] === rm)) c[7] = rs; }); }
    // Le jeu affiche les Pokémon Bébé (Neo, HeartGold SoulSilver) comme « De base »
    { const bb = D.stages.indexOf('Bébé'), base = D.stages.indexOf('De base');
      if (bb >= 0 && base >= 0) D.cards.forEach(c => { if (c[5] === bb) c[5] = base; }); }
    // Les Galeries (de Dresseurs, Galaroise) font partie de leur extension dans le jeu,
    // et les V, VMAX et VSTAR des Galeries de Dresseurs y sont des « Ultra Rare Galerie »
    { const byId = new Map(D.sets.map((x, i) => [x[0], i]));
      const vRar = ['Rare Holo V', 'Rare Holo VMAX', 'Rare Holo VSTAR'].map(r => D.rarities.indexOf(r));
      let urg = D.rarities.indexOf('Ultra Rare Galerie');
      if (urg < 0) { D.rarities.push('Ultra Rare Galerie'); urg = D.rarities.length - 1; }
      D.cards.forEach(c => {
        const id = D.sets[c[1]][0], m = /^(.*?)(tg|gg)$/.exec(id);
        if (!m || !byId.has(m[1])) return;
        if (m[2] === 'tg' && vRar.includes(c[7])) c[7] = urg;
        c[1] = byId.get(m[1]);
      }); }
    D.nameIndex = new Map();
    D.normNames = D.species.map((s, i) => { const k = L.norm(s[0]); D.nameIndex.set(k, i + 1); return k; });
    D.setByIdx = D.sets;
    D.cardSearch = D.cards.map(c => L.norm(c[0] + ' ' + D.sets[c[1]][1] + ' ' + (D.sets[c[1]][2] || '').slice(0, 4) + ' ' + c[2] + ' ' + c[9] + ' ' + D.sets[c[1]][4]));
    D.keyIndex = new Map(D.cards.map((c, i) => [D.sets[c[1]][0] + '/' + c[2], i]));
    D.rarTier = D.rarities.map(r => ({ Common: 1, Uncommon: 2, Rare: 3, 'Rare Holo': 4 })[r] || ((r === 'Promo' || r === 'None') ? 0 : 5));
    D.eligible = D.cards.map(c => D.rarTier[c[7]] >= 3);
  };

  // ---------- Espèces ----------
  L.sp = id => D.species[id - 1]; // [nom, gen, [types], chaîne, position, racine, type de carte habituel]
  L.spName = id => D.species[id - 1][0];
  L.spTypes = id => D.species[id - 1][2].map(t => D.types[t]);
  L.lineage = id => L.spName(D.species[id - 1][5]);

  // Transforme un texte libre en liste d’espèces
  L.parseNames = function (text) {
    const out = [];
    const chunks = String(text).split(/[\n,;\/]+/).map(s => s.trim()).filter(Boolean);
    for (const chunk of chunks) {
      const whole = D.nameIndex.get(L.norm(chunk));
      if (whole) { out.push({ input: chunk, id: whole, fuzzy: false }); continue; }
      const words = chunk.split(/\s+/).filter(Boolean);
      let i = 0;
      while (i < words.length) {
        let done = false;
        for (let len = Math.min(3, words.length - i); len >= 1; len--) {
          const ph = words.slice(i, i + len).join(' ');
          const id = D.nameIndex.get(L.norm(ph));
          if (id) { out.push({ input: ph, id, fuzzy: false }); i += len; done = true; break; }
        }
        if (!done) { out.push(L.fuzzy(words[i])); i++; }
      }
    }
    return out;
  };
  L.fuzzy = function (word) {
    const k = L.norm(word); let best = null, bd = 99;
    D.normNames.forEach((n, i) => { const d = lev(k, n); if (d < bd) { bd = d; best = i + 1; } });
    const tol = Math.max(1, Math.floor(k.length / 4));
    return bd <= tol ? { input: word, id: best, fuzzy: true } : { input: word, id: null, fuzzy: false };
  };

  // ---------- Classeur ----------
  L.binderLink = function (a, b) {
    const A = L.sp(a), B = L.sp(b), why = [];
    const shared = A[2].filter(t => B[2].includes(t)).map(t => D.types[t]);
    shared.forEach(t => why.push(t));
    if (A[1] === B[1]) why.push('Gén. ' + A[1]);
    if (A[5] === B[5]) why.push('lignée ' + L.spName(A[5]));
    return why;
  };
  L.solveBinder = function (ids) {
    const n = ids.length; if (n !== 9) return null;
    const ok = ids.map(a => ids.map(b => a !== b && L.binderLink(a, b).length > 0));
    // gère les doublons de noms par index
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if (i !== j && ids[i] === ids[j]) ok[i][j] = true;
    const pos = new Array(9).fill(-1), used = new Array(9).fill(false);
    let sol = null;
    (function bt(p) {
      if (sol) return;
      if (p === 9) { sol = pos.slice(); return; }
      for (let k = 0; k < 9; k++) {
        if (used[k]) continue;
        if (p % 3 > 0 && !ok[pos[p - 1]][k]) continue;
        if (p >= 3 && !ok[pos[p - 3]][k]) continue;
        used[k] = true; pos[p] = k; bt(p + 1); used[k] = false; pos[p] = -1;
        if (sol) return;
      }
    })(0);
    return sol ? sol.map(k => ids[k]) : null;
  };

  // ---------- Connexions ----------
  const POS_LABEL = { premier: 'Premiers de leur famille', milieu: 'Au milieu de leur famille', dernier: 'Dernières évolutions', seul: 'N’évoluent pas' };
  const RARE_KINDS = [[3, 'Ont une carte ex ou EX'], [4, 'Ont une carte GX'], [8, 'Ont une carte V'], [16, 'Ont une carte VMAX'], [32, 'Ont une carte VSTAR'], [64, 'Ont une carte Méga'], [128, 'Ont une carte à 300 PV ou plus']];
  function nameLen(s) { return s.replace(/[\s.\-]/g, '').length; }
  function firstLetter(s) { return L.norm(s).charAt(0).toUpperCase(); }
  function pop(m) { let c = 0; while (m) { m &= m - 1; c++; } return c; }
  // Critères possibles ; un critère n’est retenu que s’il colle à exactement 4 des 16 Pokémon
  let CT = null;
  function cardTypeCounts(id) {
    if (!CT) { CT = new Map(); D.cards.forEach(c => { if (!c[3]) return; let a = CT.get(c[3]); if (!a) { a = new Array(D.tcgTypes.length).fill(0); CT.set(c[3], a); } for (let k = 0; k < a.length; k++) if (c[4] & (1 << k)) a[k]++; }); }
    return CT.get(id) || [];
  }
  L.connexionGroups = function (ids) {
    const crit = new Map();
    const add = (key, label, kind, i) => { let c = crit.get(key); if (!c) { c = { label, kind, mask: 0 }; crit.set(key, c); } c.mask |= (1 << i); };
    ids.forEach((id, i) => {
      const s = L.sp(id);
      add('tt:' + s[6], 'Type ' + D.tcgTypes[s[6]], 'normal', i);
      // le jeu compte aussi les autres types qu'a eus le Pokémon sur ses cartes (au moins deux cartes)
      cardTypeCounts(id).forEach((n, k) => { if (n >= 2 && k !== s[6]) add('tt:' + k, 'Type ' + D.tcgTypes[k], 'normal', i); });
      s[2].forEach(t => add('tg:' + t, 'Type ' + D.types[t] + ' (type du jeu vidéo)', 'alt', i));
      add('g:' + s[1], 'Génération ' + s[1] + ' (' + REGIONS[s[1]] + ')', 'normal', i);
      add('p:' + s[4], POS_LABEL[D.pos[s[4]]], 'normal', i);
      add('f:' + s[3], 'Famille de ' + L.spName(s[5]), 'normal', i);
      add('l:' + firstLetter(s[0]), 'Commencent par ' + firstLetter(s[0]), 'normal', i);
      const len = nameLen(s[0]);
      if (len <= 5) add('n:court', 'Noms de 5 lettres ou moins', 'normal', i);
      if (len >= 10) add('n:long', 'Noms de 10 lettres ou plus', 'normal', i);
      const fl = D.flags[id] || 0;
      RARE_KINDS.forEach(([bit, label]) => { if (fl & bit) add('r:' + bit, label, 'rare', i); });
    });
    const rank = { normal: 0, alt: 1, rare: 2 };
    const byMask = new Map();
    for (const c of crit.values()) {
      if (pop(c.mask) !== 4) continue;
      const g = byMask.get(c.mask);
      if (!g) byMask.set(c.mask, { mask: c.mask, labels: [c.label], kind: c.kind });
      else { if (!g.labels.includes(c.label)) g.labels.push(c.label); if (rank[c.kind] < rank[g.kind]) g.kind = c.kind; }
    }
    for (const g of byMask.values()) if (g.kind !== 'alt') g.labels = g.labels.filter(l => !l.endsWith('(type du jeu vidéo)'));
    return [...byMask.values()];
  };
  // 16 Pokémon au départ ; 12, 8 ou 4 quand des groupes ont déjà quitté la grille
  L.solveConnexions = function (ids) {
    const total = ids.length / 4; if (![1, 2, 3, 4].includes(total)) return [];
    const groups = L.connexionGroups(ids);
    const FULL = (1 << ids.length) - 1, sols = [];
    const rec = (start, used, chosen, rare, need, wildOk) => {
      if (chosen.length === need) {
        if (!wildOk && used === FULL) sols.push(chosen.slice());
        if (wildOk && pop(FULL & ~used) === 4) sols.push(chosen.concat([{ mask: FULL & ~used, labels: ['Ceux qui restent, sans doute « Dans ta collection »'], kind: 'wild' }]));
        return;
      }
      for (let k = start; k < groups.length; k++) {
        const g = groups[k];
        if (g.mask & used) continue;
        const r = g.kind === 'rare' ? 1 : 0;
        if (rare + r > 1) continue;
        chosen.push(g); rec(k + 1, used | g.mask, chosen, rare + r, need, wildOk); chosen.pop();
      }
    };
    rec(0, 0, [], 0, total, false);
    if (!sols.length) rec(0, 0, [], 0, total - 1, true);
    const order = { normal: 0, alt: 1, rare: 2, wild: 3 };
    const cost = s => s.reduce((a, g) => a + ({ normal: 0, alt: 2, rare: 1, wild: 4 })[g.kind], 0);
    return sols.sort((a, b) => cost(a) - cost(b)).map(s => s.slice().sort((a, b) => order[a.kind] - order[b.kind]));
  };

  // ---------- Coffre (Mastermind 4 cases, 6 énergies, doublons permis) ----------
  const CODES = []; for (let i = 0; i < 1296; i++) CODES.push([Math.floor(i / 216) % 6, Math.floor(i / 36) % 6, Math.floor(i / 6) % 6, i % 6]);
  L.CODES = CODES;
  L.mmScore = function (g, c) {
    let b = 0; const cg = [0, 0, 0, 0, 0, 0], cc = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 4; i++) { if (g[i] === c[i]) b++; cg[g[i]]++; cc[c[i]]++; }
    let com = 0; for (let k = 0; k < 6; k++) com += Math.min(cg[k], cc[k]);
    return [b, com - b];
  };
  L.mmCandidates = hist => CODES.map((c, i) => i).filter(i => hist.every(h => { const s = L.mmScore(h.g, CODES[i]); return s[0] === h.b && s[1] === h.w; }));
  L.mmBest = function (cands) {
    if (cands.length <= 2) return { guess: cands[0], worst: 1, isCand: true };
    const isC = new Uint8Array(1296); cands.forEach(i => isC[i] = 1);
    let best = null;
    const cnt = new Int32Array(25);
    for (let g = 0; g < 1296; g++) {
      cnt.fill(0);
      for (const c of cands) { const s = L.mmScore(CODES[g], CODES[c]); cnt[s[0] * 5 + s[1]]++; }
      let worst = 0, parts = 0; for (let k = 0; k < 25; k++) if (cnt[k]) { parts++; if (cnt[k] > worst) worst = cnt[k]; }
      const sc = [worst, -parts, isC[g] ? 0 : 1];
      if (!best || sc[0] < best.sc[0] || (sc[0] === best.sc[0] && (sc[1] < best.sc[1] || (sc[1] === best.sc[1] && sc[2] < best.sc[2])))) best = { guess: g, worst, parts, isCand: !!isC[g], sc };
    }
    return best;
  };

  // ---------- Cartodle ----------
  // carte = [nom, ext, numéro, n° Pokédex, masque de types, stade, PV, rareté, illustrateur, nom anglais]
  L.card = i => D.cards[i];
  L.cardKey = i => D.sets[D.cards[i][1]][0] + '/' + D.cards[i][2];
  L.cardIndex = k => (D.keyIndex.has(k) ? D.keyIndex.get(k) : null);
  L.cardSet = i => D.sets[D.cards[i][1]];
  L.cardTypes = i => D.tcgTypes.filter((t, k) => D.cards[i][4] & (1 << k));
  L.cardYear = i => (L.cardSet(i)[2] || '').slice(0, 4);
  L.searchCards = function (q, max) {
    const toks = L.norm(q).split(' ').filter(Boolean); if (!toks.length) return [];
    const res = [];
    for (let i = 0; i < D.cards.length && res.length < 400; i++) { const s = D.cardSearch[i]; if (toks.every(t => s.includes(t))) res.push(i); }
    const first = toks[0];
    res.sort((a, b) => (D.cardSearch[b].startsWith(first) - D.cardSearch[a].startsWith(first)) || (D.eligible[b] - D.eligible[a]));
    return res.slice(0, max || 30);
  };
  // fb = {pk:{c,a}, ty:{c}, st:{c}, hp:{c,a}, ra:{c,a}, ex:{c,a}, il:{c}} ; c = 'x' gris, 'y' jaune, 'g' vert ; a = '', 'up', 'down'
  L.cdMatch = function (ci, gi, fb, opt) {
    const c = D.cards[ci], g = D.cards[gi];
    const sc = D.sets[c[1]], sg = D.sets[g[1]];
    // Pokémon
    if (fb.pk.c === 'g') { if (c[3] !== g[3]) return false; }
    else { if (c[3] === g[3]) return false; if (fb.pk.a === 'up' && !(c[3] > g[3])) return false; if (fb.pk.a === 'down' && !(c[3] < g[3])) return false; }
    // Type
    const eq = c[4] === g[4], ov = (c[4] & g[4]) !== 0;
    if (fb.ty.c === 'g' && !eq) return false;
    if (fb.ty.c === 'y' && !(ov && !eq)) return false;
    if (fb.ty.c === 'x' && ov) return false;
    // Stade
    if (fb.st.c === 'g' ? c[5] !== g[5] : c[5] === g[5]) return false;
    // PV
    const d = c[6] - g[6];
    if (fb.hp.c === 'g') { if (d !== 0) return false; }
    else {
      if (d === 0) return false;
      if (fb.hp.a === 'up' && d < 0) return false;
      if (fb.hp.a === 'down' && d > 0) return false;
      if (fb.hp.c === 'y' && Math.abs(d) > opt.tmax) return false;
      if (fb.hp.c === 'x' && Math.abs(d) <= opt.tmin) return false;
    }
    // Rareté
    if (fb.ra.c === 'g') { if (c[7] !== g[7]) return false; }
    else {
      if (c[7] === g[7]) return false;
      const tc = D.rarTier[c[7]], tg = D.rarTier[g[7]];
      if (tc && tg && fb.ra.a) {
        if (fb.ra.a === 'up' && !(tc > tg || (tc === 5 && tg === 5))) return false;
        if (fb.ra.a === 'down' && !(tc < tg || (tc === 5 && tg === 5))) return false;
      }
    }
    // Extension
    if (fb.ex.c === 'g') { if (c[1] !== g[1]) return false; }
    else {
      if (c[1] === g[1]) return false;
      const same = sc[3] === sg[3];
      if (fb.ex.c === 'y' && !same) return false;
      if (fb.ex.c === 'x' && same) return false;
      if (fb.ex.a === 'up' && sc[2] < sg[2]) return false;
      if (fb.ex.a === 'down' && sc[2] > sg[2]) return false;
    }
    // Illustrateur
    // Illustrateur inconnu (index 0) : on ne peut rien conclure
    if (c[8] && g[8] && (fb.il.c === 'g' ? c[8] !== g[8] : c[8] === g[8])) return false;
    return true;
  };
  L.cdCandidates = function (hist, opt) {
    const out = [];
    for (let i = 0; i < D.cards.length; i++) {
      if (!D.eligible[i]) continue;
      if (hist.every(h => L.cdMatch(i, h.card, h.fb, opt))) out.push(i);
    }
    return out;
  };
  // Réponse supposée du jeu, codée en entier (pour estimer l’intérêt d’un essai)
  L.cdKey = function (gi, ci, T) {
    const c = D.cards[ci], g = D.cards[gi], sc = D.sets[c[1]], sg = D.sets[g[1]];
    let k = c[3] === g[3] ? 0 : (c[3] > g[3] ? 1 : 2);
    k = k * 3 + (c[4] === g[4] ? 0 : ((c[4] & g[4]) ? 1 : 2));
    k = k * 2 + (c[5] === g[5] ? 0 : 1);
    const d = c[6] - g[6];
    k = k * 5 + (d === 0 ? 0 : (Math.abs(d) <= T ? 1 : 3) + (d > 0 ? 0 : 1));
    let r = 0; if (c[7] !== g[7]) { const tc = D.rarTier[c[7]], tg = D.rarTier[g[7]]; r = (tc && tg && tc !== tg) ? (tc > tg ? 1 : 2) : 3; }
    k = k * 4 + r;
    let e = 0; if (c[1] !== g[1]) { const base = sc[3] === sg[3] ? 1 : 4; e = base + (sc[2] > sg[2] ? 0 : (sc[2] < sg[2] ? 1 : 2)); }
    k = k * 7 + e;
    k = k * 2 + (c[8] === g[8] ? 0 : 1);
    return k;
  };
  function sample(arr, n, seed) {
    if (arr.length <= n) return arr.slice();
    const out = [], step = arr.length / n; for (let i = 0; i < n; i++) out.push(arr[Math.floor(i * step + (seed % 1) * step)]);
    return out;
  }
  L.cdBest = function (cands, opt, top) {
    if (!cands.length) return [];
    if (cands.length === 1) return [{ card: cands[0], exp: 1, isCand: true }];
    const target = sample(cands, 1500, 0.37), pool = sample(cands, 500, 0.61);
    const cnt = new Map(), res = [];
    for (const g of pool) {
      cnt.clear();
      for (const c of target) { const k = L.cdKey(g, c, opt.tsim); cnt.set(k, (cnt.get(k) || 0) + 1); }
      let s = 0; for (const v of cnt.values()) s += v * v;
      res.push({ card: g, exp: s / target.length * cands.length / target.length, isCand: true });
    }
    res.sort((a, b) => a.exp - b.exp);
    return res.slice(0, top || 3);
  };

  root.Helper = L;
  if (typeof module !== 'undefined') module.exports = L;
})(typeof window !== 'undefined' ? window : globalThis);

/* Voltorbe : solveur */
(function (root) {
'use strict';
function rowOptions(sum, vol, known) {
  const out = [], cur = [0,0,0,0,0];
  (function rec(i, s, z) {
    if (i === 5) { if (s === sum && z === vol) out.push(cur.slice()); return; }
    if (known[i] > 0) { cur[i] = known[i]; rec(i + 1, s + known[i], z); return; }
    for (let v = 0; v <= 3; v++) {
      const ns = s + v, nz = z + (v === 0 ? 1 : 0);
      if (nz > vol || ns > sum) continue;
      cur[i] = v; rec(i + 1, ns, nz);
    }
  })(0, 0, 0);
  return out;
}
function enumerate(rows, cols, known, cap) {
  const R = [];
  for (let r = 0; r < 5; r++) R.push(rowOptions(rows[r][0], rows[r][1], known.slice(r * 5, r * 5 + 5)));
  const sols = [], acc = new Array(25);
  let overflow = false;
  (function bt(r, cs, cv) {
    if (overflow) return;
    if (r === 5) {
      for (let c = 0; c < 5; c++) if (cs[c] !== cols[c][0] || cv[c] !== cols[c][1]) return;
      if (sols.length >= cap) { overflow = true; return; }
      sols.push(Uint8Array.from(acc)); return;
    }
    const rem = 4 - r;
    for (const o of R[r]) {
      const ns = cs.slice(), nv = cv.slice(); let ok = true;
      for (let c = 0; c < 5; c++) {
        ns[c] += o[c]; if (o[c] === 0) nv[c]++;
        const needV = cols[c][1] - nv[c];
        if (needV < 0 || needV > rem) { ok = false; break; }
        const nonV = rem - needV, need = cols[c][0] - ns[c];
        if (need < nonV || need > nonV * 3) { ok = false; break; }
      }
      if (!ok) continue;
      for (let c = 0; c < 5; c++) acc[r * 5 + c] = o[c];
      bt(r + 1, ns, nv);
    }
  })(0, [0,0,0,0,0], [0,0,0,0,0]);
  return { sols, overflow };
}
function analyse(sols, known) {
  const n = sols.length, cells = [];
  for (let i = 0; i < 25; i++) {
    const cnt = [0,0,0,0];
    for (const s of sols) cnt[s[i]]++;
    cells.push({ cnt, risk: cnt[0] / n, gain: (cnt[2] + cnt[3]) / n });
  }
  const finished = sols.every(s => { for (let i = 0; i < 25; i++) if (s[i] >= 2 && !known[i]) return false; return true; });
  return { cells, finished };
}
function bestMove(sols, known, budget) {
  const memo = new Map(); let evals = 0;
  const key = known.slice();
  function P(idx) {
    const k = key.join('');
    if (memo.has(k)) return memo.get(k);
    if (++evals > budget) throw new Error('budget');
    let done = true;
    outer: for (const s of idx) for (let i = 0; i < 25; i++) if (sols[s][i] >= 2 && !key[i]) { done = false; break outer; }
    if (done) { const r = { p: 1, c: -1, risk: 0 }; memo.set(k, r); return r; }
    let best = { p: 0, c: -1, risk: 1 };
    const n = idx.length;
    for (let c = 0; c < 25; c++) {
      if (key[c]) continue;
      const groups = [[], [], [], []];
      for (const s of idx) groups[sols[s][c]].push(s);
      if (groups[0].length === n || groups[1].length === n) continue;
      let p = 0;
      for (let v = 1; v <= 3; v++) {
        if (!groups[v].length) continue;
        key[c] = v; p += groups[v].length / n * P(groups[v]).p; key[c] = 0;
      }
      const risk = groups[0].length / n;
      if (p > best.p + 1e-9 || (Math.abs(p - best.p) < 1e-9 && risk < best.risk)) best = { p, c, risk };
    }
    memo.set(k, best); return best;
  }
  return P(sols.map((_, i) => i));
}
root.Voltorbe = { rowOptions, enumerate, analyse, bestMove };
})(typeof window !== 'undefined' ? window : globalThis);
