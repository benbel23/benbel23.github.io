/* Lecture d'une capture : de quel jeu s'agit-il, et que contiennent ses cases ?
   Ce fichier tourne dans un fil à part (la page reste fluide). Si le navigateur le refuse, la page l'utilise directement. */
(function (root) {
  'use strict';
  const fil = typeof document === 'undefined' && typeof importScripts === 'function';
  if (fil) { root.window = root; importScripts(...['donnees', 'moteur', 'lecture', 'ocrad'].map(f => f + '.js' + root.location.search)); root.Helper.init(root.DATA); }

  let moteur = null, noms = null, especes = null;
  const ocrad = () => moteur || (moteur = root.__ocradFactory()), net = s => root.Helper.norm(s).replace(/ /g, '');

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
      const lus = root.LocalOcr.readNames(ocrad(), im.reduite, noms, 16);
      // un nom lu de travers (écart proche de 0,3) ne compte presque pas : un texte quelconque en « contient » toujours quelques-uns
      return { sur: lus.reduce((n, x) => n + (x ? Math.max(0, 1 - x.score / .3) : 0), 0) / 16, noms: lus };
    }
  };
  // Du plus rapide et du plus sûr au plus lent. Au-dessus de « net », c'est ce jeu ; sous « mini », ce n'est pas lui.
  const ORDRE = ['cartodle', 'voltorbe', 'classeur', 'connexions'];
  const NET = { cartodle: .5, voltorbe: .55, classeur: .75, connexions: .5 }, MINI = { cartodle: .5, voltorbe: .3, classeur: .3, connexions: .3 };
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
