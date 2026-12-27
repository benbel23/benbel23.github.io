/* Lecture des captures, sans aucun envoi sur internet. Reprise telle quelle de l’ancienne version du site. */
// Lecture locale : Ocrad + correction par la liste des noms de Pokémon (aucun envoi réseau)
(function (root) {
  'use strict';
  const STOP = ['melanger', 'deselectionner', 'valider', 'pieces', 'energie', 'connexions', 'groupes', 'groupe', 'possibles', 'possible', 'vies', 'gagner', 'essai', 'essais', 'rangees', 'coups', 'ranger', 'meilleurs',
    'jour', 'lignee', 'pokemon', 'classeur', 'voisins', 'voisines', 'cartes', 'carte', 'partager', 'generation', 'glisse', 'touche', 'quand', 'points',
    'communs', 'allument', 'disposition', 'chaque', 'commun', 'gagne', 'erreurs', 'retrouve', 'quatre', 'seize'];
  const CONF = ['il1|!jtf', 'o0dq', 'e&c', 'rn', 'uv', 's5', 'b6', 'g9', 'z2'];
  const CLS = {}; CONF.forEach((s, k) => { for (const ch of s) CLS[ch] = k; });
  function dist(a, b) {
    const m = a.length, n = b.length; let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i; const ca = a[i - 1];
      for (let j = 1; j <= n; j++) {
        const cb = b[j - 1], c = ca === cb ? 0 : (CLS[ca] !== undefined && CLS[ca] === CLS[cb] ? 0.35 : 1);
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }
  const clean = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // pixels sombres posés sur une étiquette claire : beaucoup de blanc autour, sur la ligne comme sur la colonne
  function labelMask(img) {
    const W = img.w, H = img.h, d = img.d, S = new Int32Array((W + 1) * (H + 1)), out = new Uint8Array(W * H), R = 30, V = 10;
    for (let y = 0; y < H; y++) { let run = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4;
      run += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) > 225 ? 1 : 0; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + run; } }
    const area = (2 * R + 1) * (2 * V + 1);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = Math.max(0, x - R), b = Math.min(W, x + R + 1), t = Math.max(0, y - V), u = Math.min(H, y + V + 1);
      const n = S[u * (W + 1) + b] - S[t * (W + 1) + b] - S[u * (W + 1) + a] + S[t * (W + 1) + a];
      out[y * W + x] = n / area > 0.45 ? 1 : 0;
    }
    return out;
  }
  function prep(img, scale, mode, y0, y1) {
    const W = img.w * scale, H = (y1 - y0) * scale, out = new Uint8ClampedArray(W * H * 4), d = img.d;
    for (let y = 0; y < H; y++) {
      const sy = y0 + ((y / scale) | 0);
      for (let x = 0; x < W; x++) {
        const i = (sy * img.w + ((x / scale) | 0)) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
        let ink = mode === 0 ? (lum > 170 && sat < 60) : (lum < 80);
        // mode 2 : texte sombre sur une étiquette claire (cases déjà sélectionnées dans le jeu)
        if (mode === 2) { if (!img.lbl) img.lbl = labelMask(img); ink = lum < 130 && img.lbl[sy * img.w + ((x / scale) | 0)] === 1; }
        const o = (y * W + x) * 4; out[o] = out[o + 1] = out[o + 2] = ink ? 0 : 255; out[o + 3] = 255;
      }
    }
    return { width: W, height: H, data: out };
  }
  // names : [{id, n}] avec n = nom normalisé sans espaces ; renvoie [{id, score, order}]
  // Lecture mot par mot : chaque nom est repéré par sa position sur l'image, pour rendre la grille dans l'ordre du jeu
  function readNameBoxes(OCRAD, img, names, count) {
    const W = img.w, H = img.h, d = img.d;
    const lumAt = i => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const satAt = i => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    if (!img.lbl) img.lbl = labelMask(img);
    const inkFns = [i => lumAt(i) > 170 && satAt(i) < 60, i => lumAt(i) < 130 && img.lbl[i] === 1];
    const found = new Map();
    for (const inkOf of inkFns) {
      const ink = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) ink[i] = inkOf(i) ? 1 : 0;
      // élargit chaque trait pour souder les lettres d'un même mot
      const S = new Int32Array((W + 1) * (H + 1));
      for (let y = 0; y < H; y++) { let run = 0; for (let x = 0; x < W; x++) { run += ink[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + run; } }
      const R = 5, V = 1, dil = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = Math.max(0, x - R), b = Math.min(W, x + R + 1), t = Math.max(0, y - V), u = Math.min(H, y + V + 1);
        dil[y * W + x] = S[u * (W + 1) + b] - S[t * (W + 1) + b] - S[u * (W + 1) + a] + S[t * (W + 1) + a] > 0 ? 1 : 0;
      }
      const lab = new Int32Array(W * H), boxes = []; let n = 0;
      for (let p0 = 0; p0 < W * H; p0++) {
        if (!dil[p0] || lab[p0]) continue;
        n++; let x0 = W, x1 = 0, y0 = H, y1 = 0; const st = [p0]; lab[p0] = n;
        while (st.length) { const p = st.pop(), x = p % W, y = (p / W) | 0;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) if (q >= 0 && dil[q] && !lab[q]) { lab[q] = n; st.push(q); } }
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
        if (bh >= 8 && bh <= 40 && bw >= 24 && bw <= 420 && bw > bh * 1.6) boxes.push({ x0, y0, bw, bh });
      }
      for (const bx of boxes.slice(0, 400)) {
        const sc = Math.min(6, Math.max(2, 44 / bx.bh)), pad = 3;
        const sx0 = Math.max(0, bx.x0 - pad), sy0 = Math.max(0, bx.y0 - pad), sw = Math.min(W - sx0, bx.bw + 2 * pad), shh = Math.min(H - sy0, bx.bh + 2 * pad);
        const CW = Math.round(sw * sc) + 16, CH = Math.round(shh * sc) + 16, out = new Uint8ClampedArray(CW * CH * 4).fill(255);
        for (let y = 0; y < CH - 16; y++) for (let x = 0; x < CW - 16; x++) {
          const src = (sy0 + Math.min(shh - 1, (y / sc) | 0)) * W + sx0 + Math.min(sw - 1, (x / sc) | 0);
          if (ink[src]) { const o = ((y + 8) * CW + x + 8) * 4; out[o] = out[o + 1] = out[o + 2] = 0; }
        }
        const text = OCRAD({ width: CW, height: CH, data: out });
        const toks = clean(text).split(/[^a-z0-9&]+/).filter(t => t.length >= 1);
        // une boîte = un mot : on compare aussi tout le texte de la boîte, recollé
        const cands = [toks.join('')];
        for (let i = 0; i < toks.length; i++) for (let w = 1; w <= 2 && i + w <= toks.length; w++) cands.push(toks.slice(i, i + w).join(''));
        for (const tok of cands) {
          if (tok.length < 4 || STOP.some(s => Math.abs(s.length - tok.length) <= 1 && dist(tok, s) <= 1.4)) continue;
          let best = null, bd = 99;
          for (const nm of names) { if (Math.abs(nm.n.length - tok.length) > 2) continue; const dd = dist(tok, nm.n); if (dd < bd) { bd = dd; best = nm; } }
          if (!best || best.n.length < 4) continue;
          const score = bd / Math.max(tok.length, best.n.length);
          if (score > 0.45) continue;
          if (!bx.hit || score < bx.hit.score) bx.hit = { id: best.id, score, x: bx.x0 + bx.bw / 2, y: bx.y0 + bx.bh / 2 };
        }
        // une boîte ne donne qu'un nom : sa meilleure lecture
        if (bx.hit) { const prev = found.get(bx.hit.id); if (!prev || bx.hit.score < prev.score) found.set(bx.hit.id, bx.hit); }
      }
    }
    return [...found.values()].sort((a, b) => a.score - b.score);
  }
  // range les noms lus dans une grille per × per à partir de leurs positions ; null si la grille n'est pas nette
  function fitGrid(hits, per) {
    const sure = hits.filter(t => t.score <= 0.3);
    const centers = vals => { const v = vals.slice().sort((a, b) => a - b), g = [];
      for (const x of v) { if (g.length && x - g[g.length - 1][g[g.length - 1].length - 1] < 30) g[g.length - 1].push(x); else g.push([x]); }
      return g.filter(c => c.length >= 2).map(c => c[c.length >> 1]); };
    const xs = centers(sure.map(t => t.x)), ys = centers(sure.map(t => t.y));
    if (xs.length !== per || ys.length !== per) return null;
    const cg = (xs[per - 1] - xs[0]) / (per - 1), rg = (ys[per - 1] - ys[0]) / (per - 1), slots = new Array(per * per).fill(null);
    for (const t of hits) {
      let c = 0, r = 0; xs.forEach((x, k) => { if (Math.abs(x - t.x) < Math.abs(xs[c] - t.x)) c = k; }); ys.forEach((y, k) => { if (Math.abs(y - t.y) < Math.abs(ys[r] - t.y)) r = k; });
      if (Math.abs(xs[c] - t.x) > cg * 0.35 || Math.abs(ys[r] - t.y) > rg * 0.35) continue;
      const i = r * per + c; if (!slots[i] || t.score < slots[i].score) slots[i] = t;
    }
    // un même nom ne peut pas occuper deux cases
    const seen = new Map(); slots.forEach((s, i) => { if (!s) return; const j = seen.get(s.id); if (j === undefined) seen.set(s.id, i); else if (s.score < slots[j].score) { slots[j] = null; seen.set(s.id, i); } else slots[i] = null; });
    return { slots, xs, ys, cg, rg };
  }
  // lit une case précise en ne comparant qu'aux noms qui restent
  function readSlot(OCRAD, img, cx, cy, w, left) {
    const W = img.w, H = img.h, d = img.d;
    if (!img.lbl) img.lbl = labelMask(img);
    const lum = i => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2], sat = i => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
    const inks = [i => lum(i) > 170 && sat(i) < 60, i => lum(i) < 130 && img.lbl[i] === 1, i => lum(i) > 150 && sat(i) < 80];
    const x0 = Math.max(0, Math.round(cx - w / 2)), x1 = Math.min(W, Math.round(cx + w / 2)), y0 = Math.max(0, Math.round(cy - 16)), y1 = Math.min(H, Math.round(cy + 16));
    const res = [];
    for (const inkOf of inks) for (const sc of [3, 4]) {
      const CW = (x1 - x0) * sc + 16, CH = (y1 - y0) * sc + 16, out = new Uint8ClampedArray(CW * CH * 4).fill(255);
      for (let y = 0; y < CH - 16; y++) for (let x = 0; x < CW - 16; x++) if (inkOf((y0 + ((y / sc) | 0)) * W + x0 + ((x / sc) | 0))) { const o = ((y + 8) * CW + x + 8) * 4; out[o] = out[o + 1] = out[o + 2] = 0; }
      const tok = clean(OCRAD({ width: CW, height: CH, data: out })).replace(/[^a-z0-9&]+/g, '');
      if (tok.length < 2) continue;
      for (const nm of left) { let best = dist(tok, nm.n) / Math.max(tok.length, nm.n.length);
        for (let s = 0; s + nm.n.length <= tok.length; s++) best = Math.min(best, dist(tok.slice(s, s + nm.n.length), nm.n) / nm.n.length + 0.05);
        res.push({ id: nm.id, score: best }); }
    }
    return res;
  }
  function readNames(OCRAD, img, names, count, reglage) {
    const fin = (reglage && reglage.fin) || Infinity;      // au-delà de cette heure, on rend ce qui est déjà lu
    const per = Math.round(Math.sqrt(count)), grid = per * per === count ? fitGrid(readNameBoxes(OCRAD, img, names, count), per) : null;
    if (grid && grid.slots.every(Boolean)) return grid.slots;
    const scale = (reglage && reglage.ech) || (img.w < 1000 ? 3 : (img.w < 2200 ? 2 : 1));
    const band = Math.max(60, Math.floor(2600000 / (img.w * scale * scale)));
    const found = new Map(); let order = 0;
    const eat = (text, y0, y1) => {
      const lines = text.split('\n');
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li], ly = y0 + (li + 0.5) / lines.length * (y1 - y0);
        const toks = clean(line).split(/[^a-z0-9&]+/).filter(t => t.length >= 2);
        for (let i = 0; i < toks.length; i++) {
          if (i && dist(toks[i - 1], 'lignee') <= 2.2) continue;
          for (let w = 1; w <= 2 && i + w <= toks.length; w++) {
            const tok = toks.slice(i, i + w).join('');
            if (tok.length < 4 || STOP.some(s => Math.abs(s.length - tok.length) <= 1 && dist(tok, s) <= 1.4)) continue;
            let best = null, bd = 99;
            for (const nm of names) { if (Math.abs(nm.n.length - tok.length) > 2) continue; const dd = dist(tok, nm.n); if (dd < bd) { bd = dd; best = nm; } }
            if (!best || best.n.length < 4) continue;
            const score = bd / Math.max(tok.length, best.n.length);
            if (score > 0.3) continue;
            const prev = found.get(best.id);
            if (!prev || score < prev.score) found.set(best.id, { id: best.id, score, order: prev ? prev.order : order++, y: prev ? prev.y : ly, x: prev ? prev.x : i / Math.max(1, toks.length) });
          }
        }
      }
    };
    for (const mode of [0, 1, 2]) {
      for (let y0 = 0; y0 < img.h; y0 += band - 40) {
        const y1 = Math.min(img.h, y0 + band);
        eat(OCRAD(prep(img, scale, mode, y0, y1)), y0, y1);
        if (y1 >= img.h || performance.now() > fin) break;
      }
      if (performance.now() > fin || [...found.values()].filter(f => f.score <= 0.2).length >= count) break;
    }
    // ordre de lecture de la grille : par rangées (de haut en bas), puis de gauche à droite
    const keep = [...found.values()].sort((a, b) => a.score - b.score).slice(0, count).sort((a, b) => a.y - b.y || a.order - b.order);
    // cases vides de la grille : on les relit une par une, parmi les noms trouvés autrement
    if (grid && keep.length === count) {
      const slots = grid.slots.slice(), have = new Set(slots.filter(Boolean).map(s => s.id));
      const left = keep.filter(k => !have.has(k.id)).map(k => names.find(n => n.id === k.id)).filter(Boolean);
      const empty = slots.map((s, i) => (s ? -1 : i)).filter(i => i >= 0);
      if (left.length === empty.length) {
        const pairs = [];
        for (const i of empty) for (const r of readSlot(OCRAD, img, grid.xs[i % per], grid.ys[(i / per) | 0], grid.cg * 0.95, left)) pairs.push({ i, id: r.id, score: r.score });
        pairs.sort((a, b) => a.score - b.score);
        const used = new Set();
        for (const pr of pairs) if (!slots[pr.i] && !used.has(pr.id) && pr.score <= 0.6) { slots[pr.i] = { id: pr.id, score: pr.score }; used.add(pr.id); }
        const still = slots.map((s, i) => (s ? -1 : i)).filter(i => i >= 0), rest = left.filter(n => !used.has(n.id));
        if (still.length === 1 && rest.length === 1) slots[still[0]] = { id: rest[0].id, score: 0.5 };
        if (slots.every(Boolean)) return slots;
      }
    }
    // grille presque complète : on garde les places, les cases non lues restent vides (« ? » à remplacer)
    if (grid) { const filled = grid.slots.filter(Boolean).length; if (filled >= count - 3 && filled >= keep.length) return grid.slots; }
    const out = [];
    if (per * per !== count || keep.length !== count) return keep.sort((a, b) => a.order - b.order);
    for (let r = 0; r < per; r++) out.push(...keep.slice(r * per, r * per + per).sort((a, b) => a.x - b.x || a.order - b.order));
    return out;
  }
  root.LocalOcr = { readNames, readNameBoxes, dist, clean };
  if (typeof module !== 'undefined') module.exports = root.LocalOcr;
})(typeof window !== 'undefined' ? window : globalThis);

// Lecture locale d’une capture des Voisins, version 2 : décision conjointe lignée + types + génération + nom.
(function (root) {
  'use strict';
  const PALETTE = { Sol: [198, 165, 85], Roche: [172, 152, 50], Eau: [98, 136, 220], Spectre: [122, 96, 159], Dragon: [114, 63, 232], Vol: [145, 125, 214],
    Feu: [209, 113, 42], Glace: [138, 204, 201], Normal: [168, 167, 122], 'Électrik': [240, 200, 45], Plante: [110, 190, 70], Combat: [200, 50, 45],
    Poison: [163, 62, 161], Psy: [240, 85, 135], Insecte: [166, 185, 26], 'Ténèbres': [112, 87, 70], Acier: [170, 172, 196], 'Fée': [214, 133, 173] };
  const CONF = ['il1|!jtf', 'o0dq', 'e&c', 'rn', 'uv', 's5', 'b6', 'g9', 'z2', 'mn', 'hb'];
  const CLS = {}; CONF.forEach((s, k) => { for (const ch of s) (CLS[ch] = CLS[ch] || []).push(k); });
  const same = (a, b) => (CLS[a] || []).some(k => (CLS[b] || []).includes(k));
  function dist(a, b) {
    const m = a.length, n = b.length; let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) { const c = a[i - 1] === b[j - 1] ? 0 : (same(a[i - 1], b[j - 1]) ? 0.35 : 1); cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c); }
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }
  const clean = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9&]/g, '');
  function comps(mask, w, h) {
    const lab = new Int32Array(w * h), out = []; let n = 0; const st = [];
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || lab[s]) continue; n++;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, cnt = 0; st.length = 0; st.push(s); lab[s] = n;
      while (st.length) {
        const p = st.pop(), x = p % w, y = (p / w) | 0; cnt++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = n; st.push(p - 1); }
        if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = n; st.push(p + 1); }
        if (y > 0 && mask[p - w] && !lab[p - w]) { lab[p - w] = n; st.push(p - w); }
        if (y < h - 1 && mask[p + w] && !lab[p + w]) { lab[p + w] = n; st.push(p + w); }
      }
      out.push({ x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n: cnt });
    }
    return out;
  }
  function readVoisins(OCRAD, img, species, reperes) {
    const W = img.w, H = img.h, d = img.d;
    const px = (x, y) => { const i = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const crop = (x0, y0, w, h, scale, ink, pad) => {
      pad = pad || 0;
      const CW = Math.max(1, Math.round(w * scale)) + 2 * pad, CH = Math.max(1, Math.round(h * scale)) + 2 * pad, out = new Uint8ClampedArray(CW * CH * 4).fill(255);
      for (let y = 0; y < CH - 2 * pad; y++) for (let x = 0; x < CW - 2 * pad; x++) {
        const fx = x0 + (x + 0.5) / scale - 0.5, fy = y0 + (y + 0.5) / scale - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
        const a = px(ix, iy), b = px(ix + 1, iy), c = px(ix, iy + 1), e = px(ix + 1, iy + 1), v = [0, 1, 2].map(k => (a[k] * (1 - ax) + b[k] * ax) * (1 - ay) + (c[k] * (1 - ax) + e[k] * ax) * ay);
        const o = ((y + pad) * CW + x + pad) * 4; out[o] = out[o + 1] = out[o + 2] = ink(v[0], v[1], v[2]) ? 0 : 255;
      }
      return { width: CW, height: CH, data: out };
    };
    // Cartes
    const bright = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) bright[i] = Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > 70 ? 1 : 0;
    let cards = comps(bright, W, H).filter(c => c.h > 50 && c.w > 35 && c.n / (c.w * c.h) > 0.8 && c.w / c.h > 0.55 && c.w / c.h < 1.1);
    if (!cards.length) return [];
    cards = cards.map(c => cards.filter(o => Math.abs(o.w - c.w) <= c.w * 0.12)).sort((a, b) => b.length - a.length)[0];
    {
      const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
      const mw = med(cards.map(c => c.w)), mh = med(cards.map(c => c.h));
      const clusters = vals => { const v = vals.slice().sort((p, q) => p - q), out = []; for (const x of v) { if (out.length && x - out[out.length - 1].at(-1) < mw * 0.3) out[out.length - 1].push(x); else out.push([x]); } return out.map(g => med(g)); };
      const pitch = (vs, minGap) => { let p = null; for (let i = 1; i < vs.length; i++) { const dd = vs[i] - vs[i - 1]; if (dd > minGap && (p === null || dd < p)) p = dd; }
        if (p === null) return null; let sum = 0, n = 0; for (let i = 1; i < vs.length; i++) { const dd = vs[i] - vs[i - 1], k = Math.round(dd / p); if (k >= 1) { sum += dd / k; n++; } } return sum / n; };
      const xs = clusters(cards.map(c => c.x0)), ys = clusters(cards.map(c => c.y0));
      const px0 = pitch(xs, mw * 0.6) || mw * 1.15;
      for (const y of ys) for (let k = 0; xs[0] + k * px0 <= xs[xs.length - 1] + mw * 0.3; k++) {
        const x = Math.round(xs[0] + k * px0);
        if (!cards.some(c => Math.abs(c.x0 - x) < mw * 0.3 && Math.abs(c.y0 - y) < mw * 0.3)) cards.push({ x0: x, y0: y, w: mw, h: mh, inferred: true });
      }
    }
    cards.sort((a, b) => (Math.abs(a.y0 - b.y0) > a.w * 0.3 ? a.y0 - b.y0 : a.x0 - b.x0));
    const rowsY = [...new Set(cards.map(c => c.y0))].sort((a, b) => a - b);
    const roots = new Map();
    species.forEach(s => { if (!roots.has(s.root)) roots.set(s.root, { n: species[s.root - 1].n, members: [] }); roots.get(s.root).members.push(s); });
    const rootList = [...roots.values()];
    const results = [];
    // Sur téléphone, la carte est parfois montrée en entier (plus haute que large) : les pastilles commencent alors sous l'image, et la dernière rangée descend plus bas
    const hautes = cards.filter(c => !c.inferred).map(c => c.h / c.w).sort((a, b) => a - b), entiere = hautes[hautes.length >> 1] > 1.25 && hautes[hautes.length >> 1] < 1.5 && hautes.filter(q => Math.abs(q - hautes[hautes.length >> 1]) < 0.12).length > hautes.length * 0.7;
    for (const c of cards) {
      const w = c.w, nextY = rowsY.find(y => y > c.y0 + w * 0.5);
      const top = c.y0 + Math.round(c.h * (entiere ? 0.94 : 0.6)), bottom = Math.min(H - 1, nextY ? nextY - 3 : c.y0 + Math.round(Math.max(w * 1.75, entiere || reperes ? Math.min(c.h, w * 1.45) + w * 0.9 : 0)));
      // Bandes de texte blanc ; la dernière est « lignée X »
      const bands = []; let cur = null;
      for (let y = top; y <= bottom; y++) {
        let k = 0; for (let x = c.x0; x < c.x0 + w; x++) { const q = px(x, y); if (Math.min(q[0], q[1], q[2]) > 170) k++; }
        if (k >= 3) { if (!cur) cur = { y0: y, y1: y }; else cur.y1 = y; } else if (cur) { bands.push(cur); cur = null; }
      }
      if (cur) bands.push(cur);
      const textBands = bands.filter(b => b.y1 - b.y0 + 1 >= Math.max(3, w * 0.035) && b.y1 - b.y0 + 1 <= w * 0.14);
      const geo = { x0: c.x0, y0: c.y0, w, h: c.h, top, bottom, bandes: textBands, gen: null, deduite: !!c.inferred };
      if (!textBands.length) { if (!c.inferred) results.push({ id: null, geo }); continue; }
      const lb = textBands[textBands.length - 1], bh = lb.y1 - lb.y0 + 1;
      const tokens = [];
      for (const [thr, k] of reperes ? [] : [[170, 48], [150, 48], [190, 56]]) {
        const t = OCRAD(crop(c.x0 + 1, lb.y0 - 2, w - 2, bh + 4, Math.min(9, Math.max(3, k / bh)), (r, g, b) => Math.min(r, g, b) > thr, 6));
        t.split(/\s+/).map(clean).filter(x => x.length >= 3 && dist(x, 'lignee') > 2.2).forEach(x => tokens.push(x));
      }
      const rootScores = new Map();
      for (const t of tokens) for (const r of rootList) {
        if (Math.abs(r.n.length - t.length) > 5) continue;
        const s = dist(t, r.n) / Math.max(t.length, r.n.length);
        if (!rootScores.has(r) || s < rootScores.get(r)) rootScores.set(r, s);
      }
      const topRoots = [...rootScores.entries()].sort((a, b) => a[1] - b[1]).slice(0, 8).filter(([, s]) => s <= 0.6);
      // Pastille blanche « Gén. N » et pastilles de type de la même hauteur
      const zy0 = Math.max(top, lb.y0 - Math.round(w * 0.5)), zh = lb.y0 - zy0;
      let gen = null, types = [];
      if (zh > 5) {
        const white = new Uint8Array(w * zh);
        for (let y = 0; y < zh; y++) for (let x = 0; x < w; x++) { const q = px(c.x0 + x, zy0 + y); white[y * w + x] = Math.min(q[0], q[1], q[2]) > 205 ? 1 : 0; }
        const gp = comps(white, w, zh).filter(p => p.w > p.h * 1.7 && p.h >= 5 && p.n / (p.w * p.h) > 0.45).sort((a, b) => (b.y0 + b.h) - (a.y0 + a.h))[0];
        if (gp) {
          const gy0 = zy0 + gp.y0, gh = gp.h; geo.gen = { x0: c.x0 + gp.x0, y0: gy0, w: gp.w, h: gh };
          // le chiffre : partie droite de la pastille, seul
          for (const [fx, sc] of reperes ? [] : [[0.6, 9], [0.55, 7], [0, 6]]) {
            if (gen) break;
            const t = OCRAD(crop(c.x0 + gp.x0 + Math.round(gp.w * fx), gy0 + 1, Math.round(gp.w * (0.97 - fx)), gh - 2, sc, (r, g, b) => (r + g + b) / 3 < 150, 8));
            const m = t.replace(/[oO]/g, '0').replace(/[lI|\]\[]/g, '1').replace(/[sS]/g, '5').replace(/[zZ]/g, '2').replace(/[B]/g, '8').replace(/[G]/g, '6').match(/([1-9])[^0-9]*$/m);
            if (m) gen = +m[1];
          }
          // rangées de pastilles : celle de « Gén. » et celle juste au-dessus ; chaque pastille est une bande de couleur
          // bordée de fond sombre, on vote pour son type pixel par pixel
          const nearestType = q => { let bk = null, bd = 1e9; for (const k in PALETTE) { const v = PALETTE[k], dd = Math.hypot(q[0] - v[0], q[1] - v[1], q[2] - v[2]); if (dd < bd) { bd = dd; bk = k; } } return bd < 60 ? bk : null; };
          const found = [];
          const margin = Math.round(w * 0.07);
          const colored = q => { const mx = Math.max(q[0], q[1], q[2]), mn = Math.min(q[0], q[1], q[2]);
            return (mx - mn > 45 && mx > 95) || (mx > 125 && mn < 200 && mx - mn >= 10); };
          for (const [ry0, isGenRow] of [[gy0, true], [gy0 - Math.round(gh * 1.35), false]]) {
            const ry1 = ry0 + gh - 1; if (ry0 < top - w * 0.2) continue;
            const t0 = ry1 - ry0 + 1, cols = [];
            for (let x = c.x0 + margin; x < c.x0 + w - margin; x++) {
              if (isGenRow && x >= c.x0 + gp.x0 - 3 && x <= c.x0 + gp.x0 + gp.w + 2) { cols.push(null); continue; }
              const votes = {}; let n = 0, wn = 0;
              for (let y = ry0; y <= ry1; y++) { const q = px(x, y); if (colored(q)) { const k = nearestType(q); if (k) { votes[k] = (votes[k] || 0) + 1; n++; } } else if (Math.min(q[0], q[1], q[2]) > 190) wn++; }
              if (n < 2 || (n + wn) / t0 < 0.5) { let dk = 0; for (let y = ry0; y <= ry1; y++) { const q = px(x, y); if (Math.max(q[0], q[1], q[2]) < 90) dk++; } cols.push(dk / t0 > 0.5 ? 'dark' : null); continue; }
              cols.push(Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]);
            }
            const segs = [];
            {
              const dark = i => cols[i] === 'dark';
              let i = 0;
              while (i < cols.length) {
                while (i < cols.length && (cols[i] === null || dark(i))) i++;
                let j = i; while (j < cols.length && !(dark(j) && (j + 1 >= cols.length || dark(j + 1)))) j++;
                const span = cols.slice(i, j).map((k, q) => ({ k: k === 'dark' ? null : k, q: i + q })).filter(o => o.k);
                const first = span.length ? span[0].q : 0, last = span.length ? span[span.length - 1].q : 0;
                // une vraie rangée de pastilles : colonnes colorées serrées, et du fond sombre de part et d’autre
                const dense = span.length >= (last - first + 1) * 0.6;
                const sideDark = cols.slice(Math.max(0, first - 4), first).includes('dark') || cols.slice(last + 1, last + 5).includes('dark');
                let above = 0, nAb = 0;
                for (const yy of [ry0 - 3, ry1 + 3]) for (let q = first; q <= last; q++) { nAb++; if (colored(px(c.x0 + margin + q, yy))) above++; }
                const framed = sideDark && above / Math.max(1, nAb) < 0.6;
                if (span.length && dense && framed) {
                  const cnt = {}; span.forEach(o => { cnt[o.k] = (cnt[o.k] || 0) + 1; });
                  const order = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
                  const A = order[0][0], B = order[1] && order[1][0];
                  const runAt = (k, fromEnd) => { let n = 0; const seq = fromEnd ? span.slice().reverse() : span; for (const o of seq) { if (o.k === k) n++; else if (n) break; else continue; } return n; };
                  const bLeft = B ? runAt(B, false) : 0, bRight = B ? runAt(B, true) : 0;
                  if (B && Math.max(bLeft, bRight) >= gh && cnt[B] >= span.length * 0.3) {
                    const mid = bLeft >= bRight ? span[bLeft - 1].q : span[span.length - bRight].q;
                    if (bLeft >= bRight) { segs.push({ k: B, x0: span[0].q, x1: mid }); segs.push({ k: A, x0: mid + 1, x1: span[span.length - 1].q }); }
                    else { segs.push({ k: A, x0: span[0].q, x1: mid - 1 }); segs.push({ k: B, x0: mid, x1: span[span.length - 1].q }); }
                  } else segs.push({ k: A, x0: span[0].q, x1: span[span.length - 1].q });
                }
                i = j + 1;
              }
            }
            for (const g of segs) {
              const rw = g.x1 - g.x0 + 1; if (rw < gh * 1.0 || rw > w * 0.7) continue;
              const ax0 = c.x0 + margin + g.x0, ax1 = c.x0 + margin + g.x1;
              let out = 0, tot = 0;
              for (const y of [ry0 - 3, ry1 + 3]) for (let x = ax0; x <= ax1; x++) { tot++; const q = px(x, y); if (colored(q) && nearestType(q) === g.k) out++; }
              if (out / tot > 0.4) continue;
              found.push({ x: ax0, ranked: [g.k] });
            }
          }
          types = [...new Set(found.map(f => f.ranked[0]))].slice(0, 2);
        }
      }
      if (reperes) { results.push({ id: null, geo, types }); continue; }
      // Nom imprimé en haut
      // texte foncé (cartes claires) puis texte clair (cartes Obscurité, Métal… à bandeau sombre)
      const nameAt = ink => OCRAD(crop(c.x0 + Math.round(w * 0.05), c.y0 + 1, Math.round(w * 0.72), Math.round(w * 0.13), 5, ink, 6)).split(/\s+/).map(clean).filter(t => t.length >= 3);
      const nameToks = nameAt((r, g, b) => (r + g + b) / 3 < 90).concat(nameAt((r, g, b) => Math.min(r, g, b) > 185));
      // Décision conjointe : candidats proposés par le texte « lignée X », plus ceux qui ont exactement
      // les types des pastilles et la génération lue, même si le texte a été mal déchiffré
      const textScore = r => (rootScores.has(r) ? rootScores.get(r) : 0.8);
      const cand = new Map();
      for (const [r] of topRoots) for (const m of r.members) cand.set(m.id, { m, r });
      if (types.length) {
        // le jeu de types lu, et chaque type seul quand deux ont été lus (une pastille peut être de trop)
        const sets = [types.slice().sort().join('/')].concat(types.length === 2 ? types : []);
        for (const r of rootList) for (const m of r.members) {
          if (!sets.includes(m.types.slice().sort().join('/')) || (gen && m.gen !== gen)) continue;
          if (!cand.has(m.id)) cand.set(m.id, { m, r });
        }
      }
      let best = null; const scored = [];
      for (const { m, r } of cand.values()) {
        const s = textScore(r);
        let cost = s * 4;
        if (types.length) { const inter = m.types.filter(t => types.includes(t)).length; cost += (types.length - inter) * 1.2 + (m.types.length - inter) * 0.8; }
        if (gen) cost += m.gen === gen ? 0 : 1.5;
        let nb = 1; for (const t of nameToks) nb = Math.min(nb, dist(t, m.n) / Math.max(t.length, m.n.length));
        cost += nb * 0.6;
        scored.push({ m, cost });
        if (!best || cost < best.cost) best = { m, cost, s, nb, r };
      }
      if (!best) { results.push({ id: null, geo }); continue; }
      const sig = s => s.types.slice().sort().join('/') + s.gen;
      const twins = best.r.members.filter(m => sig(m) === sig(best.m)).length;
      const typesAgree = types.length > 0 && types.every(t => best.m.types.includes(t)) && best.m.types.every(t => types.includes(t));
      // autres lectures possibles (signatures différentes), pour rattraper une erreur grâce à la règle du jeu
      const seenSig = new Set([sig(best.m)]), alts = [];
      for (const x of scored.sort((a, b) => a.cost - b.cost)) { const k = sig(x.m); if (seenSig.has(k)) continue; seenSig.add(k); alts.push({ id: x.m.id, delta: x.cost - best.cost }); if (alts.length >= 4) break; }
      results.push({ geo, alts, id: best.m.id, sure: best.cost <= 2.5 && ((best.s <= 0.35 && (types.length > 0 || gen !== null)) || (typesAgree && gen === best.m.gen)), nameSure: twins === 1 || best.nb <= 0.35, gen, types, lineageScore: best.s });
    }
    return results;
  }
  root.LocalOcr = Object.assign(root.LocalOcr || {}, { readVoisins });
  if (typeof module !== 'undefined') module.exports = root.LocalOcr;
})(typeof window !== 'undefined' ? window : globalThis);

// Lecture locale d’une capture Cartodle : cases, couleurs, flèches et texte de chaque essai.
(function (root) {
  'use strict';
  const FILL = { x: [36, 36, 40], y: [251, 191, 36], g: [74, 222, 128] };
  // cases grises : ancien thème (gris) et nouveau thème (bleu nuit) ; flèches assorties
  const FILL_X = [[36, 36, 40], [27, 36, 69]];
  const ARROW = { x: [[99, 99, 101], [92, 99, 124]], y: [[180, 138, 30]], g: [[52, 156, 90]] };
  const TOL = { x: 9, y: 34, g: 34 };
  const d3 = (r, g, b, c) => Math.abs(r - c[0]) + Math.abs(g - c[1]) + Math.abs(b - c[2]);
  function comps(mask, w, h, minN) {
    const lab = new Int32Array(w * h), out = [], st = []; let n = 0;
    for (let s = 0; s < w * h; s++) {
      if (!mask[s] || lab[s]) continue; n++;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, cnt = 0; st.length = 0; st.push(s); lab[s] = n;
      const v = mask[s];
      while (st.length) {
        const p = st.pop(), x = p % w, y = (p / w) | 0; cnt++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] === v && !lab[p - 1]) { lab[p - 1] = n; st.push(p - 1); }
        if (x < w - 1 && mask[p + 1] === v && !lab[p + 1]) { lab[p + 1] = n; st.push(p + 1); }
        if (y > 0 && mask[p - w] === v && !lab[p - w]) { lab[p - w] = n; st.push(p - w); }
        if (y < h - 1 && mask[p + w] === v && !lab[p + w]) { lab[p + w] = n; st.push(p + w); }
      }
      if (cnt >= minN) out.push({ x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n: cnt, v, id: n });
    }
    return { out, lab };
  }
  const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];

  // Trouve les rangées de 7 cases ; renvoie [{cells:[{x0,y0,w,h,c}]}] de haut en bas
  function findRows(img) {
    const W = img.w, H = img.h, d = img.d, mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      if (FILL_X.some(c => d3(r, g, b, c) <= 16)) mask[i] = 1;
      else if (d3(r, g, b, FILL.y) <= TOL.y) mask[i] = 2;
      else if (d3(r, g, b, FILL.g) <= TOL.g) mask[i] = 3;
    }
    const { out } = comps(mask, W, H, 400);
    // Regroupe par rangée (même hauteur et même haut)
    const enRangs = (cells) => {
      const rows = []; cells.sort((a, b) => a.y0 - b.y0);
      for (const c of cells) {
        const r = rows.find(r => Math.abs(r.y0 - c.y0) <= Math.max(4, r.h * 0.12) && Math.abs(r.h - c.h) <= Math.max(4, r.h * 0.15));
        if (r) r.cells.push(c); else rows.push({ y0: c.y0, h: c.h, cells: [c] });
      }
      return rows;
    };
    const rows = enRangs(out.filter(c => c.h >= 28 && c.w / c.h > 0.6 && c.w / c.h < 1.8 && c.n / (c.w * c.h) > 0.55));
    const res = [];
    for (const r of rows) {
      let cs = r.cells.sort((a, b) => a.x0 - b.x0);
      const mw = med(cs.map(c => c.w));
      cs = cs.filter(c => Math.abs(c.w - mw) <= mw * 0.25 || c.x0 + c.w >= W - 2 || c.x0 <= 1);
      // cases régulièrement espacées : on garde la plus longue suite
      if (cs.length > 7) cs = cs.slice(cs.length - 7);
      if (cs.length !== 7) continue;
      const pitch = med(cs.slice(1).map((c, k) => c.x0 - cs[k].x0));
      if (cs.slice(1).some((c, k) => Math.abs(c.x0 - cs[k].x0 - pitch) > pitch * 0.2)) continue;
      res.push({ cells: cs.map(propre) });
    }
    return res.length ? res : surPlusieursLignes(enRangs(out.filter(c => c.h >= 28 && c.w / c.h > 0.6 && c.w / c.h < 9 && c.n / (c.w * c.h) > 0.55)), W);
  }
  const propre = c => ({ x0: c.x0, y0: c.y0, w: c.w, h: c.h, c: c.v === 2 ? 'y' : c.v === 3 ? 'g' : 'x' });
  // Écran étroit : les sept cases d'un essai passent à la ligne (4 + 3, 3 + 3 + 1…), parfois avec le Pokémon seul au-dessus
  const COUPES = [[4, 3], [3, 3, 1], [2, 2, 2, 1], [5, 2], [6, 1], [1, 3, 3], [1, 2, 2, 2], [1, 6]];
  function surPlusieursLignes(rows, W) {
    const rangs = rows.map(r => {
      // dans une rangée, les cases ont la même largeur et le même écart ; un objet isolé de la même couleur n'en fait pas partie
      const cs = r.cells.sort((a, b) => a.x0 - b.x0), mw = med(cs.map(c => c.w)), l = cs.filter(c => Math.abs(c.w - mw) <= mw * 0.08), e = l.slice(1).map((c, k) => c.x0 - l[k].x0 - l[k].w);
      return { y0: r.y0, h: r.h, cells: l, net: l.length < 7 && e.every(x => x >= 0 && x < r.h * 0.5 && Math.abs(x - e[0]) <= Math.max(4, r.h * 0.06)) };
    }).filter(r => r.net).sort((a, b) => a.y0 - b.y0);
    let mieux = [];
    for (const coupe of COUPES) {
      const res = [];
      for (let i = 0; i + coupe.length <= rangs.length; i++) {
        const l = rangs.slice(i, i + coupe.length), p = l[0], g = l[0].cells[0].x0;
        if (!l.every((r, k) => r.cells.length === coupe[k] && Math.abs(r.h - p.h) <= Math.max(6, p.h * 0.35) && Math.abs(r.cells[0].x0 - g) < W * 0.35 && (!k || (r.y0 - l[k - 1].y0 - l[k - 1].h >= 0 && r.y0 - l[k - 1].y0 - l[k - 1].h < Math.min(p.h, r.h) * 0.5)))) continue;
        res.push({ cells: l.flatMap(r => r.cells.map(propre)) }); i += coupe.length - 1;
      }
      if (res.length > mieux.length) mieux = res;
    }
    mieux.plusieurs = true; return mieux;
  }

  // Le profil d'une flèche : une pointe qui s'élargit régulièrement, puis une tige étroite. On compare les largeurs lues aux deux sens possibles.
  // Le texte écrit par-dessus ne peut que cacher des points : une ligne trop étroite compte donc peu, une ligne trop large compte beaucoup.
  function sensFleche(l) {
    const n = l.length, W = Math.max(...l); if (n < 6 || W < 4) return '';
    const cout = l => { let mieux = 1e9;
      for (let b = Math.round(n * 0.3); b <= n * 0.8; b++) for (const q of [0.2, 0.28, 0.36, 0.45, 0.55]) for (const a of [0, 0.15, 0.3]) {
        let c = 0; for (let y = 0; y < n && c < mieux; y++) { const e = l[y] - W * (y < b ? a + (1 - a) * (y + 1) / b : q); c += e > 1 ? 3 * (e - 1) : Math.min(-e, 0.35 * W); }
        if (c < mieux) mieux = c;
      }
      return mieux; };
    const haut = cout(l), bas = cout(l.slice().reverse()); return haut < bas * 0.85 ? 'up' : bas < haut * 0.85 ? 'down' : '';
  }
  // Flèche en fond (moitié droite de la case) : 'up', 'down' ou ''
  function readArrow(img, cell) {
    const W = img.w, d = img.d, ac = ARROW[cell.c];
    const x0 = cell.x0 + Math.floor(cell.w * 0.35), y0 = cell.y0 + Math.floor(cell.h * 0.2);
    const w = cell.x0 + cell.w - x0, h = cell.y0 + cell.h - y0, m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((y0 + y) * W + x0 + x) * 4;
      if (ac.some(c => d3(d[i], d[i + 1], d[i + 2], c) <= 22)) m[y * w + x] = 1;
    }
    const { out, lab } = comps(m, w, h, 5);
    if (!out.length) return '';
    const a = out.sort((p, q) => q.n - p.n)[0];
    if (a.n < Math.max(30, cell.w * cell.h * 0.008)) return '';
    // le texte peut couper la flèche en morceaux : on réunit les morceaux proches du plus gros
    const keep = new Set(out.filter(o => o.n >= Math.max(5, a.n * 0.03) && o.x0 < a.x0 + a.w * 1.6 && o.x0 + o.w > a.x0 - a.w * 0.6 && o.y0 + o.h > a.y0 - a.h * 0.6 && o.y0 < a.y0 + a.h * 1.6).map(o => o.id));
    let bx0 = w, bx1 = 0, by0 = h, by1 = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (keep.has(lab[y * w + x])) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (by1 - by0 + 1 < cell.h * 0.18) return '';
    const widths = [];
    for (let y = by0; y <= by1; y++) {
      let lo = -1, hi = -1;
      for (let x = bx0; x <= bx1; x++) if (keep.has(lab[y * w + x])) { if (lo < 0) lo = x; hi = x; }
      widths.push(lo < 0 ? 0 : hi - lo + 1);
    }
    const sens = sensFleche(widths); if (sens) return sens;
    const k = Math.max(1, Math.floor(widths.length * 0.4));
    const top = widths.slice(0, k).reduce((s, v) => s + v, 0), bot = widths.slice(-k).reduce((s, v) => s + v, 0);
    if (top > bot * 1.2) return 'up';
    if (bot > top * 1.2) return 'down';
    return '';
  }

  // Texte de la case (sous l’étiquette), lu par Ocrad sur une copie agrandie
  function readText(OCRAD, img, cell, frac) {
    const W = img.w, d = img.d;
    const y0 = cell.y0 + Math.floor(cell.h * (frac == null ? 0.3 : frac)), h = cell.y0 + cell.h - y0;
    const x0 = cell.x0 + 2, w = cell.w - 4;
    const scale = Math.max(2, Math.min(5, Math.round(36 / (cell.h * 0.13))));
    const pad = 8, CW = w * scale + 2 * pad, CH = h * scale + 2 * pad, out = new Uint8ClampedArray(CW * CH * 4).fill(255);
    const ink = cell.c === 'x' ? (r, g, b) => (r + g + b) / 3 > 150 : (r, g, b) => (r + g + b) / 3 < 95;
    const px = (x, y) => { x = Math.max(0, Math.min(W - 1, x)); y = Math.max(0, Math.min(img.h - 1, y)); const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    for (let y = 0; y < h * scale; y++) for (let x = 0; x < w * scale; x++) {
      const fx = x0 + (x + 0.5) / scale - 0.5, fy = y0 + (y + 0.5) / scale - 0.5, ix = Math.floor(fx), iy = Math.floor(fy), ax = fx - ix, ay = fy - iy;
      const a = px(ix, iy), b = px(ix + 1, iy), c = px(ix, iy + 1), e = px(ix + 1, iy + 1);
      const v = [0, 1, 2].map(k => (a[k] * (1 - ax) + b[k] * ax) * (1 - ay) + (c[k] * (1 - ax) + e[k] * ax) * ay);
      const o = ((y + pad) * CW + x + pad) * 4; out[o] = out[o + 1] = out[o + 2] = ink(v[0], v[1], v[2]) ? 0 : 255;
    }
    return OCRAD({ width: CW, height: CH, data: out });
  }

  const KEYS = ['pk', 'ty', 'st', 'hp', 'ra', 'ex', 'il'], ARROWED = { pk: 1, hp: 1, ra: 1, ex: 1 };
  // Renvoie les essais du plus ancien au plus récent : [{fb, text:{pk,ty,...}}]
  function readCartodle(OCRAD, img) {
    const rows = findRows(img), essais = rows.map(r => {
      const fb = {}, text = {};
      r.cells.forEach((cell, k) => {
        const key = KEYS[k];
        fb[key] = { c: cell.c };
        if (ARROWED[key]) fb[key].a = cell.c === 'g' ? '' : readArrow(img, cell);
        text[key] = OCRAD ? readText(OCRAD, img, cell) : '';
      });
      return { fb, text, h: Math.min(...r.cells.map(c => c.h)) };
    }).reverse();
    essais.plusieurs = !!rows.plusieurs; return essais;
  }

  // Retrouve la carte jouée d’après le texte lu dans ses cases ; renvoie [{i, cost}] du plus probable au moins probable
  const CONF = ['il1|!jtf', 'o0dqa', 'e&c', 'rn', 'uv', 's5', 'b6h', 'g9', 'z2', 'mn', 'b8'];
  const CLS = {}; CONF.forEach((s, k) => { for (const ch of s) (CLS[ch] = CLS[ch] || []).push(k); });
  const near = (a, b) => (CLS[a] || []).some(k => (CLS[b] || []).includes(k));
  function dist(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = new Float32Array(n + 1), cur = new Float32Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) { const c = a[i - 1] === b[j - 1] ? 0 : (a[i - 1] === '_' || near(a[i - 1], b[j - 1]) ? 0.4 : 1); cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c); }
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }
  const clean = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9_&|!]/g, '');
  const rel = (a, b) => (a && b ? dist(a, b) / Math.max(a.length, b.length) : 1);
  const digits = s => String(s || '').replace(/[oOdDQ]/g, '0').replace(/[lI|!\]\[iJ]/g, '1').replace(/[zZ]/g, '2').replace(/[sS]/g, '5').replace(/[bB]/g, '8').replace(/[gq]/g, '9').replace(/[G]/g, '6').replace(/[^0-9]/g, '');
  const lines = s => String(s || '').split('\n').map(l => l.trim()).filter(l => l && clean(l).replace(/_/g, '').length >= 1 && !/^[l_ |.]*$/i.test(l));
  function memo(list, read) { const m = new Map(); return k => { if (!m.has(k)) m.set(k, rel(read, clean(list(k)))); return m.get(k); }; }
  function matchCartodleCard(D, text) {
    const pk = lines(text.pk), ex = lines(text.ex);
    const name = clean(pk[0] || ''), dex = digits(pk.slice(1).join(' ')).slice(-4);
    const hp = digits(lines(text.hp)[0] || '');
    let year = '', setTxt = ex;
    if (ex.length > 1) { const y = digits(ex[ex.length - 1]); if (y.length >= 3) { year = y.slice(-4); setTxt = ex.slice(0, -1); } }
    const setRead = clean(setTxt.join(''));
    const fName = memo(k => k, name), fSet = memo(k => D.sets[k][1], setRead);
    const fRar = memo(k => D.rarities[k], clean(lines(text.ra).join(''))), fIl = memo(k => D.illus[k] || '', clean(lines(text.il).join('')));
    const fSt = memo(k => D.stages[k] || '', clean(lines(text.st).join('')));
    const tyRead = clean(lines(text.ty).join(''));
    const fTy = memo(k => D.tcgTypes.filter((t, j) => k & (1 << j)).join(''), tyRead);
    const numCost = (read, val) => { if (!read) return 0.5; const v = String(val); if (read === v) return 0; return Math.min(1, rel(read, v) * 1.6); };
    const out = [];
    for (let i = 0; i < D.cards.length; i++) {
      const c = D.cards[i], set = D.sets[c[1]];
      let cost = fName(c[0]) * 4 + numCost(dex, c[3]) * 2.5 + fSet(c[1]) * 2.5 + numCost(hp, c[6]) * 1.5
        + fRar(c[7]) * 1.2 + fIl(c[8]) * 1.2 + fSt(c[5]) * 0.6 + (tyRead ? fTy(c[4]) * 0.6 : 0.3);
      if (year) cost += year === (set[2] || '').slice(0, 4) ? 0 : 0.8;
      out.push({ i, cost });
    }
    out.sort((a, b) => a.cost - b.cost);
    return out.slice(0, 8);
  }
  root.LocalOcr = Object.assign(root.LocalOcr || {}, { readCartodle, matchCartodleCard });
  if (typeof module !== 'undefined') module.exports = root.LocalOcr;
})(typeof window !== 'undefined' ? window : globalThis);

/* Voltorbe : lecture de la grille */
(function (root) {
'use strict';
const WHITE_L = 175, WHITE_S = 75;
// Lecture locale d'une capture Voltorbe : détection de la grille et reconnaissance des chiffres
function ocrGrid(img, TPL, scaled) {
  const W = img.width, H = img.height, d = img.data, N = W * H;
  const lum = new Float32Array(N), green = new Uint8Array(N);
  for (let i = 0, j = 0; i < N; i++, j += 4) {
    const r = d[j], g = d[j + 1], b = d[j + 2];
    lum[i] = (r + g + b) / 3;
    green[i] = (g > r + 20 && g > b + 5 && g > 70) ? 1 : 0;
  }
  // Plus grande zone verte connexe = fond du plateau
  const lab = new Int32Array(N), stack = new Int32Array(N);
  let cur = 0, best = 0, bestSize = 0;
  for (let i = 0; i < N; i++) {
    if (!green[i] || lab[i]) continue;
    cur++; let sp = 0, sz = 0; stack[sp++] = i; lab[i] = cur;
    while (sp) {
      const p = stack[--sp]; sz++;
      const x = p % W;
      if (x > 0 && green[p - 1] && !lab[p - 1]) { lab[p - 1] = cur; stack[sp++] = p - 1; }
      if (x < W - 1 && green[p + 1] && !lab[p + 1]) { lab[p + 1] = cur; stack[sp++] = p + 1; }
      if (p >= W && green[p - W] && !lab[p - W]) { lab[p - W] = cur; stack[sp++] = p - W; }
      if (p < N - W && green[p + W] && !lab[p + W]) { lab[p + W] = cur; stack[sp++] = p + W; }
    }
    if (sz > bestSize) { bestSize = sz; best = cur; }
  }
  if (!best || bestSize < 2000) return null;
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let i = 0; i < N; i++) if (lab[i] === best) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x1++; y1++;
  if (x1 - x0 < 120 || y1 - y0 < 120) return null;
  const colP = new Float64Array(x1 - x0), rowP = new Float64Array(y1 - y0);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (lum[y * W + x] < 45) { colP[x - x0]++; rowP[y - y0]++; }
  const tx = comb(colP, x1 - x0).map(([a, b]) => [x0 + a, x0 + b]);
  const ty = comb(rowP, y1 - y0).map(([a, b]) => [y0 + a, y0 + b]);
  const pitch = ((tx[5][0] - tx[0][0]) + (ty[5][0] - ty[0][0])) / 10;
  if (!scaled && Math.abs(pitch / 73.5 - 1) > 0.04) {
    const f = 73.5 / pitch, mx = Math.max(0, x0 - 20), my = Math.max(0, y0 - 20);
    const sw = Math.min(W, x1 + 20) - mx, sh = Math.min(H, y1 + 20) - my;
    return ocrGrid(resample(img, mx, my, sw, sh, f), TPL, true);
  }

  function crop(xr, yr) {
    const cx0 = Math.round(xr[0]), cx1 = Math.round(xr[1]), cy0 = Math.round(yr[0]), cy1 = Math.round(yr[1]);
    const w = cx1 - cx0, h = cy1 - cy0, px = new Uint8ClampedArray(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((cy0 + y) * W + cx0 + x) * 4, t = (y * w + x) * 3;
      px[t] = d[s]; px[t + 1] = d[s + 1]; px[t + 2] = d[s + 2];
    }
    return { w, h, px };
  }
  const near = (tpl, v, keys) => {
    const ds = keys.filter(k => tpl[k]).map(k => { const t = tpl[k]; let s = 0; for (let i = 0; i < t.length; i++) { const e = t[i] - v[i]; s += e * e; } return { k: Number(k), dist: s }; });
    ds.sort((a, b) => a.dist - b.dist);
    return ds;
  };
  const LOW = 0.8;                       // au-delà, le chiffre ressemble trop au deuxième choix
  const ratio = ds => ds.length > 1 && ds[1].dist > 0 ? ds[0].dist / ds[1].dist : 0;
  const doubts = [];
  // Cartes retournées
  const known = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const ci = cardInfo(crop(tx[c], ty[r]));
    if (ci === null) { known.push(0); continue; }
    if (ci === false) { known.push(0); doubts.push({ card: r * 5 + c, options: [0, 1, 2, 3] }); continue; }
    const m = near(TPL.card, ci, ['1', '2', '3']);
    known.push(m[0].k);
    if (ratio(m) > 0.7) doubts.push({ card: r * 5 + c, options: [m[0].k, m[1].k] });
  }
  // Cases d'indice : chaque champ (points, Voltorbe) garde ses lectures possibles, de la plus probable à la moins probable
  const TENS = ['0', '1'], UNITS = Object.keys(TPL.top), VOLS = ['0', '1', '2', '3', '4', '5'];
  const botT = Object.assign({}, TPL.bot); if (!botT['5'] && TPL.top['5']) botT['5'] = TPL.top['5'];
  const fields = [];
  for (let n = 0; n < 10; n++) {
    const t = n < 5 ? crop(tx[5], ty[n]) : crop(tx[n - 5], ty[5]);
    const k = n < 5 ? 'rows' : 'cols', idx = n % 5;
    const ci = clueInfo(t);
    let pc = null, pLow = false, vc = null, vLow = false, pTous = null, vTous = null;
    if (ci) {
      let tops = ci.tops;
      if (tops.length > 2) tops = tops.slice().sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => a.x - b.x);
      if (tops.length === 2) {
        const d = near(TPL.top, tops[0].v, TENS), u = near(TPL.top, tops[1].v, UNITS);
        pc = [];
        for (const a of d.slice(0, 2)) for (const b of u.slice(0, 3)) {
          const val = a.k * 10 + b.k;
          if (val <= 15) pc.push({ val, cost: (a.dist - d[0].dist) + (b.dist - u[0].dist) });
        }
        pc.sort((x, y) => x.cost - y.cost);
        pTous = d.flatMap(a => u.map(b => ({ val: a.k * 10 + b.k, cost: (a.dist - d[0].dist) + (b.dist - u[0].dist) }))).filter(x => x.val <= 15).sort((x, y) => x.cost - y.cost);
        if (!pc.length) pc = null;
        pLow = Math.max(ratio(d), ratio(u)) > LOW;
      }
      if (ci.bot) { const b = near(botT, ci.bot, VOLS); vc = b.slice(0, 3).map(x => ({ val: x.k, cost: x.dist - b[0].dist })); vLow = ratio(b) > LOW; vTous = b.map(x => ({ val: x.k, cost: x.dist - b[0].dist })); }
    }
    fields.push({ k, idx, j: 0, cands: pc, low: pLow, tous: pTous }, { k, idx, j: 1, cands: vc, low: vLow, tous: vTous });
  }
  const val = fields.map(f => (f.cands ? f.cands[0].val : null));
  const side = i => (fields[i].k === 'rows' ? 0 : 1);
  const lineOk = (pts, vol) => pts === null || vol === null || (vol <= 5 && pts >= 5 - vol && pts <= 3 * (5 - vol));
  const coherent = v => {
    if (v.some(x => x === null)) return false;
    let s = [0, 0, 0, 0];
    fields.forEach((f, i) => { s[f.j * 2 + side(i)] += v[i]; });
    if (s[0] !== s[1] || s[2] !== s[3]) return false;
    for (let i = 0; i < 20; i += 2) if (!lineOk(v[i], v[i + 1])) return false;
    return true;
  };
  const doubtField = (i, options) => {
    const f = fields[i], opts = [...new Set(options.filter(o => o !== null && o !== undefined))];
    if (!doubts.some(d => d.k === f.k && d.idx === f.idx && d.j === f.j)) doubts.push({ k: f.k, idx: f.idx, j: f.j, options: opts });
  };
  const missing = val.map((x, i) => (x === null ? i : -1)).filter(i => i >= 0);
  if (missing.length) {
    // Champ illisible : si c'est le seul de son type, les totaux donnent sa valeur
    for (const i of missing) {
      const sameType = missing.filter(m => fields[m].j === fields[i].j);
      let guess = null;
      if (sameType.length === 1) {
        let s = [0, 0];
        fields.forEach((f, m) => { if (f.j === fields[i].j && m !== i) s[side(m)] += val[m]; });
        const g = s[1 - side(i)] - s[side(i)];
        if (g >= 0 && g <= (fields[i].j === 0 ? 15 : 5)) guess = g;
      }
      val[i] = guess;
      doubtField(i, guess === null ? [] : [guess]);
    }
  } else if (!coherent(val)) {
    // Un chiffre au moins est mal lu : on cherche les corrections qui rendent les totaux cohérents
    const sols = [];
    const alts = i => (fields[i].cands || []).slice(1).map(c => ({ i, val: c.val, cost: c.cost }));
    const all = []; for (let i = 0; i < 20; i++) all.push(...alts(i));
    for (const a of all) { const v = val.slice(); v[a.i] = a.val; if (coherent(v)) sols.push({ ch: [a], cost: a.cost }); }
    if (!sols.length) {
      for (let x = 0; x < all.length; x++) for (let y = x + 1; y < all.length; y++) {
        const a = all[x], b = all[y]; if (a.i === b.i) continue;
        const v = val.slice(); v[a.i] = a.val; v[b.i] = b.val;
        if (coherent(v)) sols.push({ ch: [a, b], cost: a.cost + b.cost });
      }
    }
    sols.sort((p, q) => p.cost - q.cost);
    const orig = val.slice();
    if (sols.length) {
      sols[0].ch.forEach(c => { val[c.i] = c.val; });
      const involved = new Set(); sols.slice(0, 4).forEach(s => s.ch.forEach(c => involved.add(c.i)));
      involved.forEach(i => doubtField(i, [val[i], orig[i], ...sols.slice(0, 4).flatMap(s => s.ch.filter(c => c.i === i).map(c => c.val))]));
    } else {
      // Rien ne colle : on montre les chiffres les moins nets
      fields.map((f, i) => ({ i, low: f.low })).filter(x => x.low).slice(0, 4).forEach(x => doubtField(x.i, fields[x.i].cands.slice(0, 2).map(c => c.val)));
    }
  } else {
    // Lecture cohérente : seul cas piégeux, deux chiffres peu nets qui se compensent (une ligne, une colonne)
    for (let a = 0; a < 20; a++) for (let b = a + 1; b < 20; b++) {
      const fa = fields[a], fb = fields[b];
      if (!fa.low || !fb.low || fa.j !== fb.j || side(a) === side(b)) continue;
      for (const ca of fa.cands.slice(1)) for (const cb of fb.cands.slice(1)) {
        const v = val.slice(); v[a] = ca.val; v[b] = cb.val;
        if (coherent(v)) { doubtField(a, [val[a], ca.val]); doubtField(b, [val[b], cb.val]); }
      }
    }
  }
  const rows = [], cols = [];
  for (let n = 0; n < 10; n++) (n < 5 ? rows : cols).push([val[n * 2], val[n * 2 + 1]]);
  return { rows, cols, known, doubts, coherent: coherent(val), champs: fields.map(f => ({ k: f.k, idx: f.idx, j: f.j, c: f.tous })) };
}
function resample(img, sx, sy, sw, sh, f) {
  const W = img.width, d = img.data, nw = Math.round(sw * f), nh = Math.round(sh * f), out = new Uint8ClampedArray(nw * nh * 4);
  if (f < 1) {
    // réduction : moyenne des pixels couverts
    for (let y = 0; y < nh; y++) {
      const ya = Math.floor(y / f), yb = Math.max(ya + 1, Math.min(sh, Math.floor((y + 1) / f)));
      for (let x = 0; x < nw; x++) {
        const xa = Math.floor(x / f), xb = Math.max(xa + 1, Math.min(sw, Math.floor((x + 1) / f)));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const i = ((sy + yy) * W + sx + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        const o = (y * nw + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return { width: nw, height: nh, data: out };
  }
  for (let y = 0; y < nh; y++) {
    const fy = Math.min(sh - 1.001, Math.max(0, (y + 0.5) / f - 0.5)), y0 = Math.floor(fy), ay = fy - y0;
    for (let x = 0; x < nw; x++) {
      const fx = Math.min(sw - 1.001, Math.max(0, (x + 0.5) / f - 0.5)), x0 = Math.floor(fx), ax = fx - x0;
      const i00 = ((sy + y0) * W + sx + x0) * 4, i01 = i00 + 4, i10 = i00 + W * 4, i11 = i10 + 4, o = (y * nw + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (d[i00 + c] * (1 - ax) + d[i01 + c] * ax) * (1 - ay) + (d[i10 + c] * (1 - ax) + d[i11 + c] * ax) * ay;
      out[o + 3] = 255;
    }
  }
  return { width: nw, height: nh, data: out };
}
function comb(prof, extent) {
  const n = prof.length, p = new Float64Array(n);
  for (let i = 0; i < n; i++) p[i] = 2 * prof[i] + (i > 0 ? prof[i - 1] : 0) + (i < n - 1 ? prof[i + 1] : 0);
  let best = -1, bo = 0, bw = 0, bp = 0;
  for (let P = extent / 6.8; P <= extent / 5.95; P += 0.5) {
    for (let w = 0.74 * P; w < 0.93 * P; w += 0.5) {
      const span = 5 * P + w;
      for (let off = 0; off < n - span; off++) {
        let s = 0;
        for (let k = 0; k < 6; k++) { s += p[Math.round(off + k * P)] + p[Math.min(Math.round(off + k * P + w), n - 1)]; }
        if (s > best) { best = s; bo = off; bw = w; bp = P; }
      }
    }
  }
  return Array.from({ length: 6 }, (_, k) => [bo + k * bp, bo + k * bp + bw]);
}
function components(mask, w, h, minH, minN) {
  if (minN === undefined) minN = 8;
  const lab = new Int32Array(w * h), out = [], st = [];
  let cur = 0;
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue;
    cur++; st.length = 0; st.push(i); lab[i] = cur;
    let xmin = w, xmax = 0, ymin = h, ymax = 0; const pts = [];
    while (st.length) {
      const q = st.pop(); pts.push(q);
      const x = q % w, y = (q / w) | 0;
      if (x < xmin) xmin = x; if (x > xmax) xmax = x; if (y < ymin) ymin = y; if (y > ymax) ymax = y;
      if (x > 0 && mask[q - 1] && !lab[q - 1]) { lab[q - 1] = cur; st.push(q - 1); }
      if (x < w - 1 && mask[q + 1] && !lab[q + 1]) { lab[q + 1] = cur; st.push(q + 1); }
      if (y > 0 && mask[q - w] && !lab[q - w]) { lab[q - w] = cur; st.push(q - w); }
      if (y < h - 1 && mask[q + w] && !lab[q + w]) { lab[q + w] = cur; st.push(q + w); }
    }
    if (ymax - ymin + 1 >= minH && pts.length >= minN) out.push({ x: xmin, n: pts.length, pts, xmin, xmax, ymin, ymax, w });
  }
  out.sort((a, b) => a.x - b.x);
  return out;
}
function groupByX(cs) {
  const g = [];
  for (const c of cs.slice().sort((a, b) => a.xmin - b.xmin)) {
    const last = g[g.length - 1];
    if (last) {
      const ov = Math.min(last.xmax, c.xmax) - Math.max(last.xmin, c.xmin) + 1;
      const narrow = Math.min(last.xmax - last.xmin + 1, c.xmax - c.xmin + 1);
      if (ov >= 0.5 * narrow) {
        last.pts = last.pts.concat(c.pts); last.n += c.n;
        last.xmin = Math.min(last.xmin, c.xmin); last.xmax = Math.max(last.xmax, c.xmax);
        last.ymin = Math.min(last.ymin, c.ymin); last.ymax = Math.max(last.ymax, c.ymax); last.x = last.xmin;
        continue;
      }
    }
    g.push(Object.assign({}, c));
  }
  return g;
}
function pieces(mask, w, h, minH) {
  return groupByX(components(mask, w, h, 0, 3)).filter(c => c.ymax - c.ymin + 1 >= minH && c.n >= 8);
}
function glyph(c) {
  const GW = 12, GH = 16, w = c.xmax - c.xmin + 1, h = c.ymax - c.ymin + 1;
  const m = new Uint8Array(w * h);
  for (const q of c.pts) { const x = q % c.w - c.xmin, y = ((q / c.w) | 0) - c.ymin; m[y * w + x] = 1; }
  const v = [];
  for (let i = 0; i < GH; i++) for (let j = 0; j < GW; j++) {
    const a = Math.floor(i * h / GH), b = Math.max(a + 1, Math.floor((i + 1) * h / GH));
    const cc = Math.floor(j * w / GW), dd = Math.max(cc + 1, Math.floor((j + 1) * w / GW));
    let s = 0, n = 0;
    for (let y = a; y < b; y++) for (let x = cc; x < dd; x++) { s += m[y * w + x]; n++; }
    v.push(s / n);
  }
  v.push(w / h * 2);
  return v;
}
function sub(t, fx0, fx1, fy0, fy1) {
  const x0 = Math.floor(t.w * fx0), x1 = Math.floor(t.w * fx1), y0 = Math.floor(t.h * fy0), y1 = Math.floor(t.h * fy1);
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}
function cardInfo(t) {
  const r = sub(t, 0.12, 0.88, 0.12, 0.88);
  const n = r.w * r.h, ink = new Uint8Array(n);
  let greens = 0;
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const s = ((r.y0 + y) * t.w + r.x0 + x) * 3, R = t.px[s], G = t.px[s + 1], B = t.px[s + 2];
    const isG = G > R + 30 && G > B + 10; if (isG) greens++;
    ink[y * r.w + x] = (!isG && (R + G + B) / 3 < 130) ? 1 : 0;
  }
  if (greens / n > 0.35) return null;           // carte cachée
  const cs = pieces(ink, r.w, r.h, 0.3 * r.h);
  if (!cs.length) return false;
  return glyph(cs.reduce((a, b) => (b.n > a.n ? b : a)));
}
function clueInfo(t) {
  const xs0 = Math.floor(t.w * 0.1), xs1 = Math.floor(t.w * 0.9);
  let split = -1;
  for (let y = Math.floor(t.h * 0.3); y < Math.floor(t.h * 0.85); y++) {
    let k = 0;
    for (let x = xs0; x < xs1; x++) { const s = (y * t.w + x) * 3, mx = Math.max(t.px[s], t.px[s + 1], t.px[s + 2]), mn = Math.min(t.px[s], t.px[s + 1], t.px[s + 2]); if (mx - mn > 70) k++; }
    if (k / (xs1 - xs0) > 0.5) { split = y; break; }
  }
  if (split < 0) return null;
  const top = { x0: Math.floor(t.w * 0.05), x1: Math.floor(t.w * 0.95), y0: Math.floor(t.h * 0.08), y1: split - 2 };
  top.w = top.x1 - top.x0; top.h = top.y1 - top.y0;
  if (top.h < 5) return null;
  const ink = new Uint8Array(top.w * top.h);
  for (let y = 0; y < top.h; y++) for (let x = 0; x < top.w; x++) { const s = ((top.y0 + y) * t.w + top.x0 + x) * 3; ink[y * top.w + x] = (t.px[s] + t.px[s + 1] + t.px[s + 2]) / 3 < 110 ? 1 : 0; }
  const tops = pieces(ink, top.w, top.h, 0.4 * top.h).map(c => ({ x: c.x, n: c.n, v: glyph(c) }));
  const bot = { x0: Math.floor(t.w * 0.55), x1: Math.floor(t.w * 0.95), y0: split + 2, y1: Math.floor(t.h * 0.94) };
  bot.w = bot.x1 - bot.x0; bot.h = bot.y1 - bot.y0;
  if (bot.h < 5) return null;
  const wm = new Uint8Array(bot.w * bot.h);
  for (let y = 0; y < bot.h; y++) for (let x = 0; x < bot.w; x++) {
    const s = ((bot.y0 + y) * t.w + bot.x0 + x) * 3, R = t.px[s], G = t.px[s + 1], B = t.px[s + 2];
    wm[y * bot.w + x] = ((R + G + B) / 3 > WHITE_L && Math.max(R, G, B) - Math.min(R, G, B) < WHITE_S) ? 1 : 0;
  }
  const cb = pieces(wm, bot.w, bot.h, 0.35 * bot.h);
  return { tops, bot: cb.length ? glyph(cb.reduce((a, b) => (b.n > a.n ? b : a))) : null };
}
const OCR_TPL={"top":{"0":[0,0,0.01,0.239,0.815,0.973,0.999,0.975,0.743,0.146,0.003,0,0,0,0.01,0.239,0.815,0.973,0.999,0.975,0.743,0.146,0.003,0,0.002,0.01,0.38,0.972,1,0.996,0.992,0.998,1,0.94,0.204,0.001,0.078,0.208,0.956,1,0.991,0.729,0.394,0.81,0.996,0.999,0.894,0.061,0.569,0.741,1,1,0.678,0.011,0,0.055,0.85,1,0.998,0.507,0.767,0.906,1,0.984,0.171,0,0,0.001,0.396,0.996,1,0.753,0.927,0.984,1,0.945,0.041,0,0,0,0.228,0.989,1,0.825,0.992,0.999,1,0.825,0.008,0,0,0,0.168,0.982,1,0.979,1,1,1,0.789,0.008,0,0,0,0.133,0.973,1,0.992,0.996,1,1,0.809,0.009,0,0,0,0.132,0.972,1,0.982,0.961,0.993,1,0.939,0.032,0,0,0,0.199,0.99,1,0.853,0.87,0.953,1,0.974,0.117,0,0,0.001,0.338,0.996,1,0.754,0.648,0.811,1,0.999,0.568,0.007,0.001,0.015,0.762,1,0.999,0.519,0.175,0.338,0.991,1,0.983,0.554,0.151,0.659,0.996,1,0.937,0.076,0.005,0.026,0.648,0.993,1,0.999,0.991,1,1,0.969,0.331,0.001,0,0,0.027,0.438,0.939,0.992,0.996,0.989,0.877,0.236,0.005,0,1.615],"1":[0,0,0,0,0.056,0.528,0.972,0.833,0.028,0,0,0,0,0,0,0,0.056,0.528,0.972,0.833,0.028,0,0,0,0,0,0.028,0.111,0.472,1,1,1,0.194,0,0,0,0,0,0.694,1,1,1,1,1,0.111,0,0,0,0,0,0.917,1,1,1,1,1,0.111,0,0,0,0,0,0.528,0.722,0.861,1,1,1,0.111,0,0,0,0,0,0.056,0.056,0.194,0.972,1,1,0.111,0,0,0,0,0,0,0,0.028,0.917,1,1,0.111,0,0,0,0,0,0,0,0.083,0.944,1,1,0.111,0,0,0,0,0,0,0,0.083,0.944,1,1,0.111,0,0,0,0,0,0,0,0.083,0.944,1,1,0.111,0,0,0,0,0,0,0,0.083,0.917,1,1,0.111,0,0,0,0,0,0,0,0.139,0.972,1,1,0.167,0,0,0,0.389,0.472,0.667,0.667,0.889,1,1,1,0.889,0.722,0.583,0.472,0.972,1,1,1,1,1,1,1,1,1,1,0.917,0.917,0.972,1,0.972,0.972,0.972,0.972,0.972,0.972,0.972,0.972,0.833,1.622],"2":[0,0.009,0.259,0.806,0.954,0.991,1,0.972,0.907,0.593,0.046,0,0,0.009,0.259,0.806,0.954,0.991,1,0.972,0.907,0.593,0.046,0,0.065,0.444,0.981,1,1,0.991,0.991,1,1,1,0.852,0.046,0.639,0.981,1,0.991,0.898,0.611,0.602,0.833,0.991,1,1,0.597,0.907,1,1,0.861,0.102,0,0,0.009,0.565,0.991,1,0.787,0.722,0.861,0.926,0.454,0,0,0,0,0.417,1,1,0.773,0.037,0.065,0.139,0.037,0,0,0,0.009,0.685,1,1,0.653,0,0,0,0,0,0,0.009,0.472,0.981,1,0.981,0.19,0,0,0,0,0,0.157,0.75,1,1,0.963,0.454,0.009,0,0,0,0,0.037,0.324,0.852,1,1,0.88,0.37,0,0,0,0.009,0.259,0.769,0.991,1,1,0.796,0.222,0,0,0,0.009,0.546,0.963,1,1,0.954,0.593,0.037,0,0,0,0.426,0.806,0.991,1,1,0.722,0.046,0,0,0,0,0,0.963,1,1,1,0.991,0.787,0.426,0.435,0.481,0.611,0.657,0.491,0.991,1,1,1,1,1,1,1,1,1,1,0.972,0.87,1,0.991,0.991,0.991,0.991,0.991,0.991,0.991,0.991,1,0.815,1.673],"3":[0.348,0.677,0.989,0.982,0.982,0.982,0.982,0.986,0.986,0.982,0.77,0.018,0.348,0.677,0.989,0.982,0.982,0.982,0.982,0.986,0.986,0.982,0.77,0.018,0.511,0.865,1,1,1,1,1,1,1,1,0.954,0.044,0.262,0.486,0.684,0.706,0.688,0.674,0.823,0.989,1,1,0.844,0.011,0,0,0.007,0.007,0.007,0.014,0.287,0.972,1,0.865,0.365,0,0,0,0,0.014,0.16,0.759,0.975,0.933,0.599,0.035,0,0,0,0,0.004,0.323,0.894,1,0.996,0.518,0.028,0,0,0,0,0,0.028,0.809,1,1,0.993,0.918,0.745,0.482,0.021,0,0,0,0,0.145,0.234,0.291,0.681,0.911,1,1,0.819,0.129,0,0,0,0.028,0.05,0.089,0.468,0.713,0.968,1,0.947,0.218,0,0,0,0,0,0,0,0,0.429,0.996,1,0.824,0.004,0.018,0.053,0.011,0,0,0,0,0.124,0.989,1,0.986,0.716,0.833,0.957,0.461,0,0,0,0.004,0.209,0.996,1,0.982,0.915,0.996,1,0.975,0.582,0.067,0.028,0.28,0.915,0.996,1,0.771,0.379,0.709,1,1,1,0.947,0.915,0.979,1,1,0.915,0.183,0,0.021,0.493,0.936,0.979,1,0.996,0.993,0.972,0.791,0.099,0,1.651],"4":[0,0,0,0,0.287,0.943,0.973,0.964,0.984,0.874,0.063,0,0,0,0,0,0.287,0.943,0.973,0.964,0.984,0.874,0.063,0,0,0,0,0.016,0.861,1,1,1,1,0.981,0.131,0,0,0,0,0.186,0.989,1,0.989,1,1,0.984,0.115,0,0,0,0.005,0.694,1,0.984,0.475,0.954,1,0.984,0.112,0,0,0,0.148,0.97,1,0.77,0.016,0.836,1,0.984,0.112,0,0,0,0.675,0.997,0.997,0.292,0.011,0.82,1,0.984,0.112,0,0.005,0.238,0.984,1,0.82,0.008,0.014,0.839,1,0.984,0.115,0,0.164,0.872,1,0.984,0.145,0,0.014,0.839,1,0.981,0.115,0,0.314,0.956,1,0.929,0.036,0,0.014,0.847,1,0.984,0.126,0,0.943,1,1,0.762,0.156,0.117,0.246,0.954,1,0.997,0.429,0.093,0.989,1,1,0.973,0.831,0.803,0.907,0.997,1,1,0.962,0.687,0.915,0.989,0.989,0.989,0.989,0.989,1,1,1,1,0.997,0.973,0.115,0.243,0.262,0.251,0.251,0.246,0.434,0.989,1,0.997,0.661,0.142,0,0,0,0,0,0,0.019,0.877,1,0.992,0.169,0,0,0,0,0,0,0,0.008,0.749,0.997,0.929,0.066,0,1.713],"5":[0.2,0.223,0.949,0.989,0.978,0.98,0.98,0.982,0.976,0.982,0.923,0.165,0.2,0.223,0.949,0.989,0.978,0.98,0.98,0.982,0.976,0.982,0.923,0.165,0.452,0.485,1,1,1,1,1,1,1,1,1,0.335,0.518,0.551,1,1,0.897,0.762,0.756,0.749,0.747,0.76,0.727,0.141,0.745,0.775,1,0.96,0.082,0.007,0.007,0.007,0.007,0.011,0.005,0,0.782,0.808,1,0.866,0.013,0.029,0.196,0.332,0.313,0.141,0.015,0,0.808,0.832,1,0.888,0.147,0.672,0.938,0.996,0.993,0.885,0.526,0.004,0.905,0.927,1,0.985,0.969,0.954,0.923,0.974,1,1,0.984,0.26,0.793,0.813,0.96,0.943,0.694,0.051,0.013,0.103,0.824,1,1,0.8,0.637,0.656,0.821,0.778,0.526,0.004,0,0.031,0.733,1,1,0.853,0.007,0.011,0.031,0.029,0.004,0,0,0,0.234,0.995,1,0.984,0.011,0.011,0.02,0.015,0,0,0,0,0.163,0.996,1,0.991,0.592,0.606,0.788,0.614,0.027,0,0,0.013,0.544,1,1,0.896,0.987,0.995,1,0.995,0.782,0.187,0.137,0.557,0.952,1,1,0.626,0.471,0.491,0.998,1,1,0.987,0.985,1,1,1,0.879,0.079,0.009,0.011,0.332,0.921,0.984,0.995,0.996,0.991,0.962,0.736,0.086,0,1.57],"6":[0,0,0.014,0.28,0.809,0.961,0.996,0.996,0.922,0.496,0.057,0,0,0,0.014,0.28,0.809,0.961,0.996,0.996,0.922,0.496,0.057,0,0,0.007,0.358,0.972,1,1,1,0.996,1,1,0.67,0.021,0.113,0.17,0.943,1,1,0.84,0.652,0.762,0.986,1,0.979,0.209,0.546,0.631,1,1,0.77,0.014,0,0.007,0.567,0.851,0.805,0.259,0.762,0.837,1,0.986,0.234,0,0,0.004,0.004,0.028,0.011,0,0.965,0.975,1,0.947,0.05,0,0.121,0.507,0.504,0.181,0.028,0,0.996,0.996,1,0.901,0.057,0.553,0.968,1,1,0.982,0.709,0.053,1,1,1,0.982,0.596,0.83,0.759,0.78,0.968,1,1,0.528,0.993,0.996,1,0.989,0.688,0.762,0.635,0.667,0.933,1,1,0.599,0.979,0.986,1,1,0.777,0.021,0,0,0.408,0.993,1,0.894,0.837,0.901,1,1,0.635,0.007,0,0,0.184,0.979,1,0.996,0.564,0.652,1,1,0.794,0.032,0,0.011,0.39,0.989,1,0.862,0.131,0.199,0.965,1,0.993,0.73,0.273,0.482,0.94,0.996,1,0.628,0.011,0.011,0.56,0.965,1,1,0.993,0.993,1,0.996,0.887,0.096,0,0,0.014,0.358,0.755,0.901,0.989,0.979,0.851,0.695,0.089,0,1.57],"7":[0.813,0.949,0.985,0.98,0.985,0.985,0.985,0.985,0.985,0.985,0.985,0.793,0.813,0.949,0.985,0.98,0.985,0.985,0.985,0.985,0.985,0.985,0.985,0.793,0.98,0.995,1,1,1,1,1,1,1,1,1,0.99,0.465,0.54,0.636,0.631,0.636,0.641,0.631,0.646,0.929,1,1,0.813,0.005,0.01,0.005,0.005,0.005,0.005,0.005,0.066,0.859,1,0.909,0.061,0,0,0,0,0,0,0.045,0.672,1,0.934,0.121,0,0,0,0,0,0,0.005,0.46,0.975,0.995,0.601,0,0,0,0,0,0,0.005,0.192,0.934,1,0.879,0.061,0,0,0,0,0,0,0.025,0.818,1,0.98,0.298,0,0,0,0,0,0,0,0.061,0.934,1,0.965,0.152,0,0,0,0,0,0,0.02,0.475,1,1,0.803,0,0,0,0,0,0,0,0.051,0.879,1,0.995,0.611,0,0,0,0,0,0,0,0.237,0.985,1,0.97,0.197,0,0,0,0,0,0,0,0.505,1,1,0.939,0.051,0,0,0,0,0,0,0.01,0.747,1,1,0.833,0.015,0,0,0,0,0,0,0.015,0.646,0.985,0.985,0.732,0.005,0,0,0,0,1.637],"8":[0,0,0.087,0.722,0.921,0.992,1,0.984,0.889,0.437,0.04,0,0,0,0.087,0.722,0.921,0.992,1,0.984,0.889,0.437,0.04,0,0.032,0.056,0.865,1,1,1,1,1,1,1,0.722,0.024,0.373,0.413,1,1,0.992,0.794,0.643,0.833,1,1,0.992,0.19,0.675,0.714,1,1,0.762,0.032,0,0.056,0.857,1,1,0.389,0.651,0.69,1,1,0.643,0.008,0,0.032,0.794,1,1,0.341,0.222,0.246,0.921,1,0.905,0.175,0.056,0.317,0.976,1,0.897,0.071,0,0,0.389,1,1,0.984,0.976,0.984,1,0.984,0.167,0,0,0.016,0.548,0.984,1,0.984,0.944,1,1,0.984,0.397,0,0,0.016,0.643,0.992,1,0.96,0.881,0.968,1,1,0.492,0.024,0.627,0.659,1,0.992,0.714,0.071,0.008,0.103,0.825,1,1,0.389,0.96,0.96,1,0.952,0.063,0,0,0,0.27,1,1,0.857,0.992,0.992,1,0.976,0.254,0.008,0,0.016,0.421,1,1,0.992,0.857,0.889,1,1,0.96,0.611,0.31,0.667,0.976,1,1,0.746,0.389,0.405,0.96,1,1,1,0.992,1,1,1,0.913,0.159,0,0,0.31,0.762,0.841,0.937,0.992,0.937,0.833,0.722,0.095,0,1.547],"9":[0,0,0.25,0.833,0.958,1,1,0.979,0.771,0.125,0,0,0,0,0.25,0.833,0.958,1,1,0.979,0.771,0.125,0,0,0.146,0.229,1,1,1,1,1,1,1,0.979,0.146,0,0.708,0.771,1,1,0.854,0.375,0.354,0.813,1,1,0.896,0.042,0.979,1,1,0.958,0.188,0,0,0.125,0.958,1,1,0.292,1,1,1,0.896,0,0,0,0.083,0.917,1,1,0.646,0.917,0.938,1,0.979,0.25,0,0.021,0.271,0.979,1,1,0.896,0.688,0.75,1,1,1,0.792,0.792,0.917,0.396,1,1,1,0,0.042,0.854,0.979,1,1,0.854,0.396,0.125,0.979,1,0.938,0,0.042,0.833,0.979,1,1,0.854,0.375,0.125,0.979,1,0.938,0,0,0,0.354,0.688,0.583,0,0,0.25,1,1,0.833,0,0,0.021,0,0,0,0,0.021,0.479,1,1,0.75,0.375,0.458,0.896,0.875,0.188,0,0.021,0.208,0.958,1,0.979,0.417,0.688,0.75,1,1,0.958,0.583,0.688,0.938,1,1,0.854,0,0.125,0.167,0.896,1,1,1,1,1,1,0.917,0.167,0,0,0,0.146,0.792,0.875,0.979,0.938,0.875,0.646,0.063,0,0,1.578]},"bot":{"0":[0,0,0.025,0.457,0.826,0.942,0.986,0.902,0.699,0.152,0.004,0,0,0,0.025,0.457,0.826,0.942,0.986,0.902,0.699,0.152,0.004,0,0,0.033,0.678,0.993,1,1,0.996,1,1,0.942,0.261,0.009,0.065,0.511,0.978,1,0.909,0.685,0.627,0.808,0.975,1,0.877,0.042,0.301,0.793,1,0.957,0.232,0.011,0.004,0.065,0.703,0.996,0.993,0.366,0.725,0.975,0.996,0.554,0.011,0,0,0.004,0.257,0.96,1,0.697,0.917,0.996,0.986,0.319,0,0,0,0,0.065,0.804,1,0.955,0.96,1,0.96,0.228,0,0,0,0,0.018,0.699,1,0.978,0.964,1,0.953,0.217,0,0,0,0,0.014,0.678,1,0.986,0.967,1,0.953,0.217,0,0,0,0,0.014,0.678,1,0.986,0.924,1,0.982,0.319,0.004,0,0,0,0.04,0.793,1,0.958,0.819,0.967,0.993,0.533,0.007,0,0,0,0.199,0.873,1,0.685,0.42,0.862,1,0.931,0.192,0.014,0,0.043,0.62,0.986,0.989,0.362,0.083,0.58,0.993,1,0.92,0.533,0.333,0.761,0.982,1,0.87,0.062,0.004,0.094,0.822,0.996,1,0.996,0.996,1,1,0.953,0.326,0.004,0,0,0.116,0.707,0.928,0.996,1,0.96,0.844,0.246,0.011,0,1.664],"1":[0,0,0,0.076,0.086,0.567,0.714,0.714,0.992,0.997,0.847,0.847,0,0,0,0.076,0.086,0.567,0.714,0.714,0.992,0.997,0.847,0.847,0.207,0.207,0.215,0.663,0.69,0.975,1,1,1,1,0.909,0.909,0.816,0.816,0.835,0.993,0.998,1,1,1,1,1,0.904,0.904,0.848,0.848,0.852,1,1,1,1,1,1,1,0.896,0.896,0.502,0.502,0.515,0.79,0.803,0.985,0.997,0.997,1,1,0.896,0.896,0.045,0.045,0.045,0.295,0.318,0.801,0.874,0.874,1,1,0.896,0.896,0,0,0,0.069,0.082,0.702,0.837,0.837,1,1,0.896,0.896,0,0,0,0.079,0.099,0.714,0.835,0.835,1,1,0.896,0.896,0,0,0,0.079,0.098,0.71,0.835,0.835,1,1,0.896,0.896,0,0,0,0.077,0.096,0.709,0.835,0.835,1,1,0.896,0.896,0,0,0,0.077,0.096,0.709,0.835,0.835,1,1,0.896,0.896,0,0,0,0.077,0.096,0.709,0.835,0.835,1,1,0.896,0.896,0,0,0,0.077,0.096,0.715,0.842,0.842,1,1,0.904,0.904,0,0,0,0.079,0.099,0.731,0.848,0.848,1,1,0.933,0.933,0,0,0,0.077,0.089,0.684,0.811,0.811,1,1,0.869,0.869,0.719],"2":[0.001,0.001,0.071,0.588,0.819,0.963,0.999,0.982,0.858,0.671,0.128,0,0.001,0.001,0.071,0.588,0.819,0.963,0.999,0.982,0.858,0.671,0.128,0,0.175,0.175,0.833,0.996,1,1,1,1,1,0.999,0.896,0.11,0.521,0.525,0.992,0.994,0.95,0.776,0.7,0.754,0.931,0.99,1,0.542,0.799,0.803,1,0.954,0.35,0.019,0.008,0.018,0.25,0.91,1,0.876,0.664,0.665,0.886,0.683,0.047,0,0,0.001,0.061,0.762,1,0.881,0.026,0.026,0.154,0.181,0.003,0,0,0.001,0.158,0.904,1,0.699,0,0,0,0,0,0,0.008,0.093,0.853,0.997,0.994,0.332,0,0,0,0,0,0.15,0.654,0.899,1,0.999,0.661,0.026,0,0,0,0,0.006,0.257,0.808,0.969,1,0.99,0.528,0.013,0,0,0.007,0.085,0.642,0.954,1,1,0.967,0.549,0.025,0,0.014,0.014,0.254,0.733,0.972,1,0.969,0.901,0.367,0.043,0,0,0.487,0.492,0.922,0.997,1,0.874,0.342,0.083,0.007,0.001,0.001,0.001,0.893,0.894,1,1,1,0.986,0.672,0.503,0.476,0.578,0.608,0.542,0.957,0.957,1,1,1,1,1,0.997,0.997,1,1,0.967,0.889,0.89,0.988,0.993,0.996,0.996,0.992,0.992,0.989,0.989,0.985,0.917,1.515],"3":[0.164,0.193,0.971,0.992,0.989,0.992,0.992,0.997,0.997,0.995,0.947,0.183,0.164,0.193,0.971,0.992,0.989,0.992,0.992,0.997,0.997,0.995,0.947,0.183,0.22,0.257,0.989,0.997,1,0.997,0.997,1,1,1,0.987,0.225,0.093,0.111,0.545,0.574,0.571,0.556,0.765,0.944,1,1,0.942,0.146,0,0,0,0,0,0.019,0.336,0.82,0.997,0.849,0.521,0.011,0,0,0,0.005,0.204,0.566,0.968,0.963,0.659,0.148,0.005,0,0,0,0,0.082,0.86,0.997,1,0.915,0.156,0,0,0,0,0,0,0.28,1,1,1,0.997,0.847,0.68,0.206,0.003,0,0,0,0.127,0.336,0.37,0.741,0.844,0.979,1,0.947,0.336,0,0,0,0.053,0.127,0.148,0.492,0.608,0.881,0.997,0.992,0.492,0,0,0.003,0.011,0,0,0,0,0.156,0.913,1,0.876,0.032,0.04,0.161,0.09,0,0,0,0,0.061,0.767,0.995,0.942,0.757,0.772,0.966,0.696,0.045,0,0,0.003,0.106,0.807,1,0.944,0.831,0.854,1,0.995,0.799,0.275,0.116,0.241,0.823,0.995,1,0.825,0.323,0.362,0.981,1,1,0.995,0.979,0.995,1,1,0.968,0.315,0.005,0.005,0.341,0.857,0.966,1,1,0.995,0.95,0.839,0.291,0,1.578],"4":[0,0,0,0,0.333,1,1,1,1,0.833,0.167,0,0,0,0,0,0.333,1,1,1,1,0.833,0.167,0,0,0,0,0,1,1,1,1,1,1,0.25,0,0,0,0,0.25,1,1,1,1,1,1,0.167,0,0,0,0,0.667,1,0.917,0.333,0.833,1,1,0.167,0,0,0,0.333,1,1,0.583,0,0.583,1,1,0.167,0,0,0,0.75,1,1,0.25,0,0.583,1,1,0.167,0,0,0.25,1,1,0.5,0,0,0.583,1,1,0.167,0,0.417,0.833,1,0.75,0.083,0,0,0.583,1,1,0.167,0,0.667,1,1,0.5,0,0,0,0.583,1,1,0.167,0,1,1,1,0.5,0.167,0.167,0.333,1,1,1,0.5,0.167,1,1,1,0.917,0.667,0.667,0.833,1,1,1,0.917,0.667,0.917,1,1,1,1,1,1,1,1,1,1,1,0.333,0.5,0.417,0.417,0.417,0.417,0.667,1,1,1,0.75,0.458,0,0,0,0,0,0,0,0.75,1,1,0.333,0,0,0,0,0,0,0,0,0.417,1,1,0.083,0,1.755]},"card":{"1":[0,0,0,0.001,0.219,0.321,0.87,0.984,0.971,0.974,0.983,0.679,0,0,0.003,0.036,0.655,0.807,1,1,1,1,1,0.967,0.599,0.599,0.802,0.906,0.99,0.995,1,1,1,1,1,0.965,0.987,0.987,1,1,1,1,1,1,1,1,1,0.969,0.988,0.988,1,1,1,1,1,1,1,1,1,0.97,0.508,0.508,0.663,0.693,0.958,0.99,1,1,1,1,1,0.97,0,0,0,0.027,0.668,0.826,1,1,1,1,1,0.97,0,0,0,0.025,0.66,0.819,1,1,1,1,1,0.97,0,0,0,0.025,0.662,0.821,1,1,1,1,1,0.97,0,0,0,0.025,0.662,0.821,1,1,1,1,1,0.97,0,0,0,0.025,0.663,0.822,1,1,1,1,1,0.971,0,0,0,0.025,0.665,0.825,1,1,1,1,1,0.972,0,0,0,0.025,0.669,0.828,1,1,1,1,1,0.972,0,0,0,0.025,0.67,0.83,1,1,1,1,1,0.973,0,0,0,0.025,0.666,0.825,1,1,1,1,1,0.976,0,0,0,0.023,0.63,0.788,0.993,0.979,0.98,0.981,0.987,0.884,0.791],"2":[0,0,0.013,0.379,0.908,0.996,1,0.935,0.504,0.131,0,0,0,0.026,0.733,0.993,1,1,1,1,1,0.904,0.19,0.002,0.019,0.699,1,1,1,1,1,1,1,1,0.972,0.225,0.479,1,1,1,0.969,0.719,0.685,0.892,1,1,1,0.622,0.85,1,1,0.916,0.157,0,0,0.145,0.958,1,1,0.735,0.904,0.999,1,0.67,0,0,0,0.002,0.787,1,1,0.739,0.042,0.328,0.415,0.261,0,0,0,0.161,0.979,1,1,0.657,0,0,0,0,0,0,0.007,0.747,1,1,1,0.355,0,0,0,0,0,0.031,0.677,0.994,1,1,0.967,0.081,0,0,0,0.014,0.331,0.782,1,1,1,0.844,0.182,0.001,0,0,0.024,0.678,0.996,1,1,0.999,0.912,0.127,0,0,0.019,0.402,0.893,1,1,0.997,0.921,0.409,0.018,0,0,0,0.7,1,1,1,0.99,0.59,0.017,0,0,0,0,0,0.935,1,1,1,0.896,0.604,0.624,0.639,0.642,0.642,0.643,0.57,0.912,1,1,1,1,1,1,1,1,1,1,0.99,0.84,0.996,0.998,0.998,0.998,0.998,0.998,0.998,0.998,0.998,0.996,0.939,1.562],"3":[0,0.793,0.959,0.948,0.962,0.959,0.973,0.968,0.982,0.968,0.968,0.227,0.014,0.938,1,1,1,1,1,1,1,1,1,0.351,0.016,0.931,1,1,1,1,1,1,1,1,1,0.347,0.005,0.137,0.189,0.189,0.189,0.182,0.215,0.962,1,1,0.994,0.145,0,0,0,0,0,0.095,0.709,0.995,1,0.88,0.369,0.002,0,0,0,0.006,0.383,0.889,1,1,0.64,0.021,0.001,0,0,0,0,0.591,0.995,1,0.995,0.389,0.096,0.008,0,0,0,0,0.005,0.846,1,1,1,1,1,0.901,0.398,0,0,0,0,0.673,0.635,0.802,0.986,1,1,1,0.989,0.273,0,0,0,0.01,0.002,0.005,0.059,0.292,0.921,1,1,0.644,0,0,0,0.003,0,0,0,0,0.436,1,1,0.955,0.218,0.756,0.889,0.507,0,0,0,0,0.349,1,1,0.992,0.986,1,1,0.93,0.151,0.002,0,0,0.673,1,1,0.946,0.444,0.994,1,1,0.922,0.661,0.634,0.731,0.998,1,1,0.687,0,0.786,1,1,1,1,1,1,1,1,0.989,0.236,0,0.123,0.498,0.786,0.898,0.985,0.992,0.948,0.841,0.712,0.28,0.002,1.665]}};
root.LocalOcr = Object.assign(root.LocalOcr || {}, { readVoltorbe: img => ocrGrid(img, OCR_TPL) });
})(typeof window !== 'undefined' ? window : globalThis);
