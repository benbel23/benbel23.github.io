/* Coup de pouce HoloPocket : l'interface.
   Les calculs sont dans moteur.js, la lecture des captures dans lecture.js, les données dans donnees.js.
   Ce qui brille à l'écran est toujours le prochain geste conseillé. */
(function () {
  'use strict';
  const H = window.Helper, D = window.DATA, V = window.Voltorbe;
  const VERSION = document.currentScript && document.currentScript.src ? new URL(document.currentScript.src).search : '';   // « ?v=… » : évite de mélanger deux versions en cache
  H.init(D);

  // =====================================================================
  // Petits outils
  // =====================================================================
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  // Espaces insécables devant « : ; ? ! % € » et à l'intérieur des guillemets
  const typo = t => String(t).replace(/ ([:;?!»%€])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = typo(v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat(Infinity).forEach(k => { if (k == null || k === false || k === '') return; e.append(k.nodeType ? k : document.createTextNode(typo(k))); });
    return e;
  }
  function svg(id, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); u.setAttribute('href', '#' + id); s.append(u); return s;
  }
  const eclat = () => el('span', { class: 'eclat' });
  const nombre = n => n.toLocaleString('fr-FR').replace(/\u202f/g, '\u00a0');
  const plural = (n, un, plusieurs) => nombre(n) + ' ' + (n > 1 ? plusieurs : un);
  const enumere = l => (l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' et ' + l[l.length - 1]);
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  const attendre = ms => new Promise(r => setTimeout(r, ms));
  const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const jourLisible = j => { const [a, m, d] = j.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); };
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const tactile = matchMedia('(hover: none), (pointer: coarse)'), petit = matchMedia('(max-width: 860px)');   // mêmes seuils que style.css
  const COLLE = () => (tactile.matches ? 'Montre' : 'Colle');
  const iphone = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const enHaut = () => window.scrollTo({ top: 0, behavior: calme.matches ? 'auto' : 'smooth' });
  const copie = o => JSON.parse(JSON.stringify(o));

  let avisMinuteur = 0;
  function avis(texte, action, faire) {
    const a = $('#avis'); a.textContent = ''; a.append(el('span', { text: texte }));
    if (action) a.append(el('button', { class: 'lien', type: 'button', onclick: () => { a.hidden = true; faire(); } }, action));
    a.hidden = false; clearTimeout(avisMinuteur); avisMinuteur = setTimeout(() => { a.hidden = true; }, action ? 9000 : 4500);
  }
  const alerte = (titre, texte, ...suite) => el('div', { class: 'alerte' }, titre ? el('h3', { text: titre }) : null, texte ? el('p', { text: texte }) : null, suite);

  // =====================================================================
  // Parties enregistrées dans ce navigateur (mêmes clés que l'ancienne version)
  // =====================================================================
  const CLE = 'holopocket-aide-v2', CLE_VB = 'voltorbe-assistant-v1';
  const NEUF = {
    cd: () => ({ hist: [], tmax: 30 }), cx: () => ({ text: '' }), cl: () => ({ text: '' }), mm: () => ({ hist: [], cur: [], b: 0, w: 0 }),
    vb: () => ({ rows: Array.from({ length: 5 }, () => [null, null]), cols: Array.from({ length: 5 }, () => [null, null]), known: new Array(25).fill(0), doubts: [] })
  };
  const S = {}; Object.keys(NEUF).forEach(k => { S[k] = NEUF[k](); });
  const reel = {};            // vraie partie mise de côté pendant un exemple
  try {
    let g = JSON.parse(localStorage.getItem(CLE) || 'null');
    if (!g) { g = JSON.parse(localStorage.getItem('holopocket-aide-v1') || 'null'); if (g) delete g.cd; }
    if (g) for (const k of ['cd', 'cx', 'cl', 'mm']) if (g[k]) S[k] = Object.assign(S[k], g[k]);
    S.cd.hist = (S.cd.hist || []).map(h => Object.assign({ card: h.k != null ? H.cardIndex(h.k) : null, fb: h.fb }, h.neuf ? { neuf: true } : {})).filter(h => h.card != null && h.fb);
  } catch (e) { S.cd = NEUF.cd(); }
  try { const v = JSON.parse(localStorage.getItem(CLE_VB) || 'null'); if (v && Array.isArray(v.known) && v.known.length === 25) S.vb = Object.assign(NEUF.vb(), v); } catch (e) { /* rien à reprendre */ }
  function enregistrer() {
    const v = k => reel[k] || S[k];
    try {
      const cd = Object.assign({}, v('cd'), { hist: v('cd').hist.map(h => ({ k: H.cardKey(h.card), fb: h.fb, neuf: h.neuf })) });
      localStorage.setItem(CLE, JSON.stringify({ cd, cx: v('cx'), cl: v('cl'), mm: v('mm') }));
      localStorage.setItem(CLE_VB, JSON.stringify(v('vb')));
    } catch (e) { /* stockage indisponible : la partie vit dans la page */ }
  }
  // À appeler après chaque changement d'une partie : note le jour, enregistre, redessine
  function change(k) { S[k].jour = aujourdhui(); enregistrer(); dessiner[k](); }
  const enCours = {
    cd: () => S.cd.hist.length, cx: () => !!S.cx.text.trim(), cl: () => !!S.cl.text.trim(), mm: () => S.mm.hist.length,
    vb: () => S.vb.known.some(Boolean) || S.vb.rows.concat(S.vb.cols).some(p => p[0] != null || p[1] != null)
  };
  function recommencer(k, texte) {
    const avant = S[k]; S[k] = NEUF[k](); if (k === 'cd') S.cd.tmax = avant.tmax;
    if (reel[k]) { quitterExemple(k); return; }
    captures[JEU_DE[k]] = null; change(k); remplirChamps(k);
    avis(texte || 'Partie effacée.', 'Annuler', () => { S[k] = avant; change(k); remplirChamps(k); });
  }

  // =====================================================================
  // Navigation : une page, une couleur par jeu
  // =====================================================================
  const VUES = ['accueil', 'cartodle', 'connexions', 'classeur', 'coffre', 'voltorbe', 'pokecote'];
  const CLE_DE = { cartodle: 'cd', connexions: 'cx', classeur: 'cl', coffre: 'mm', voltorbe: 'vb' };
  const JEU_DE = { cd: 'cartodle', cx: 'connexions', cl: 'classeur', mm: 'coffre', vb: 'voltorbe' };
  const NOM = { accueil: '', cartodle: 'Cartodle', connexions: 'Connexions', classeur: 'Les Voisins', coffre: 'Coffre', voltorbe: 'Voltorbe', pokecote: 'PokéCote' };
  let vue = null;
  const lireHash = () => { const h = location.hash.slice(1); return h === 'voisins' ? 'classeur' : VUES.includes(h) ? h : 'accueil'; };
  const marquerBooster = v => $$('.booster').forEach(b => b.classList.toggle('choisi', b.dataset.jeu === v));
  function afficher(v) {
    const avant = vue, echange = () => {
      vue = v;
      VUES.forEach(n => { $('#v-' + n).hidden = n !== v; const t = $('#t-' + n); if (t) { if (n === v) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); } });
      document.title = (NOM[v] ? NOM[v] + ', ' : '') + 'Coup de pouce HoloPocket'; document.body.dataset.vue = v; teinter(v);
      if (CLE_DE[v]) dessiner[CLE_DE[v]](); else if (v === 'accueil') dessinerAccueil();
      dessinerBarre();
      if (avant !== null) window.scrollTo(0, 0);
      marquerBooster(v === 'accueil' ? avant : null);
    };
    if (avant === v) return;
    if (avant === null || calme.matches || !document.startViewTransition || document.hidden) { echange(); return; }
    if (avant === 'accueil') marquerBooster(v);
    try { const t = document.startViewTransition(echange); t.finished.catch(() => {}).then(() => marquerBooster(null)); t.ready.catch(() => {}); } catch (e) { echange(); }
  }
  // Sur téléphone, le haut de l'écran (barre du navigateur ou de l'appli) prend la couleur du jeu
  const teintes = $$('meta[name="theme-color"]').map(m => [m, m.content]);
  function teinter(v) { const c = v !== 'accueil' && petit.matches ? getComputedStyle($('#v-' + v + ' .bande')).getPropertyValue('--c').trim() : ''; teintes.forEach(([m, t]) => { m.content = c.startsWith('#') ? c : t; }); }
  const aller = v => { if (lireHash() === v) afficher(v); else location.hash = v; };
  window.addEventListener('hashchange', () => { if (location.hash === '#contenu') return; afficher(lireHash()); });

  function dessinerAccueil() {
    $$('.booster').forEach(b => {
      const k = CLE_DE[b.dataset.jeu], p = $('.encours', b), n = !reel[k] && enCours[k](), vieux = S[k].jour && S[k].jour !== aujourdhui();
      p.hidden = !n || vieux; if (!p.hidden) p.textContent = typeof n === 'number' ? plural(n, 'essai en cours', 'essais en cours') : 'Partie en cours';
    });
  }

  // =====================================================================
  // Le reflet et l'inclinaison suivent le pointeur
  // =====================================================================
  let penche = null;
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || calme.matches) return;
    const c = e.target.closest ? e.target.closest('[data-incline]') : null;
    if (penche && penche !== c) { penche.style.setProperty('--rx', '0deg'); penche.style.setProperty('--ry', '0deg'); penche = null; }
    if (c) {
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, f = +c.dataset.incline || 8;
      c.style.setProperty('--ry', ((x - .5) * f * 2).toFixed(1) + 'deg'); c.style.setProperty('--rx', ((.5 - y) * f * 2).toFixed(1) + 'deg');
      c.style.setProperty('--mx', (x * 100).toFixed(0) + '%'); c.style.setProperty('--my', (y * 100).toFixed(0) + '%'); penche = c;
    }
    if (vue === 'accueil') {
      const h = $('#hero'), r = h.getBoundingClientRect();
      if (e.clientY < r.bottom) { h.style.setProperty('--xr', ((e.clientX / innerWidth - .5) * -26).toFixed(1)); h.style.setProperty('--yr', ((e.clientY / Math.max(1, r.bottom) - .5) * 22).toFixed(1)); }
    }
  }, { passive: true });

  // =====================================================================
  // Cartes : image TCGdex si elle existe, sinon carte dessinée
  // =====================================================================
  const TYPES = { Plante: ['#7BD66B', 'e0'], Feu: ['#FF8A4F', 'e1'], Eau: ['#6BB8FF', 'e2'], 'Électrique': ['#FFD63D', 'e3'], Psy: ['#D08BFF', 'e4'], Combat: ['#E59A62', 'e5'], 'Obscurité': ['#8A84A8', 'e6'], 'Métal': ['#B9C4CF', 'e7'], 'Fée': ['#FF9BCB', 'e8'], Dragon: ['#CDB04E', 'e9'], Incolore: ['#DCD6E4', 'e10'] };
  function imageCarte(i, taille) {
    const m = D.images, code = m && m.codes[i]; if (!code || code === '0') return null;
    const c = D.cards[i], n = code === '2' || code === '4' ? c[2].padStart(3, '0') : c[2];
    const chemin = code === '5' ? m.particuliers[i] : (code < '3' ? 'fr/' : 'en/') + m.chemins[c[1]] + '/' + n;
    return 'https://assets.tcgdex.net/' + chemin + '/' + (taille || 'low') + '.webp';
  }
  function carte(i, taille, holo) {
    const c = D.cards[i], t = TYPES[H.cardTypes(i)[0]] || ['#DCD6E4', 'e10'], u = imageCarte(i, taille);
    const boite = el('span', { class: 'carte', style: '--ct: ' + t[0] },
      el('span', { class: 'dessinee', 'aria-hidden': 'true' }, el('span', { class: 'haut' }, el('span', { text: c[0] }), el('b', { text: c[6] ? c[6] + ' PV' : '' })), el('span', { class: 'motif' }, svg(t[1])),
        el('span', { class: 'bas', text: H.cardSet(i)[1] + ', n° ' + c[2] })));
    if (u) { const im = el('img', { alt: '', loading: 'lazy', decoding: 'async' }); im.addEventListener('load', () => { im.classList.add('la'); if (holo) boite.append(el('span', { class: 'holo-carte' })); }); im.addEventListener('error', () => im.remove()); im.src = u; boite.append(im); }
    return boite;
  }
  const extension = i => H.cardSet(i)[1] + ' (' + H.cardYear(i) + ')';

  // La pile de cartes : plus il reste de possibilités, plus elle est haute
  const etages = n => n <= 0 ? 0 : Math.max(1, Math.round(1 + Math.log2(n) * 1.15));
  const pileAvant = {};
  function tracePile(h) {
    const pas = 3.1, H0 = h * pas, y = 80 - H0, P = (x, z) => x + ' ' + (z).toFixed(1);
    let d = ''; for (let k = 1; k < h; k++) d += 'M' + P(4, y - 20 + k * pas) + 'L' + P(58, y + k * pas) + 'L' + P(100, y - 24 + k * pas);
    return '<path fill="#D9D0E6" d="M' + P(4, y - 20) + 'L' + P(58, y) + 'V' + (y + H0).toFixed(1) + 'L' + P(4, y - 20 + H0) + 'Z"/><path fill="#B5A9C9" d="M' + P(58, y) + 'L' + P(100, y - 24) + 'V' + (y - 24 + H0).toFixed(1) + 'L' + P(58, y + H0) + 'Z"/>'
      + '<path d="' + d + '" fill="none" stroke="#150F20" stroke-opacity=".34" stroke-width="1"/><path d="M' + P(4, y - 20) + 'L' + P(46, y - 44) + 'L' + P(100, y - 24) + 'L' + P(58, y) + 'Z" fill="' + (h <= 1 ? 'url(#holo)' : 'var(--carte)') + '" stroke="var(--carte-trait)" stroke-width="2" stroke-linejoin="round"/>';
  }
  function compte(boite, cle, n, un, plusieurs, note) {
    boite.textContent = '';
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 104 88'); s.setAttribute('aria-hidden', 'true');
    const fin = etages(n), debut = pileAvant[cle] == null || calme.matches ? fin : pileAvant[cle]; pileAvant[cle] = fin;
    s.innerHTML = tracePile(Math.max(1, debut));
    if (debut !== fin) { let k = debut; const tic = () => { k += Math.sign(fin - k); s.innerHTML = tracePile(Math.max(1, k)); if (k !== fin && s.isConnected) setTimeout(tic, 34); }; setTimeout(tic, 120); }
    boite.append(el('div', { class: 'compte' }, s, el('p', {}, el('strong', { text: nombre(n) }), el('span', { text: (n > 1 ? plusieurs : un) + (note ? ' ' + note : '') }))));
  }

  // =====================================================================
  // Rubans : exemple en cours, ou partie d'un autre jour
  // =====================================================================
  function ruban(k) {
    const b = $('#' + k + '-ruban'); b.textContent = '';
    const m = $('#' + k + '-mode'); if (!m.dataset.vu) { m.dataset.vu = '1'; m.open = !reel[k] && !enCours[k]() && !S[k].jour; }
    if (reel[k]) b.append(el('div', { class: 'ruban' }, el('span', { text: 'Tu regardes un exemple. Ta partie est gardée de côté.' }), el('button', { class: 'lien', type: 'button', onclick: () => quitterExemple(k) }, 'Quitter l’exemple')));
    else if (S[k].jour && S[k].jour !== aujourdhui() && enCours[k]()) b.append(el('div', { class: 'ruban' }, el('span', { text: 'Cette partie date du ' + jourLisible(S[k].jour) + '.' }),
      el('div', {}, el('button', { class: 'lien', type: 'button', onclick: () => recommencer(k) }, 'Commencer celle du jour'), el('button', { class: 'lien', type: 'button', onclick: () => change(k) }, 'La garder'))));
  }
  const EXEMPLES = {
    cd: () => ({ tmax: 30, hist: [
      { card: H.cardIndex('swsh8/120'), fb: { pk: { c: 'x', a: 'down' }, ty: { c: 'x' }, st: { c: 'x' }, hp: { c: 'g', a: '' }, ra: { c: 'g', a: '' }, ex: { c: 'x', a: 'down' }, il: { c: 'x' } } },
      { card: H.cardIndex('ex5/9'), fb: { pk: { c: 'x', a: 'down' }, ty: { c: 'x' }, st: { c: 'g' }, hp: { c: 'g', a: '' }, ra: { c: 'g', a: '' }, ex: { c: 'x', a: 'down' }, il: { c: 'x' } } }] }),
    cx: () => ({ text: 'Dracolosse, Lixy, Scarabrute, Braségali, Psykokwak, Arcanin, Pyroli, Givrali, Pingoléon, Kyogre, Morpeko, Insécateur, Électhor, Pikachu, Ectoplasma, Galopa' }),
    cl: () => ({ text: 'Lokhlass, Ptéra, Mewtwo, Mentali, Laggron, Braségali, Galopa, Noarfang, Aquali' }),
    mm: () => ({ hist: [{ g: [0, 0, 1, 1], b: 1, w: 0 }, { g: [0, 2, 3, 2], b: 1, w: 1 }], cur: [], b: 0, w: 0 }),
    vb: () => { const g = [1, 3, 0, 1, 2, 0, 1, 1, 2, 1, 1, 0, 1, 1, 0, 2, 1, 1, 0, 1, 1, 0, 3, 1, 1], s = NEUF.vb(); for (let a = 0; a < 5; a++) { let p = 0, v = 0, q = 0, w = 0; for (let b = 0; b < 5; b++) { const x = g[a * 5 + b], y = g[b * 5 + a]; p += x; if (!x) v++; q += y; if (!y) w++; } s.rows[a] = [p, v]; s.cols[a] = [q, w]; } s.known[0] = 1; s.known[17] = 1; return s; }
  };
  function voirExemple(k) { if (!reel[k]) reel[k] = S[k]; S[k] = Object.assign(NEUF[k](), EXEMPLES[k]()); dessiner[k](); remplirChamps(k); $('#' + k + '-mode').open = false; window.scrollTo({ top: 0, behavior: calme.matches ? 'auto' : 'smooth' }); }
  function quitterExemple(k) { if (reel[k]) { S[k] = reel[k]; delete reel[k]; } dessiner[k](); remplirChamps(k); }
  const ajuster = t => { t.style.height = 'auto'; if (t.scrollHeight) t.style.height = t.scrollHeight + 4 + 'px'; };
  function remplirChamps(k) { if (k === 'cx' || k === 'cl') { const t = $('#' + k + '-in'); t.value = S[k].text; ajuster(t); } if (k === 'cd') $('#cd-tmax').value = String(S.cd.tmax); if (k === 'vb') remplirIndices(); }

  // =====================================================================
  // Captures : on les reçoit partout, le site devine le jeu
  // =====================================================================
  const captures = {};       // par vue : { etat: 'lecture' | 'lue' | 'ratee', url, titre, texte, claude }
  const LISIBLES = ['cartodle', 'connexions', 'classeur', 'voltorbe'];
  let cible = 'accueil', lecteurClaude = null, dernier = {}, tour = 0;
  // La lecture tourne dans un fil à part (assets/lecteur.js) ; si le navigateur refuse, on lit dans la page
  let fil = null, filRefuse = false, enAttente = null;
  function fermerFil() { if (fil) fil.terminate(); fil = null; if (enAttente) { enAttente.non(new Error('remplacee')); enAttente = null; } }
  function lireDansFil(im, depuis) {
    return new Promise((ok, non) => {
      const n = ++tour; enAttente = { n, non };
      if (!fil) {
        fil = new Worker('assets/lecteur.js' + VERSION);
        fil.onerror = e => { if (e.preventDefault) e.preventDefault(); filRefuse = true; const a = enAttente; enAttente = null; fil = null; if (a) a.non(new Error('fil')); };
      }
      fil.onmessage = e => { if (e.data.n !== n) return; enAttente = null; if (e.data.erreur) non(new Error(e.data.erreur)); else ok(e.data.r); };
      fil.postMessage({ n, im, depuis });
    });
  }
  const chargerScript = src => new Promise((ok, non) => { const s = el('script', { src }); s.onload = ok; s.onerror = () => non(new Error('lecteur')); document.head.append(s); });
  async function lireCapture(im, depuis) {
    if (!filRefuse) { try { return await lireDansFil(im, depuis); } catch (e) { if (e.message === 'remplacee') throw e; filRefuse = true; fil = null; } }
    for (const [cle, f] of [['LocalOcr', 'lecture'], ['__ocradFactory', 'ocrad'], ['Decalque', 'decalque'], ['Lecteur', 'lecteur']]) if (!window[cle]) await chargerScript('assets/' + f + '.js' + VERSION);
    await window.Decalque.preparer(); await attendre(60); return window.Lecteur.lire(im, depuis);
  }
  async function pixels(blob, max, fond) {
    let bmp;
    try { bmp = await createImageBitmap(blob); } catch (e) { bmp = await new Promise((ok, non) => { const im = new Image(); im.onload = () => ok(im); im.onerror = non; im.src = URL.createObjectURL(blob); }); }
    const k = max ? Math.min(1, max / bmp.width) : 1, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const g = c.getContext('2d', { willReadFrequently: true }); if (fond) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height); return { w: c.width, h: c.height, d: d.data, width: c.width, height: c.height, data: d.data };
  }
  // Applique une lecture à la partie et renvoie ce qu'il faut dire au joueur
  const APPLIQUER = {
    cartodle(r) {
      let neuf = false;
      if (S.cd.jour && S.cd.jour !== aujourdhui() && S.cd.hist.length) { S.cd = Object.assign(NEUF.cd(), { tmax: S.cd.tmax }); neuf = true; }
      let ajoutes = 0, revus = 0;
      r.essais.forEach(x => { const p = S.cd.hist.find(h => h.card === x.card); if (p) { p.fb = x.fb; delete p.neuf; revus++; } else { S.cd.hist.push(x); ajoutes++; } });
      change('cd');
      const noms = r.essais.map(x => D.cards[x.card][0]).join(', '), doutes = r.doutes.map(i => D.cards[i][0] + ' (' + H.cardSet(i)[1] + ')').join(', ');
      return { titre: plural(r.essais.length, 'essai lu', 'essais lus'), court: (neuf ? 'Nouvelle partie. ' : '') + noms + '.' + (doutes ? ' À vérifier : ' + doutes + '.' : ''), texte: (neuf ? 'La partie précédente a été remise à zéro. ' : '') + noms + '. '
        + (doutes ? 'À vérifier : ' + doutes + '.' : revus && !ajoutes ? 'Leurs couleurs sont à jour.' : 'Jette un œil aux couleurs avant de jouer.') };
    },
    voltorbe(r) {
      const g = r.grille, n = g.doubts.length, sauves = g.retrouves || []; S.vb = Object.assign(NEUF.vb(), { rows: g.rows, cols: g.cols, known: Array.from(g.known), doubts: n ? g.doubts : [] }); change('vb'); remplirIndices();
      if (n) return { titre: 'Grille lue, avec ' + plural(n, 'doute', 'doutes'), texte: 'Vérifie ' + (n > 1 ? 'les nombres entourés' : 'le nombre entouré') + ' avant de jouer.' };
      if (!g.coherent) return { titre: 'Lecture douteuse', texte: 'Les totaux ne collent pas. Vérifie les cases d’indice.' };
      const dire = x => (x.k === 'rows' ? 'ligne ' : 'colonne ') + (x.idx + 1) + ', ' + (x.j ? x.v + ' Voltorbe' : plural(x.v, 'point', 'points'));
      return { titre: 'Grille lue', court: sauves.length ? undefined : '', texte: !sauves.length ? 'Les totaux des lignes et des colonnes collent.' : sauves.length < 3 ? (sauves.length > 1 ? 'Deux chiffres étaient brouillés, les totaux les ont retrouvés : ' : 'Un chiffre était brouillé, les totaux l’ont retrouvé : ') + enumere(sauves.map(dire)) + '.' : 'Plusieurs chiffres étaient brouillés, les totaux les ont retrouvés.' };
    },
    classeur(r) {
      // Le jeu a toujours une solution : si la lecture n'en donne pas, on essaie les autres lectures possibles des cartes
      const res = r.res; let ids = res.map(x => x.id), corriges = [];
      if (ids.length === 9 && !H.solveBinder(ids)) {
        const opts = []; res.forEach((x, i) => (x.alts || []).forEach(a => opts.push({ i, id: a.id, delta: a.delta + (x.sure ? 1 : 0) })));
        const combos = opts.map(x => [x]);
        for (let p = 0; p < opts.length; p++) for (let q = p + 1; q < opts.length; q++) if (opts[p].i !== opts[q].i) combos.push([opts[p], opts[q]]);
        const tot = cb => cb.reduce((a, x) => a + x.delta, 0); combos.sort((x, y) => tot(x) - tot(y));
        for (const cb of combos.slice(0, 600)) { const t = ids.slice(); cb.forEach(x => { t[x.i] = x.id; }); if (H.solveBinder(t)) { ids = t; corriges = cb.map(x => x.i); break; } }
      }
      const flou = ids.filter((id, i) => !res[i].sure && !corriges.includes(i)), doute = flou.map(id => H.spName(id));
      S.cl = { text: ids.map(id => H.spName(id)).join(', '), doutes: flou, flous: ids.filter((id, i) => !res[i].nameSure || corriges.includes(i)) }; change('cl'); remplirChamps('cl');
      const t = doute.length ? 'À vérifier : ' + doute.join(', ') + '.' : '';
      return ids.length >= 9 ? { titre: 'Les 9 cartes sont lues', texte: t } : { titre: plural(ids.length, 'carte lue', 'cartes lues') + ' sur 9', texte: 'Complète la liste à la main. ' + t, claude: true };
    },
    connexions(r) {
      if (r.grille) return appliquerGrille(r.grille);
      const noms = r.noms.map(x => (x ? H.spName(x.id) : '?')), n = r.noms.filter(Boolean).length;
      S.cx = { text: noms.join(', ') }; change('cx'); remplirChamps('cx');
      return n >= 16 ? { titre: 'Les 16 noms sont lus', texte: '' } : { titre: plural(n, 'nom lu', 'noms lus') + ' sur 16', texte: noms.includes('?') ? 'Touche chaque case « ? » pour écrire le bon nom.' : 'Complète la liste à la main.', claude: true };
    }
  };
  // Connexions : les cases restantes, plus les groupes déjà trouvés qui sont passés en bandeau
  function appliquerGrille(g) {
    const n = g.cases.length, entier = g.trouves.every(Boolean) && g.trouves.length * 4 + n === 16, seules = !entier && [4, 8, 12].includes(n) && (g.trouves.some(t => !t) || !g.trouves.length);
    const trouves = seules ? [] : g.trouves.filter(Boolean), ids = g.cases.map(c => c && c.id);
    // Aucun découpage ? Une lecture hésitante est peut-être fausse : on essaie les noms voisins, un par un
    if (!ids.includes(null) && (entier || seules) && !resoudreCx(trouves.flat().concat(ids), trouves).length) {
      const essais = g.cases.flatMap((c, i) => c.autres.map(id => ids.map((x, j) => (j === i ? id : x)))).filter(l => resoudreCx(trouves.flat().concat(l), trouves).length); if (essais.length === 1) ids.splice(0, n, ...essais[0]);
    }
    const flou = ids.filter((id, i) => id && g.cases[i].doute), lus = ids.filter(Boolean).length, texte = trouves.flat().concat(ids).map(id => (id ? H.spName(id) : '?')).join(', ');
    S.cx = { text: texte, valides: trouves, doutes: flou }; if (seules) S.cx.total = n; change('cx'); remplirChamps('cx');
    const deja = trouves.length ? plural(trouves.length, 'groupe déjà trouvé', 'groupes déjà trouvés') + ', ' : '';
    if (lus < n) return { titre: deja + lus + ' noms lus sur ' + n, texte: 'Touche chaque case « ? » pour écrire le bon nom.', claude: true };
    return { titre: deja ? deja + n + ' cases lues' : n === 16 ? 'Les 16 noms sont lus' : 'Les ' + n + ' cases sont lues', texte: flou.length ? 'À vérifier : ' + enumere(flou.map(H.spName)) + '.' : seules ? 'Les autres groupes sont déjà trouvés, je m’occupe du reste.' : !entier && n < 16 ? 'Il manque des cases sur l’image : complète la liste, ou ' + COLLE().toLowerCase() + ' une capture entière.' : '' };
  }
  let lectureEnCours = null;
  async function recevoir(blob, depuis) {
    if (!blob) return;
    if (lectureEnCours) { if (captures[lectureEnCours.depuis] === lectureEnCours.c) { captures[lectureEnCours.depuis] = null; dessinerDepot(lectureEnCours.depuis); } fermerFil(); }   // la dernière capture gagne
    depuis = depuis || vue; const url = URL.createObjectURL(blob);
    if (reel[CLE_DE[depuis]]) quitterExemple(CLE_DE[depuis]);
    const c = { etat: 'lecture', url, titre: 'Je lis ta capture…', texte: 'Tout se passe sur ton appareil.' }, moi = lectureEnCours = { depuis, c };
    captures[depuis] = c; dessinerDepot(depuis);
    const t0 = performance.now(), lent = setTimeout(() => { if (lectureEnCours === moi) { c.titre = 'Encore un instant…'; c.texte = 'Cette image demande plus de travail.'; dessinerDepot(depuis); } }, 5000);
    const rater = (titre, texte, claude) => { captures[depuis] = { etat: 'ratee', url, titre, texte, claude }; dernier[depuis] = blob; dessinerDepot(depuis); };
    try {
      const im = { reduite: await pixels(blob, 2400), entiere: await pixels(blob, 0, true) };
      const r = await lireCapture(im, depuis); await attendre(Math.max(0, 450 - (performance.now() - t0)));
      if (lectureEnCours !== moi) return;
      if (!r || !r.sur) { rater('Je n’ai pas reconnu de jeu', LISIBLES.includes(depuis) ? 'Prends une capture où la grille se voit en entier, ou remplis à la main.' : 'Prends une capture où la grille se voit en entier. Le Coffre, lui, se remplit à la main.', true); return; }
      const j = r.jeu; dernier[j] = blob; if (reel[CLE_DE[j]]) quitterExemple(CLE_DE[j]);
      const dit = APPLIQUER[j](r);
      if (j !== depuis) { captures[depuis] = null; dessinerDepot(depuis); if (depuis !== 'accueil') dit.texte = 'C’était une capture de ' + NOM[j] + ', je t’ai amené ici. ' + dit.texte; }
      captures[j] = Object.assign({ etat: 'lue', url }, dit); dessinerDepot(j); aller(j); if (petit.matches) $('#' + CLE_DE[j] + '-mode').open = false; setTimeout(() => montrerReponse(j), 60);
    } catch (e) {
      if (lectureEnCours === moi) rater('Cette image n’a pas pu être lue', 'Essaie une capture en PNG ou en JPEG, ou remplis à la main.');
    } finally { clearTimeout(lent); if (lectureEnCours === moi) lectureEnCours = null; }
  }
  // La case de dépôt : elle brille tant qu'il n'y a rien à jouer
  function dessinerDepot(v) {
    const c = reel[CLE_DE[v]] ? null : captures[v];       // pendant un exemple, la vraie capture n'a rien à dire
    if (v === 'accueil') {
      const p = $('#pose .pose-carte'), im = $('img', p); if (im) im.remove(); p.classList.remove('lecture');
      if (c) { p.append(el('img', { src: c.url, alt: 'Ta capture' })); p.classList.toggle('lecture', c.etat === 'lecture'); }
      $('#hero-etat').textContent = c ? c.titre + (c.etat === 'ratee' ? '. ' + c.texte : '') : ''; return;
    }
    const place = $('#place-' + v); if (!place) { if (c && c.etat === 'ratee') avis(c.titre + '. ' + c.texte); return; }
    place.textContent = '';
    if (!LISIBLES.includes(v)) { if (c && c.etat === 'ratee') { avis(c.titre + '. ' + c.texte); captures[v] = null; } if (v === 'coffre') dessiner.mm(); return; }
    const joue = !!enCours[CLE_DE[v]](), vide = !joue && !c, bande = place.closest('.bande');
    const claude = c && c.claude && lecteurClaude && dernier[v] && (v === 'connexions' || v === 'classeur') ? el('button', { class: 'lien', type: 'button', onclick: () => lireAvecClaude(v) }, 'Demander à Claude de la lire') : null;
    // Sur téléphone, la bande se réduit à une ligne dès qu'il y a un coup à jouer : l'écran est pour la réponse
    const serree = petit.matches && (joue || v === 'cartodle' ? !(c && c.etat === 'ratee' && !joue) : !!c && c.etat === 'lue');
    bande.classList.toggle('serree', serree);
    if (serree) {
      const suite = c && (c.court === undefined ? c.texte : c.court);
      place.append(el('p', { class: 'etat' }, c ? [el('strong', { text: suite ? c.titre.replace(/([^.…!?])$/, '$1.') : c.titre }), suite ? ' ' + suite : null] : reel[CLE_DE[v]] ? 'Un exemple' : joue ? 'Partie en cours' : $('.but', bande).textContent, claude ? [' ', claude] : null));
      if (c) place.append(el('button', { class: 'vignette-capture' + (c.etat === 'lecture' ? ' lecture' : ''), type: 'button', 'aria-label': 'Voir la capture', onclick: () => ouvrirLoupe(c.url, v) }, el('img', { src: c.url, alt: '' })));
      return;
    }
    place.append(el('button', { class: 'depot' + (vide ? ' brille' : c ? ' pleine' : ' compact'), type: 'button', onclick: () => choisir(v) }, vide ? eclat() : null,
      el('span', { class: 'vue-capture' + (c && c.etat === 'lecture' ? ' lecture' : '') }, c ? el('img', { src: c.url, alt: '' }) : svg('i-capture')),
      el('span', {}, el('strong', { text: c ? c.titre : COLLE() + ' ta capture' }), el('span', { class: 'suite', text: c ? c.texte : tactile.matches ? 'Touche ici pour la choisir dans ta galerie. Elle reste sur ton appareil.' : 'Ctrl + V, glisse l’image, ou clique ici pour choisir le fichier.' }))));
    if (vide && peutColler()) place.append(el('div', { class: 'capture-note' }, el('button', { class: 'lien', type: 'button', onclick: () => collerImage(v) }, 'Coller une image copiée')));
    if (c && c.etat !== 'lecture') place.append(el('div', { class: 'capture-note' }, el('button', { class: 'lien', type: 'button', onclick: () => ouvrirLoupe(c.url, v) }, 'Voir la capture'),
      el('button', { class: 'lien', type: 'button', onclick: () => choisir(v) }, 'En lire une autre'), peutColler() ? el('button', { class: 'lien', type: 'button', onclick: () => collerImage(v) }, 'Coller') : null, claude));
  }
  function choisir(v) { cible = v; $('#fichier').click(); }
  function ouvrirLoupe(url, v) {
    const d = $('#loupe'), suite = $('#loupe-suite'); $('img', d).src = url; suite.textContent = '';
    if (v && petit.matches) suite.append(el('button', { class: 'bouton', type: 'button', onclick: () => { d.close(); choisir(v); } }, 'En lire une autre'), peutColler() ? el('button', { class: 'bouton', type: 'button', onclick: () => { d.close(); collerImage(v); } }, 'Coller') : '');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  // Au doigt, pas de Ctrl + V : un bouton lit l'image copiée, là où le navigateur le permet
  const peutColler = () => { if (!tactile.matches || !navigator.clipboard || !navigator.clipboard.read) return false; const p = document.permissionsPolicy || document.featurePolicy; try { return !p || !p.allowsFeature || p.allowsFeature('clipboard-read'); } catch (e) { return true; } };
  async function collerImage(depuis) {
    let copies = null; try { copies = await navigator.clipboard.read(); } catch (e) { avis('Ton navigateur n’a pas laissé lire l’image copiée. Choisis plutôt ta capture dans ta galerie.'); return; }
    for (const x of copies) { const type = x.types.find(y => y.startsWith('image/')); if (type) { recevoir(await x.getType(type), depuis); return; } }
    avis('Il n’y a pas d’image copiée. Sur ta capture, touche Copier, puis reviens ici.');
  }
  const imageDans = liste => [...(liste || [])].find(f => f && f.type && f.type.startsWith('image/'));
  $('#fichier').addEventListener('change', e => { const f = imageDans(e.target.files); e.target.value = ''; if (f) recevoir(f, cible); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-choisir]'); if (b) choisir(b.dataset.choisir); const x = e.target.closest('[data-exemple]'); if (x) voirExemple(x.dataset.exemple); const y = e.target.closest('[data-coller]'); if (y) collerImage(y.dataset.coller); });
  document.addEventListener('paste', e => {
    const c = e.clipboardData; if (!c) return;
    let f = imageDans(c.files); if (!f) { const it = [...(c.items || [])].find(x => x.kind === 'file' && x.type.startsWith('image/')); f = it && it.getAsFile(); }
    if (f) { e.preventDefault(); recevoir(f); }
  });
  let survol = 0; const porteFichier = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  document.addEventListener('dragenter', e => { if (porteFichier(e)) { survol++; document.body.classList.add('survol'); e.preventDefault(); } });
  document.addEventListener('dragover', e => { if (porteFichier(e)) e.preventDefault(); });
  document.addEventListener('dragleave', e => { if (porteFichier(e) && --survol <= 0) { survol = 0; document.body.classList.remove('survol'); } });
  document.addEventListener('drop', e => { survol = 0; document.body.classList.remove('survol'); if (!porteFichier(e)) return; e.preventDefault(); const f = imageDans(e.dataTransfer.files); if (f) recevoir(f); });
  $('#loupe-fermer').addEventListener('click', () => $('#loupe').close());
  $('#barre-capture').addEventListener('click', () => choisir(vue)); $('#barre-coller').addEventListener('click', () => collerImage(vue));
  $$('[data-coller]').forEach(b => { b.hidden = !peutColler(); });
  $('#loupe').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // Quand la page tourne dans Claude, il peut lire une capture difficile, seulement si on le demande
  async function lireAvecClaude(v) {
    const k = CLE_DE[v], n = v === 'connexions' ? 16 : 9, c = captures[v], blob = dernier[v]; if (!lecteurClaude || !blob || lectureEnCours) return;
    captures[v] = Object.assign({}, c, { etat: 'lecture', titre: 'Claude lit la capture…', texte: '' }); dessinerDepot(v);
    const demande = 'Cette capture d’écran vient d’un petit jeu Pokémon en français. Elle montre ' + n + ' Pokémon, chacun avec son nom écrit en français sur sa case ou sa carte. '
      + 'Recopie le nom de chaque Pokémon exactement comme il est écrit, accents compris, dans l’ordre de lecture (de gauche à droite, puis de haut en bas). '
      + 'Ne traduis rien. Ignore tout le reste : titres, boutons, compteurs, types, générations, numéros et les mentions « lignée ... ». Réponds uniquement avec un tableau JSON de chaînes, par exemple ["Brindibou", "Tortank"].';
    try {
      const noms = await lecteurClaude.json(demande, { images: [blob], modelTier: 'quick' });
      if (!Array.isArray(noms)) throw { code: 'invalid_json' };
      const liste = noms.map(x => String(x).trim()).filter(Boolean); S[k] = { text: liste.join(', ') }; change(k); remplirChamps(k);
      captures[v] = { etat: 'lue', url: c.url, titre: liste.length === n ? 'Claude a lu les ' + n + ' noms' : liste.length + ' noms lus sur ' + n, texte: liste.length === n ? '' : 'Corrige la liste si besoin.' };
    } catch (e) {
      const code = e && e.code; if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed', 'images_unavailable'].includes(code)) lecteurClaude = null;
      captures[v] = Object.assign({}, c, { titre: code === 'rate_limited' ? 'Trop de lectures d’affilée' : 'Claude n’a pas pu lire l’image', texte: code === 'rate_limited' ? 'Réessaie dans un moment.' : 'Complète la liste à la main.' });
    } finally { dessinerDepot(v); }
  }
  (async () => { try { if (!window.claude || typeof window.claude.use !== 'function') return; const s = await window.claude.use('sample'); const l = s && await s.limits().catch(() => null); if (l && l.images) lecteurClaude = s; } catch (e) { /* hors de Claude */ } })();

  // =====================================================================
  // Sur téléphone, le prochain coup reste sous le pouce, au-dessus des onglets
  // =====================================================================
  const dessiner = {}, coups = {};      // par jeu : { petit, grand, gestes, large } ou rien
  const barre = $('#barre');
  function coup(k, c) { coups[k] = c || null; if (vue === JEU_DE[k]) dessinerBarre(); }
  function dessinerBarre() {
    const c = coups[CLE_DE[vue]], ici = barre.contains(document.activeElement); barre.hidden = !c; document.body.classList.toggle('avec-barre', !!c); if (!c) return;
    barre.style.setProperty('--c', getComputedStyle($('#v-' + vue)).getPropertyValue('--c')); barre.classList.toggle('large', !!c.large);
    const lisible = LISIBLES.includes(vue) && !c.seul; $('#barre-capture').hidden = !lisible; $('#barre-coller').hidden = !lisible || !iphone || !peutColler();
    const dit = $('#barre-texte'), neuf = [c.petit ? el('span', { text: c.petit }) : '', el('strong', { text: c.grand })];
    if (dit.textContent !== neuf.map(x => (x ? x.textContent : '')).join('')) dit.replaceChildren(...neuf);
    $('#barre-gestes').replaceChildren(...(c.gestes || []).filter(Boolean)); if (ici && c.gestes && c.gestes.length) c.gestes[0].focus({ preventScroll: true });
  }
  const geste = (texte, faire, attrs) => el('button', Object.assign({ class: 'bouton', type: 'button', onclick: faire }, attrs || {}), texte);
  if (window.ResizeObserver) new ResizeObserver(() => document.body.style.setProperty('--hb', barre.offsetHeight + 'px')).observe(barre);
  // Un écran qui change de forme (rotation, écran partagé) : ce qui dépend de la largeur est redessiné
  let etaitPetit = petit.matches;
  petit.addEventListener('change', () => { if (petit.matches === etaitPetit) return; etaitPetit = petit.matches; teinter(vue); const k = CLE_DE[vue]; if (k) dessiner[k](); dessinerBarre(); });
  // La réponse vient d'arriver : on la met à l'écran, même si la page avait défilé
  function montrerReponse(j) { if (!petit.matches && innerHeight >= 560) return; const p = $('#v-' + j + ' .plan'); if (innerHeight < 560 && p) p.scrollIntoView({ block: 'start', behavior: 'auto' }); else window.scrollTo(0, 0); }

  // =====================================================================
  // Cartodle
  // =====================================================================
  const CASES = [
    { k: 'pk', nom: 'Pokémon', fleche: true, val: i => [D.cards[i][0], 'n° ' + D.cards[i][3]] },
    { k: 'ty', nom: 'Type', val: i => [H.cardTypes(i).join(', ') || '?'] },
    { k: 'st', nom: 'Stade', val: i => [D.stages[D.cards[i][5]] || '?'] },
    { k: 'hp', nom: 'PV', fleche: true, val: i => [String(D.cards[i][6] || '?')] },
    { k: 'ra', nom: 'Rareté', fleche: true, val: i => [D.rarities[D.cards[i][7]]] },
    { k: 'ex', nom: 'Extension', fleche: true, val: i => [H.cardSet(i)[1], H.cardYear(i)] },
    { k: 'il', nom: 'Illustrateur', val: i => [(D.illus[D.cards[i][8]] || '?').replace(/\s+/g, ' ')] }
  ];
  const COULEURS = ['x', 'y', 'g'], NOM_C = { x: 'gris', y: 'jaune', g: 'vert' }, SUITE_C = { x: 'y', y: 'g', g: 'x' }, SUITE_F = { '': 'up', up: 'down', down: '' }, NOM_F = { '': 'aucune', up: 'vers le haut', down: 'vers le bas' };
  const reponseVide = () => ({ pk: { c: 'x', a: '' }, ty: { c: 'x' }, st: { c: 'x' }, hp: { c: 'x', a: '' }, ra: { c: 'x', a: '' }, ex: { c: 'x', a: '' }, il: { c: 'x' } });
  const optionsCd = tmax => ({ tmin: 10, tmax, tsim: Math.min(20, tmax) });
  function jouerCarte(i) { S.cd.hist.push({ card: i, fb: reponseVide(), neuf: true }); change('cd'); }

  function caseCd(h, T, j) {
    const st = h.fb[T.k], v = T.val(h.card), b = el('div', { class: 'case s-' + st.c });
    b.append(el('button', { class: 'case-corps', type: 'button', id: 'cd-' + j + '-' + T.k, 'aria-label': T.nom + ' : ' + v.join(' ') + '. Couleur ' + NOM_C[st.c] + '. Toucher pour changer la couleur.',
      onclick: () => { st.c = SUITE_C[st.c]; if (st.c === 'g' && 'a' in st) st.a = ''; change('cd'); garderFocus('cd-' + j + '-' + T.k); } },
      el('span', { class: 'case-titre', text: T.nom }), el('span', { class: 'case-valeur', text: v[0] }), v[1] ? el('span', { class: 'case-sous', text: v[1] }) : null,
      el('span', { class: 'points' }, COULEURS.map(c => el('i', { class: c === st.c ? 'ici' : '' })))));
    if (T.fleche && st.c !== 'g') b.append(el('button', { class: 'case-fleche' + (st.a ? ' mise' : ''), type: 'button', id: 'cd-' + j + '-' + T.k + '-f', 'aria-label': 'Flèche ' + NOM_F[st.a || ''] + '. Toucher pour la tourner.',
      onclick: () => { st.a = SUITE_F[st.a || '']; if (st.a && st.c === 'g') st.c = 'x'; change('cd'); garderFocus('cd-' + j + '-' + T.k + '-f'); } }, svg(st.a === 'up' ? 'i-haut' : st.a === 'down' ? 'i-bas' : 'i-double')));
    return b;
  }
  const garderFocus = id => { const e = document.getElementById(id); if (e) e.focus({ preventScroll: true }); };

  // Une case seule colle-t-elle à la réponse du jeu ? (mêmes règles que H.cdMatch, séparées pour trouver une erreur de copie)
  function caseColle(k, ci, gi, fb, o) {
    const c = D.cards[ci], g = D.cards[gi], sc = D.sets[c[1]], sg = D.sets[g[1]], f = fb[k];
    if (k === 'pk') return f.c === 'g' ? c[3] === g[3] : c[3] !== g[3] && !(f.a === 'up' && !(c[3] > g[3])) && !(f.a === 'down' && !(c[3] < g[3]));
    if (k === 'ty') { const eq = c[4] === g[4], ov = (c[4] & g[4]) !== 0; return f.c === 'g' ? eq : f.c === 'y' ? ov && !eq : !ov; }
    if (k === 'st') return f.c === 'g' ? c[5] === g[5] : c[5] !== g[5];
    if (k === 'hp') { const d = c[6] - g[6]; if (f.c === 'g') return d === 0; return d !== 0 && !(f.a === 'up' && d < 0) && !(f.a === 'down' && d > 0) && !(f.c === 'y' && Math.abs(d) > o.tmax) && !(f.c === 'x' && Math.abs(d) <= o.tmin); }
    if (k === 'ra') { if (f.c === 'g') return c[7] === g[7]; if (c[7] === g[7]) return false; const a = D.rarTier[c[7]], b = D.rarTier[g[7]]; return !(a && b && f.a) || (a === 5 && b === 5) || (f.a === 'up' ? a > b : a < b); }
    if (k === 'ex') { if (f.c === 'g') return c[1] === g[1]; if (c[1] === g[1]) return false; const m = sc[3] === sg[3]; return !(f.c === 'y' && !m) && !(f.c === 'x' && m) && !(f.a === 'up' && sc[2] < sg[2]) && !(f.a === 'down' && sc[2] > sg[2]); }
    return !(c[8] && g[8]) || (f.c === 'g' ? c[8] === g[8] : c[8] !== g[8]);
  }
  // Aucune carte ne colle : quelle case, si elle était mal recopiée, expliquerait tout ?
  function suspects(hist, o) {
    const votes = new Map();
    for (let i = 0; i < D.cards.length; i++) {
      if (!D.eligible[i]) continue; let faux = null, n = 0;
      for (let j = 0; j < hist.length && n < 2; j++) for (const T of CASES) if (!caseColle(T.k, i, hist[j].card, hist[j].fb, o)) { if (++n > 1) break; faux = j + '/' + T.k; }
      if (n === 1) { const L = votes.get(faux) || []; L.push(i); votes.set(faux, L); }
    }
    return [...votes].sort((a, b) => b[1].length - a[1].length).slice(0, 3).map(([q, L]) => { const [j, k] = q.split('/'); return { j: +j, T: CASES.find(t => t.k === k), n: L.length }; });
  }

  let jetonCd = 0;
  const PREMIERES = [['swsh8/120', 99], ['swsh6/64', 113], ['swsh3/37', 117]].map(([k, e]) => ({ card: H.cardIndex(k), exp: e })).filter(b => b.card != null);
  // Ce qu'il faut taper dans la recherche du jeu : le Pokémon et l'année (« Deoxys 2021 »), pour ne voir que quelques cartes
  const aTaper = i => { const c = D.cards[i], nom = c[3] && D.species[c[3] - 1] ? H.spName(c[3]) : c[0]; return nom.replace(/[♀♂]/g, '').trim() + ' ' + D.sets[c[1]][2].slice(0, 4); };
  async function copier(texte) {
    try { await navigator.clipboard.writeText(texte); return true; } catch (e) { /* refusé : on essaie l'ancienne méthode */ }
    const t = el('textarea', { readonly: true, 'aria-hidden': 'true', style: 'position: fixed; top: 0; left: 0; opacity: 0' }); t.value = texte; document.body.append(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; } t.remove(); return ok;
  }
  function boutonCopier(i, court) {
    const texte = aTaper(i), nom = court ? 'Copier' : 'Copier « ' + texte + ' »', b = el('button', { class: 'bouton' + (court ? '' : ' en-barre'), id: court ? 'barre-copier' : 'cd-copier', type: 'button', 'aria-label': court ? 'Copier « ' + texte + ' »' : null }, svg('i-copier'), el('span', { text: nom })); let retour = 0;
    b.addEventListener('click', async () => {
      const ok = await copier(texte); b.focus({ preventScroll: true });
      if (!ok) { avis('La copie est bloquée ici. Tape « ' + texte + ' » dans le jeu.'); return; }
      avis('« ' + texte + ' » est copié. Colle-le dans la recherche du jeu, puis prends ' + H.cardSet(i)[1] + ', n° ' + D.cards[i][2] + '.');
      b.replaceChildren(svg('i-coche'), el('span', { text: 'Copié' })); clearTimeout(retour); retour = setTimeout(() => b.replaceChildren(svg('i-copier'), el('span', { text: nom })), 2600);
    });
    return b;
  }
  function vedette(b, titre, note, bouton) {
    const i = b.card, c = D.cards[i];
    return [el('h2', { text: titre }), el('div', { class: 'vedette' },
      el('div', { class: 'halo brille vif incline', 'data-incline': '12' }, eclat(), carte(i, 'high', true)),
      el('div', {}, el('h3', { text: c[0] }), el('dl', {}, [['Extension', extension(i)], ['Numéro', c[2]], ['PV', c[6] || '?'], ['Rareté', D.rarities[c[7]]]].map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v })))),
        note ? el('p', { class: 'doux petit', style: 'margin-bottom: 14px', text: note }) : null, el('div', { class: 'gestes' }, boutonCopier(i), bouton)))];
  }
  dessiner.cd = function () {
    ruban('cd'); dessinerDepot('cartodle');
    const rangs = $('#cd-rows'), hist = S.cd.hist; rangs.textContent = '';
    hist.map((h, j) => [h, j]).reverse().forEach(([h, j]) => rangs.append(el('article', { class: 'essai' + (h.neuf ? ' neuf' : '') },
      el('header', {}, el('h3', {}, 'Essai ' + (j + 1), h.neuf ? el('span', { class: 'etiquette brille' }, eclat(), 'à recopier') : null), el('button', { class: 'lien', type: 'button', onclick: () => { hist.splice(j, 1); change('cd'); } }, 'Retirer')),
      el('div', { class: 'cases' }, CASES.map(T => caseCd(h, T, j))))));
    if (hist.length) rangs.prepend(el('p', { class: 'astuce', text: 'Touche une case pour changer sa couleur, et sa flèche pour la tourner.' }));
    $('#cd-reset').hidden = !hist.length; $('#cd-tip').hidden = hist.length > 0;

    const jeton = ++jetonCd, sortie = $('#cd-out'), liste = $('#cd-liste'), o = optionsCd(S.cd.tmax), connus = hist.filter(h => !h.neuf), reste = H.cdCandidates(connus, o);
    liste.textContent = ''; coup('cd', null); $('#v-cartodle .plan').classList.toggle('a-recopier', connus.length < hist.length);
    if (connus.length < hist.length) {
      const n = hist.findIndex(h => h.neuf) + 1; compte($('#cd-compte'), 'cd', reste.length, 'carte possible', 'cartes possibles', 'avant cet essai'); sortie.textContent = '';
      const recopie = () => { hist.forEach(h => delete h.neuf); change('cd'); if (petit.matches) enHaut(); };
      sortie.append(el('div', { class: 'consigne' }, el('h2', { text: 'Recopie les couleurs de l’essai ' + n }), el('p', { text: 'Touche chaque case jusqu’à voir la même couleur que dans le jeu, puis tourne les flèches. Ou ' + COLLE().toLowerCase() + ' une capture, tout se remplit seul.' }),
        el('button', { class: 'bouton en-barre', type: 'button', onclick: recopie }, 'C’est recopié, voir la suite')));
      coup('cd', { petit: 'Essai ' + n, grand: 'Recopie ses couleurs', gestes: [geste('C’est fait', recopie)] }); return;
    }
    compte($('#cd-compte'), 'cd', reste.length, 'carte possible', 'cartes possibles', hist.length ? '' : 'au départ, toutes les rares et mieux');
    if (!reste.length) {
      sortie.textContent = '';
      const a = alerte('Aucune carte ne colle', 'Une couleur ou une flèche a sans doute été mal recopiée.');
      const plusLarge = [40, 50, 60].filter(t => t > S.cd.tmax).find(t => H.cdCandidates(hist, optionsCd(t)).length);
      const s = suspects(hist, o); if (s.length) a.append(el('p', { style: 'margin-top: 8px', text: 'À vérifier en premier :' }), el('ul', {}, s.map(x => el('li', {}, el('button', { class: 'lien', type: 'button', onclick: () => { const e = document.getElementById('cd-' + x.j + '-' + x.T.k); if (e) { e.scrollIntoView({ block: 'center', behavior: calme.matches ? 'auto' : 'smooth' }); e.focus({ preventScroll: true }); } } }, x.T.nom + ', essai ' + (x.j + 1)), ' (' + plural(x.n, 'carte collerait', 'cartes colleraient') + ')'))));
      if (plusLarge) a.append(el('button', { class: 'bouton', type: 'button', onclick: () => { S.cd.tmax = plusLarge; remplirChamps('cd'); change('cd'); } }, 'Élargir les PV en jaune à ' + plusLarge));
      sortie.append(a); return;
    }
    if (reste.length === 1) { coup('cd', { petit: 'C’est forcément', grand: aTaper(reste[0]), gestes: [boutonCopier(reste[0], true)] }); sortie.textContent = ''; sortie.append(...vedette({ card: reste[0] }, 'C’est forcément elle', 'Joue-la, c’est la seule qui colle à tous tes indices.', el('button', { class: 'bouton creux', type: 'button', onclick: () => recommencer('cd') }, 'Nouvelle partie'))); return; }
    if (reste.length <= 40) liste.append(el('h2', { class: 'sous-titre', text: 'Les cartes encore possibles' }), el('div', { class: 'restantes' }, reste.map(i => { const c = D.cards[i]; return el('button', { class: 'vignette', type: 'button', onclick: () => { jouerCarte(i); window.scrollTo({ top: 0, behavior: calme.matches ? 'auto' : 'smooth' }); }, 'aria-label': 'J’ai joué ' + c[0] + ', ' + extension(i) + ', numéro ' + c[2] },
      carte(i), el('strong', { text: c[0] }), el('span', { text: extension(i) }), el('span', { text: 'n° ' + c[2] + ', ' + (c[6] || '?') + ' PV' }), el('span', { text: D.rarities[c[7]] }), D.illus[c[8]] ? el('span', { text: D.illus[c[8]].replace(/\s+/g, ' ') }) : null); })));
    const montrer = bons => {
      sortie.textContent = '';
      const [b, ...autres] = bons; coup('cd', { petit: hist.length ? 'Tape dans le jeu' : 'Commence par', grand: aTaper(b.card), gestes: [boutonCopier(b.card, true)] });
      sortie.append(...vedette(b, hist.length ? 'Joue cette carte' : 'Commence par cette carte', 'Après elle, il en resterait environ\u00a0' + nombre(Math.max(1, Math.round(b.exp))) + '.', el('button', { class: 'bouton creux', type: 'button', onclick: () => jouerCarte(b.card) }, 'Je l’ai jouée')));
      if (autres.length) sortie.append(el('h3', { class: 'sous-titre', text: 'Ou une de celles-ci' }), el('div', { class: 'autres' }, autres.map(x => el('button', { class: 'autre', type: 'button', onclick: () => jouerCarte(x.card), 'aria-label': 'J’ai joué ' + D.cards[x.card][0] },
        carte(x.card), el('span', {}, el('strong', { style: 'color: var(--encre)', text: D.cards[x.card][0] }), H.cardSet(x.card)[1] + ', n° ' + D.cards[x.card][2])))));
    };
    if (!hist.length) { montrer(PREMIERES); return; }
    if (!sortie.childElementCount) sortie.append(el('p', { class: 'doux', text: 'Je cherche le meilleur coup…' }));
    setTimeout(() => { if (jeton === jetonCd) montrer(H.cdBest(reste, o, 3)); }, 40);
  };
  (function rechercheCd() {
    const champ = $('#cd-search'), boite = $('#cd-results'); let items = [], actif = -1;
    // Sur téléphone, le champ monte en haut de l'écran pour laisser la place aux résultats au-dessus du clavier
    champ.addEventListener('focus', () => { if (matchMedia('(hover: none)').matches) setTimeout(() => champ.scrollIntoView({ block: 'start', behavior: calme.matches ? 'auto' : 'smooth' }), 260); });
    const fermer = () => { boite.hidden = true; champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant'); actif = -1; };
    const prendre = i => { champ.value = ''; fermer(); jouerCarte(i); champ.focus({ preventScroll: true }); };
    const peindre = () => { [...boite.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === actif)); if (k === actif) b.scrollIntoView({ block: 'nearest' }); }); if (actif >= 0) champ.setAttribute('aria-activedescendant', 'cd-opt-' + actif); };
    champ.addEventListener('input', debounce(() => {
      items = H.searchCards(champ.value, 12); boite.textContent = ''; if (!champ.value.trim()) return fermer();
      if (!items.length) boite.append(el('p', { text: 'Aucune carte trouvée. Essaie avec moins de mots.' }));
      items.forEach((i, k) => boite.append(el('button', { type: 'button', role: 'option', id: 'cd-opt-' + k, tabindex: '-1', onclick: () => prendre(i) }, carte(i), el('span', { class: 'quoi' }, el('strong', { text: D.cards[i][0] }), el('span', { text: extension(i) + ', n° ' + D.cards[i][2] + ', ' + (D.cards[i][6] ? D.cards[i][6] + ' PV' : 'sans PV') + ', ' + D.rarities[D.cards[i][7]] })))));
      boite.hidden = false; champ.setAttribute('aria-expanded', 'true'); actif = items.length ? 0 : -1; peindre();
    }, 90));
    champ.addEventListener('keydown', e => {
      if (boite.hidden) return;
      if (e.key === 'ArrowDown') { actif = Math.min(items.length - 1, actif + 1); peindre(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { actif = Math.max(0, actif - 1); peindre(); e.preventDefault(); }
      else if (e.key === 'Enter' && actif >= 0) { prendre(items[actif]); e.preventDefault(); }
      else if (e.key === 'Escape') { fermer(); e.preventDefault(); }
    });
    document.addEventListener('click', e => { if (!e.target.closest('.cherche')) fermer(); });
    $('#cd-reset').addEventListener('click', () => recommencer('cd'));
    $('#cd-tmax').addEventListener('change', e => { S.cd.tmax = +e.target.value; change('cd'); });
  })();

  // =====================================================================
  // Connexions et Les Voisins : une grille de noms
  // =====================================================================
  const TEINTES = ['var(--vert)', 'var(--bleu)', 'var(--rose)', 'var(--corail)'];
  const lireNoms = k => H.parseNames(S[k].text);
  // Corrige un nom sans déplacer les autres : la place dans la liste est la place dans la grille
  function corriger(k, place, noms, i) {
    const n = k === 'cx' ? 16 : 9, champ = el('input', { class: 'correction', type: 'text', list: 'especes', value: noms[i] && noms[i].id ? H.spName(noms[i].id) : '', 'aria-label': 'Nom de la case ' + (i + 1), autocomplete: 'off', spellcheck: 'false' });
    if (!$('#especes').childElementCount) $('#especes').append(...D.species.map(s => el('option', { value: s[0] })));
    let fini = false; const valider = garder => { if (fini) return; fini = true; const v = champ.value.trim(); if (garder && v) { const L = Array.from({ length: Math.max(noms.length, i + 1) }, (_, q) => (noms[q] ? (noms[q].id ? H.spName(noms[q].id) : noms[q].input) : '?')); L[i] = v.replace(/[,;\n/]+/g, ' '); S[k].text = L.slice(0, Math.max(n, L.length)).join(', '); remplirChamps(k); change(k); } else dessiner[k](); };
    champ.addEventListener('keydown', e => { if (e.key === 'Enter') valider(true); else if (e.key === 'Escape') valider(false); });
    champ.addEventListener('blur', () => valider(true)); champ.addEventListener('change', () => { if (H.norm(champ.value) && D.nameIndex.has(H.norm(champ.value))) valider(true); });
    place.append(champ); champ.focus(); champ.select();
  }
  // La longueur du plus long mot : la feuille de style y ajuste la taille du nom, pour ne jamais le couper sur un petit écran
  const longueur = (...noms) => Math.max(...noms.map(n => Math.max(...n.split(/[\s-]+/).map(m => m.length))));
  function caseNom(k, noms, i, attrs, ...dedans) {
    attrs = attrs || {}; if (noms[i]) attrs.style = (attrs.style ? attrs.style + '; ' : '') + '--n: ' + longueur(noms[i].id ? H.spName(noms[i].id) : noms[i].input);
    const p = noms[i], flou = p && p.id && (S[k].doutes || []).includes(p.id), cls = !p ? 'vide' : p.id ? (flou ? 'douteux' : '') : 'inconnu';
    return el('button', Object.assign({ type: 'button', class: 'pokemon ' + cls, onclick: e => { if (!$('.correction', e.currentTarget)) corriger(k, e.currentTarget, noms, i); }, 'aria-label': 'Case ' + (i + 1) + ' : ' + (p ? (p.id ? H.spName(p.id) : p.input + ', inconnu') : 'vide') + '. Toucher pour corriger.' }, attrs),
      el('span', { class: 'numero', text: String(i + 1) }), p ? el('span', { text: p.id ? H.spName(p.id) : p.input === '?' ? '?' : p.input }) : null, p && p.fuzzy ? el('small', { text: 'lu « ' + p.input + ' »' }) : flou ? el('small', { text: 'à vérifier' }) : null, dedans);
  }
  function etatNoms(k, n, noms) { $('#v-' + JEU_DE[k] + ' .plan-noms').classList.toggle('complet', noms.length === n && noms.every(p => p.id)); ajuster($('#' + k + '-in')); $('#' + k + '-in-clear').hidden = !S[k].text; const ok = noms.filter(p => p.id).length; $('#' + k + '-status').textContent = noms.length ? ok + ' sur ' + n + ' reconnus' : ''; return ok; }
  function manqueNoms(k, n, noms, sortie) {
    const inconnus = noms.filter(p => !p.id && p.input !== '?').map(p => '« ' + p.input + ' »'), trous = noms.filter(p => p.input === '?').length;
    if (noms.length > n) { sortie.append(alerte('Il y a trop de noms', 'Il en faut ' + n + ', tu en as ' + noms.length + '. Retire ceux en trop.')); return; }
    if (inconnus.length) sortie.append(alerte('Nom inconnu : ' + inconnus.join(', '), 'Touche la case rouge pour l’écrire autrement.'));
    else if (trous) sortie.append(alerte('Il manque ' + plural(trous, 'nom', 'noms'), 'Touche chaque case « ? » pour écrire le nom affiché dans le jeu.'));
    else sortie.append(el('div', { class: 'consigne' }, el('h2', { text: noms.length ? 'Encore ' + plural(n - noms.length, 'nom', 'noms') : k === 'cx' ? 'Donne-moi la grille' : 'Donne-moi les neuf cartes' }), el('p', { class: 'doux', text: noms.length ? 'Garde l’ordre du jeu : ligne par ligne, de gauche à droite.' : COLLE() + ' une capture en haut de la page, ou tape les noms dans l’ordre du jeu.' }),
      noms.length ? null : el('button', { class: 'bouton creux', type: 'button', 'data-exemple': k }, 'Voir un exemple')));
  }

  let fixeCx = null;          // groupe choisi à la main
  // Les groupes validés dans le jeu (lus dans les bandeaux) sont sûrs : on ne garde que les découpages qui les contiennent
  const masquesCx = (ids, valides) => (valides || []).map(v => v.map(id => ids.indexOf(id))).filter(l => l.length === 4 && !l.includes(-1)).map(l => l.reduce((m, i) => m | (1 << i), 0));
  function resoudreCx(ids, valides) {
    const sols = H.solveConnexions(ids), masques = masquesCx(ids, valides); if (!masques.length) return sols;
    const bons = sols.filter(s => masques.every(m => s.some(g => g.mask === m))); if (bons.length) return bons;
    const reste = ids.map((_, i) => i).filter(i => !masques.some(m => m & (1 << i))), connus = H.connexionGroups(ids);
    const faits = masques.map(mask => connus.find(g => g.mask === mask) || { mask, labels: ['Groupe déjà trouvé'], kind: 'normal' });
    if (!reste.length) return [faits];
    return H.solveConnexions(reste.map(i => ids[i])).map(s => faits.concat(s.map(g => Object.assign({}, g, { mask: reste.reduce((m, i, j) => (g.mask & (1 << j) ? m | (1 << i) : m), 0) }))));
  }
  dessiner.cx = function () {
    ruban('cx'); dessinerDepot('connexions');
    const noms = lireNoms('cx'); if (S.cx.total && noms.length > S.cx.total) delete S.cx.total;
    const total = S.cx.total || 16, ok = etatNoms('cx', total, noms), g = $('#cx-grille'), sortie = $('#cx-out'); g.textContent = ''; sortie.textContent = ''; coup('cx', null);
    const grille = el('div', { class: 'grille g4' }); g.append(grille);
    if (ok !== total || noms.length !== total) {
      for (let i = 0; i < Math.max(total, Math.min(noms.length, 20)); i++) grille.append(caseNom('cx', noms, i)); manqueNoms('cx', total, noms, sortie);
      if (ok === noms.length && [4, 8, 12].includes(ok)) sortie.append(el('button', { class: 'bouton creux', type: 'button', style: 'margin-top: 16px', onclick: () => { S.cx.total = ok; change('cx'); } }, 'Il ne reste que ces ' + ok + ' cases dans le jeu'));
      return;
    }
    const nouvelle = () => recommencer('cx'), ids = noms.map(p => p.id), sols = resoudreCx(ids, S.cx.valides), dejaFaits = s => { const m = masquesCx(ids, S.cx.valides); return s.map((x, k) => k).filter(k => m.includes(s[k].mask)); };
    if (!sols.length) { for (let i = 0; i < total; i++) grille.append(caseNom('cx', noms, i)); sortie.append(alerte('Aucun découpage trouvé', 'Un des noms est sans doute mal lu. Touche une case pour le corriger.')); return; }
    if (S.cx.foundFor !== S.cx.text) { S.cx.foundFor = S.cx.text; S.cx.found = dejaFaits(sols[0]); S.cx.sol = 0; fixeCx = null; }
    const quel = Math.min(S.cx.sol || 0, sols.length - 1), sol = sols[quel], faits = (S.cx.found || []).filter(k => k < sol.length), groupeDe = i => sol.findIndex(x => x.mask & (1 << i));
    const nomsDe = k => ids.filter((_, i) => sol[k].mask & (1 << i)).map(H.spName), reste = sol.map((_, k) => k).filter(k => !faits.includes(k));
    if (fixeCx !== null && !reste.includes(fixeCx)) fixeCx = null;
    const actif = fixeCx !== null ? fixeCx : reste.length ? reste[0] : null;
    const fait = k => { S.cx.found = faits.concat(k); fixeCx = null; change('cx'); }, defait = k => { S.cx.found = faits.filter(x => x !== k); change('cx'); };
    // comme dans le jeu, un groupe validé part en bandeau et les cases restantes se resserrent
    faits.forEach(k => grille.append(el('div', { class: 'bandeau', style: '--g: ' + TEINTES[k] }, el('strong', { text: sol[k].labels[0] }), el('span', { text: nomsDe(k).join(', ') }), el('button', { class: 'lien', type: 'button', onclick: () => defait(k) }, 'Annuler'))));
    ids.forEach((id, i) => { const k = groupeDe(i); if (faits.includes(k)) return; const la = k === actif;
      const c = caseNom('cx', noms, i, { style: '--gt: var(--noir); --g: ' + TEINTES[k] }, la ? eclat() : null); if (la) c.classList.add('brille'); $('.numero', c).textContent = String(k + 1); grille.append(c); });
    if (actif === null) { sortie.append(el('div', { class: 'consigne en-barre' }, el('h2', { text: 'Grille terminée' }), el('p', { class: 'doux', text: 'Tous les groupes sont validés.' }), el('button', { class: 'bouton', type: 'button', onclick: nouvelle }, 'Nouvelle grille'))); coup('cx', { grand: 'Grille terminée', gestes: [geste('Nouvelle grille', nouvelle)] }); }
    else coup('cx', { petit: 'Groupe ' + (actif + 1) + ' sur ' + sol.length, grand: sol[actif].labels.join(', ou '), gestes: [geste('Validé', () => fait(actif))] });
    if (actif !== null) sortie.append(el('div', { class: 'consigne en-barre' }, el('p', { class: 'doux', text: 'Groupe ' + (actif + 1) + (faits.length ? ', ' + plural(faits.length, 'déjà validé', 'déjà validés') : ' sur ' + sol.length) }), el('h2', { text: sol[actif].labels.join(', ou ') }),
      el('p', { text: 'Dans le jeu, sélectionne les quatre cases qui brillent :' }), el('ul', { class: 'quatre' }, nomsDe(actif).map(n => el('li', { text: n }))),
      el('button', { class: 'bouton', type: 'button', onclick: () => fait(actif) }, reste.length > 1 ? 'Groupe validé, au suivant' : 'Groupe validé')));
    sortie.append(el('div', { class: 'groupes', role: 'group', 'aria-label': 'Les groupes' }, sol.map((x, k) => { const f = faits.includes(k); return el('button', { class: 'groupe' + (f ? ' fait' : ''), type: 'button', 'aria-pressed': String(k === actif), style: '--gt: var(--noir); --g: ' + TEINTES[k], onclick: () => { if (f) defait(k); fixeCx = k; dessiner.cx(); } },
      el('span', { class: 'numero', text: String(k + 1) }), el('strong', { text: x.labels[0] }), el('span', { text: nomsDe(k).join(', ') })); })));
    if (sols.length > 1) sortie.append(el('div', { class: 'essais-autres' }, el('p', { class: 'doux', text: 'Plusieurs découpages collent. Tu vois le ' + (quel === 0 ? 'plus probable' : 'n° ' + (quel + 1)) + ', sur ' + Math.min(sols.length, 6) + '.' }), el('button', { class: 'lien', type: 'button', onclick: () => { S.cx.sol = (quel + 1) % Math.min(sols.length, 6); S.cx.found = dejaFaits(sols[S.cx.sol]); fixeCx = null; change('cx'); } }, 'Le jeu refuse ? Voir le suivant')));
  };

  // Même lignée, mêmes types, même génération : deux noms possibles pour une carte dont le nom ne se lisait pas. Le rangement est le même.
  const signature = id => H.lineage(id) + '/' + H.sp(id)[1] + '/' + H.spTypes(id).slice().sort().join('/');
  const jumeaux = (id, noms) => D.species.map((_, i) => i + 1).filter(j => j !== id && signature(j) === signature(id) && !noms.some(p => p.id === j));
  dessiner.cl = function () {
    ruban('cl'); dessinerDepot('classeur');
    const noms = lireNoms('cl'), ok = etatNoms('cl', 9, noms), g = $('#cl-grille'), sortie = $('#cl-out'); g.textContent = ''; sortie.textContent = ''; coup('cl', null);
    const saisie = () => { const c = el('div', { class: 'classeur', style: '--ecart: 10px' }); for (let i = 0; i < Math.max(9, Math.min(noms.length, 12)); i++) c.append(el('div', { class: 'poche' }, caseNom('cl', noms, i))); g.append(c); };
    if (ok !== 9 || noms.length !== 9) { saisie(); manqueNoms('cl', 9, noms, sortie); return; }
    const sol = H.solveBinder(noms.map(p => p.id));
    if (!sol) {
      saisie(); const flous = noms.filter(p => (S.cl.doutes || []).includes(p.id));
      sortie.append(alerte('Aucun rangement ne marche', flous.length ? 'Un nom est sans doute mal lu. Commence par ' + enumere(flous.map(p => H.spName(p.id))) + ' : touche ' + (flous.length > 1 ? 'les cases entourées' : 'la case entourée') + ' pour corriger.' : 'Un des neuf noms est sans doute mal recopié. Touche une case pour le corriger.')); return;
    }
    if (S.cl.posesDe !== S.cl.text) { S.cl.posesDe = S.cl.text; S.cl.poses = 0; }
    const poses = Math.min(9, S.cl.poses || 0), L = Math.floor(poses / 3), lot = petit.matches ? Math.min(9, L * 3 + 3) : poses + 1, poser = n => { S.cl.poses = n; change('cl'); }, commun = (a, b) => H.binderLink(sol[a], sol[b])[0] || '', court = (a, b) => commun(a, b).replace(/^lignée .*/, 'lignée');
    const c = el('div', { class: 'classeur' });
    sol.forEach((id, i) => { const la = i >= poses && i < lot, autres = (S.cl.flous || []).includes(id) ? jumeaux(id, noms).map(H.spName) : [], t = el('button', { type: 'button', style: '--n: ' + Math.max(longueur(H.spName(id)), ...autres.map(n => .86 * longueur(n))), class: 'pokemon' + (la ? ' brille' : i < poses ? ' posee' : ''), 'aria-label': 'Case ' + (i + 1) + ' : ' + H.spName(id) + (i < poses ? ', posée' : ''), onclick: () => { S.cl.poses = i < poses ? i : i + 1; change('cl'); } }, la ? eclat() : null,
      el('span', { class: 'numero', text: String(i + 1) }), H.spName(id), autres.map(n => el('span', { class: 'ou', text: 'ou ' + n })), el('span', { class: 'detail', text: H.spTypes(id).join(', ') }), el('span', { class: 'detail', text: 'Gén. ' + H.sp(id)[1] + ', lignée ' + H.lineage(id) }));
      const p = el('div', { class: 'poche' }, t); if (i % 3 < 2) p.append(el('span', { class: 'lienv', title: commun(i, i + 1), text: court(i, i + 1) })); if (i < 6) p.append(el('span', { class: 'lienb', title: commun(i, i + 3), text: court(i, i + 3) })); c.append(p); });
    g.append(c);
    const nouvelle = () => recommencer('cl');
    if (poses >= 9) { sortie.append(el('div', { class: 'consigne en-barre' }, el('h2', { text: 'Page rangée' }), el('p', { class: 'doux', text: 'Les neuf cartes sont à leur place.' }), el('button', { class: 'bouton', type: 'button', onclick: nouvelle }, 'Nouvelle page'))); coup('cl', { grand: 'Page rangée', gestes: [geste('Nouvelle page', nouvelle)] }); }
    else { const ou = ['en haut', 'au milieu', 'en bas'][L] + (L === 1 && poses % 3 === 1 ? '' : [' à gauche', ' au centre', ' à droite'][poses % 3]);
      coup('cl', { petit: 'Ligne ' + ['du haut', 'du milieu', 'du bas'][L] + (poses % 3 ? ', la suite' : ''), grand: sol.slice(poses, lot).map(H.spName).join(', '), gestes: [geste(lot - poses > 1 ? 'Posées' : 'Posée', () => poser(lot))] });
      sortie.append(el('div', { class: 'consigne en-barre' }, el('p', { class: 'doux', text: 'Carte ' + (poses + 1) + ' sur 9' }), el('h2', { text: 'Pose ' + H.spName(sol[poses]) }), el('p', { text: 'Dans le jeu, mets cette carte ' + ou + ', comme sur la grille.' }),
        el('button', { class: 'bouton', type: 'button', onclick: () => poser(poses + 1) }, poses < 8 ? 'C’est posé, au suivant' : 'C’est posé'), el('p', { class: 'doux petit', style: 'margin-top: 20px', text: 'Les étiquettes vertes montrent ce que deux voisines ont en commun.' }))); }
  };
  for (const k of ['cx', 'cl']) {
    const t = $('#' + k + '-in');
    t.addEventListener('input', debounce(() => { S[k].text = t.value; change(k); }, 160));
    $('#' + k + '-in-clear').addEventListener('click', () => { if (enCours[k]()) recommencer(k); t.focus(); });
  }

  // =====================================================================
  // Coffre
  // =====================================================================
  const ENERGIES = [['Plante', '#3FA64B'], ['Feu', '#E8562A'], ['Eau', '#2E86E0'], ['Électrique', '#E5AE00'], ['Psy', '#9A4FD0'], ['Combat', '#A9623A']];
  const ronde = k => el('span', { class: 'energie-ronde', style: '--e: ' + ENERGIES[k][1], title: ENERGIES[k][0] }, svg('e' + k));
  const mini = code => el('span', { class: 'mini', role: 'img', 'aria-label': code.map(k => ENERGIES[k][0]).join(', ') }, code.map(ronde));
  let fente = null;           // case du code en cours de changement
  dessiner.mm = function () {
    ruban('mm');
    const m = S.mm, tour = $('#mm-tour'), hist = $('#mm-hist'), codes = $('#mm-codes'); tour.textContent = ''; hist.textContent = ''; codes.textContent = ''; coup('mm', null);
    const reste = H.mmCandidates(m.hist), ouvert = m.hist.some(h => h.b === 4);
    compte($('#place-coffre'), 'mm', reste.length, 'code possible', 'codes possibles'); $('#v-coffre .bande').classList.toggle('serree', petit.matches);
    $('#mm-reset').hidden = !m.hist.length;
    if (!m.hist.length) hist.append(el('li', { class: 'doux', text: 'Tes codes joués s’afficheront ici.' }));
    m.hist.forEach((h, j) => hist.append(el('li', { class: 'ligne-code' }, el('span', { class: 'rang', text: String(j + 1) }), mini(h.g), el('span', { class: 'resultat' }, el('b', { style: '--p: var(--jeu-g)', 'aria-label': h.b + ' bien placées', text: String(h.b) }), el('b', { style: '--p: var(--jeu-y)', 'aria-label': h.w + ' ailleurs', text: String(h.w) })))));
    if (m.hist.length) hist.append(el('li', {}, el('button', { class: 'lien', type: 'button', onclick: () => { m.hist.pop(); m.cur = []; m.b = m.w = 0; change('mm'); } }, 'Retirer le dernier')));
    if (ouvert) { tour.append(el('h2', { text: 'Coffre ouvert' }), el('p', { class: 'doux', style: 'margin: 6px 0 14px', text: 'En ' + plural(m.hist.length, 'essai', 'essais') + '.' }), el('div', { class: 'plaque brille vif' }, eclat(), m.hist.find(h => h.b === 4).g.map(k => el('span', { class: 'fente' }, ronde(k)))), el('div', { class: 'actions en-barre' }, el('button', { class: 'bouton', type: 'button', onclick: () => recommencer('mm') }, 'Nouveau coffre'))); coup('mm', { petit: 'En ' + plural(m.hist.length, 'essai', 'essais'), grand: 'Coffre ouvert', gestes: [geste('Nouveau coffre', () => recommencer('mm'))] }); return; }
    if (!reste.length) { tour.append(alerte('Aucun code ne colle', 'Un essai ou une réponse a été mal recopié. Retire le dernier essai et ressaisis-le.')); return; }
    const mieux = H.mmBest(reste), conseil = H.CODES[mieux.guess], perso = m.cur.length === 4 && m.cur.every(v => v != null) && m.cur.some((v, i) => v !== conseil[i]), code = perso ? m.cur : conseil;
    tour.append(el('h2', { text: perso ? 'Le code que tu as joué' : reste.length === 1 ? 'C’est forcément ce code' : 'Joue ce code' }), el('p', { class: 'doux', style: 'margin: 6px 0 14px', text: perso ? 'Touche une énergie pour la changer.' : reste.length === 1 ? 'C’est le seul qui colle à toutes les réponses.' : (mieux.isCand ? 'Il peut ouvrir le coffre. ' : '') + 'Au pire, il restera ' + plural(mieux.worst, 'code', 'codes') + '.' }));
    tour.append(el('div', { class: 'plaque' + (perso ? '' : ' brille vif'), style: perso ? 'background: var(--creux)' : '' }, perso ? null : eclat(), code.map((k, i) => el('button', { class: 'fente', type: 'button', 'aria-pressed': String(fente === i), 'aria-label': 'Énergie ' + (i + 1) + ' : ' + ENERGIES[k][0] + '. Toucher pour la changer.', onclick: () => { fente = fente === i ? null : i; dessiner.mm(); } }, ronde(k)))));
    if (fente !== null) tour.append(el('div', { class: 'palette', role: 'group', 'aria-label': 'Choisir l’énergie ' + (fente + 1) }, ENERGIES.map(([n], k) => el('button', { type: 'button', onclick: () => { m.cur = code.slice(); m.cur[fente] = k; fente = fente < 3 ? fente + 1 : null; change('mm'); } }, ronde(k), n))));
    tour.append(el('div', { class: 'actions', style: 'margin-top: 10px' }, perso ? el('button', { class: 'lien', type: 'button', onclick: () => { m.cur = []; fente = null; change('mm'); } }, 'Revenir au code conseillé') : fente === null ? el('button', { class: 'lien', type: 'button', onclick: () => { fente = 0; dessiner.mm(); } }, 'J’ai joué un autre code') : null));
    const suivantMm = () => { m.hist.push({ g: code.slice(), b: m.b, w: m.w }); m.cur = []; m.b = m.w = 0; fente = null; change('mm'); if (petit.matches) enHaut(); };
    const choix = (cle, texte, teinte, autre) => el('div', { class: 'choix', style: '--p: ' + teinte }, el('span', {}, el('i', {}), texte), el('div', { class: 'chiffres', role: 'group', 'aria-label': texte }, [0, 1, 2, 3, 4].map(n => el('button', { type: 'button', 'aria-pressed': String(m[cle] === n), disabled: n + m[autre] > 4 && n !== 0, onclick: () => { m[cle] = n; change('mm'); } }, String(n)))));
    tour.append(el('fieldset', { class: 'demande' }, el('legend', { text: 'Qu’a répondu le coffre ?' }), choix('b', 'Bien placées', 'var(--jeu-g)', 'w'), choix('w', 'Bonne énergie, mauvaise place', 'var(--jeu-y)', 'b')),
      el('div', { class: 'actions en-barre' }, el('button', { class: 'bouton', type: 'button', disabled: m.b === 3 && m.w === 1, onclick: suivantMm }, 'Voir le code suivant')));
    coup('mm', { petit: 'Réponse du coffre', grand: m.b + ' bien, ' + m.w + ' ailleurs', gestes: [geste('Code suivant', suivantMm, { disabled: m.b === 3 && m.w === 1 })] });
    if (reste.length > 1 && reste.length <= 12) codes.append(el('h3', { class: 'sous-titre', text: 'Les codes encore possibles' }), el('div', { class: 'codes' }, reste.map(c => mini(H.CODES[c]))));
  };
  $('#mm-reset').addEventListener('click', () => { fente = null; recommencer('mm', 'Coffre remis à zéro.'); });

  // =====================================================================
  // Voltorbe
  // =====================================================================
  const plateau = $('#vb-board'), dit = $('#vb-status'), tuiles = [], indices = { rows: [], cols: [] };
  let mode = 'sur'; try { mode = localStorage.getItem('voltorbe-mode') === 'best' ? 'best' : 'sur'; } catch (e) { /* mode par défaut */ }
  let possibles = null, jetonVb = 0, minuteurVb = 0;
  function indice(genre, n) {
    const nom = genre === 'rows' ? 'Ligne ' + (n + 1) : 'Colonne ' + (n + 1);
    const pts = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 15, placeholder: 'pts', 'aria-label': nom + ', total de points', id: 'vb-' + genre + n + 'p' }), vol = el('input', { type: 'number', inputmode: 'numeric', min: 0, max: 5, 'aria-label': nom + ', nombre de Voltorbe', id: 'vb-' + genre + n + 'v' });
    [pts, vol].forEach((ch, j) => {
      ch.addEventListener('input', () => { const v = ch.value === '' ? null : parseInt(ch.value, 10); S.vb[genre][n][j] = Number.isFinite(v) ? v : null; S.vb.doubts = (S.vb.doubts || []).filter(d => !(d.k === genre && d.idx === n && d.j === j)); change('vb');
        if (j === 1 && ch.value.length === 1 || j === 0 && (ch.value.length === 2 || +ch.value > 1)) suivant(ch); });
      ch.addEventListener('keydown', e => { if (e.key === 'Enter') { suivant(ch); e.preventDefault(); } }); ch.addEventListener('focus', () => ch.select());
    });
    indices[genre].push([pts, vol]);
    return el('div', { class: 'indice' }, el('label', {}, pts), el('label', { class: 'combien' }, svg('i-voltorbe'), vol));
  }
  // On remplit les 20 nombres d'affilée : le curseur saute seul au champ vide suivant
  function suivant(ch) { const L = [...indices.rows, ...indices.cols].flat(), i = L.indexOf(ch), p = L.slice(i + 1).find(x => x.value === ''); if (p) p.focus({ preventScroll: true }); }
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      const i = r * 5 + c, t = el('button', { type: 'button', class: 'tuile' }); t.addEventListener('click', () => toucherTuile(i)); tuiles.push(t); plateau.append(t);
    }
    plateau.append(indice('rows', r));
  }
  for (let c = 0; c < 5; c++) plateau.append(indice('cols', c));
  function remplirIndices() { ['rows', 'cols'].forEach(k => indices[k].forEach((p, n) => p.forEach((ch, j) => { const v = S.vb[k][n][j]; ch.value = v == null ? '' : v; }))); }
  // Toucher une carte : ses valeurs encore possibles d'abord, puis les autres, puis cachée
  function toucherTuile(i) {
    const s = S.vb, bons = possibles && !s.known[i] ? possibles[i] : null; if (bons) s.ordre = [i, [1, 2, 3].sort((a, b) => (bons.has(b) - bons.has(a)) || a - b)];
    const suite = s.ordre && s.ordre[0] === i ? s.ordre[1] : [1, 2, 3], p = suite.indexOf(s.known[i]); reveler(i, s.known[i] ? (p < 2 ? suite[p + 1] : 0) : suite[0]);
  }
  function reveler(i, v) { const s = S.vb; s.known[i] = v; s.perdu = null; s.doubts = (s.doubts || []).filter(d => d.card !== i); change('vb'); }
  const place = i => 'ligne ' + (Math.floor(i / 5) + 1) + ', colonne ' + (i % 5 + 1), pct = x => Math.round(x * 100) + ' %';
  function tuile(i, cls, gros, fin, risque, dire) {
    const t = tuiles[i]; t.className = 'tuile' + (cls ? ' ' + cls : ''); t.textContent = '';
    if (cls.includes('brille')) t.append(eclat());
    t.append(gros === 'V' ? svg('i-voltorbe') : el('span', { class: 'gros', text: gros }));
    if (fin) t.append(el('span', { class: 'fin', text: fin }));
    if (risque) t.append(el('span', { class: 'jauge', style: 'width: ' + Math.round(risque * 100) + '%' }));
    t.setAttribute('aria-label', 'Carte ' + place(i) + ' : ' + dire);
  }
  function plateauNu() { for (let i = 0; i < 25; i++) { const k = S.vb.known[i]; if (k) tuile(i, 'vue' + (k >= 2 ? ' bonne' : ''), String(k), '', 0, 'retournée, ' + k); else tuile(i, 'cachee', '?', '', 0, 'cachée'); } }
  function erreurIndices() {
    let manque = 0; ['rows', 'cols'].forEach(k => indices[k].forEach((p, n) => p.forEach((ch, j) => { const vide = S.vb[k][n][j] == null; ch.classList.toggle('manque', vide); ch.classList.toggle('doute', (S.vb.doubts || []).some(d => d.k === k && d.idx === n && d.j === j)); if (vide) manque++; })));
    if (manque) return { manque };
    for (const k of ['rows', 'cols']) for (let n = 0; n < 5; n++) { const [s, v] = S.vb[k][n], nom = (k === 'rows' ? 'Ligne ' : 'Colonne ') + (n + 1); if (v < 0 || v > 5 || s < 0) return { msg: nom + ' : nombre de Voltorbe impossible.' }; const libre = 5 - v; if (s < libre || s > libre * 3) return { msg: nom + ' : ' + s + ' points avec ' + v + ' Voltorbe, c’est impossible. Vérifie ces deux nombres.' }; }
    const somme = (k, j) => S.vb[k].reduce((a, x) => a + x[j], 0);
    if (somme('rows', 0) !== somme('cols', 0)) return { msg: 'Les lignes totalisent ' + somme('rows', 0) + ' points et les colonnes ' + somme('cols', 0) + ' : une case d’indice est mal recopiée.' };
    if (somme('rows', 1) !== somme('cols', 1)) return { msg: 'Les lignes comptent ' + somme('rows', 1) + ' Voltorbe et les colonnes ' + somme('cols', 1) + ' : une case d’indice est mal recopiée.' };
    return null;
  }
  const direVb = (...x) => { dit.textContent = ''; dit.append(...x.flat(Infinity).filter(Boolean)); };
  const nommer = d => (d.card !== undefined ? 'Carte ' + place(d.card) : (d.k === 'rows' ? 'Ligne ' : 'Colonne ') + (d.idx + 1) + (d.j === 0 ? ', total de points' : ', nombre de Voltorbe'));
  function trancher(d, v) { if (d.card !== undefined) S.vb.known[d.card] = v; else S.vb[d.k][d.idx][d.j] = v; S.vb.doubts = S.vb.doubts.filter(x => x !== d); remplirIndices(); change('vb'); }
  function questions() {
    const ds = S.vb.doubts, d0 = ds.find(d => d.options && d.options.length); ds.forEach(d => { if (d.card !== undefined) tuiles[d.card].classList.add('doute'); });
    direVb(el('h2', { text: ds.length > 1 ? 'Vérifie ces ' + ds.length + ' nombres' : 'Vérifie ce nombre' }), el('p', { class: 'doux', text: 'La capture laisse un doute. Regarde le jeu et touche la bonne valeur, ou corrige la case entourée.' }), el('div', { class: 'questions' }, ds.map(d => {
      return el('div', { class: 'trouve', style: 'margin: 0' }, el('span', { text: nommer(d) }), d.options && d.options.length ? d.options.map(v => el('button', { type: 'button', onclick: () => trancher(d, v) }, d.card !== undefined && v === 0 ? 'cachée' : String(v))) : el('p', { class: 'doux', text: 'Illisible : recopie-le dans la case entourée.' })); })));
    if (d0) coup('vb', { petit: nommer(d0), grand: 'Que vois-tu dans le jeu ?', large: true, gestes: [el('div', { class: 'trouve' }, d0.options.map(v => el('button', { type: 'button', onclick: () => trancher(d0, v) }, d0.card !== undefined && v === 0 ? 'cachée' : String(v))))] });
  }
  dessiner.vb = function () {
    ruban('vb'); dessinerDepot('voltorbe');
    $('#vb-mode-safe').setAttribute('aria-pressed', String(mode === 'sur')); $('#vb-mode-best').setAttribute('aria-pressed', String(mode === 'best'));
    clearTimeout(minuteurVb); plateauNu(); possibles = null; const err = erreurIndices(), attention = !!(S.vb.doubts || []).length || !!(err && err.msg);
    $('#v-voltorbe .plan-vb').classList.toggle('attention', attention);
    if ((S.vb.doubts || []).length) { coup('vb', null); questions(); return; }
    if (err) {
      coup('vb', null);
      if (err.manque) direVb(el('h2', { text: err.manque === 20 ? 'Donne-moi les indices' : 'Encore ' + plural(err.manque, 'nombre', 'nombres') }), el('p', { class: 'doux', text: err.manque === 20 ? COLLE() + ' une capture en haut de la page. Sinon, recopie au bout de chaque ligne et de chaque colonne le total de points, puis le nombre de Voltorbe.' : 'Les cases à remplir sont entourées en jaune. Mets 0 quand il n’y a aucun Voltorbe.' }), err.manque === 20 ? el('p', { style: 'margin-top: 16px' }, el('button', { class: 'bouton creux', type: 'button', 'data-exemple': 'vb' }, 'Voir un exemple')) : null);
      else direVb(alerte('Ces indices se contredisent', err.msg));
      return;
    }
    minuteurVb = setTimeout(calculerVb, 60);
  };
  function calculerVb() {
    const jeton = ++jetonVb, s = S.vb, known = s.known.slice();
    const nouvelle = () => recommencer('vb', 'Nouvelle grille.'), capturer = () => geste('Nouvelle capture', () => choisir('voltorbe'));
    if (s.perdu != null) { tuile(s.perdu, 'piege', 'V', '', 0, 'Voltorbe'); coup('vb', { petit: 'Voltorbe', grand: 'La grille est finie', gestes: [geste('Nouvelle grille', nouvelle)] }); direVb(el('h2', { text: 'Voltorbe, la grille est finie' }), el('p', { class: 'doux', text: 'Ça arrive même avec le bon coup. Passe à la grille suivante.' }), el('div', { class: 'actions' }, el('button', { class: 'bouton en-barre', type: 'button', onclick: nouvelle }, 'Nouvelle grille'), el('button', { class: 'lien', type: 'button', onclick: () => { s.perdu = null; change('vb'); } }, 'Je me suis trompé'))); return; }
    const { sols, overflow } = V.enumerate(s.rows, s.cols, known, 250000);
    if (!sols.length) { coup('vb', null); $('#v-voltorbe .plan-vb').classList.add('attention'); direVb(alerte('Aucune grille ne correspond', 'Vérifie les indices et les chiffres des cartes retournées.')); return; }
    const { cells, finished } = V.analyse(sols, known), n = sols.length, surs = [];
    possibles = cells.map(c => new Set([1, 2, 3].filter(v => c.cnt[v] > 0)));
    for (let i = 0; i < 25; i++) {
      if (known[i]) continue; const c = cells[i], [n0, n1, n2, n3] = c.cnt;
      if (n0 === n) tuile(i, 'piege', 'V', '', 0, 'Voltorbe certain');
      else if (n1 === n) tuile(i, 'rien', '1', 'sans gain', 0, 'un 1 certain, rien à gagner');
      else if (n0 === 0) { surs.push(i); const v = [1, 2, 3].filter(v => c.cnt[v] > 0), q = v.length > 2 ? '1 à 3' : v.join(' ou '); tuile(i, 'brille', q, 'sûr', 0, q + ', aucun risque'); }
      else if (n2 + n3 === 0) tuile(i, 'rien', pct(c.risk), 'sans gain', c.risk, 'seulement 1 ou Voltorbe, risque ' + pct(c.risk));
      else tuile(i, '', pct(c.risk), 'gain ' + pct(c.gain), c.risk, 'risque ' + pct(c.risk) + ', 2 ou 3 à ' + pct(c.gain));
    }
    const grilles = (overflow ? 'Plus de 250 000 grilles possibles' : plural(n, 'grille possible', 'grilles possibles')) + '.';
    if (finished) { coup('vb', { petit: 'Tous les 2 et les 3 sont là', grand: 'Grille finie', gestes: [geste('Nouvelle grille', nouvelle)] }); direVb(el('h2', { text: 'Grille finie' }), el('p', { class: 'doux', text: 'Tous les 2 et les 3 sont retournés. Passe à la suivante.' }), el('div', { class: 'actions en-barre' }, el('button', { class: 'bouton', type: 'button', onclick: nouvelle }, 'Nouvelle grille'))); return; }
    if (surs.length) {
      const nets = surs.filter(i => cells[i].cnt[2] === n || cells[i].cnt[3] === n), retournees = () => { nets.forEach(i => { s.known[i] = cells[i].cnt[2] === n ? 2 : 3; }); change('vb'); }, tout = nets.length === surs.length;
      coup('vb', { petit: 'Aucun risque', grand: surs.length > 1 ? 'Retourne les ' + surs.length + ' cartes qui brillent' : 'Retourne la carte qui brille', seul: !tout, gestes: [tout ? geste('C’est fait', retournees) : capturer()] });
      direVb(el('h2', { text: surs.length > 1 ? 'Retourne les ' + surs.length + ' cartes qui brillent' : 'Retourne la carte qui brille' }), el('p', { text: surs.length > 1 ? 'Aucune ne peut être un Voltorbe.' : 'Elle ne peut pas être un Voltorbe.' }), el('p', { class: 'doux', text: COLLE() + ' ensuite une nouvelle capture, ou touche-' + (surs.length > 1 ? 'les ici pour recopier leur chiffre. ' : 'la ici pour recopier son chiffre. ') + grilles }),
        nets.length ? el('div', { class: 'actions' + (tout ? ' en-barre' : '') }, el('button', { class: 'bouton', type: 'button', onclick: retournees }, tout ? (surs.length > 1 ? 'Je les ai retournées' : 'Je l’ai retournée') : 'J’ai retourné ' + (nets.length > 1 ? 'les ' + nets.length + ' dont le chiffre est connu' : 'celle dont le chiffre est connu'))) : null); return;
    }
    const meilleur = accepte => { let b = -1; for (let i = 0; i < 25; i++) { if (known[i]) continue; const c = cells[i]; if (!accepte(c)) continue; if (b < 0 || c.risk < cells[b].risk - 1e-9 || (Math.abs(c.risk - cells[b].risk) < 1e-9 && c.gain > cells[b].gain)) b = i; } return b; };
    if (mode === 'sur') { const i = meilleur(c => c.risk !== 1 && c.cnt[1] !== n); if (i >= 0) { conseiller(i, cells[i], null, grilles, false, true); return; } }
    const h = meilleur(c => c.gain !== 0 && c.risk !== 1); if (h < 0) { coup('vb', null); return; }
    conseiller(h, cells[h], null, grilles, n <= 150);
    if (n <= 150) setTimeout(() => { if (jeton !== jetonVb) return; try { const b = V.bestMove(sols, known, 300000); if (jeton !== jetonVb || b.c < 0) return; conseiller(b.c, cells[b.c], b.p, grilles, false); } catch (e) { if (jeton === jetonVb) conseiller(h, cells[h], null, grilles, false); } }, 30);
  }
  function conseiller(i, c, finir, grilles, calcule, sur) {
    tuiles.forEach(t => { if (t.classList.contains('brille')) { t.classList.remove('brille'); const e = $('.eclat', t); if (e) e.remove(); } });
    tuiles[i].classList.remove('rien'); tuiles[i].classList.add('brille'); tuiles[i].prepend(eclat());
    const trouve = cls => el('div', { class: 'trouve' + cls }, el('span', { text: 'Tu as trouvé :' }), [1, 2, 3].map(v => el('button', { type: 'button', onclick: () => reveler(i, v) }, String(v))), el('button', { class: 'mal', type: 'button', onclick: () => { S.vb.perdu = i; change('vb'); } }, 'Voltorbe'));
    coup('vb', { petit: 'Risque ' + pct(c.risk) + (c.gain ? ', gain ' + pct(c.gain) : ', sans gain'), grand: 'Retourne la carte qui brille', large: true, gestes: [trouve('')] });
    direVb(el('h2', { text: 'Retourne la carte qui brille' }), el('p', { text: place(i)[0].toUpperCase() + place(i).slice(1) + (sur ? ', la moins risquée.' : '.') }),
      el('div', { class: 'risque' }, el('span', { text: 'Risque ' + pct(c.risk) }), el('i', { style: '--v: ' + pct(c.risk).replace(' ', '') })),
      el('p', { class: 'doux', text: 'Chances d’un 2 ou d’un 3 : ' + pct(c.gain) + '. ' + (finir != null ? 'Chances de finir la grille en jouant au mieux : ' + pct(finir) + '. ' : '') + grilles + (calcule ? ' Je cherche le meilleur coup…' : '') }),
      sur && c.gain === 0 ? el('p', { class: 'doux', text: 'Elle ne rapporte rien, mais elle donne des indices pour la suite.' }) : null,
      c.risk > .3 ? el('p', { class: 'alerte', style: 'margin-top: 12px', text: 'Coup risqué. Si tu tiens à tes jetons, « S’arrêter là » peut être plus sage.' }) : null,
      trouve(' en-barre'));
  }
  $('#vb-reset').addEventListener('click', () => recommencer('vb', 'Grille effacée.'));
  $('#vb-clear').addEventListener('click', () => { const avant = S.vb.known.slice(); S.vb.known = new Array(25).fill(0); S.vb.perdu = null; S.vb.doubts = (S.vb.doubts || []).filter(d => d.card === undefined); change('vb'); avis('Cartes cachées.', 'Annuler', () => { S.vb.known = avant; change('vb'); }); });
  const choisirMode = m => { mode = m; try { localStorage.setItem('voltorbe-mode', m); } catch (e) { /* tant pis */ } dessiner.vb(); };
  $('#vb-mode-safe').addEventListener('click', () => choisirMode('sur')); $('#vb-mode-best').addEventListener('click', () => choisirMode('best'));

  // =====================================================================
  // L'appli : installation, captures partagées depuis le téléphone, copie hors ligne (sw.js)
  // =====================================================================
  const chezLui = /^(benbel23\.github\.io|localhost|127\.0\.0\.1)$/.test(location.hostname) && window.top === window, avecFil = chezLui && 'serviceWorker' in navigator;
  const memo = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { /* tant pis */ } return null; };
  const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let invite = null;
  window.addEventListener('beforeinstallprompt', e => { if (!/Android/.test(navigator.userAgent)) return; e.preventDefault(); invite = e; dessinerAppli(); });
  window.addEventListener('appinstalled', () => { invite = null; dessinerAppli(true); });
  function dessinerAppli(faite) {
    // Seuls Chrome et ses cousins savent envoyer une capture à un site installé
    const b = $('#installer'), la = faite || installee(), android = /Android/.test(navigator.userAgent), partage = android && 'onbeforeinstallprompt' in window;
    b.textContent = ''; b.hidden = !chezLui || !(android || iphone) || (la && (!partage || !!memo('coup-de-pouce-partage-vu'))); if (b.hidden) return;
    const chemin = !partage ? null : el('div', { class: 'chemin', 'aria-hidden': 'true' }, svg('i-capture'), el('i'), svg('i-partager'), el('i'), svg('i-logo'));
    const compris = () => { memo('coup-de-pouce-partage-vu', '1'); dessinerAppli(faite); };
    b.append(el('div', { class: 'appli' }, chemin, la ? [el('h2', { text: 'Partage ta capture directement' }), el('p', { text: 'Dans le jeu, fais ta capture d’écran, touche Partager, puis Coup de pouce. La réponse s’affiche toute seule.' }), el('div', { class: 'gestes' }, el('button', { class: 'lien', type: 'button', onclick: compris }, 'J’ai compris'))]
      : iphone ? [el('h2', { text: 'Garde-le sur ton écran d’accueil' }), el('p', { text: 'Touche Partager dans la barre du navigateur, puis « Sur l’écran d’accueil ». Ensuite, dans le jeu : capture d’écran, Copier, et Coller ici.' })]
        : [el('h2', { text: 'Installe-le, c’est plus rapide' }), el('p', { text: partage ? 'Dans le jeu, tu feras ta capture d’écran, tu toucheras Partager puis Coup de pouce, et la réponse s’affichera toute seule.' : 'Il s’ouvrira comme une appli, même sans réseau. Avec Chrome, tu pourras aussi lui partager tes captures directement.' }),
          invite ? el('div', { class: 'gestes' }, el('button', { class: 'bouton', type: 'button', onclick: async () => { const i = invite; invite = null; i.prompt(); const c = await i.userChoice.catch(() => null); if (!c || c.outcome !== 'accepted') dessinerAppli(); } }, 'Installer'))
            : el('p', { text: 'Ouvre le menu du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».' })]));
  }
  // La capture partagée attend dans le cache : on la lit, puis on nettoie l'adresse
  async function lirePartage() {
    if (!new URLSearchParams(location.search).has('partage')) return; history.replaceState(null, '', location.pathname + location.hash);
    let image = null; try { const c = await caches.open('coup-de-pouce-partage'), r = await c.match('capture'); if (r) { image = await r.blob(); await c.delete('capture'); } } catch (e) { /* rien à lire */ }
    if (!image || !image.size) { avis('La capture partagée n’est pas arrivée. Choisis-la dans ta galerie.'); return; }
    memo('coup-de-pouce-partage-vu', '1'); dessinerAppli(); recevoir(image, 'accueil');
  }
  // Une copie du site reste sur l'appareil : ouverture rapide, même sans réseau
  async function garderCopie() {
    try {
      await navigator.serviceWorker.register('sw.js'); const fil = (await navigator.serviceWorker.ready).active; if (!fil || (navigator.connection && navigator.connection.saveData)) return;
      const ici = $$('script[src^="assets/"], link[href^="assets/"], link[rel="manifest"]').map(x => x.getAttribute('src') || x.getAttribute('href')), autres = ['lecteur', 'lecture', 'ocrad', 'decalque'].map(f => 'assets/' + f + '.js' + VERSION), polices = ['tilt-warp', 'instrument-sans', 'geist'].map(f => 'assets/fonts/' + f + '.woff2');
      fil.postMessage({ version: VERSION.replace(/\W+/g, '-'), garder: [...new Set(['./', ...ici, ...autres, ...polices].map(u => new URL(u, document.baseURI).href))] });
    } catch (e) { /* le site marche aussi sans */ }
  }
  if (avecFil) window.addEventListener('load', () => setTimeout(garderCopie, 1200));

  // =====================================================================
  // Démarrage
  // =====================================================================
  window.Site = { $, $$, el, svg, eclat, nombre, plural, avis, alerte, aller, ouvrirLoupe, imageCarte, calme, D, H, caseColle, suspects, pixels, lireCapture, EXEMPLES };
  ['cd', 'cx', 'cl', 'vb'].forEach(remplirChamps);
  afficher(lireHash()); dessinerAppli(); lirePartage();
})();
