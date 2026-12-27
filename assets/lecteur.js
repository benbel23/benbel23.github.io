/* Lecture d'une capture : de quel jeu s'agit-il, et que contiennent ses cases ?
   Ce fichier tourne dans un fil à part (la page reste fluide). Si le navigateur le refuse, la page l'utilise directement. */
(function (root) {
  'use strict';
  const fil = typeof document === 'undefined' && typeof importScripts === 'function';
  if (fil) { root.window = root; importScripts(...['donnees', 'moteur', 'lecture', 'ocrad', 'decalque'].map(f => f + '.js' + root.location.search)); root.Helper.init(root.DATA); }
  const decalque = () => (root.Decalque && root.Decalque.pret() ? root.Decalque : null);

  let moteur = null, noms = null, especes = null;
  const ocrad = () => moteur || (moteur = root.__ocradFactory()), net = s => root.Helper.norm(s).replace(/ /g, '');

  // Cases claires sur une page sombre : on blanchit le fond qui touche les bords, sinon il se mélange aux lettres
  function sansFondSombre(im) {
    const w = im.w, h = im.h, d = im.d, N = w * h, sombre = p => .299 * d[p * 4] + .587 * d[p * 4 + 1] + .114 * d[p * 4 + 2] < 90;
    const vu = new Uint8Array(N), pile = []; let bord = 0, noirs = 0;
    const voir = p => { bord++; if (sombre(p)) { noirs++; if (!vu[p]) { vu[p] = 1; pile.push(p); } } };
    for (let x = 0; x < w; x++) { voir(x); voir(N - 1 - x); }
    for (let y = 0; y < h; y++) { voir(y * w); voir(y * w + w - 1); }
    if (noirs < bord * .6) return null;
    while (pile.length) {
      const p = pile.pop(), x = p % w;
      if (x > 0 && !vu[p - 1] && sombre(p - 1)) { vu[p - 1] = 1; pile.push(p - 1); } if (x < w - 1 && !vu[p + 1] && sombre(p + 1)) { vu[p + 1] = 1; pile.push(p + 1); }
      if (p >= w && !vu[p - w] && sombre(p - w)) { vu[p - w] = 1; pile.push(p - w); } if (p < N - w && !vu[p + w] && sombre(p + w)) { vu[p + w] = 1; pile.push(p + w); }
    }
    const e = new Uint8ClampedArray(d); for (let p = 0; p < N; p++) if (vu[p]) e[p * 4] = e[p * 4 + 1] = e[p * 4 + 2] = 255;
    return { w, h, d: e };
  }

  // ---------- Connexions : quatre colonnes de cartes, le nom en bas de chacune, et un bandeau de couleur par groupe déjà trouvé ----------
  const lumiere = (im, x, y) => { const i = (y * im.w + x) * 4; return .299 * im.d[i] + .587 * im.d[i + 1] + .114 * im.d[i + 2]; };
  function moitie(im) {
    const w = im.w >> 1, h = im.h >> 1, d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * 2 * im.w + x * 2) * 4, b = i + im.w * 4, o = (y * w + x) * 4; for (let c = 0; c < 3; c++) d[o + c] = (im.d[i + c] + im.d[i + 4 + c] + im.d[b + c] + im.d[b + 4 + c]) >> 2; d[o + 3] = 255; }
    return { w, h, d };
  }
  // Réduit une image en moyennant exactement les pixels couverts
  function reduire(im, k) {
    const w = Math.max(1, Math.round(im.w * k)), h = Math.max(1, Math.round(im.h * k)), s = im.d, rang = new Float32Array(w * im.h * 3), d = new Uint8ClampedArray(w * h * 4);
    const parts = (n, N) => { const f = N / n; return Array.from({ length: n }, (_, i) => { const a = i * f, b = Math.min(N, a + f), l = []; for (let j = Math.floor(a); j < b; j++) l.push([j, (Math.min(b, j + 1) - Math.max(a, j)) / (b - a)]); return l; }); };
    parts(w, im.w).forEach((l, x) => { for (const [j, p] of l) for (let y = 0; y < im.h; y++) { const i = (y * im.w + j) * 4, o = (y * w + x) * 3; rang[o] += s[i] * p; rang[o + 1] += s[i + 1] * p; rang[o + 2] += s[i + 2] * p; } });
    parts(h, im.h).forEach((l, y) => { for (let x = 0; x < w; x++) { let a = 0, b = 0, c = 0; for (const [j, p] of l) { const i = (j * w + x) * 3; a += rang[i] * p; b += rang[i + 1] * p; c += rang[i + 2] * p; } const o = (y * w + x) * 4; d[o] = a; d[o + 1] = b; d[o + 2] = c; d[o + 3] = 255; } });
    return { w, h, width: w, height: h, d, data: d };
  }
  // Une capture de téléphone est haute, avec trois pixels là où l'ordinateur en a un : ramenée à 700 de large, tout se lit aussi bien et quatre fois plus vite
  const alleger = im => (im.reduite.w > 900 && im.reduite.h > im.reduite.w * 1.2 ? Object.assign({}, im, { reduite: reduire(im.reduite, 700 / im.reduite.w), tel: true }) : im);
  // Agrandit une zone en douceur, la met en noir sur blanc, puis la fait lire
  function lireZone(im, x0, y0, x1, y1, ech, seuil, sombre) {
    const w = x1 - x0, h = y1 - y0, M = 12, W = Math.round(w * ech) + 2 * M, HH = Math.round(h * ech) + 2 * M, out = new Uint8ClampedArray(W * HH * 4).fill(255), L = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = lumiere(im, x0 + x, y0 + y);
    for (let Y = 0; Y < HH - 2 * M; Y++) for (let X = 0; X < W - 2 * M; X++) {
      const fx = Math.min(w - 1.001, Math.max(0, (X + .5) / ech - .5)), fy = Math.min(h - 1.001, Math.max(0, (Y + .5) / ech - .5)), p = (fy | 0) * w + (fx | 0), ax = fx - (fx | 0), ay = fy - (fy | 0);
      const v = (L[p] * (1 - ax) + L[p + 1] * ax) * (1 - ay) + (L[p + w] * (1 - ax) + L[p + w + 1] * ax) * ay;
      if (sombre ? v < seuil : v > seuil) { const o = ((Y + M) * W + X + M) * 4; out[o] = out[o + 1] = out[o + 2] = 0; }
    }
    return ocrad()({ width: W, height: HH, data: out });
  }
  // Les mots lisibles du nom imprimé en haut d'une carte, encre sombre puis encre claire
  const nomsImprimes = (im, c, ech) => [[90, true], [185, false]].flatMap(([seuil, sombre]) => root.LocalOcr.clean(lireZone(im, Math.round(c.x0 + c.w * .05), Math.max(0, Math.round(c.y0 + 1)), Math.min(im.w, Math.round(c.x0 + c.w * .77)), Math.min(im.h, Math.round(c.y0 + 1 + c.w * .13)), ech, seuil, sombre)).split(/\s+/).map(t => t.replace(/[^a-z0-9&]/g, '')).filter(t => t.length > 2));
  const proches = (t, mini, tiret) => {   // les noms de Pokémon les plus proches d'un texte lu (« Porygon-Z » et « Porygon2 » ne diffèrent que par le tiret)
    const l = []; for (const m of noms) { if (Math.abs(m.n.length - t.length) > 3) continue; const q = root.LocalOcr.dist(t, m.n) / Math.max(t.length, m.n.length) + (tiret === false && m.tiret ? .06 : 0); if (q <= mini) l.push({ id: m.id, q, l: m.n.length }); }
    return l.sort((a, b) => a.q - b.q).slice(0, 4);
  };
  const admis = c => c.q <= (c.l < 4 ? .12 : c.l === 4 ? .22 : .36);
  let demi = null;
  function lireCase(im, cx, cy, pas) {
    const l = dechiffrer(im, cx, cy, pas), C = decalque(); if (!C || !l.length || (l[0].q <= .06 && l[0].voix > 1 && !(l[1] && l[1].q - l[0].q < .07))) return l;
    if (pas > 260) { if (!demi || demi.de !== im) demi = Object.assign(moitie(im), { de: im }); im = demi; cx /= 2; cy /= 2; }
    if (!C.reglerNoms(im, pas > 260 ? 2 : 1)) return l;
    // un nom hésitant : le décalque le confirme, ou choisit entre tous ceux qui lui ressemblent
    const ids = l.slice(0, 4).map(c => c.id); if (l[0].q < .2) noms.forEach(m => { if (m.id !== l[0].id && Math.abs(m.n.length - l[0].l) < 2 && root.LocalOcr.dist(m.n, noms[l[0].id - 1].n) < 2.1) ids.push(m.id); });
    const c = C.lireNom(im, cx, cy, [...new Set(ids)]); if (!c) return l;
    return [{ id: c.id, q: .01, l: noms[c.id - 1].n.length, voix: 9 }].concat(l.filter(x => x.id !== c.id).map(x => Object.assign(x, { q: Math.max(x.q, .3) })));
  }
  function dechiffrer(im, cx, cy, pas) {
    const bilan = new Map(), dx = .435 * pas; let lu = false;
    for (const dy of [.078 * pas, .1 * pas]) {
      const x0 = Math.max(0, Math.round(cx - dx)), x1 = Math.min(im.w, Math.round(cx + dx)), y0 = Math.max(0, Math.round(cy - dy)), y1 = Math.min(im.h, Math.round(cy + dy)); if (x1 - x0 < 12 || y1 - y0 < 6) return [];
      const v = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x += 2) v.push(lumiere(im, x, y)); v.sort((a, b) => a - b);
      const fond = v[v.length >> 1], sombre = fond > 140, encre = sombre ? v[Math.floor(v.length * .03)] : v[Math.floor(v.length * .97)]; if (Math.abs(encre - fond) < 45) continue;
      for (const e of [588, 735, 441]) for (const k of [.58, .45, .72]) {
        const brut = root.LocalOcr.clean(lireZone(im, x0, y0, x1, y1, Math.min(7, Math.max(.5, e / pas)), fond + (encre - fond) * k, sombre)), t = brut.replace(/[^a-z0-9&]+/g, ''); if (t.length < 2) continue; lu = true;
        proches(t, .45, /[a-z][-_~][a-z]/.test(brut)).forEach((c, r) => { const b = bilan.get(c.id) || { id: c.id, q: 9, l: c.l, voix: 0 }; b.q = Math.min(b.q, c.q); if (!r) b.voix++; bilan.set(c.id, b); });
        const net = [...bilan.values()].find(b => b.q <= .06 && b.voix > 1); if (net) return [net].concat([...bilan.values()].filter(b => b !== net).sort((a, b) => a.q - b.q));
      }
      if ([...bilan.values()].some(b => b.q <= .2 && admis(b))) break;
    }
    return lu ? [...bilan.values()].sort((a, b) => a.q - b.q || b.voix - a.voix) : [];
  }
  // Les colonnes puis les rangées, d'après la place des premiers noms repérés
  function reperer(trouves, im, bande) {
    const tol = Math.min(45, Math.max(24, im.w / 40)), grouper = vals => { const g = []; vals.slice().sort((a, b) => a - b).forEach(v => { const d = g[g.length - 1]; if (d && v - d[d.length - 1] < tol) d.push(v); else g.push([v]); }); return g.map(l => l[l.length >> 1]); };
    const cx = grouper(trouves.map(t => t.x)); let mieux = null;
    if (bande) {   // un bandeau a la largeur exacte de la grille : les colonnes s'en déduisent
      const pas = (bande.x1 - bande.x0) / 3.92, o = bande.x0 + pas * .46;
      mieux = { o, pas, sur: trouves.filter(t => { const c = Math.round((t.x - o) / pas); return t.y > bande.y1 && c >= 0 && c <= 3 && Math.abs(t.x - o - c * pas) < pas * .1; }) }; cx.length = 0;
    }
    for (let i = 0; i < cx.length; i++) for (let j = i + 1; j < cx.length; j++) for (let k = 1; k <= 3; k++) {
      const pas = (cx[j] - cx[i]) / k; if (pas < 60) break;
      for (let d = 0; d + k <= 3; d++) {
        const o = cx[i] - d * pas; if (o < pas * .3 || o + 3 * pas > im.w - pas * .3) continue;
        const sur = trouves.filter(t => { const c = Math.round((t.x - o) / pas); return c >= 0 && c <= 3 && Math.abs(t.x - o - c * pas) < pas * .1; }), cols = new Set(sur.map(t => Math.round((t.x - o) / pas))).size;
        const note = sur.length + cols * 2; if (cols >= 3 && (!mieux || note > mieux.note)) mieux = { note, o, pas, sur };
      }
    }
    if (!mieux) return null;
    const cy = grouper(mieux.sur.map(t => t.y)), compte = y => mieux.sur.filter(t => Math.abs(t.y - y) < mieux.pas * .1).length; let rang = null;
    for (let i = 0; i < cy.length; i++) for (let j = i + 1; j < cy.length; j++) for (let k = 1; k <= 3; k++) {
      const pas = (cy[j] - cy[i]) / k; if (pas < mieux.pas * .3 || pas > mieux.pas * 1.6) continue;
      for (let d = 0; d + k <= 3; d++) {
        const ys = [0, 1, 2, 3].map(r => cy[i] + (r - d) * pas), n = ys.map(compte); while (n.length && !n[n.length - 1]) { n.pop(); ys.pop(); } while (n.length && !n[0]) { n.shift(); ys.shift(); }
        const note = n.reduce((a, b) => a + b, 0) - .5 * n.filter(x => !x).length; if (ys.length > 1 && (!rang || note > rang.note)) rang = { note, ys, pas };
      }
    }
    if (!rang) { const y = cy.slice().sort((a, b) => compte(b) - compte(a))[0]; if (!cy.length || compte(y) < 3) return null; rang = { ys: [y], pas: mieux.pas * .814 }; }
    return { xs: [0, 1, 2, 3].map(c => mieux.o + c * mieux.pas), pas: mieux.pas, ys: rang.ys, haut: rang.pas };
  }
  // Un bandeau : une bande unie, claire et colorée, large comme la grille. Dedans : le titre, puis les quatre noms.
  function chercherBandes(im) {
    const px = (x, y) => { const i = (y * im.w + x) * 4; return [im.d[i], im.d[i + 1], im.d[i + 2]]; }, pareil = (a, b, t) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t && Math.abs(a[2] - b[2]) < t;
    const mini = Math.max(150, im.w * .3), bandes = [], vive = a => Math.max(...a) - Math.min(...a) > 45 && .299 * a[0] + .587 * a[1] + .114 * a[2] > 85;
    for (let y = 0; y < im.h; y++) {
      const c = bandes[bandes.length - 1]; if (c && y < c.y1) continue;
      let x = 0, long = null;
      while (x < im.w - mini) { const a = px(x, y); let e = x + 1; while (e < im.w && pareil(px(e, y), a, 14)) e++; if (e - x >= mini && vive(a) && (!long || e - x > long.x1 - long.x0)) long = { x0: x, x1: e - 1, teinte: a }; x = e; }
      if (!long) continue;
      // la toute première ligne est souvent floue : on prend la couleur un peu plus bas, là où les coins arrondis sont déjà passés
      let x0 = Math.round((long.x0 + long.x1) / 2), x1 = x0; const H = (long.x1 - long.x0) * .2, y2 = Math.min(im.h - 1, y + Math.round(H * .05)); long.teinte = px(Math.round(long.x0 + (long.x1 - long.x0) * .2), y2); if (!vive(long.teinte)) continue;
      // on s'étend jusqu'aux deux bords, en enjambant les étoiles du décor
      const saut = Math.max(3, Math.round(im.w * .02)), pousser = (x, Y, sens) => { for (;;) { let j = 1; while (j <= saut && !(x + sens * j >= 0 && x + sens * j < im.w && pareil(px(x + sens * j, Y), long.teinte, 24))) j++; if (j > saut) return x; x += sens * j; } };
      for (let k = Math.round(H * .05); k < H * .16 && y + k < im.h; k++) { x0 = pousser(x0, y + k, -1); x1 = pousser(x1, y + k, 1); }
      if (x1 - x0 < mini) continue;
      const m = Math.round((x1 - x0) * .025); let y1 = y; while (y1 < im.h && (pareil(px(x0 + m, y1), long.teinte, 20) || pareil(px(x1 - m, y1), long.teinte, 20))) y1++;
      const h = y1 - y; if (h > (x1 - x0) * .05 && h < (x1 - x0) * .4) bandes.push({ x0, x1, y0: y, y1, teinte: long.teinte });
    }
    const large = bandes.length && bandes.length < 5 ? (bandes[0].x1 - bandes[0].x0) * .03 : 0; return bandes.filter(b => Math.abs(b.x0 - bandes[0].x0) < large && Math.abs(b.x1 - bandes[0].x1) < large);
  }
  function lireBandeaux(im, bandes) {
    return bandes.map(b => {
      const fond = .299 * b.teinte[0] + .587 * b.teinte[1] + .114 * b.teinte[2], pas = (b.x1 - b.x0) / 3.92, marge = Math.round(.03 * pas), x0 = Math.round(b.x0 + .09 * pas), x1 = Math.round(b.x1 - .09 * pas); let mieux = null, mots4 = false;
      for (const e of [588, 735, 441]) { if (e !== 588 && !mots4) break; for (const k of [.5, .6, .42]) {
        const lignes = lireZone(im, x0, b.y0 + marge, x1, Math.max(b.y0 + marge + 8, b.y1 - marge), Math.min(7, Math.max(.5, e / pas)), fond * k, true).split('\n').map(l => root.LocalOcr.clean(l).split(/[^a-z0-9&]+/).filter(Boolean)).filter(l => l.length);
        // sur un écran étroit, les quatre noms passent parfois sur deux lignes
        for (const mots of lignes.concat(lignes.slice(1).map((l, i) => lignes[i].concat(l)))) { if (mots.length > 3) mots4 = true; const r = quatreNoms(mots); if (r && (!mieux || r.note < mieux.note)) mieux = Object.assign(r, { titre: lignes[0] !== mots ? lignes[0].join(' ') : '' }); }
        if (mieux && mieux.note < .08) break;
      } if (mieux && mieux.note < .08) break; }
      return mieux ? { ids: mieux.ids, note: mieux.note } : { ids: null };
    });
  }
  // Découpe une ligne de mots en exactement quatre noms de Pokémon (« Roue de Fer » fait trois mots)
  function quatreNoms(mots) {
    const n = mots.length; if (n < 4 || n > 14) return null;
    const M = Array.from({ length: n + 1 }, () => new Array(5).fill(null)); M[0][0] = { note: 0, ids: [] };
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { if (!M[i][k]) continue; for (let w = 1; w <= 4 && i + w <= n; w++) { const c = proches(mots.slice(i, i + w).join(''), .36, w > 1)[0]; if (!c || !admis(c) || M[i][k].ids.includes(c.id)) continue; const v = { note: M[i][k].note + c.q, ids: M[i][k].ids.concat(c.id) }; if (!M[i + w][k + 1] || v.note < M[i + w][k + 1].note) M[i + w][k + 1] = v; } }
    return M[n][4];
  }
  function grilleConnexions(im) {
    if (decalque()) decalque().modeles(null);
    const bandes = chercherBandes(im), lus = lireBandeaux(im, bandes), surs = bandes.filter((b, i) => lus[i].ids), bas = surs[surs.length - 1];
    let g = null, reperes = [];
    // sur un écran très fin les lettres sont trop grandes pour le repérage : on recommence sur l'image réduite de moitié
    for (const k of im.w > 700 ? [1, 2] : [1]) {
      const l = root.LocalOcr.readNameBoxes(ocrad(), k === 1 ? im : moitie(im), noms, 16).map(t => ({ id: t.id, x: t.x * k, y: t.y * k, score: t.score }));
      g = reperer(l, im, bas) || (bas ? reperer(l, im) : null); if (l.length > reperes.length) reperes = l; if (g) break;
    }
    if (!g && bas) {   // il ne reste que quatre cases : on les cherche juste sous le dernier bandeau
      const pas = (bas.x1 - bas.x0) / 3.92, xs = [0, 1, 2, 3].map(c => bas.x0 + pas * (.46 + c)), nets = e => xs.filter(x => { const c = lireCase(im, x, e, pas)[0]; return c && admis(c) && c.q <= .2; }).length;
      const hauteurs = reperes.filter(t => t.y > bas.y1 + pas * .3 && t.y < bas.y1 + pas * 1.3 && xs.some(x => Math.abs(x - t.x) < pas * .12)).map(t => t.y); for (let e = bas.y1 + pas * .4; e < Math.min(im.h, bas.y1 + pas * 1.3); e += pas * .06) hauteurs.push(e);
      let y = 0, plus = 1; for (const e of hauteurs) { const n = nets(e); if (n > plus) { plus = n; y = e; } if (n > 2) break; }
      if (y) g = { xs, pas, ys: [y], haut: pas * .814 };
    }
    if (!g) return null;
    if (decalque()) decalque().modeles(reperes.filter(t => g.xs.some(x => Math.abs(x - t.x) < g.pas * .1) && g.ys.some(y => Math.abs(y - t.y) < g.pas * .1)), g.pas);
    const lireRang = y => g.xs.map(x => lireCase(im, x, y, g.pas)), bons = r => r.filter(c => c[0] && admis(c[0]) && c[0].q <= .25).length;
    let rangs = g.ys.map(lireRang);
    // la grille est peut-être décalée d'une colonne, si tout un côté avait échappé au repérage
    for (const [vide, sens] of [[3, -1], [0, 1]]) {
      if (bons(rangs.map(r => r[vide]))) continue;
      const x = g.xs[3 - vide] + sens * g.pas; if (x < g.pas * .3 || x > im.w - g.pas * .3) continue;
      const col = g.ys.map(y => lireCase(im, x, y, g.pas)); if (!bons(col)) continue;
      g.xs = g.xs.map(v => v + sens * g.pas); rangs = rangs.map((r, i) => (sens < 0 ? [col[i]].concat(r.slice(0, 3)) : r.slice(1).concat([col[i]]))); break;
    }
    const bandeaux = lus.filter((x, i) => bandes[i].y1 < g.ys[0] && Math.abs(bandes[i].x0 - g.xs[0] + .46 * g.pas) < g.pas * .15);
    // une rangée entière a pu échapper au repérage : on regarde juste au-dessus et juste en dessous
    const place = () => rangs.length + bandeaux.length < 4;
    if (!bandeaux.length) while (place() && g.ys[0] - g.haut > 0) { const r = lireRang(g.ys[0] - g.haut); if (bons(r) < 2) break; rangs.unshift(r); g.ys.unshift(g.ys[0] - g.haut); }
    while (place() && g.ys[g.ys.length - 1] + g.haut < im.h) { const y = g.ys[g.ys.length - 1] + g.haut, r = lireRang(y); if (bons(r) < 2) break; rangs.push(r); g.ys.push(y); }
    // un Pokémon n'est qu'une fois dans la grille : la lecture la plus nette le garde
    const cases = rangs.flat().map(c => c.filter(admis)), pris = new Map(bandeaux.flatMap(b => (b.ids || []).map(id => [id, -1])));
    cases.map((c, i) => [i, c[0] ? c[0].q : 9]).sort((a, b) => a[1] - b[1]).forEach(([i]) => { cases[i] = cases[i].filter(c => !pris.has(c.id)); if (cases[i][0]) pris.set(cases[i][0].id, i); });
    const lues = cases.filter(c => c[0]).length; if (lues < Math.max(3, cases.length * .6)) return null;
    return { cases: cases.map(c => (c[0] ? { id: c[0].id, q: c[0].q, doute: c[0].q > .22 || !!(c[1] && c[1].q - c[0].q < .07), autres: c.slice(1).map(x => x.id) } : null)), trouves: bandeaux.map(b => b.ids), sur: lues / cases.length };
  }

  // ---------- Voltorbe : un chiffre brouillé (une étoile du décor passe devant) se retrouve presque toujours avec les totaux ----------
  // Les lignes et les colonnes ont le même total de points et le même nombre de Voltorbe, et une vraie grille doit exister.
  // On garde la lecture la plus probable qui respecte tout ça ; on ne pose une question que si deux lectures se valent.
  const MARGE = 14;
  function trancherVoltorbe(g) {
    const cartes = g.doubts.filter(d => d.card !== undefined);
    const meilleures = j => {   // les totaux possibles, du plus probable au moins probable
      let etats = new Map([[0, [{ cout: 0, v: [] }]]]);
      for (const f of g.champs.filter(f => f.j === j)) {
        const c = f.c && f.c.length ? f.c : Array.from({ length: j ? 6 : 16 }, (_, val) => ({ val, cost: 25 })), suite = new Map();
        etats.forEach((l, ecart) => l.forEach(e => c.forEach(x => { const k = ecart + (f.k === 'rows' ? x.val : -x.val); if (!suite.has(k)) suite.set(k, []); suite.get(k).push({ cout: e.cout + x.cost, v: e.v.concat(x.val) }); })));
        suite.forEach((l, k) => suite.set(k, l.sort((a, b) => a.cout - b.cout).slice(0, 20))); etats = suite;
      }
      return etats.get(0) || [];
    };
    let jeux = [{ cout: 0, known: g.known }];
    cartes.slice(0, 3).forEach(d => { jeux = jeux.flatMap(k => d.options.map((v, i) => { const known = k.known.slice(); known[d.card] = v; return { cout: k.cout + (d.options.length > 2 ? 20 : i * 10), known }; })); });
    const P = meilleures(0), Q = meilleures(1), tout = [];
    for (const p of P) for (const q of Q) { let possible = true; for (let i = 0; i < 10 && possible; i++) possible = q.v[i] <= 5 && p.v[i] >= 5 - q.v[i] && p.v[i] <= 3 * (5 - q.v[i]); if (possible) for (const k of jeux) tout.push({ cout: p.cout + q.cout + k.cout, p: p.v, q: q.v, known: k.known }); }
    tout.sort((a, b) => a.cout - b.cout);
    const bons = []; let essais = 0;
    for (const t of tout) {
      if ((bons.length && t.cout > bons[0].cout + MARGE) || ++essais > 250) break;
      const rows = [0, 1, 2, 3, 4].map(n => [t.p[n], t.q[n]]), cols = [5, 6, 7, 8, 9].map(n => [t.p[n], t.q[n]]);
      if (root.Voltorbe.enumerate(rows, cols, t.known, 1).sols.length) bons.push({ cout: t.cout, rows, cols, known: t.known });
    }
    if (!bons.length) return g;
    const m = bons[0], doubts = [], retrouves = [], lu = g.champs.map(f => (f.c && f.c.length ? f.c[0].val : null)); let n = 0;
    for (const k of ['rows', 'cols']) for (let i = 0; i < 5; i++) for (const j of [0, 1]) { const options = [...new Set(bons.map(b => b[k][i][j]))]; if (options.length > 1) doubts.push({ k, idx: i, j, options }); else if (lu[n] !== m[k][i][j]) retrouves.push({ k, idx: i, j, v: m[k][i][j] }); n++; }
    cartes.forEach(d => { const options = [...new Set(bons.map(b => b.known[d.card]))]; if (options.length > 1 || cartes.length > 3) doubts.push({ card: d.card, options: options.length > 1 ? options : d.options }); });
    return { rows: m.rows, cols: m.cols, known: m.known, doubts, coherent: true, retrouves, ecart: bons[1] ? bons[1].cout - m.cout : 99 };
  }

  // Chaque lecteur rend { sur: 0 à 1, ... } : à quel point on reconnaît ce jeu, et ce qui a été lu
  const LECTEURS = {
    cartodle(im) {
      const O = root.LocalOcr, D = root.DATA; let vue = im.reduite, places = O.readCartodle(null, vue); if (!places.length) return { sur: 0 };
      if (places[0].h > 190) { const demie = moitie(vue), p = O.readCartodle(null, demie); if (p.length === places.length) { vue = demie; places = p; } }   // écran très fin : la moitié des pixels suffit
      const essais = [], doutes = [];
      for (const r of O.readCartodle(ocrad(), vue)) {
        const m = O.matchCartodleCard(D, r.text); if (!m.length || (places.plusieurs && m[0].cost > 7)) continue;
        const i = m[0].i; if (m[0].cost > 4.5 || (m[1] && m[1].cost - m[0].cost < 0.6)) doutes.push(i);
        essais.push({ card: i, fb: r.fb });
      }
      return { sur: essais.length ? 1 : 0, essais, doutes };
    },
    voltorbe(im) {
      let g = null; try { g = root.LocalOcr.readVoltorbe(im.entiere); } catch (e) { g = null; }
      if (!g) return { sur: 0 };
      if (g.champs) g = trancherVoltorbe(g);
      const lus = g.rows.concat(g.cols).flat().filter(x => x !== null && x !== undefined).length;
      return { sur: g.coherent ? 1 : lus / 20 * Math.max(0, 1 - g.doubts.length / 14), grille: g };
    },
    classeur(im) {
      const D = root.DATA, O = root.LocalOcr, C = decalque(); if (!especes) especes = D.species.map((s, i) => ({ id: i + 1, n: net(s[0]), types: s[2].map(t => D.types[t]), gen: s[1], root: s[5] }));
      if (C) {   // d'abord par décalque, avec la police du jeu ; à défaut, lettre par lettre
        let vue = im.reduite, places = O.readVoisins(null, vue, especes, true);
        // la police se compare à taille d'écran d'ordinateur, des cartes d'environ 112 points de large ; le nom imprimé sur l'image, lui, se lit au plus fin
        const milieu = l => l.sort((a, b) => a - b)[l.length >> 1], large = milieu(places.filter(x => x.geo).map(x => x.geo.w));
        // (un peu moins quand le texte est gros par rapport à la carte, pour garder des lettres d'une douzaine de points)
        const lettres = large > 145 ? milieu(places.filter(x => x.geo && x.geo.bandes.length).map(x => { const b = x.geo.bandes[x.geo.bandes.length - 1]; return b.y1 - b.y0 + 1; })) / .95 * 112 / large : 0;
        if (large > 145) { const p = reduire(im.entiere, (lettres > 12.5 ? Math.max(82, 112 * 11.5 / lettres) : 112) / large * im.reduite.w / im.entiere.w), l = O.readVoisins(null, p, especes, true); if (l.length >= places.length) { vue = p; places = l; } }
        const f = im.entiere.w / vue.w, lus = new Map(), nomLu = (c, s) => { if (!lus.has(c)) lus.set(c, nomsImprimes(im.entiere, { x0: c.x0 * f, y0: c.y0 * f, w: c.w * f }, Math.max(1, 5 / f))); return Math.min(1, ...lus.get(c).map(t => O.dist(t, s.n) / Math.max(t.length, s.n.length))); };
        const r = C.lireVoisins(vue, places, especes, nomLu), l = r ? r.res : [], n = l.filter(x => x.id).length;
        if (n > 5) {
          const flous = l.filter(x => (x.id ? !x.sure : n < 9 && !x.geo.deduite));   // pour les cartes hésitantes seulement, on demande aussi son avis à l'ancienne lecture
          if (flous.length) {
            const vus = O.readVoisins(ocrad(), vue, especes);
            flous.forEach(x => { const v = vus.find(v => v.id && v.geo.x0 === x.geo.x0 && v.geo.y0 === x.geo.y0); if (!v) return; if (!x.id) Object.assign(x, v, { sure: false }); else if (v.id === x.id) x.sure = true; else if (v.sure && x.alts.some(a => a.id === v.id)) Object.assign(x, { id: v.id, gen: v.gen, types: v.types, alts: v.alts, nameSure: v.nameSure }); });
          }
          return { sur: 1, res: l.filter(x => x.id) };
        }
      }
      const res = O.readVoisins(ocrad(), im.reduite, especes).filter(r => r.id);
      // sous une vraie carte des Voisins il y a toujours une génération ou une pastille de type ; dans une grille de Connexions, jamais
      return { sur: res.length > 11 ? .3 : Math.min(1, res.filter(x => x.gen || x.types.length).length / 9), res };
    },
    connexions(im) {
      if (!noms) noms = root.DATA.species.map((s, i) => ({ id: i + 1, n: net(s[0]), tiret: s[0].includes('-') }));
      const grille = grilleConnexions(im.reduite); if (grille) return { sur: Math.max(.6, grille.sur), grille };
      const compter = l => l.filter(x => x && x.score <= .2).length;
      const reglage = { fin: performance.now() + 7000, ech: im.tel ? 2 : 0 };
      let lus = root.LocalOcr.readNames(ocrad(), im.reduite, noms, 16, reglage), nets = compter(lus);
      if (nets < 12 && performance.now() < reglage.fin) { const clair = sansFondSombre(im.reduite), l = clair && root.LocalOcr.readNames(ocrad(), clair, noms, 16, reglage); if (l && compter(l) > nets) { lus = l; nets = compter(l); } }
      // Un texte quelconque « contient » toujours quelques noms lus de travers (écart proche de 0,3) : ce sont les noms bien lus qui font reconnaître le jeu
      return { sur: nets < 4 ? 0 : nets < 8 ? .1 : .35 + .65 * nets / 16, noms: lus };
    }
  };
  // Du plus rapide et du plus sûr au plus lent. Au-dessus de NET, c'est ce jeu. Sur la page d'un jeu, une capture difficile est acceptée dès MINI : mieux vaut corriger que tout retaper.
  const ORDRE = ['cartodle', 'voltorbe', 'classeur', 'connexions'];
  const NET = { cartodle: .5, voltorbe: .55, classeur: .75, connexions: .5 }, MINI = { cartodle: .5, voltorbe: .01, classeur: .2, connexions: .08 };
  function deviner(im, sauf) {
    let mieux = { sur: 0 };
    for (const j of ORDRE) {
      if (j === sauf) continue;
      const r = LECTEURS[j](im); r.jeu = j;
      if (r.sur >= NET[j]) return r;
      if (r.sur > mieux.sur && j !== 'voltorbe') mieux = r;
    }
    return mieux.sur >= .35 ? mieux : { sur: 0 };
  }
  // depuis : le jeu affiché. On le croit d'abord, mais une capture d'un autre jeu est reconnue quand même.
  function lire(im, depuis) {
    im = alleger(im); if (!LECTEURS[depuis]) return deviner(im);
    // Cartodle et Voltorbe se reconnaissent d'un coup d'œil : autant vérifier avant une lecture plus longue
    if (depuis === 'connexions' || depuis === 'classeur') for (const j of ['cartodle', 'voltorbe']) { const v = LECTEURS[j](im); if (v.sur > .95) return Object.assign(v, { jeu: j }); }
    if (depuis === 'connexions') { const v = LECTEURS.classeur(im); if (v.sur >= NET.classeur) return Object.assign(v, { jeu: 'classeur' }); }
    const r = Object.assign(LECTEURS[depuis](im), { jeu: depuis });
    if (r.sur >= NET[depuis]) return r;
    const autre = deviner(im, depuis);
    if (autre.sur > Math.max(r.sur, .45)) return autre;
    return r.sur >= MINI[depuis] ? r : { sur: 0 };
  }
  root.Lecteur = { lire, deviner, alleger, reduire, LECTEURS, chercherBandes, reperer, lireCase, trancherVoltorbe };
  if (fil) root.onmessage = async e => { const { n, im, depuis } = e.data; let r = null, erreur = null; await root.Decalque.preparer(); try { r = lire(im, depuis); } catch (x) { erreur = String(x && x.message || x); } root.postMessage({ n, r, erreur }); };
})(typeof window !== 'undefined' ? window : self);
