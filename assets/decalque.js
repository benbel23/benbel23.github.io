/* Lecture par décalque. Le jeu écrit tout dans une seule police, Geist : on redessine chaque texte possible à la bonne taille
   et on garde celui qui se superpose le mieux à la capture. Bien plus sûr que de déchiffrer les lettres une à une quand elles
   sont petites, ou quand une étoile du décor passe devant. Si la police ne se charge pas, l'ancienne lecture sert seule. */
(function (root) {
  'use strict';
  // GRAND : taille unique des dessins, réduits ensuite à la taille voulue. HORS : erreur maximale d'un pixel, une étoile ne compte pas plus.
  const GRAND = 44, HORS = .16, fil = typeof document === 'undefined';
  let essai = null, pret = false, g = null; const dessins = new Map(), largeurs = new Map();

  function preparer() {
    if (!essai) essai = (async () => {
      const adresse = fil ? new URL('fonts/geist.woff2', root.location.href).href : 'assets/fonts/geist.woff2';
      const f = new FontFace('GeistJeu', 'url("' + adresse + '")', { weight: '100 900' });
      await Promise.race([f.load(), new Promise((_, non) => setTimeout(() => non(new Error('police trop longue')), 5000))]);
      (fil ? root.fonts : document.fonts).add(f);
      const c = fil ? new OffscreenCanvas(2400, 320) : Object.assign(document.createElement('canvas'), { width: 2400, height: 320 });
      g = c.getContext('2d', { willReadFrequently: true }); pret = !!g; return pret;
    })().catch(() => false);
    return essai;
  }
  // style : la graisse, suivie au besoin de l'espacement des lettres (« 600 » ou « 600 .025 »)
  const regler = style => { const [graisse, espace] = String(style).split(' '); g.font = graisse + ' ' + GRAND + 'px GeistJeu'; g.letterSpacing = (espace || 0) * GRAND + 'px'; g.textRendering = 'geometricPrecision'; g.fontKerning = 'normal'; g.textBaseline = 'alphabetic'; };
  // Largeur d'un texte en pixels de la capture (elle est proportionnelle à la taille)
  function largeur(texte, taille, style) {
    const cle = style + texte; let l = largeurs.get(cle);
    if (l === undefined) { regler(style); l = g.measureText(texte).width / GRAND; largeurs.set(cle, l); }
    return l * taille;
  }
  // Un texte dessiné, sous forme de sommes cumulées : la valeur moyenne de n'importe quel rectangle se lit en quatre accès
  const MARGE = 8, HAUT = Math.ceil(GRAND * 1.02), H = HAUT + Math.ceil(GRAND * .3);
  function dessiner(texte, style) {
    const cle = style + texte; let D = dessins.get(cle); if (D) return D;
    const L = Math.min(2400, Math.ceil(largeur(texte, GRAND, style)) + 2 * MARGE);
    g.clearRect(0, 0, L, H); regler(style); g.fillStyle = '#fff'; g.fillText(texte, MARGE, HAUT);
    const d = g.getImageData(0, 0, L, H).data, S = new Int32Array((L + 1) * (H + 1));
    for (let y = 0, o = 3; y < H; y++) { let r = 0, b = (y + 1) * (L + 1) + 1, a = b - L - 1; for (let x = 0; x < L; x++, o += 4) { r += d[o]; S[b++] = S[a++] + r; } }
    D = { S, L }; if (dessins.size > 700) dessins.delete(dessins.keys().next().value); dessins.set(cle, D); return D;
  }

  const lumiere = (im, x, y) => { const i = (Math.min(im.h - 1, Math.max(0, y)) * im.w + Math.min(im.w - 1, Math.max(0, x))) * 4; return .299 * im.d[i] + .587 * im.d[i + 1] + .114 * im.d[i + 2]; };
  // Une zone de la capture, ramenée entre 0 (fond) et 1 (encre)
  function zone(im, x0, y0, x1, y1, fond, encre) {
    x0 = Math.floor(x0); y0 = Math.floor(y0); const w = Math.max(1, Math.ceil(x1) - x0), h = Math.max(1, Math.ceil(y1) - y0), v = new Float32Array(w * h); let tout = 0;
    for (let y = 0, a = 0; y < h; y++) for (let x = 0; x < w; x++, a++) { const q = Math.max(-.15, Math.min(1.15, (lumiere(im, x0 + x, y0 + y) - fond) / (encre - fond))); v[a] = q; tout += Math.min(q * q, HORS); }
    return { x0, y0, w, h, v, tout };
  }
  // Écart entre une zone et un texte de taille s dont la plume est posée en (x, y) de la capture, et l'encre du texte. seul : ne compter que l'emprise du texte.
  let encreVue = 1; const bords = new Int32Array(4096);
  function ecart(A, D, s, x, y, seul, max) {
    const k = GRAND / s, ox = (A.x0 - x) * k + MARGE, oy = (A.y0 - y) * k + HAUT, W = D.L + 1, S = D.S, v = A.v;   // le coin de la zone, en pixels du dessin
    const i0 = Math.max(0, Math.floor(-ox / k)), i1 = Math.min(A.w, Math.ceil((D.L - ox) / k)), j0 = Math.max(0, Math.floor(-oy / k)), j1 = Math.min(A.h, Math.ceil((H - oy) / k));
    for (let i = i0; i <= i1; i++) bords[i] = Math.round(ox + i * k);
    let e = seul ? 0 : A.tout, t2 = 0;
    for (let j = j0; j < j1; j++) {
      const a0 = Math.round(oy + j * k), a1 = Math.round(oy + j * k + k), Y0 = (a0 < 0 ? 0 : a0 > H ? H : a0) * W, Y1 = (a1 < 0 ? 0 : a1 > H ? H : a1) * W, hh = 255 * (a1 - a0); if (Y1 === Y0) continue;
      let a = j * A.w + i0, X = bords[i0], x0 = X < 0 ? 0 : X, g0 = S[Y1 + x0] - S[Y0 + x0];
      for (let i = i0; i < i1; i++, a++) {
        const X1 = bords[i + 1], x1 = X1 > D.L ? D.L : X1 < 0 ? 0 : X1, g1 = S[Y1 + x1] - S[Y0 + x1], t = (g1 - g0) / (hh * (X1 - X)), p = v[a], q = (p - t) * (p - t); g0 = g1; X = X1;
        t2 += t * t; e += q < HORS ? q : HORS; if (!seul) { const u = p * p; e -= u < HORS ? u : HORS; }
      }
      if (seul && e > max) break;
    }
    encreVue = t2 || 1; return e;
  }
  // La meilleure place d'un texte autour de (x, y) : d'abord au pas « gros », puis de plus en plus fin. r : part de l'encre qui ne se superpose pas.
  function caler(A, D, s, x, y, dx, dy, gros, fin, seul) {
    let e = 1e9, bx = x, by = y, n = 1;
    const voir = (X, Y) => { const q = ecart(A, D, s, X, Y, seul, e); if (q < e) { e = q; bx = X; by = Y; n = encreVue; } };
    for (let b = -dy; b <= dy + .01; b += gros) for (let a = -dx; a <= dx + .01; a += gros) voir(x + a, y + b);
    for (let p = gros / 2; p >= fin; p /= 2) { const cx = bx, cy = by; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) voir(cx + a * p, cy + b * p); }
    return { e, x: bx, y: by, n, r: e / n };
  }
  // Ressemblance d'un texte avec la capture, quelles que soient les couleurs du fond et des lettres : de 0 (rien à voir) à 1
  function ressemblance(im, D, s, x, y) {
    const k = GRAND / s, X0 = Math.floor(x) - 1, X1 = Math.ceil(x + (D.L - 2 * MARGE) / k) + 1, Y0 = Math.floor(y - .8 * s), Y1 = Math.ceil(y + .22 * s), W = D.L + 1, S = D.S;
    let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0; const ox = (X0 - x) * k + MARGE, oy = (Y0 - y) * k + HAUT, borne = (v, m) => (v < 0 ? 0 : v > m ? m : v);
    for (let j = 0; j < Y1 - Y0; j++) { const a0 = Math.round(oy + j * k), a1 = Math.round(oy + j * k + k), A0 = borne(a0, H) * W, A1 = borne(a1, H) * W;
      for (let i = 0; i < X1 - X0; i++) { const q0 = Math.round(ox + i * k), q1 = Math.round(ox + i * k + k), p0 = borne(q0, D.L), p1 = borne(q1, D.L), t = (S[A1 + p1] - S[A0 + p1] - S[A1 + p0] + S[A0 + p0]) / (255 * (a1 - a0) * (q1 - q0)), v = lumiere(im, X0 + i, Y0 + j); n++; a += t; b += v; aa += t * t; bb += v * v; ab += t * v; } }
    const va = aa - a * a / n, vb = bb - b * b / n; return vb < n * 30 ? 0 : Math.abs(ab - a * b / n) / Math.sqrt(va * vb);
  }
  const mediane = l => l.slice().sort((a, b) => a - b)[l.length >> 1];
  // Les tons d'une zone, du plus sombre (0) au plus clair (1)
  function gris(im, x0, y0, x1, y1) { const t = []; for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) t.push(lumiere(im, x, y)); t.sort((a, b) => a - b); return q => t[Math.min(t.length - 1, Math.floor(q * t.length))]; }
  // Couleurs des types : celles relevées dans le jeu, puis les couleurs habituelles. Une pastille porte le nom ET la couleur de son type.
  const TEINTES = { Sol: [[198, 165, 85], [226, 191, 101]], Roche: [[172, 152, 50], [182, 161, 54]], Eau: [[98, 136, 220], [99, 144, 240]], Spectre: [[122, 96, 159], [115, 87, 151]], Dragon: [[114, 63, 232], [111, 53, 252]], Vol: [[145, 125, 214], [169, 143, 243]],
    Feu: [[209, 113, 42], [238, 129, 48]], Glace: [[138, 204, 201], [150, 217, 214]], Normal: [[168, 167, 122]], 'Électrik': [[240, 200, 45], [247, 208, 44]], Plante: [[110, 190, 70], [122, 199, 76]], Combat: [[200, 50, 45], [194, 46, 40]],
    Poison: [[163, 62, 161]], Psy: [[240, 85, 135], [249, 85, 135]], Insecte: [[166, 185, 26]], 'Ténèbres': [[112, 87, 70]], Acier: [[170, 172, 196], [183, 183, 206]], 'Fée': [[214, 133, 173]] };
  // La couleur du fond autour d'un texte : la médiane juste au-dessus et juste en dessous des petites lettres
  function fondAutour(im, x, y, av, s) {
    const l = [[], [], []]; for (const Y of [Math.round(y - .86 * s), Math.round(y + .1 * s)]) for (let X = Math.round(x); X < x + av; X++) { const i = (Math.min(im.h - 1, Math.max(0, Y)) * im.w + Math.min(im.w - 1, Math.max(0, X))) * 4; for (let c = 0; c < 3; c++) l[c].push(im.d[i + c]); }
    return l.map(mediane);
  }
  const proche = (r, v, b, t) => { for (const c of TEINTES[t]) { const x = r - c[0], y = v - c[1], z = b - c[2]; if (x * x + y * y + z * z < 2300) return true; } return false; };
  const loin = (a, t) => Math.min(...TEINTES[t].map(b => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));

  // ---------- Les Voisins : « lignée X », « Gén. N » et les pastilles de type sous chaque carte ----------
  // reperes : la place des cartes, des lignes de texte et de la pastille blanche (LocalOcr.readVoisins). nomLu(repère, espèce) : écart avec le nom imprimé sur la carte, de 0 à 1.
  // Rend la même chose que LocalOcr.readVoisins, ou null si le décalque ne prend pas.
  let racines = null;
  function lireVoisins(im, reperes, especes, nomLu) {
    if (!pret) return null;
    const cartes = reperes.filter(r => r.geo && r.geo.bandes.length).map(r => ({ c: r.geo, vus: r.types || [], centre: r.geo.x0 + r.geo.w / 2 })); if (cartes.length < 4) return null;
    if (!racines) { racines = new Map(); especes.forEach(s => { if (!racines.has(s.root)) racines.set(s.root, { nom: root.DATA.species[s.root - 1][0], membres: [] }); racines.get(s.root).membres.push(s); }); racines = [...racines.values()]; }
    // Les colonnes sont régulières : une étoile collée au bord d'une carte ne déplace plus son centre
    const L = mediane(cartes.map(k => k.c.w)), xs = cartes.map(k => k.centre).sort((a, b) => a - b), gauche = xs[0], ecarts = xs.slice(1).map((x, i) => x - xs[i]).filter(d => d > L * .8);
    const pas0 = ecarts.length ? Math.min(...ecarts) : 0, col = x => (pas0 ? Math.round((x - gauche) / pas0) : 0), pentes = []; for (const a of cartes) for (const b of cartes) if (col(b.centre) > col(a.centre)) pentes.push((b.centre - a.centre) / (col(b.centre) - col(a.centre)));
    const pas = pentes.length ? mediane(pentes) : 0, origine = mediane(cartes.map(k => k.centre - col(k.centre) * pas)); cartes.forEach(k => { const x = origine + col(k.centre) * pas; k.milieu = Math.abs(x - k.centre) < L * .1 ? x : k.centre; k.sommet = Math.min(...cartes.filter(o => Math.abs(o.c.y0 - k.c.y0) < L * .2).map(o => o.c.y0)); });   // une carte à bord sombre paraît commencer plus bas que ses voisines

    // 1) La taille et la graisse de « lignée » : c'est le même mot sous les neuf cartes
    const dernier = k => k.c.bandes[k.c.bandes.length - 1], tons = cartes.map(k => gris(im, k.c.x0, dernier(k).y0 - 1, k.c.x0 + k.c.w, dernier(k).y1 + 2)), fond = Math.min(90, mediane(tons.map(t => t(.4)))), encre = Math.max(150, mediane(tons.map(t => t(.99))));
    const blanc = (k, y0, y1) => zone(im, k.c.x0 - 2, y0, k.c.x0 + k.c.w + 2, y1, fond, encre);
    // la vraie hauteur d'une ligne, lettres pâles comprises : les rangées qui touchent son milieu et où il reste de l'encre
    cartes.forEach(k => { k.places = k.c.bandes.slice(-3).reverse().map(l => {
      const A = blanc(k, l.y0 - 5, l.y1 + 6), plein = j => { let n = 0; for (let i = 0; i < A.w; i++) if (A.v[j * A.w + i] > .38) n++; return n > 1; }; let a = Math.round((l.y0 + l.y1) / 2) - A.y0, b = a; while (a > 0 && plein(a - 1)) a--; while (b < A.h - 1 && plein(b + 1)) b++;
      return { bas: A.y0 + b + 1, h: b - a + 1, A };
    }); });
    const h0 = mediane(cartes.map(k => k.places[0].h)); cartes.forEach(k => { k.places = k.places.filter(p => p.h > h0 * .6 && p.h < h0 * 1.7); });
    const temoins = cartes.filter(k => k.places.length).sort((a, b) => Math.abs(a.places[0].h - h0) - Math.abs(b.places[0].h - h0)).slice(0, 5); if (temoins.length < 3) return null;
    const debut = performance.now(), tard = ms => performance.now() - debut > ms;      // une image qui résiste ne doit pas faire attendre : l'ancienne lecture prend le relais
    let mot = 'lignée'; const texte = R => mot + ' ' + R.nom, moyenne = l => l.reduce((a, c) => a + Math.min(1, c.r), 0) / l.length;
    const chercher = (k, s, w) => { const D = dessiner(mot, w), a = k.c.x0 - 1, b = k.milieu - largeur(mot + ' M', s, w) / 2 + 2; let m = null;
      for (const p of k.places) { const c = caler(p.A, D, s, (a + b) / 2, p.bas - .21 * s, (b - a) / 2, 3, 1, .25, true); if (!m || c.r < m.r) m = Object.assign(c, { A: p.A }); if (m.r < .3) break; } return m; };
    const affiner = (k, s, w) => Object.assign(caler(k.debut.A, dessiner(mot, w), s, k.debut.x, k.debut.y, .5, .5, .5, .25, true), { A: k.debut.A });
    let m = null, garde = null, approche = 9;
    const essayer = (s, w) => { const l = temoins.map(k => affiner(k, s, w)), r = moyenne(l); if (r < m.r) { m = { r, s, w }; temoins.forEach((k, i) => { k.debut = l[i]; }); return true; } return false; };

    // 2) Sous chaque carte, la lignée qui se superpose le mieux. Le texte est centré : son début donne sa longueur, ce qui écarte presque toutes les autres.
    const lire = (k, large) => {
      if (!k.debut) k.debut = chercher(k, m.s, m.w); if (!k.debut) return k.lignees = [];
      const d = k.debut, A = blanc(k, d.y - .95 * m.s, d.y + .32 * m.s), l = [];
      for (const R of racines) { if (Math.abs(d.x + largeur(texte(R), m.s, m.w) / 2 - k.milieu) < large) l.push(Object.assign(caler(A, dessiner(texte(R), m.w), m.s, d.x, d.y, .5, 0, .5, 1), { R, A })); }
      return k.lignees = l.sort((a, b) => a.e - b.e).slice(0, 12);
    };
    const reprendre = l => l.map(c => Object.assign(caler(c.A, dessiner(texte(c.R), m.w), m.s, c.x, c.y, .5, .5, .5, .125), { R: c.R, A: c.A })).sort((a, b) => a.e - b.e);
    // Un essai complet à partir d'une taille : rend l'avance de la meilleure lignée sur la suivante, 1 si rien ne va
    const essai = d => {
      m = { r: d.r, s: d.s, w: d.w }; mot = 'lignée'; cartes.forEach(k => { k.debut = null; k.lignees = []; }); temoins.forEach((k, i) => { k.debut = d.l[i]; });
      const poids = p => d.w.replace('600', p);
      for (const f of [.965, 1.035]) if (essayer(m.s * f, m.w)) break;
      for (const p of ['500', '700', '400', '800']) essayer(m.s, poids(p));
      for (const p of [.018, .009]) for (const f of [1 - p, 1 + p]) if (essayer(m.s * f, m.w)) break;
      approche = Math.min(approche, m.r); if (m.r > .15) return 1;   // le mot n'est pas écrit là, ou pas dans cette police
      // la longueur des textes entiers donne la taille au millième près
      const surs = temoins.slice(0, 4).filter(k => lire(k, 1 + .016 * k.c.w).length && k.lignees[0].r < .45); if (surs.length < 2) return 1;
      surs.forEach(k => k.lignees.forEach(c => { c.cx = c.x + largeur(texte(c.R), m.s, m.w) / 2; }));
      const total = (s, w, mou) => surs.reduce((a, k) => a + Math.min(...k.lignees.slice(0, 3).map(c => caler(c.A, dessiner(texte(c.R), w), s, c.cx - largeur(texte(c.R), s, w) / 2, c.y, mou ? .3 * s : .5, 0, .5, .25).r)), 0) / surs.length;
      let q = total(m.s, m.w); const ajuster = pas => { for (const p of pas) for (let tours = 0; tours < 4; tours++) { const plus = total(m.s * (1 + p), m.w), moins = total(m.s * (1 - p), m.w); if (Math.min(plus, moins) >= q) break; q = Math.min(plus, moins); m.s *= plus < moins ? 1 + p : 1 - p; } };
      ajuster([.016, .008]);
      // « Lignée » avec une majuscule, lettres un peu espacées ou serrées : retenu seulement si ça colle nettement mieux
      if (q > .035) {
        const lettres = m.w.split(' ')[0], mot0 = mot, l0 = largeur(texte(surs[0].lignees[0].R), m.s, m.w); let mieux = { q: q * .88 };
        for (const essaye of [mot0, mot0 === 'lignée' ? 'Lignée' : 'lignée']) for (const e of ['', ' .025', ' .05', ' -.02']) {
          const w = lettres + e; if (essaye === mot0 && w === m.w) continue; mot = mot0; const s0 = l0 / largeur(texte(surs[0].lignees[0].R), 1, w); mot = essaye;
          for (const f of [1, .984, 1.016]) { const r = total(s0 * f, w, essaye !== mot0); if (r < mieux.q) mieux = { q: r, s: s0 * f, w, mot: essaye }; }
        }
        mot = mot0; if (mieux.s) { mot = mieux.mot; q = mieux.q; m = { r: m.r, s: mieux.s, w: mieux.w }; surs.forEach(k => { k.debut = null; lire(k, 1 + .016 * k.c.w); k.lignees.forEach(c => { c.cx = c.x + largeur(texte(c.R), m.s, m.w) / 2; }); }); q = total(m.s, m.w); ajuster([.016, .008]); }
      }
      ajuster([.004]);
      if (q > .3) return 1;
      cartes.forEach(k => { k.debut = null; k.lignees = reprendre(lire(k, 1.6)); });
      // Une superposition nettement moins bonne que sous les autres cartes : une étoile a trompé le repérage. On repart du centre de la carte, avec toutes les lignées.
      const usuel = mediane(cartes.filter(k => k.lignees[0]).map(k => k.lignees[0].r)), decalages = cartes.filter(k => k.lignees[0] && k.lignees[0].r < usuel * 1.6 + .02).map(k => k.lignees[0].y - k.sommet);
      const suspects = cartes.filter(k => !(k.lignees[0] && k.lignees[0].r < usuel * 1.8 + .03)); if (suspects.length > 4) return 1;   // plus de quatre cartes ratées : ce n'est pas la bonne taille
      suspects.forEach(k => {
        const ys = decalages.concat(k.places.map(p => p.bas - .21 * m.s - k.sommet)).sort((a, b) => a - b).filter((y, i, t) => !i || y - t[i - 1] > 1.2).slice(0, 5), l = k.lignees.slice();
        for (const dy of ys) { if (tard(11000)) break; const y = k.sommet + dy, A = blanc(k, y - .95 * m.s - 2, y + .32 * m.s + 2); for (const R of racines) l.push(Object.assign(caler(A, dessiner(texte(R), m.w), m.s, k.milieu - largeur(texte(R), m.s, m.w) / 2, y, 3, 2, 1, 1), { R, A })); }
        l.sort((a, b) => a.r - b.r); const vus = new Set(); k.lignees = reprendre(l.filter(c => !vus.has(c.R) && vus.add(c.R)).slice(0, 12));
      });
      return mediane(cartes.filter(k => k.lignees[1]).map(k => k.lignees[0].e / k.lignees[1].e).concat(1));
    };
    // Lettres normales d'abord, puis un peu espacées ou serrées si rien ne se superpose
    for (const espace of ['', ' .025', ' .05', ' -.02']) {
      const departs = [], partir = f => { const s = h0 / .95 * f, w = '600' + espace, l = temoins.map(k => chercher(k, s, w)); departs.push({ f, s, w, l, r: moyenne(l) }); departs.sort((a, b) => a.r - b.r); return departs[0].r; };
      if (partir(1) > .95) return null; [.93, 1.07, .87, 1.14].forEach(partir);
      for (let f = 1.21; f < 1.6 && departs[0].f > f - .1; f += .07) partir(f);   // sur un texte minuscule, le haut et le bas des lettres sont trop pâles pour être vus : il est plus grand qu'il n'en a l'air
      for (const d of departs.slice(0, espace ? 2 : 3)) { if (garde && tard(7000)) break; const rapport = essai(d); if (rapport < (garde ? garde.rapport : 1)) garde = { rapport, m, mot, l: cartes.map(k => k.lignees) }; if (rapport < .6) break; }
      if ((garde && garde.rapport < .6) || approche > .22 || tard(7000)) break;
    }
    // La bonne police, à la bonne taille, se reconnaît à son avance : la vraie lignée colle deux fois mieux que la suivante
    if (!garde || garde.rapport > .66) return null;   // le jeu a changé de police, l'image est trop abîmée, ou ce ne sont pas les Voisins
    m = garde.m; mot = garde.mot; cartes.forEach((k, i) => { k.lignees = garde.l[i]; });
    // Deux cartes sur la même étiquette : l'une des deux n'existe pas. Et le jeu n'a jamais plus de neuf cartes.
    const note = k => (k.lignees[0] ? k.lignees[0].r + (k.c.deduite ? .02 : 0) : 9), vraies = cartes.slice().sort((a, b) => note(a) - note(b)).filter((k, i, t) => k.lignees[0] && k.lignees[0].r < .28 && !t.slice(0, i).some(o => Math.abs(o.lignees[0].x - k.lignees[0].x) < L * .4 && Math.abs(o.lignees[0].y - k.lignees[0].y) < L * .3)).slice(0, 9);
    cartes.forEach(k => { if (!vraies.includes(k)) k.lignees = []; });

    // 3) « Gén. N », en sombre sur la pastille blanche
    const pil = cartes.filter(k => k.c.gen); let p = { r: 9 };
    if (pil.length) {
      const tons = pil.map(k => gris(im, k.c.gen.x0 + k.c.gen.h / 3, k.c.gen.y0 + 1, k.c.gen.x0 + k.c.gen.w - k.c.gen.h / 3, k.c.gen.y0 + k.c.gen.h - 1)), papier = mediane(tons.map(t => t(.75))), noir = Math.min(110, mediane(tons.map(t => t(.02))));
      pil.forEach(k => { k.G = zone(im, k.c.gen.x0 - 2, k.c.gen.y0 - 2, k.c.gen.x0 + k.c.gen.w + 2, k.c.gen.y0 + k.c.gen.h + 2, papier, noir); });
      const h = mediane(pil.map(k => k.c.gen.h)), l = mediane(pil.map(k => k.c.gen.w)), T = pil.slice(0, 4), poser = (k, t, s, w, long) => caler(k.G, dessiner(t, w), s, k.c.gen.x0 + k.c.gen.w / 2 - largeur(long || t, s, w) / 2, k.c.gen.y0 + k.c.gen.h / 2 + .355 * s, 2, 2, 1, .25, true);
      const essai = (s, w, mot) => { if (largeur(mot + ' 4', s, w) > l * .98) return; const r = T.reduce((a, k) => a + Math.min(1.5, poser(k, mot, s, w, mot + ' 5').r), 0) / T.length; if (r < p.r * (p.mot && mot !== p.mot ? .7 : 1)) p = { r, s, w, mot }; };   // une autre écriture ne l'emporte que si elle colle nettement mieux
      for (let f = .5; f <= .86; f += .06) essai(h * f, '700', 'Gén.');
      if (p.s) { for (const f of [.97, 1.03]) essai(p.s * f, p.w, p.mot); for (const w of ['600', '800', '500']) essai(p.s, w, p.mot); for (const f of [.985, 1.015]) essai(p.s * f, p.w, p.mot); }
      const chiffres = (k, mot) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => Object.assign(poser(k, mot + ' ' + n, p.s, p.w), { n })).sort((a, b) => a.e - b.e);
      // l'écriture exacte se juge sur le texte entier, chiffre compris
      if (p.s) { const juger = mot => T.reduce((a, k) => a + chiffres(k, mot)[0].r, 0) / T.length; let r = juger(p.mot); if (r > .06) for (const mot of ['Gén', 'Gen.', 'Gen', 'GÉN.', 'gén.']) { const q = juger(mot); if (q < r * .8) { r = q; p.mot = mot; } } p.r = Math.min(p.r, r); }
      if (p.r < .5) pil.forEach(k => { k.gens = chiffres(k, p.mot); });
    }

    // 4) Le nom du type sur chaque pastille : à la même hauteur que « Gén. », ou une rangée au-dessus
    const typeVu = (k, t) => {
      k.t = k.t || {}; if (k.t[t] !== undefined) return k.t[t];
      if (!k.gens) return k.t[t] = k.vus.includes(t) ? .9 : .4;
      const D = dessiner(t, p.w), av = largeur(t, p.s, p.w), y = k.gens[0].y, c = k.c.gen, g0 = k.c.x0 - 2, g1 = k.c.x0 + k.c.w + 2, h0 = Math.floor(y - 1.45 * c.h - .8 * p.s), h1 = Math.ceil(y + .2 * p.s);
      let r = 0, bx = 0, by = 0, n = 0, x0 = 1e9, x1 = 0, y0 = 1e9, y1 = 0;
      // la couleur du type d'abord : sans elle, inutile de chercher son nom
      for (let Y = Math.max(0, h0); Y < Math.min(im.h, h1); Y++) for (let X = Math.max(0, g0); X < Math.min(im.w, g1); X++) { const i = (Y * im.w + X) * 4; if (proche(im.d[i], im.d[i + 1], im.d[i + 2], t)) { n++; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; } }
      if (n < .45 * p.s * p.s) return k.t[t] = 0;
      const voir = (X, Y) => { let v = ressemblance(im, D, p.s, X, Y); if (v < .5 || v <= r) return; v *= Math.min(1, Math.max(.3, 1.6 - loin(fondAutour(im, X, Y, av, p.s), t) / 100)); if (v > r) { r = v; bx = X; by = Y; } }, fin = Math.min(x1 + 2, g1) - av;
      if (y1 > y - .5 * p.s) for (let x = Math.max(g0, x0 - 1); x <= Math.min(fin, c.x0 - av); x++) voir(x, y);
      if (r < .75) for (let b = Math.floor(c.h * 1.02); b <= Math.ceil(c.h * 1.4) + 1; b++) if (y - b > y0 && y - b - .7 * p.s < y1) for (let x = Math.max(g0, x0 - 1); x <= fin; x++) voir(x, y - b);
      if (r > .4) for (const pas of [.5, .25]) { const X = bx, Y = by; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) voir(X + i * pas, Y + j * pas); }
      return k.t[t] = r;
    };

    // 5) On recoupe : parmi les Pokémon des lignées plausibles, celui dont la génération et les types collent le mieux
    const signe = s => s.types.slice().sort().join('/') + s.gen, u = Math.max(1, m.s * m.s / 100), up = p.s ? Math.max(1, p.s * p.s / 100) : 1;
    return { taille: m, pastille: p, cartes, res: cartes.map(k => {
      if (!k.lignees.length) return { id: null, geo: k.c };
      const l0 = k.lignees[0].e, g0 = k.gens ? k.gens[0].e : 0, plausibles = k.lignees.filter(c => c.e < l0 + 5 * u), tousTypes = [...new Set(plausibles.flatMap(c => c.R.membres.flatMap(s => s.types)))];
      const notes = [];
      for (const c of plausibles) for (const s of c.R.membres) {
        const cg = k.gens ? Math.min(6, 2 * (k.gens.find(x => x.n === s.gen).e - g0) / up) : 0, ct = tousTypes.reduce((a, t) => { const v = typeVu(k, t); return a + (s.types.includes(t) ? 4 * Math.max(0, .85 - v) : 4 * Math.max(0, v - .7)); }, 0);
        notes.push({ s, cout: 1.5 * (c.e - l0) / u + cg + ct, r: c.r });
      }
      notes.sort((a, b) => a.cout - b.cout); let b = notes[0]; const vus = new Set([signe(b.s)]), alts = [];
      // même lignée, mêmes types, même génération : pour le rangement c'est pareil, mais autant afficher le nom imprimé sur la carte s'il est lisible
      const jumeaux = notes.filter(x => signe(x.s) === signe(b.s) && x.s.root === b.s.root); let net = jumeaux.length === 1;
      if (!net) { jumeaux.forEach(x => { x.nom = nomLu(k.c, x.s); }); const l = jumeaux.slice().sort((a, b) => a.nom - b.nom); if (l[0].nom <= .7 && l[1].nom - l[0].nom > .03) { b = l[0]; net = b.nom <= .35; } }
      for (const x of notes) { const c = signe(x.s); if (vus.has(c)) continue; vus.add(c); alts.push({ id: x.s.id, delta: x.cout - b.cout }); if (alts.length > 3) break; }
      const suivant = alts[0] ? alts[0].delta : 9;
      return { id: b.s.id, sure: suivant > .8 && (!k.lignees[1] || k.lignees[0].e < .85 * k.lignees[1].e), nameSure: net, gen: b.s.gen, types: b.s.types, lineageScore: b.r, alts, geo: k.c };
    }) };
  }

  // ---------- Connexions : un nom centré en bas de chaque carte ----------
  let reglage = null, tous = null;   // reglage : { s : taille, w : graisse, dy : de la hauteur du nom à celle de la plume, r : écart habituel, pas }
  const nomDe = id => root.DATA.species[id - 1][0];
  // La bande du nom, clair sur sombre ou l'inverse quand la carte est sélectionnée
  function bande(im, cx, cy, pas) {
    const x0 = Math.floor(cx - .44 * pas), x1 = Math.ceil(cx + .44 * pas), y0 = Math.floor(cy - .08 * pas), y1 = Math.ceil(cy + .08 * pas), t = []; if (x1 - x0 < 20 || y1 - y0 < 7) return null;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) t.push(lumiere(im, x, y)); t.sort((a, b) => a - b);
    const fond = t[t.length >> 1], clair = t[Math.floor(t.length * .98)], sombre = t[Math.floor(t.length * .02)], encre = clair - fond > fond - sombre ? clair : sombre; if (Math.abs(encre - fond) < 45) return null;
    return zone(im, x0, y0, x1, y1, fond, encre);
  }
  // Taille, graisse et hauteur des noms, réglées sur ceux qui sont déjà bien lus. Le réglage ne se fait qu'au premier nom hésitant.
  let aRegler = null; function modeles(vus, pas) { reglage = null; aRegler = vus && { vus, pas }; }   // vus : [{ id, x, y, score }]
  function reglerNoms(im, k) {   // k : de combien l'image a été réduite depuis le repérage
    if (reglage || !aRegler || !pret) return !!reglage; const vus = aRegler.vus.map(t => ({ id: t.id, score: t.score, x: t.x / k, y: t.y / k })), pas = aRegler.pas / k; aRegler = null;
    const T = vus.filter(t => t.score <= .12 && nomDe(t.id).length > 4).sort((a, b) => a.score - b.score).slice(0, 5).map(t => ({ t, nom: nomDe(t.id), A: bande(im, t.x, t.y, pas) })).filter(k => k.A); if (T.length < 2) return false;
    let m = { r: 9 }; const essayer = (s, w, dy, gros) => { const l = T.map(k => caler(k.A, dessiner(k.nom, w), s, k.t.x - largeur(k.nom, s, w) / 2, k.t.y + dy, 2, gros ? .035 * pas : 1, 1, .25)), r = mediane(l.map(c => c.r)); if (r < m.r) m = { r, s, w, dy: mediane(l.map((c, i) => c.y - T[i].t.y)) }; };
    for (let s = .065 * pas; s < .15 * pas; s *= 1.05) essayer(s, 700, .3 * s, true); if (m.r > .4) return false;
    for (const p of [.02, .01, .005]) for (const f of [1 - p, 1 + p]) essayer(m.s * f, m.w, m.dy);
    for (const w of [600, 800]) essayer(m.s, w, m.dy); if (m.r > .085) return false;   // une autre police : l'autre lecture se débrouille seule
    reglage = Object.assign(m, { pas }); return true;
  }
  // Le nom d'une carte. proposes : les noms que l'autre lecture envisage, du plus probable au moins probable. Rend { id, sur } ou null si rien ne se superpose vraiment.
  function lireNom(im, cx, cy, proposes) {
    if (!reglage) return null; const { s, w, dy, pas } = reglage, A = bande(im, cx, cy, pas); if (!A) return null;
    const p = Math.max(1, s / 14), bon = .08 + 1.5 * reglage.r, avance = l => (l[1] ? l[0].e / l[1].e : 0), poser = (id, y, dx, dy, gros, fin) => { const t = nomDe(id); return Object.assign(caler(A, dessiner(t, w), s, cx - largeur(t, s, w) / 2, y, dx, dy, gros, fin), { id }); };
    // la hauteur exacte de la ligne d'abord, avec les noms les plus probables
    const h = proposes.slice(0, 3).map(id => poser(id, cy + dy, .22 * s, .22 * s, p, .25)).sort((a, b) => a.e - b.e)[0], y = h ? h.y : cy + dy;
    const classer = ids => ids.map(id => poser(id, y, .22 * s, 0, p, .5)).sort((a, b) => a.e - b.e).slice(0, 6).map(c => Object.assign(caler(A, dessiner(nomDe(c.id), w), s, c.x, c.y, .5, .5, .5, .125), { id: c.id })).sort((a, b) => a.e - b.e);
    let l = proposes.length ? classer(proposes) : []; if (l.length && l[0].r < bon && avance(l) < .9) return { id: l[0].id, sur: true };
    // rien de net parmi ces noms : on essaie tous ceux qui ont la bonne longueur. Le nom est centré, donc un seul de ses deux bouts suffit si une étoile touche l'autre.
    let g = A.w, d = -1; for (let x = 0; x < A.w; x++) for (let j = 0; j < A.h; j++) if (A.v[j * A.w + x] > .5) { if (x < g) g = x; if (x > d) d = x; }
    const larges = [d - g + 1, 2 * (cx - A.x0 - g), 2 * (d + 1 - cx + A.x0)], tol = 1.5 + .12 * s;
    if (!tous) tous = root.DATA.species.map((_, i) => i + 1);
    l = classer(tous.filter(id => { const av = largeur(nomDe(id), s, w) - .07 * s; return larges.some(v => Math.abs(av - v) < tol); }).concat(l.map(c => c.id)).filter((id, i, t) => t.indexOf(id) === i));
    return l.length && l[0].r < bon && avance(l) < .8 ? { id: l[0].id, sur: true } : null;
  }

  root.Decalque = { preparer, pret: () => pret, largeur, dessiner, zone, ecart, caler, ressemblance, lireVoisins, modeles, reglerNoms, lireNom };
})(typeof window !== 'undefined' ? window : self);
