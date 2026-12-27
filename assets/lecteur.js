/* Lecture d'une capture : de quel jeu s'agit-il, et que contiennent ses cases ?
   Ce fichier tourne dans un fil à part (la page reste fluide). Si le navigateur le refuse, la page l'utilise directement. */
(function (root) {
  'use strict';
  const fil = typeof document === 'undefined' && typeof importScripts === 'function';
  if (fil) { root.window = root; importScripts(...['donnees', 'moteur', 'lecture', 'ocrad'].map(f => f + '.js' + root.location.search)); root.Helper.init(root.DATA); }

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

  // Chaque lecteur rend { sur: 0 à 1, ... } : à quel point on reconnaît ce jeu, et ce qui a été lu
  const LECTEURS = {
    cartodle(im) {
      const O = root.LocalOcr, D = root.DATA; if (!O.readCartodle(null, im.reduite).length) return { sur: 0 };
      const essais = [], doutes = [];
      for (const r of O.readCartodle(ocrad(), im.reduite)) {
        const m = O.matchCartodleCard(D, r.text); if (!m.length) continue;
        const i = m[0].i; if (m[0].cost > 4.5 || (m[1] && m[1].cost - m[0].cost < 0.6)) doutes.push(i);
        essais.push({ card: i, fb: r.fb });
      }
      return { sur: essais.length ? 1 : 0, essais, doutes };
    },
    voltorbe(im) {
      let g = null; try { g = root.LocalOcr.readVoltorbe(im.entiere); } catch (e) { g = null; }
      if (!g) return { sur: 0 };
      const lus = g.rows.concat(g.cols).flat().filter(x => x !== null && x !== undefined).length;
      return { sur: g.coherent ? 1 : lus / 20 * Math.max(0, 1 - g.doubts.length / 14), grille: g };
    },
    classeur(im) {
      const D = root.DATA; if (!especes) especes = D.species.map((s, i) => ({ id: i + 1, n: net(s[0]), types: s[2].map(t => D.types[t]), gen: s[1], root: s[5] }));
      const res = root.LocalOcr.readVoisins(ocrad(), im.reduite, especes).filter(r => r.id);
      return { sur: res.length > 11 ? .3 : Math.min(1, res.length / 9), res };
    },
    connexions(im) {
      if (!noms) noms = root.DATA.species.map((s, i) => ({ id: i + 1, n: net(s[0]) }));
      const compter = l => l.filter(x => x && x.score <= .2).length;
      let lus = root.LocalOcr.readNames(ocrad(), im.reduite, noms, 16), nets = compter(lus);
      if (nets < 12) { const clair = sansFondSombre(im.reduite), l = clair && root.LocalOcr.readNames(ocrad(), clair, noms, 16); if (l && compter(l) > nets) { lus = l; nets = compter(l); } }
      // Un texte quelconque « contient » toujours quelques noms lus de travers (écart proche de 0,3) : ce sont les noms bien lus qui font reconnaître le jeu
      return { sur: nets < 5 ? lus.filter(Boolean).length / 100 : .35 + .65 * nets / 16, noms: lus };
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
    if (!LECTEURS[depuis]) return deviner(im);
    if (depuis === 'connexions') { const v = LECTEURS.classeur(im); if (v.sur >= NET.classeur) return Object.assign(v, { jeu: 'classeur' }); }
    const r = Object.assign(LECTEURS[depuis](im), { jeu: depuis });
    if (r.sur >= NET[depuis]) return r;
    const autre = deviner(im, depuis);
    if (autre.sur > Math.max(r.sur, .45)) return autre;
    return r.sur >= MINI[depuis] ? r : { sur: 0 };
  }
  root.Lecteur = { lire, deviner, LECTEURS };
  if (fil) root.onmessage = e => { const { n, im, depuis } = e.data; let r = null, erreur = null; try { r = lire(im, depuis); } catch (x) { erreur = String(x && x.message || x); } root.postMessage({ n, r, erreur }); };
})(typeof window !== 'undefined' ? window : self);
