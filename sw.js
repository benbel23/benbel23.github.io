/* Coup de pouce HoloPocket : ce fil sert à deux choses.
   1. Recevoir une capture partagée depuis le téléphone (Partager, puis Coup de pouce).
   2. Garder une copie du site, pour l'ouvrir vite et même sans réseau.
   Il ne touche à aucune autre adresse de benbel23.github.io : les autres projets passent sans lui. */
'use strict';
const PREFIXE = 'coup-de-pouce-', PARTAGE = PREFIXE + 'partage', BASE = new URL('./', self.location).pathname;
const DELAI = 4000;       // au-delà, on montre la copie plutôt que d'attendre un réseau trop lent

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== self.location.origin) return;
  if (e.request.method === 'POST') { if (u.pathname === BASE + 'partage') e.respondWith(recevoirPartage(e.request)); return; }
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate') { if (u.pathname === BASE || u.pathname === BASE + 'index.html') e.respondWith(page(e.request)); return; }
  if (u.pathname.startsWith(BASE + 'assets/')) e.respondWith(fichier(e.request, u));
});

// La capture partagée est mise de côté, puis la page s'ouvre et vient la lire
async function recevoirPartage(requete) {
  let suite = './?partage=vide';
  try {
    const champs = await requete.formData(), image = champs.getAll('capture').find(f => f && f.size && String(f.type).startsWith('image/'));
    if (image) { await (await caches.open(PARTAGE)).put('capture', new Response(image, { headers: { 'Content-Type': image.type } })); suite = './?partage=1'; }
  } catch (err) { /* la page le dira */ }
  return Response.redirect(new URL(suite, self.location).href, 303);
}

// La page : toujours la version en ligne d'abord ; la copie si le réseau manque ou traîne
async function page(requete) {
  const copie = () => caches.match(BASE, { ignoreSearch: true });
  const reseau = fetch(requete); reseau.catch(() => {});
  try {
    const r = await Promise.race([reseau, new Promise((_, non) => setTimeout(non, DELAI, new Error('lent')))]);
    return r.status < 500 ? r : (await copie()) || r;
  } catch (err) { return (await copie()) || reseau; }
}

// Les fichiers numérotés (?v=…) et les polices ne changent jamais : la copie suffit. Les autres se vérifient en ligne.
async function fichier(requete, u) {
  const fixe = u.searchParams.has('v') || u.pathname.startsWith(BASE + 'assets/fonts/');
  if (fixe) return (await caches.match(requete)) || fetch(requete);
  try { return await fetch(requete); } catch (err) { const c = await caches.match(requete); if (c) return c; throw err; }
}

// La page donne la liste de ses fichiers : on garde le lot complet, puis on jette l'ancien
self.addEventListener('message', e => {
  const m = e.data; if (!m || !Array.isArray(m.garder)) return;
  e.waitUntil((async () => {
    const nom = PREFIXE + 'site' + (m.version || ''), c = await caches.open(nom);
    if (!m.version || !(await c.match(BASE))) await c.addAll(m.garder);
    for (const n of await caches.keys()) if (n.startsWith(PREFIXE) && n !== nom && n !== PARTAGE) await caches.delete(n);
  })().catch(() => { /* réseau coupé en route : on réessaiera à la prochaine visite */ }));
});
