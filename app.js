/* Station de chevet — Galaxy Tab S5e
   Modes : jour (tableau de bord) · horloge (heure en grand) · nuit (horloge sombre) · aube (réveil progressif)
   Tout fonctionne hors ligne sauf la météo et l'agenda (dernières données gardées en cache). */
'use strict';

const VERSION = 'v1.6.3';
const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ */
/* Configuration (stockée sur la tablette uniquement)                  */
/* ------------------------------------------------------------------ */
const CONFIG_DEFAUT = {
  police: 'playfair-display',
  reveils: null,                    // liste des réveils (voir nouveauReveil)
  horlogeApres: 0,                  // option : minutes sans toucher avant l'horloge en grand (0 = désactivée)
  nuitIntensite: 0.4,
  jourIntensite: 0.8,
  ville: { nom: 'Carcassonne', lat: 43.2130, lon: 2.3491 },
  agendaUrl: '',
  agendaJeton: '',
  paquetYoutube: 'app.revanced.android.youtube',
  paquetBrave: 'com.brave.browser',
  paquetSpotify: 'com.spotify.music',
  musiqueNom: null,                 // nom du MP3 choisi, null = son intégré
  reveilVolumeMax: 0.5,             // volume atteint à l'heure du réveil (part du volume multimédia)
};

/* Volume du réveil selon l'avancement de la montée (0 → 1).
   Montée régulière en décibels (comme l'oreille l'entend) sur 40 dB :
   presque rien au début, audible dans les dernières minutes, maximum à l'heure pile. */
function volumeMontee(v) {
  v = Math.min(1, Math.max(0, v));
  const plancher = Math.pow(10, -40 / 20);
  const g = (Math.pow(10, -40 * (1 - v) / 20) - plancher) / (1 - plancher);
  return Math.min(1, Math.max(0, g * config.reveilVolumeMax));
}

function chargerConfig() {
  try {
    const c = JSON.parse(localStorage.getItem('sc-config') || '{}');
    const conf = { ...CONFIG_DEFAUT, ...c, ville: { ...CONFIG_DEFAUT.ville, ...(c.ville || {}) } };
    if (!Array.isArray(conf.reveils)) {
      // Première ouverture, ou ancienne version à un seul réveil : on convertit
      conf.reveils = [nouveauReveil({
        heure: c.alarmeHeure || '07:00', jours: c.jours || [1, 2, 3, 4, 5], active: c.alarmeActive !== false,
        aubeMin: c.aubeMin || 20, monteeMin: c.monteeMin || 10, nom: 'Semaine',
      })];
      for (const k of ['alarmeActive', 'alarmeHeure', 'jours', 'aubeMin', 'monteeMin', 'sauterDate']) delete conf[k];
    }
    return conf;
  } catch { return { ...CONFIG_DEFAUT, reveils: [nouveauReveil({ nom: 'Semaine' })] }; }
}
/* Un réveil : jours vide = « une seule fois » (date dans dateUnique) */
function nouveauReveil(o = {}) {
  return {
    id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    nom: '', heure: '07:00', jours: [1, 2, 3, 4, 5], active: true,
    aubeMin: 20, monteeMin: 10, sauterDate: null, dateUnique: null, ...o,
  };
}
let config = chargerConfig();
function sauverConfig() { localStorage.setItem('sc-config', JSON.stringify(config)); }

/* ------------------------------------------------------------------ */
/* Outils de date                                                      */
/* ------------------------------------------------------------------ */
const pad = (n) => String(n).padStart(2, '0');
const cleJour = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const MIN = 60000;
const JOURS_COURTS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const fmtDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtJourLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function aHeure(base, hm) {
  const [h, m] = hm.split(':').map(Number);
  const d = new Date(base); d.setHours(h, m, 0, 0); return d;
}
/* Heure où le réveil r sonne tel jour, ou null */
function occurrence(r, jour) {
  if (!r.active) return null;
  const k = cleJour(jour);
  if (r.jours.length) { if (!r.jours.includes(jour.getDay())) return null; }
  else if (r.dateUnique !== k) return null;
  if (r.sauterDate === k) return null;
  return aHeure(jour, r.heure);
}
/* Prochaine sonnerie (tous réveils, ou un seul) : { T, r } ou null */
function prochainReveil(maintenant = new Date(), seul = null) {
  let best = null;
  for (const r of (seul ? [seul] : config.reveils)) {
    for (let i = 0; i < 8; i++) {
      const j = new Date(maintenant); j.setDate(j.getDate() + i);
      const T = occurrence(r, j);
      if (T && T > maintenant) { if (!best || T < best.T) best = { T, r }; break; }
    }
  }
  return best;
}
/* Pour un réveil « une seule fois » : aujourd'hui si l'heure n'est pas passée, sinon demain */
function prochaineDate(heure, n = new Date()) {
  const t = aHeure(n, heure);
  if (t <= n) t.setDate(t.getDate() + 1);
  return cleJour(t);
}
function libelleReveil(t, maintenant = new Date()) {
  if (!t) return '';
  const demain = new Date(maintenant); demain.setDate(demain.getDate() + 1);
  let quand;
  if (cleJour(t) === cleJour(maintenant)) quand = "aujourd'hui";
  else if (cleJour(t) === cleJour(demain)) quand = 'demain';
  else quand = JOURS_COURTS[t.getDay()] + '.';
  return `${hhmm(t)} ${quand}`;
}

/* ------------------------------------------------------------------ */
/* Modes d'affichage                                                   */
/* ------------------------------------------------------------------ */
let mode = 'jour';
let derniereInteraction = Date.now();

function changerMode(m) {
  mode = m;
  $('jour').hidden = m !== 'jour';
  $('horloge').hidden = m !== 'horloge';
  $('nuit').hidden = m !== 'nuit';
  $('aube').hidden = m !== 'aube';
  document.body.className = 'mode-' + m;
  eteindreEclairage();
  if (m === 'jour') { derniereInteraction = Date.now(); rafraichirMeteo(); rafraichirAgenda(); }
  tic(true);
  // placement après tic() : l'horloge a alors sa vraie largeur
  if (m === 'nuit') placerHorloge('nuit-horloge');
  if (m === 'horloge') placerHorloge('grande-horloge');
}

const GRAISSES_POLICE = { 'playfair-display': 900, 'abril-fatface': 400, 'rozha-one': 400, 'dm-serif-display': 400, 'bodoni-moda': 600, 'orbitron': 600, 'chakra-petch': 600, 'oswald': 500, 'inter': 200, 'nunito': 600, 'figtree': 600 };
function appliquerPolice() {
  const s = document.documentElement.style;
  const graisse = GRAISSES_POLICE[config.police];
  if (graisse) {
    s.setProperty('--police-heure', `"h-${config.police}"`);
    s.setProperty('--graisse-heure', graisse);
  } else { // Outfit : graisses d'origine, différentes selon le mode
    s.removeProperty('--police-heure');
    s.removeProperty('--graisse-heure');
  }
}

function appliquerIntensites() {
  document.documentElement.style.setProperty('--jour', config.jourIntensite);
  document.documentElement.style.setProperty('--nuit', config.nuitIntensite);
}

/* Anti-marquage : petit décalage en mode jour, position aléatoire en modes horloge et nuit */
function decalerJour() {
  const dx = Math.round(Math.random() * 20 - 10), dy = Math.round(Math.random() * 12 - 6);
  document.querySelectorAll('.decale').forEach((el) => { el.style.transform = `translate(${dx}px, ${dy}px)`; });
  // les halos bougent davantage, pour ne pas marquer la dalle
  document.querySelectorAll('.decale-halos').forEach((el) => { el.style.transform = `translate(${dx * 12}px, ${dy * 12}px)`; });
}
function placerHorloge(id) {
  const el = $(id);
  const w = el.offsetWidth || 300, h = el.offsetHeight || 150;
  const W = window.innerWidth, H = window.innerHeight;
  const mx = W * 0.02, my = H * 0.08;
  el.style.left = Math.round(mx + Math.random() * Math.max(0, W - w - 2 * mx)) + 'px';
  el.style.top = Math.round(my + Math.random() * Math.max(0, H - h - 2 * my)) + 'px';
}

/* ------------------------------------------------------------------ */
/* Horloge principale (chaque seconde)                                 */
/* ------------------------------------------------------------------ */
let derniereMinute = -1;
function tic(force = false) {
  const n = new Date();
  const txt = hhmm(n);
  if ($('heure').textContent !== txt) $('heure').textContent = txt;
  if ($('grande-heure').textContent !== txt) $('grande-heure').textContent = txt;
  if ($('nuit-heure').textContent !== txt) $('nuit-heure').textContent = txt;
  if ($('aube-heure').textContent !== txt) $('aube-heure').textContent = txt;

  if (n.getMinutes() !== derniereMinute || force) {
    derniereMinute = n.getMinutes();
    $('date').textContent = fmtDate.format(n);
    majInfoReveil(n);
    if (mode === 'jour') decalerJour();
    if (mode === 'horloge') placerHorloge('grande-horloge');
    if (mode === 'nuit') placerHorloge('nuit-horloge');
    if (mode === 'jour' && $('agenda-liste').dataset.ok) afficherAgenda(); // enlève les évènements passés
  }

  verifierReveil(n);
  if (mode === 'aube') animerAube(n);

  // En cuisine, l'écran Recettes reste affiché longtemps avant de se refermer
  if (!$('recettes').hidden && Date.now() - derniereInteraction >= PANNE_CUISINE * MIN) $('recettes').hidden = true;

  // Horloge en grand après un moment sans toucher (le mode nuit, lui, ne s'active qu'à la demande)
  if (mode === 'jour' && document.visibilityState === 'visible' && $('reglages').hidden && $('reveils').hidden && $('recettes').hidden &&
      config.horlogeApres > 0 && Date.now() - derniereInteraction >= config.horlogeApres * MIN) {
    changerMode('horloge');
  }
}

function majInfoReveil(n) {
  const p = prochainReveil(n);
  $('info-reveil').innerHTML = icone('reveil') + echapper(p ? libelleReveil(p.T, n) + (p.r.nom ? ' · ' + p.r.nom : '') : 'Aucun réveil');
  $('nuit-reveil').innerHTML = p && (p.T - n) < 14 * 3600000 ? icone('reveil') + echapper(libelleReveil(p.T, n)) : '';
  if (!$('reveils').hidden) majResumes(n);
}

/* ------------------------------------------------------------------ */
/* Réveil : aube simulée + musique progressive                         */
/* ------------------------------------------------------------------ */
let aube = null; // { T, dureeAube, dureeMontee, cle, test, sonLance }

function verifierReveil(n) {
  if (aube) return;
  const faits = reveilsFaits();
  for (const decalage of [0, 1]) {               // aujourd'hui et demain (réveil juste après minuit)
    const j = new Date(n); j.setDate(j.getDate() + decalage);
    for (const r of config.reveils) {
      const T = occurrence(r, j);
      if (!T) continue;
      const cle = r.id + '|' + cleJour(T);
      const debut = T - r.aubeMin * MIN, fin = T.getTime() + 30 * MIN;
      if (n >= debut && n < fin && !faits.includes(cle)) {
        lancerAube({ T: T.getTime(), dureeAube: r.aubeMin * MIN, dureeMontee: Math.min(r.monteeMin, r.aubeMin + 30) * MIN, cle, id: r.id });
        return;
      }
    }
  }
}
const reveilsFaits = () => { try { return JSON.parse(localStorage.getItem('sc-reveils-faits') || '[]'); } catch { return []; } };

function lancerAube(opts) {
  $('reglages').hidden = true; $('reveils').hidden = true; $('recettes').hidden = true; reveilOuvert = null; // l'aube passe devant tout
  aube = { ...opts, sonLance: false };
  changerMode('aube');
}

const ETAPES_AUBE = [ // [progression, r, g, b]
  [0.00, 0, 0, 0],
  [0.30, 60, 4, 0],      // rouge profond
  [0.55, 150, 40, 0],    // rouge-orangé
  [0.75, 230, 110, 20],  // orange
  [0.90, 255, 180, 90],
  [1.00, 255, 222, 175], // blanc chaud (jamais blanc pur)
];
function couleurAube(p) {
  for (let i = 1; i < ETAPES_AUBE.length; i++) {
    const [p1, ...c1] = ETAPES_AUBE[i];
    const [p0, ...c0] = ETAPES_AUBE[i - 1];
    if (p <= p1) {
      const k = (p - p0) / (p1 - p0);
      return c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
    }
  }
  return ETAPES_AUBE[ETAPES_AUBE.length - 1].slice(1);
}

function animerAube(n) {
  if (!aube) return;
  const t = n.getTime();
  const p = Math.min(1, Math.max(0, (t - (aube.T - aube.dureeAube)) / aube.dureeAube));
  const [r, g, b] = couleurAube(p);
  $('aube').style.background = `rgb(${r},${g},${b})`;
  $('aube-contenu').style.color = p < 0.5 ? `rgba(255,170,110,${0.12 + p * 0.3})` : 'rgba(40,15,0,.55)';

  // Musique : démarre à 0, atteint le maximum à l'heure du réveil
  const debutSon = aube.T - aube.dureeMontee;
  if (t >= debutSon) {
    const v = Math.min(1, Math.max(0, (t - debutSon) / aube.dureeMontee));
    const lecteur = $('lecteur');
    lecteur.volume = volumeMontee(v);
    if (!aube.sonLance || lecteur.paused) {
      aube.sonLance = true;
      lecteur.play().catch(() => { aube && (aube.sonLance = false); }); // nouvel essai à la seconde suivante
    }
  }
  // Arrêt automatique 30 min après l'heure du réveil (protection de l'écran)
  if (t > aube.T + (aube.test ? 2 * MIN : 30 * MIN)) arreterAube();
}

function arreterAube() {
  if (!aube) return;
  if (!aube.test) {
    // Marque comme faits ce réveil et ceux dont la fenêtre est en cours (deux réveils proches ne s'enchaînent pas)
    const n = new Date(), faits = reveilsFaits(), auj = cleJour(n);
    faits.push(aube.cle);
    for (const r of config.reveils) {
      const T = occurrence(r, n);
      if (T && n >= T - r.aubeMin * MIN && n < T.getTime() + 30 * MIN) faits.push(r.id + '|' + auj);
    }
    localStorage.setItem('sc-reveils-faits', JSON.stringify([...new Set(faits)].slice(-40)));
    const r = config.reveils.find((x) => x.id === aube.id);
    if (r && !r.jours.length) { r.active = false; r.dateUnique = null; } // « une seule fois » : se désactive
  }
  for (const r of config.reveils) if (r.sauterDate && r.sauterDate < cleJour(new Date())) r.sauterDate = null;
  sauverConfig();
  aube = null;
  const l = $('lecteur'); l.pause(); l.currentTime = 0;
  $('aube').style.background = '#000';
  changerMode('jour');
}

/* ------------------------------------------------------------------ */
/* Son : son intégré (généré sur place, libre de droits) ou MP3 perso  */
/* ------------------------------------------------------------------ */
function idb() {
  return new Promise((ok, ko) => {
    const r = indexedDB.open('station-chevet', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fichiers');
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
async function idbLire(cle) {
  const db = await idb();
  return new Promise((ok) => { const q = db.transaction('fichiers').objectStore('fichiers').get(cle); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); });
}
async function idbEcrire(cle, val) {
  const db = await idb();
  return new Promise((ok, ko) => { const tx = db.transaction('fichiers', 'readwrite'); tx.objectStore('fichiers').put(val, cle); tx.oncomplete = ok; tx.onerror = () => ko(tx.error); });
}

/* Nappe douce + clochettes, 48 s, bouclée sans couture */
async function genererSonIntegre() {
  const sr = 22050, boucle = 48, total = 60;
  const ctx = new OfflineAudioContext(1, sr * total, sr);
  const sortie = ctx.createGain(); sortie.gain.value = 0.9; sortie.connect(ctx.destination);
  const f = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  const accords = [[48, 55, 59, 64, 67], [45, 52, 57, 60, 64, 71], [41, 48, 55, 57, 64], [43, 50, 55, 59, 62, 69]];
  accords.forEach((acc, i) => {
    const t0 = i * 12;
    acc.forEach((note) => {
      for (const [type, vol, det] of [['sine', 0.06, 0], ['triangle', 0.025, 4]]) {
        const o = ctx.createOscillator(); o.type = type; o.frequency.value = f(note); o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + 4);
        g.gain.setValueAtTime(vol, t0 + 11);
        g.gain.linearRampToValueAtTime(0, t0 + 16);
        o.connect(g).connect(sortie); o.start(t0); o.stop(t0 + 16.1);
      }
    });
  });
  const penta = [72, 74, 76, 79, 81, 84, 86, 88];
  let graine = 7; const alea = () => (graine = (graine * 16807) % 2147483647) / 2147483647;
  for (let t = 1; t < boucle; t += 1.5 + alea() * 1.5) {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f(penta[Math.floor(alea() * penta.length)]);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.5);
    o.connect(g).connect(sortie); o.start(t); o.stop(t + 3.6);
  }
  const rendu = await ctx.startRendering();
  const d = rendu.getChannelData(0);
  const n = sr * boucle;
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = d[i] + (i + n < d.length ? d[i + n] : 0); // la queue revient au début
  return new Blob([encoderWav(pcm, sr)], { type: 'audio/wav' });
}
function encoderWav(pcm, sr) {
  const buf = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(buf);
  const ecr = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ecr(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); ecr(8, 'WAVE'); ecr(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); ecr(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return buf;
}

let urlSon = null;
async function preparerSon() {
  let blob = null;
  if (config.musiqueNom) blob = await idbLire('musique').catch(() => null);
  if (!blob) blob = await genererSonIntegre();
  if (urlSon) URL.revokeObjectURL(urlSon);
  urlSon = URL.createObjectURL(blob);
  const l = $('lecteur'); l.src = urlSon; l.load();
  $('musique-actuelle').textContent = config.musiqueNom ? `Musique actuelle : ${config.musiqueNom}` : 'Musique actuelle : son intégré (nappe douce, libre de droits)';
}

/* Débloque la lecture audio au premier toucher (sécurité en plus du mode « appli installée ») */
let sonArme = false;
function armerSon() {
  if (sonArme || aube) return;
  const l = $('lecteur');
  if (!l.src) return;
  l.muted = true;
  l.play().then(() => { l.pause(); l.currentTime = 0; l.muted = false; sonArme = true; $('avertissement-son').hidden = true; })
    .catch(() => { l.muted = false; });
}

/* ------------------------------------------------------------------ */
/* Météo (Open-Meteo, sans clé)                                        */
/* ------------------------------------------------------------------ */
const METEO = {
  0: ['Ciel dégagé', 'soleil', 'lune'], 1: ['Plutôt dégagé', 'eclaircies', 'lune'], 2: ['Partiellement nuageux', 'eclaircies', 'nuage'], 3: ['Couvert', 'nuage'],
  45: ['Brouillard', 'brouillard'], 48: ['Brouillard givrant', 'brouillard'],
  51: ['Bruine légère', 'pluie'], 53: ['Bruine', 'pluie'], 55: ['Bruine forte', 'pluie'], 56: ['Bruine verglaçante', 'pluie'], 57: ['Bruine verglaçante', 'pluie'],
  61: ['Pluie faible', 'pluie'], 63: ['Pluie', 'pluie'], 65: ['Forte pluie', 'pluie'], 66: ['Pluie verglaçante', 'pluie'], 67: ['Pluie verglaçante', 'pluie'],
  71: ['Neige faible', 'neige'], 73: ['Neige', 'neige'], 75: ['Forte neige', 'neige'], 77: ['Grains de neige', 'neige'],
  80: ['Averses', 'pluie'], 81: ['Averses', 'pluie'], 82: ['Fortes averses', 'pluie'], 85: ['Averses de neige', 'neige'], 86: ['Averses de neige', 'neige'],
  95: ['Orage', 'orage'], 96: ['Orage et grêle', 'orage'], 99: ['Orage et grêle', 'orage'],
};
const icone = (nom) => nom ? `<svg class="ic" aria-hidden="true"><use href="#i-${nom}"></use></svg>` : '';
const meteoTxt = (c) => (METEO[c] || ['—'])[0];
const meteoIcone = (c, jour = 1) => { const m = METEO[c]; if (!m) return ''; return (!jour && m[2]) ? m[2] : m[1]; };

/* Direction d'où vient le vent, en points cardinaux */
function directionVent(deg) {
  if (deg == null) return '';
  return ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(deg / 45) % 8];
}

let derniereMeteo = 0;
async function rafraichirMeteo(force = false) {
  if (!force && Date.now() - derniereMeteo < 20 * MIN) return;
  derniereMeteo = Date.now();
  const { lat, lon } = config.ville;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
    '&hourly=temperature_2m,weather_code,precipitation_probability,is_day,wind_speed_10m' +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=auto&forecast_days=2';
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    localStorage.setItem('sc-meteo', JSON.stringify({ quand: Date.now(), data }));
    afficherMeteo(data, null);
  } catch {
    const c = JSON.parse(localStorage.getItem('sc-meteo') || 'null');
    if (c) afficherMeteo(c.data, c.quand); else $('meteo-desc').textContent = 'Météo indisponible';
  }
}
function afficherMeteo(d, ancienne) {
  $('meteo-ville').textContent = 'Météo · ' + config.ville.nom;
  const c = d.current;
  $('meteo-temp').textContent = Math.round(c.temperature_2m) + '°';
  $('meteo-icone').innerHTML = icone(meteoIcone(c.weather_code, c.is_day));
  $('meteo-desc').textContent = meteoTxt(c.weather_code) + (ancienne ? ` · données de ${hhmm(new Date(ancienne))}` : '');
  const rafales = Math.round(c.wind_gusts_10m ?? 0), vent = Math.round(c.wind_speed_10m ?? 0);
  $('meteo-ressenti').textContent = `Ressenti ${Math.round(c.apparent_temperature ?? c.temperature_2m)}°`;
  $('meteo-vent').innerHTML = icone('vent') + `${vent} km/h ${directionVent(c.wind_direction_10m)}` + (rafales >= vent + 10 ? ` · rafales ${rafales}` : '');
  const dl = d.daily;
  $('meteo-jour').textContent = `Min ${Math.round(dl.temperature_2m_min[0])}° · Max ${Math.round(dl.temperature_2m_max[0])}° · Pluie ${dl.precipitation_probability_max[0] ?? 0} %`;
  // 4 créneaux toutes les 3 h à partir de l'heure suivante
  const h = d.hourly, maintenant = Date.now();
  let i0 = h.time.findIndex((t) => new Date(t).getTime() > maintenant);
  if (i0 < 0) i0 = 0;
  const html = [];
  for (let k = 0; k < 4; k++) {
    const i = i0 + k * 3; if (i >= h.time.length) break;
    const t = new Date(h.time[i]);
    html.push(`<div>${pad(t.getHours())} h<span class="p-icone">${icone(meteoIcone(h.weather_code[i], h.is_day[i]))}</span>${Math.round(h.temperature_2m[i])}°<br><small>${h.precipitation_probability[i] ?? 0} % · ${Math.round(h.wind_speed_10m?.[i] ?? 0)} km/h</small></div>`);
  }
  $('meteo-prevision').innerHTML = html.join('');
}

/* ------------------------------------------------------------------ */
/* Agenda (script Google Apps Script personnel, protégé par jeton)     */
/* ------------------------------------------------------------------ */
let derniereAgenda = 0;
let evenements = [];
let agendaMessage = '';
async function rafraichirAgenda(force = false) {
  if (!config.agendaUrl || !config.agendaJeton) {
    evenements = []; agendaMessage = 'Agenda non configuré (voir Réglages)'; afficherAgenda(); return;
  }
  if (!force && Date.now() - derniereAgenda < 15 * MIN) return;
  derniereAgenda = Date.now();
  try {
    const url = config.agendaUrl + (config.agendaUrl.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(config.agendaJeton);
    const r = await fetch(url, { cache: 'no-store', redirect: 'follow' });
    const data = await r.json();
    if (data.error) throw new Error(data.error);
    evenements = data.events || [];
    agendaMessage = '';
    localStorage.setItem('sc-agenda', JSON.stringify({ quand: Date.now(), events: evenements }));
  } catch (e) {
    const c = JSON.parse(localStorage.getItem('sc-agenda') || 'null');
    if (c) { evenements = c.events; agendaMessage = `Hors ligne · données de ${hhmm(new Date(c.quand))}`; }
    else { evenements = []; agendaMessage = String(e.message) === 'unauthorized' ? 'Jeton refusé — vérifie les réglages' : 'Agenda injoignable'; }
  }
  afficherAgenda();
}
function dateEvt(v) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); }
  return new Date(v);
}
function afficherAgenda() {
  const ul = $('agenda-liste');
  const n = new Date();
  const auj = cleJour(n), dem = (() => { const d = new Date(n); d.setDate(d.getDate() + 1); return cleJour(d); })();
  const avenir = evenements
    .map((e) => ({ ...e, S: dateEvt(e.s), E: dateEvt(e.e) }))
    .filter((e) => e.E > n)
    .sort((a, b) => a.S - b.S);
  const lignes = []; let jourCourant = null, nb = 0;
  for (const e of avenir) {
    if (nb >= 7) break;
    const debutAffiche = e.S < n ? n : e.S;
    const k = cleJour(debutAffiche);
    if (k !== jourCourant) {
      jourCourant = k;
      const titre = k === auj ? "Aujourd'hui" : k === dem ? 'Demain' : fmtJourLong.format(debutAffiche);
      lignes.push(`<li class="jour-titre">${titre}</li>`);
    }
    const h = e.a ? 'Journée' : `${hhmm(e.S)}–${hhmm(e.E)}`;
    lignes.push(`<li><span class="h">${h}</span><span class="t">${echapper(e.t || '(sans titre)')}</span></li>`);
    nb++;
  }
  if (!nb) lignes.push(`<li class="vide">${agendaMessage || 'Rien de prévu cette semaine'}</li>`);
  else if (agendaMessage) lignes.push(`<li class="vide">${agendaMessage}</li>`);
  ul.innerHTML = lignes.join('');
  ul.dataset.ok = '1';
}
const echapper = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ------------------------------------------------------------------ */
/* Lancement des applis (YouTube, Brave, Spotify)                      */
/* ------------------------------------------------------------------ */
function ouvrirAppli(adresse, paquet) {
  // Lien « intent » de Chrome : ouvre l'adresse directement dans l'appli indiquée
  location.href = `intent://${adresse}#Intent;scheme=https;package=${paquet};end`;
}
function lancerYoutube() {
  // Mémorise l'heure : au retour (fin du minuteur MacroDroid), passage en mode nuit
  localStorage.setItem('sc-dodo', String(Date.now()));
  ouvrirAppli('www.youtube.com/', config.paquetYoutube || CONFIG_DEFAUT.paquetYoutube);
}
const lancerBrave = () => ouvrirAppli('search.brave.com/', config.paquetBrave || CONFIG_DEFAUT.paquetBrave);
const lancerSpotify = () => ouvrirAppli('open.spotify.com/', config.paquetSpotify || CONFIG_DEFAUT.paquetSpotify);
/* Au retour de YouTube (MacroDroid rouvre l'appli) : mode nuit si l'endormissement a duré ≥ 5 min */
function verifierRetourDodo() {
  const t = Number(localStorage.getItem('sc-dodo') || 0);
  if (!t) return;
  localStorage.removeItem('sc-dodo');
  const ecoule = Date.now() - t;
  if (ecoule >= 5 * MIN && ecoule < 8 * 3600000 && mode !== 'aube') changerMode('nuit');
}

/* ------------------------------------------------------------------ */
/* Réglages                                                            */
/* ------------------------------------------------------------------ */
function ouvrirReglages() {
  const f = $('form-reglages');
  for (const k of ['police', 'horlogeApres', 'nuitIntensite', 'jourIntensite', 'reveilVolumeMax', 'agendaUrl', 'agendaJeton', 'paquetYoutube', 'paquetBrave', 'paquetSpotify']) f.elements[k].value = config[k];
  $('ville-actuelle').textContent = `Ville actuelle : ${config.ville.nom}`;
  $('version').textContent = `Station de chevet ${VERSION}`;
  $('reglages').hidden = false;
}
function fermerReglages() { $('reglages').hidden = true; derniereInteraction = Date.now(); }

function enregistrerReglages(ev) {
  ev.preventDefault();
  const f = ev.target;
  const ancienAgenda = config.agendaUrl + config.agendaJeton;
  Object.assign(config, {
    horlogeApres: Number(f.elements.horlogeApres.value),
    nuitIntensite: Number(f.elements.nuitIntensite.value),
    jourIntensite: Number(f.elements.jourIntensite.value),
    reveilVolumeMax: Number(f.elements.reveilVolumeMax.value),
    agendaUrl: f.elements.agendaUrl.value.trim(),
    agendaJeton: f.elements.agendaJeton.value.trim(),
    paquetYoutube: f.elements.paquetYoutube.value.trim() || CONFIG_DEFAUT.paquetYoutube,
    paquetBrave: f.elements.paquetBrave.value.trim() || CONFIG_DEFAUT.paquetBrave,
    paquetSpotify: f.elements.paquetSpotify.value.trim() || CONFIG_DEFAUT.paquetSpotify,
  });
  sauverConfig();
  appliquerIntensites();
  if (ancienAgenda !== config.agendaUrl + config.agendaJeton) rafraichirAgenda(true);
  fermerReglages();
  tic(true);
}

async function chercherVille() {
  const q = $('form-reglages').elements.villeRecherche.value.trim();
  if (!q) return;
  $('ville-actuelle').textContent = 'Recherche…';
  try {
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=fr&format=json`);
    const d = await r.json();
    const v = d.results && d.results[0];
    if (!v) { $('ville-actuelle').textContent = 'Ville introuvable'; return; }
    config.ville = { nom: v.name, lat: v.latitude, lon: v.longitude };
    sauverConfig();
    $('ville-actuelle').textContent = `Ville actuelle : ${v.name} (${v.admin1 || v.country || ''})`;
    rafraichirMeteo(true);
  } catch { $('ville-actuelle').textContent = 'Recherche impossible (pas de réseau ?)'; }
}

/* ------------------------------------------------------------------ */
/* Écran « Réveils » (liste façon Horloge Pixel)                       */
/* ------------------------------------------------------------------ */
let reveilOuvert = null;   // id du réveil déplié
let annulation = null;     // { r, index } pour « Annuler » après suppression

function ouvrirReveils() { afficherReveils(); $('reveils').hidden = false; }
function fermerReveils() { $('reveils').hidden = true; reveilOuvert = null; derniereInteraction = Date.now(); tic(true); }

function resumeJours(r) {
  const j = [...r.jours].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); // lundi d'abord
  const cle = j.join(',');
  if (!j.length) {
    if (!r.dateUnique) return 'Une seule fois';
    const n = new Date(), d = new Date(n); d.setDate(d.getDate() + 1);
    return r.dateUnique === cleJour(n) ? "Une fois · aujourd'hui" : r.dateUnique === cleJour(d) ? 'Une fois · demain' : 'Une fois · ' + fmtJourLong.format(dateEvt(r.dateUnique));
  }
  if (j.length === 7) return 'Tous les jours';
  if (cle === '1,2,3,4,5') return 'Du lundi au vendredi';
  if (cle === '6,0') return 'Week-end';
  return j.map((x) => JOURS_COURTS[x] + '.').join(' ');
}
function dansCombien(T, n = new Date()) {
  const m = Math.max(1, Math.round((T - n) / MIN));
  const j = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  return 'dans ' + [j && `${j} j`, h && `${h} h`, (!j && mm) && `${mm} min`].filter(Boolean).join(' ');
}
function resumeReveil(r, n = new Date()) {
  let t = resumeJours(r);
  if (r.active) {
    const p = prochainReveil(n, r);
    if (p) t += ' · ' + dansCombien(p.T, n);
    if (r.sauterDate) t += ' · prochain ignoré';
  }
  return t;
}
function majResumes(n) {
  document.querySelectorAll('#liste-reveils .alarme').forEach((el) => {
    const r = config.reveils.find((x) => x.id === el.dataset.id);
    if (r) el.querySelector('.a-resume').textContent = resumeReveil(r, n);
  });
}

function afficherReveils() {
  const liste = [...config.reveils].sort((a, b) => a.heure.localeCompare(b.heure));
  if (!liste.length) { $('liste-reveils').innerHTML = '<p class="aide">Aucun réveil. Touchez + pour en ajouter un.</p>'; return; }
  $('liste-reveils').innerHTML = liste.map((r) => {
    const ouvert = r.id === reveilOuvert;
    const details = !ouvert ? '' : `
      <div class="a-details">
        <label>Heure <input type="time" data-champ="heure" value="${r.heure}"></label>
        <div class="jours">${[1, 2, 3, 4, 5, 6, 0].map((j) =>
          `<label class="${r.jours.includes(j) ? 'coche' : ''}"><input type="checkbox" data-jour="${j}" ${r.jours.includes(j) ? 'checked' : ''}>${JOURS_COURTS[j]}</label>`).join('')}</div>
        <p class="aide">Aucun jour coché = une seule fois.</p>
        <label>Libellé <input type="text" data-champ="nom" value="${echapper(r.nom)}" placeholder="ex. École, Escalade…"></label>
        <div class="deux">
          <label>Aube (min) <input type="number" data-champ="aubeMin" min="1" max="60" value="${r.aubeMin}"></label>
          <label>Montée du son (min) <input type="number" data-champ="monteeMin" min="1" max="30" value="${r.monteeMin}"></label>
        </div>
        <div class="ligne-boutons">
          ${r.jours.length && r.active ? `<button type="button" class="btn" data-action="sauter">${r.sauterDate ? 'Ne plus ignorer' : 'Ignorer le prochain'}</button>` : ''}
          <button type="button" class="btn btn-danger" data-action="supprimer">${icone('corbeille')}Supprimer</button>
        </div>
      </div>`;
    return `<div class="alarme ${r.active ? '' : 'off'} ${ouvert ? 'ouverte' : ''}" data-id="${r.id}">
      <div class="a-tete" data-action="ouvrir">
        <div class="a-infos">
          ${r.nom ? `<div class="a-nom">${echapper(r.nom)}</div>` : ''}
          <div class="a-heure">${r.heure}</div>
          <div class="a-resume">${resumeReveil(r)}</div>
        </div>
        <label class="interrupteur" aria-label="Activer"><input type="checkbox" data-champ="active" ${r.active ? 'checked' : ''}><span></span></label>
      </div>${details}
    </div>`;
  }).join('');
}

function toast(texte, action, rappel) {
  const t = $('toast');
  t.innerHTML = echapper(texte) + (action ? ` <button type="button" class="btn-toast">${action}</button>` : '');
  t.hidden = false;
  if (action) t.querySelector('.btn-toast').onclick = () => { rappel(); t.hidden = true; };
  clearTimeout(toast.minuteur);
  toast.minuteur = setTimeout(() => { t.hidden = true; }, 5000);
}
function annoncer(r) {
  const p = r.active && prochainReveil(new Date(), r);
  if (p) toast(`Réveil réglé ${dansCombien(p.T)}`);
}

function ajouterReveil() {
  const r = nouveauReveil({ heure: '07:00', jours: [], dateUnique: prochaineDate('07:00') });
  config.reveils.push(r); sauverConfig();
  reveilOuvert = r.id; afficherReveils(); annoncer(r);
  const champ = document.querySelector(`.alarme[data-id="${r.id}"] input[data-champ="heure"]`);
  if (champ) { champ.scrollIntoView({ block: 'center' }); try { champ.showPicker(); } catch { champ.focus(); } }
}

function clicReveils(ev) {
  if (ev.target.closest('.interrupteur')) return; // géré par « change »
  const el = ev.target.closest('.alarme'); if (!el) return;
  const r = config.reveils.find((x) => x.id === el.dataset.id); if (!r) return;
  const action = ev.target.closest('[data-action]')?.dataset.action;
  if (action === 'ouvrir') { reveilOuvert = reveilOuvert === r.id ? null : r.id; afficherReveils(); }
  if (action === 'sauter') {
    const p = prochainReveil(new Date(), { ...r, sauterDate: null });
    r.sauterDate = r.sauterDate ? null : (p ? cleJour(p.T) : null);
    sauverConfig(); afficherReveils(); tic(true);
    if (r.sauterDate) toast(`Réveil du ${fmtJourLong.format(dateEvt(r.sauterDate))} ignoré`);
  }
  if (action === 'supprimer') {
    const index = config.reveils.indexOf(r);
    config.reveils.splice(index, 1); sauverConfig();
    reveilOuvert = null; afficherReveils(); tic(true);
    toast('Réveil supprimé', 'Annuler', () => { config.reveils.splice(index, 0, r); sauverConfig(); afficherReveils(); tic(true); });
  }
}

function changementReveils(ev) {
  const el = ev.target.closest('.alarme'); if (!el) return;
  const r = config.reveils.find((x) => x.id === el.dataset.id); if (!r) return;
  const champ = ev.target.dataset.champ;
  if (champ === 'active') r.active = ev.target.checked;
  else if (champ === 'heure') r.heure = ev.target.value || r.heure;
  else if (champ === 'nom') r.nom = ev.target.value.trim();
  else if (champ === 'aubeMin') r.aubeMin = Math.min(60, Math.max(1, Number(ev.target.value) || 20));
  else if (champ === 'monteeMin') r.monteeMin = Math.min(30, Math.max(1, Number(ev.target.value) || 10));
  else if (ev.target.dataset.jour !== undefined) {
    r.jours = [...el.querySelectorAll('input[data-jour]:checked')].map((i) => Number(i.dataset.jour));
  }
  // Un réveil « une seule fois » se recale sur la prochaine occurrence de son heure
  if (!r.jours.length && (champ === 'active' || champ === 'heure' || ev.target.dataset.jour !== undefined)) r.dateUnique = r.active ? prochaineDate(r.heure) : null;
  if (r.jours.length) r.dateUnique = null;
  if (champ === 'heure' || ev.target.dataset.jour !== undefined) r.sauterDate = null;
  sauverConfig(); afficherReveils(); tic(true);
  if (champ === 'active' || champ === 'heure') annoncer(r);
}

function testerReveil() {
  fermerReglages(); fermerReveils();
  const T = Date.now() + MIN;
  lancerAube({ T, dureeAube: MIN, dureeMontee: MIN, cle: 'test', test: true });
}

let ecouteMinuteur = null;
function ecouter() {
  const l = $('lecteur');
  if (aube) return;
  clearTimeout(ecouteMinuteur);
  l.currentTime = 0; l.volume = config.reveilVolumeMax; l.play().catch(() => {}); // volume final du réveil
  ecouteMinuteur = setTimeout(() => { if (!aube) { l.pause(); l.currentTime = 0; } }, 10000);
}

async function choisirMusique(ev) {
  const fichier = ev.target.files && ev.target.files[0];
  if (!fichier) return;
  await idbEcrire('musique', fichier);
  config.musiqueNom = fichier.name; sauverConfig();
  await preparerSon();
}
async function musiqueDefaut() {
  config.musiqueNom = null; sauverConfig();
  await idbEcrire('musique', null).catch(() => {});
  await preparerSon();
}

/* ------------------------------------------------------------------ */
/* Écran toujours allumé (en plus du réglage ADB)                      */
/* ------------------------------------------------------------------ */
let verrou = null;
async function garderEcranAllume() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') verrou = await navigator.wakeLock.request('screen'); } catch { /* sans gravité */ }
}

/* ------------------------------------------------------------------ */
/* Démarrage                                                           */
/* ------------------------------------------------------------------ */
/* Mode nuit : un appui éclaircit l'heure 5 s, un appui long (1 s) revient à l'accueil */
let minuteurEclairage = null, minuteurAppuiLong = null, departAppui = null, avalerClic = false;
function eteindreEclairage() {
  clearTimeout(minuteurEclairage);
  $('nuit-horloge').classList.remove('eclaire');
}
function annulerAppuiLong() { clearTimeout(minuteurAppuiLong); }

/* Bouton VPN caché : appui long (1 s) sur ⚙ pour le faire apparaître 20 s */
let minuteurVpn = null;
function cacherVpn() { clearTimeout(minuteurVpn); $('btn-vpn').hidden = true; }
function montrerVpn() {
  cacherVpn();
  $('btn-vpn').hidden = false;
  avalerClic = true; // relâcher le doigt ne doit pas ouvrir les Réglages
  minuteurVpn = setTimeout(cacherVpn, 20000);
}
function interaction(ev) {
  derniereInteraction = Date.now();
  armerSon();
  annulerAppuiLong();
  // Un geste commencé hors de l'accueil ne doit jamais actionner un bouton de l'accueil
  avalerClic = mode !== 'jour';
  if (mode === 'jour') {
    if (ev.target.closest('#btn-reglages')) {
      departAppui = { x: ev.clientX, y: ev.clientY };
      minuteurAppuiLong = setTimeout(montrerVpn, 1000);
    }
    return;
  }
  ev.preventDefault(); ev.stopPropagation();
  if (mode === 'aube') { arreterAube(); return; }
  if (mode === 'horloge') { changerMode('jour'); return; }
  eteindreEclairage();
  $('nuit-horloge').classList.add('eclaire');
  minuteurEclairage = setTimeout(eteindreEclairage, 5000);
  departAppui = { x: ev.clientX, y: ev.clientY };
  minuteurAppuiLong = setTimeout(() => { if (mode === 'nuit') changerMode('jour'); }, 1000);
}
function bougeAppui(ev) { // un doigt qui glisse n'est pas un appui long
  if (departAppui && Math.hypot(ev.clientX - departAppui.x, ev.clientY - departAppui.y) > 30) annulerAppuiLong();
}
function filtrerClic(ev) {
  if (!avalerClic) return;
  avalerClic = false; ev.preventDefault(); ev.stopPropagation();
}

/* Geste « retour » d'Android : il ferme l'écran ouvert au lieu de quitter l'appli.
   Chaque toucher garde une marche d'avance dans l'historique (Chrome exige un geste pour l'ajouter). */
function niveauOuvert() {
  if (!$('recettes').hidden) return rec.id ? 2 : 1;
  return !$('reglages').hidden || !$('reveils').hidden ? 1 : 0;
}
function preparerRetour() {
  let n = (history.state && history.state.n) || 0;
  while (n < niveauOuvert() + 1) history.pushState({ n: ++n }, '');
}
function retour() {
  derniereInteraction = Date.now();
  if (!$('recettes').hidden) { if (rec.id) { rec.id = null; afficherRecettes(); } else fermerRecettes(); }
  else if (!$('reveils').hidden) fermerReveils();
  else if (!$('reglages').hidden) fermerReglages();
}

function demarrer() {
  appliquerPolice();
  appliquerIntensites();
  document.addEventListener('pointerdown', interaction, true);
  document.addEventListener('pointermove', bougeAppui, true);
  document.addEventListener('pointerup', annulerAppuiLong, true);
  document.addEventListener('pointercancel', annulerAppuiLong, true);
  document.addEventListener('click', filtrerClic, true);
  document.addEventListener('contextmenu', (e) => { if (mode !== 'jour' || avalerClic || e.target.closest('#btn-reglages')) e.preventDefault(); });
  $('btn-youtube').addEventListener('click', lancerYoutube);
  $('btn-brave').addEventListener('click', lancerBrave);
  // Windscribe n'accepte aucun lien venant d'une page web : on ouvre sa fiche Play Store, qui a un bouton « Ouvrir »
  $('btn-vpn').addEventListener('click', () => { location.href = 'intent://details?id=com.windscribe.vpn#Intent;scheme=market;package=com.android.vending;end'; });
  $('btn-spotify').addEventListener('click', lancerSpotify);
  brancherRecettes();
  window.addEventListener('popstate', retour);
  document.addEventListener('click', () => setTimeout(preparerRetour)); // après l'ouverture de l'écran
  $('btn-nuit').addEventListener('click', () => changerMode('nuit'));
  $('btn-reglages').addEventListener('click', ouvrirReglages);
  $('form-reglages').elements.police.addEventListener('change', (e) => {
    config.police = e.target.value; sauverConfig(); appliquerPolice();
  });
  $('btn-fermer').addEventListener('click', fermerReglages);
  $('form-reglages').addEventListener('submit', enregistrerReglages);
  $('btn-ville').addEventListener('click', chercherVille);
  $('btn-test').addEventListener('click', testerReveil);
  $('btn-gerer-reveils').addEventListener('click', () => { fermerReglages(); ouvrirReveils(); });
  $('info-reveil').addEventListener('click', ouvrirReveils);
  $('btn-fermer-reveils').addEventListener('click', fermerReveils);
  $('btn-ajouter').addEventListener('click', ajouterReveil);
  $('liste-reveils').addEventListener('click', clicReveils);
  $('liste-reveils').addEventListener('change', changementReveils);
  $('btn-ecouter').addEventListener('click', ecouter);
  $('fichier-musique').addEventListener('change', choisirMusique);
  $('btn-musique-defaut').addEventListener('click', musiqueDefaut);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { derniereInteraction = Date.now(); garderEcranAllume(); verifierRetourDodo(); tic(true); }
  });

  // Retour depuis MacroDroid via l'adresse …/?mode=nuit
  const params = new URLSearchParams(location.search);
  if (params.get('mode') === 'nuit') { localStorage.removeItem('sc-dodo'); history.replaceState(null, '', location.pathname); changerMode('nuit'); }
  else { verifierRetourDodo(); changerMode(mode); }

  preparerSon().then(() => { setTimeout(() => { if (!sonArme) $('avertissement-son').hidden = false; }, 3000); });
  rafraichirMeteo(true);
  rafraichirAgenda(true);
  garderEcranAllume();
  setInterval(tic, 1000);
  setInterval(() => { if (mode === 'jour') { rafraichirMeteo(); rafraichirAgenda(); } }, 5 * MIN);

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

demarrer();
