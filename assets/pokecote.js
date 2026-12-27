/* PokéCote : la cote Cardmarket d'une carte, à partir de son numéro ou de son nom français.
   Source : TCGdex (gratuit, sans clé), qui reprend chaque jour les prix Cardmarket. */
(function () {
  'use strict';
  const { $, el, plural, aller, ouvrirLoupe, imageCarte, D, H } = window.Site;
  const API = 'https://api.tcgdex.net/v2/', PAR_PAGE = 12;
  const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

  // ---------- Extensions connues : nom français et date, retrouvés par l'identifiant TCGdex ----------
  const EXT = new Map();
  D.images.chemins.forEach((c, i) => { const id = c.split('/')[1]; if (id && !EXT.has(id)) EXT.set(id, { nom: D.sets[i][1], date: D.sets[i][2] }); });
  const idExt = id => id.slice(0, id.lastIndexOf('-'));
  const infoExt = id => { const x = idExt(id); return EXT.get(x) || EXT.get(x.replace(/(tg|gg|sv|cc)$/, '')) || { nom: '', date: '' }; };
  const numero = n => String(n).toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1');
  const pocket = id => /^(?:[A-Z]\d|P-[A-Z])/.test(id);      // cartes du jeu mobile, sans cote

  // Les galeries (GG, TG, SV) ont une image que TCGdex n'annonce pas : on la retrouve avec nos propres cartes
  const parNumero = new Map();
  D.cards.forEach((c, i) => { const p = D.images.chemins[c[1]], k = p && p.split('/')[1] + '|' + numero(c[2]); if (k && !parNumero.has(k)) parNumero.set(k, i); });
  function imageDe(langue, c) {
    if (c.image) return t => c.image + '/' + t + '.webp';
    const x = idExt(c.id), base = x.replace(/^(swsh[\d.]+)(tg|gg|sv)$/, '$1'), i = parNumero.get(base + '|' + numero(c.localId));
    if (i !== undefined && imageCarte(i)) return t => imageCarte(i, t);
    return base !== x ? t => 'https://assets.tcgdex.net/' + langue + '/swsh/' + base + '/' + c.localId + '/' + t + '.webp' : null;
  }

  // « 199/197 », « GG69 », « dracaufeu 199 », « evoli ex prismatiques »
  function analyser(texte) {
    const r = { num: null, total: null, mots: [] };
    texte.trim().replace(/\s*\/\s*/g, '/').split(/\s+/).filter(Boolean).forEach(m => {
      const a = /^(?:n°)?([a-z]{0,5}\d{1,4}[a-z]?)(?:\/[a-z]{0,4}0*(\d{1,4}))?$/i.exec(m);
      if (a && r.num === null) { r.num = a[1]; r.total = a[2] ? +a[2] : null; } else r.mots.push(m);
    });
    return r;
  }
  // Noms anglais : « charizard » mène à Dracaufeu
  const anglaises = new Map();
  D.cards.forEach(c => { const k = H.norm(c[9]); if (k && c[3] && D.species[c[3] - 1] && c[0] === H.spName(c[3]) && !D.nameIndex.has(k)) anglaises.set(k, c[3]); });
  // Remet les accents (« evoli » devient « Évoli ») et sépare le nom du Pokémon des autres mots
  function nomPokemon(mots) {
    for (let n = Math.min(3, mots.length); n >= 1; n--) for (let i = 0; i + n <= mots.length; i++) {
      const k = H.norm(mots.slice(i, i + n).join(' ')), id = D.nameIndex.get(k) || anglaises.get(k);
      if (id) return { fr: H.spName(id), autres: mots.slice(0, i).concat(mots.slice(i + n)) };
    }
    return null;
  }
  const anglais = fr => { const c = D.cards.find(x => x[0] === fr); return c ? c[9] : null; };

  async function lister(langue, filtres) {
    const u = new URL(API + langue + '/cards'); Object.entries(filtres).forEach(([k, v]) => u.searchParams.set(k, v));
    const r = await fetch(u); if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json(); return Array.isArray(j) ? j.filter(c => !pocket(c.id)) : [];
  }
  async function trouver(texte) {
    const q = analyser(texte), poke = q.mots.length ? nomPokemon(q.mots) : null;
    const colle = (c, mots) => { const t = H.norm(c.name + ' ' + infoExt(c.id).nom); return mots.every(m => t.includes(H.norm(m))); };
    for (const langue of ['fr', 'en']) {
      const nom = poke ? (langue === 'fr' ? poke.fr : anglais(poke.fr) || poke.fr) : q.mots[0], autres = poke ? poke.autres : q.mots.slice(1);
      const base = {}; if (nom) base.name = nom; let liste = [];
      if (q.num) {
        const f = Object.assign({ localId: q.num.replace(/^0+(?=\d)/, '') }, base);
        if (q.total) liste = await lister(langue, Object.assign({ 'set.cardCount.official': 'eq:' + q.total }, f));
        if (!liste.some(c => numero(c.localId) === numero(q.num))) liste = await lister(langue, f);
        const exactes = liste.filter(c => numero(c.localId) === numero(q.num));
        // « dracaufeu 151 » : 151 peut aussi être le nom de l'extension
        liste = exactes.length || !nom ? exactes : (await lister(langue, base)).filter(c => colle(c, [q.num]));
      } else if (nom) liste = await lister(langue, base);
      // « energie » : la base tient compte des accents, on essaie un « é » à chaque « e »
      if (!liste.length && nom && !poke && langue === 'fr' && !/[éèê]/i.test(nom)) {
        const essais = [...nom].map((l, i) => (/e/i.test(l) ? nom.slice(0, i) + 'é' + nom.slice(i + 1) : null)).filter(Boolean).slice(0, 4), vus = new Set();
        for (const l of await Promise.all(essais.map(name => lister(langue, Object.assign({}, base, q.num ? { localId: q.num.replace(/^0+(?=\d)/, '') } : null, { name }))))) l.forEach(c => { if (!vus.has(c.id)) { vus.add(c.id); liste.push(c); } });
      }
      if (autres.length) { const f = liste.filter(c => colle(c, autres)); if (f.length || langue === 'en') liste = f; }
      if (liste.length) return { langue, liste: liste.sort((a, b) => infoExt(b.id).date.localeCompare(infoExt(a.id).date) || parseInt(b.localId, 10) - parseInt(a.localId, 10) || 0) };
    }
    return { langue: 'fr', liste: [] };
  }
  const fiches = new Map();
  function fiche(langue, id) {
    const cle = langue + id; if (!fiches.has(cle)) fiches.set(cle, fetch(API + langue + '/cards/' + encodeURIComponent(id)).then(r => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).catch(e => { fiches.delete(cle); throw e; }));
    return fiches.get(cle);
  }

  // ---------- Affichage ----------
  const etat = $('#pc-etat'), boite = $('#pc-liste'); let jeton = 0;
  const euros = n => eur.format(n), utile = n => typeof n === 'number' && n > 0;
  function ligne(langue, c) {
    const x = infoExt(c.id), prix = el('div', { class: 'prix' }, el('span', { text: 'Je cherche la cote…' })), infos = el('p', { class: 'infos' }, el('b', { text: 'n° ' + c.localId }), x.nom ? ', ' + x.nom + ' (' + x.date.slice(0, 4) + ')' : '');
    const image = el('span', { class: 'dessinee' }, el('span', { class: 'haut' }, c.name), el('span'), el('span', { class: 'bas', text: 'n° ' + c.localId }));
    const url = imageDe(langue, c), vignette = el(url ? 'button' : 'span', { class: 'carte', type: url ? 'button' : null, 'aria-label': url ? 'Agrandir ' + c.name : null, onclick: url ? () => ouvrirLoupe(url('high')) : null }, image);
    if (url) { const im = el('img', { alt: '', loading: 'lazy' }); im.addEventListener('load', () => im.classList.add('la')); im.addEventListener('error', () => im.remove()); im.src = url('low'); vignette.append(im); }
    fiche(langue, c.id).then(f => {
      const p = (f.pricing && f.pricing.cardmarket) || {}, cote = [p.trend, p.avg30, p.avg, p.low].find(utile), detail = [];
      infos.textContent = ''; infos.append(el('b', { text: 'n° ' + f.localId + (f.set && f.set.cardCount && f.set.cardCount.official ? '/' + f.set.cardCount.official : '') }), ', ' + ((f.set && f.set.name) || x.nom) + (x.date ? ' (' + x.date.slice(0, 4) + ')' : ''), f.rarity ? el('br') : '', f.rarity || '');
      const lien = p.idProduct ? 'https://www.cardmarket.com/fr/Pokemon/Products?idProduct=' + p.idProduct : 'https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=' + encodeURIComponent(c.name + ' ' + c.localId);
      if (utile(p.avg30)) detail.push('moyenne 30 jours ' + euros(p.avg30)); if (utile(p.low)) detail.push('plus bas ' + euros(p.low));
      prix.textContent = '';
      prix.append(el('strong', { text: cote ? euros(cote) : 'Pas de cote' }), el('span', { text: cote ? 'tendance Cardmarket' + (p.updated ? ', ' + new Date(p.updated).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '') : 'regarde les annonces' }),
        detail.length ? el('span', { text: detail.join(', ') }) : '', f.variants && f.variants.reverse && utile(p['trend-holo']) && p['trend-holo'] !== p.trend ? el('span', { text: 'en reverse ' + euros(p['trend-holo']) }) : '',
        el('a', { class: 'bouton', href: lien, target: '_blank', rel: 'noopener' }, 'Voir sur Cardmarket'));
    }).catch(() => { prix.textContent = ''; prix.append(el('strong', { text: 'Cote indisponible' }), el('a', { class: 'bouton creux', href: 'https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=' + encodeURIComponent(c.name + ' ' + c.localId), target: '_blank', rel: 'noopener' }, 'Chercher sur Cardmarket')); });
    return el('article', { class: 'cote' }, vignette, el('div', {}, el('h3', { text: c.name }), infos), prix);
  }
  function montrer(r, depuis) {
    const suite = $('.suite-cotes', boite); if (suite) suite.remove();
    r.liste.slice(depuis, depuis + PAR_PAGE).forEach(c => boite.append(ligne(r.langue, c)));
    const reste = r.liste.length - depuis - PAR_PAGE;
    if (reste > 0) boite.append(el('div', { class: 'actions suite-cotes' }, el('button', { class: 'bouton creux', type: 'button', onclick: () => montrer(r, depuis + PAR_PAGE) }, 'Voir ' + plural(Math.min(PAR_PAGE, reste), 'carte de plus', 'cartes de plus'))));
  }
  async function chercher() {
    const t = $('#pc-champ').value.trim(), moi = ++jeton; boite.textContent = '';
    if (!t) { $('#pc-aide').hidden = false; etat.textContent = 'Tape un numéro ou un nom pour commencer.'; return; }
    $('#pc-aide').hidden = true; etat.textContent = 'Recherche…';
    try {
      const r = await trouver(t); if (moi !== jeton) return;
      etat.textContent = r.liste.length ? plural(r.liste.length, 'carte trouvée', 'cartes trouvées') + (r.liste.length > 1 ? '. Repère la tienne à l’image.' : '.') + (r.langue === 'en' ? ' Fiches en anglais, faute de version française.' : '') : 'Aucune carte trouvée. Vérifie le numéro, ou essaie seulement le nom du Pokémon.';
      if (!r.liste.length) $('#pc-aide').hidden = false;
      montrer(r, 0);
    } catch (e) { if (moi === jeton) { etat.textContent = window.claude ? 'Cet aperçu n’a pas le droit d’aller chercher les prix sur internet. La recherche marche sur le vrai site, benbel23.github.io.' : 'La base de cartes ne répond pas. Vérifie ta connexion, puis relance la recherche.'; } }
  }
  $('#pc-exemples').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#pc-champ').value = b.textContent; chercher(); } });
  $('#pc-form').addEventListener('submit', e => { e.preventDefault(); if (matchMedia('(hover: none)').matches) $('#pc-champ').blur(); chercher(); });
  $('#pc-accueil').addEventListener('submit', e => { e.preventDefault(); $('#pc-champ').value = $('#pc-accueil-champ').value; aller('pokecote'); chercher(); });

  // ---------- Numéro lu sur une photo (approximatif, le lecteur n'est chargé que si on s'en sert) ----------
  const charger = src => new Promise((ok, non) => { if (window.Tesseract) return ok(); const s = el('script', { src }); s.onload = ok; s.onerror = non; document.head.append(s); });
  $('#pc-photo').addEventListener('click', () => $('#pc-fichier').click());
  $('#pc-fichier').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    etat.textContent = 'Je lis le numéro sur la photo…';
    try {
      await charger('https://cdnjs.cloudflare.com/ajax/libs/tesseract.js/5.1.0/tesseract.min.js');
      const r = await window.Tesseract.recognize(f, 'eng'), t = (r && r.data && r.data.text) || '';
      const m = /([A-Z]{0,3}\d{1,3})\s*\/\s*([A-Z]{0,3}\d{1,3})/.exec(t) || /\b((?:TG|GG|SV|RC|SWSH|SM|XY|BW)\s?\d{1,3})\b/.exec(t);
      if (!m) { etat.textContent = 'Je n’arrive pas à lire le numéro (reflets ou cadrage). Tape-le à la main, il est en bas de la carte.'; return; }
      $('#pc-champ').value = m[2] ? m[1] + '/' + m[2] : m[1].replace(/\s/g, ''); chercher();
    } catch (err) { etat.textContent = 'La photo n’a pas pu être lue. Tape le numéro à la main.'; }
  });
  window.Site.cote = { analyser, nomPokemon, trouver, imageDe, numero, infoExt };
})();
