/* Écran « Recettes » : lecture seule du carnet « Mes recettes » (Google Sheet),
   relayé par le même script Google que l'agenda. Les recettes restent consultables hors ligne. */
'use strict';

const PANNE_CUISINE = 2 * 60; // minutes sans toucher avant de refermer l'écran Recettes
const rec = { liste: [], quand: 0, id: null, q: '', message: '', portions: {}, faits: {}, cuiseur: {}, charge: false };

const sansAccents = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const ICONES_PLATS = [['crepe', '🥞'], ['pancake', '🥞'], ['gaufre', '🧇'], ['lasagne', '🍝'], ['pate', '🍝'], ['spaghetti', '🍝'], ['pizza', '🍕'], ['burger', '🍔'], ['curry', '🍛'], ['riz', '🍚'], ['risotto', '🍚'], ['poulet', '🍗'], ['boeuf', '🥩'], ['steak', '🥩'], ['poisson', '🐟'], ['saumon', '🐟'], ['crevette', '🦐'], ['soupe', '🍲'], ['veloute', '🍲'], ['salade', '🥗'], ['oignon', '🧅'], ['tomate', '🍅'], ['champignon', '🍄'], ['quiche', '🥧'], ['tarte', '🥧'], ['citron', '🍋'], ['chocolat', '🍫'], ['pomme', '🍎'], ['fraise', '🍓'], ['banane', '🍌'], ['miel', '🍯'], ['epice', '🍯'], ['cookie', '🍪'], ['biscuit', '🍪'], ['cake', '🍰'], ['gateau', '🍰'], ['pain', '🍞'], ['brioche', '🍞'], ['oeuf', '🍳'], ['omelette', '🍳'], ['fromage', '🧀'], ['glace', '🍨']];
function iconePlat(r) {
  if (r.icone) return r.icone;
  const t = sansAccents(r.titre).replace(/œ/g, 'oe');
  for (const [k, v] of ICONES_PLATS) if (t.includes(k)) return v;
  return '🍽️';
}
/* Mêmes arrondis que dans « Mes recettes » */
function quantite(q, unite) {
  if (q == null || q === '' || isNaN(q)) return '';
  q = Number(q);
  const u = sansAccents(unite);
  let v;
  if (/^(g|ml)$/.test(u)) v = q >= 100 ? Math.round(q / 5) * 5 : q >= 10 ? Math.round(q) : Math.round(q * 10) / 10;
  else if (/^(kg|l)$/.test(u)) v = Math.round(q * 100) / 100;
  else {
    const entier = Math.floor(q), reste = q - entier;
    const fr = [[0, ''], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'], [1, '']];
    let m = fr[0]; for (const f of fr) if (Math.abs(reste - f[0]) < Math.abs(reste - m[0])) m = f;
    if (!/^(cl|dl)$/.test(u) && Math.abs(reste - m[0]) < 0.06 && q < 20) {
      const e = m[0] === 1 ? entier + 1 : entier;
      return m[1] ? (e ? e + ' ' : '') + m[1] : String(e);
    }
    v = Math.round(q * 10) / 10;
  }
  return String(v).replace('.', ',');
}
const duree = (t) => (/^\d+$/.test(String(t).trim()) ? `${String(t).trim()} min` : String(t));

async function chargerRecettes() {
  if (!rec.liste.length) {
    try {
      const c = JSON.parse(localStorage.getItem('sc-recettes') || 'null');
      if (c) { rec.liste = c.recettes; rec.quand = c.quand; }
    } catch { /* cache illisible : on recharge */ }
  }
  if (!config.agendaUrl || !config.agendaJeton) { rec.message = 'Configure d\'abord l\'agenda dans les Réglages : les recettes passent par le même script.'; afficherRecettes(); return; }
  rec.charge = true; rec.message = ''; afficherRecettes();
  try {
    const url = config.agendaUrl + (config.agendaUrl.includes('?') ? '&' : '?') + 'type=recettes&token=' + encodeURIComponent(config.agendaJeton);
    const r = await fetch(url, { cache: 'no-store', redirect: 'follow' });
    const d = await r.json();
    if (d.error === 'unauthorized') throw new Error('Jeton refusé : vérifie les Réglages.');
    if (d.error) throw new Error('Le script n\'arrive pas à lire les recettes : ' + d.error);
    if (!Array.isArray(d.recettes)) throw new Error('Le script Google doit être mis à jour pour envoyer les recettes.');
    rec.liste = d.recettes.sort((a, b) => sansAccents(a.titre).localeCompare(sansAccents(b.titre)));
    rec.quand = Date.now();
    localStorage.setItem('sc-recettes', JSON.stringify({ quand: rec.quand, recettes: rec.liste }));
  } catch (e) {
    rec.message = e instanceof TypeError || e instanceof SyntaxError ? 'Recettes injoignables (pas de réseau ?)' : e.message;
    if (rec.quand) rec.message += ` · recettes enregistrées le ${new Date(rec.quand).toLocaleDateString('fr-FR')}`;
  }
  rec.charge = false; afficherRecettes();
}

function htmlListe() {
  const q = sansAccents(rec.q);
  const vues = rec.liste.filter((r) => !q || sansAccents(r.titre).includes(q) || (r.ingredients || []).some((i) => sansAccents(i.nom).includes(q)) || (r.tags || []).some((t) => sansAccents(t).includes(q)));
  if (!vues.length) return `<p class="aide">${rec.liste.length ? 'Aucune recette ne correspond.' : rec.charge ? '' : 'Aucune recette à afficher.'}</p>`;
  return vues.map((r) => `<button type="button" class="r-carte" data-ouvrir="${echapper(r.id)}">
      <span class="r-icone">${echapper(iconePlat(r))}</span>
      <span><span class="r-titre">${echapper(r.titre)}</span>
      <span class="r-infos">${[r.categorie, r.portions && `${r.portions} ${r.unitePortions || 'pers.'}`, r.cuiseur && 'Cuiseur'].filter(Boolean).map(echapper).join(' · ')}</span></span>
    </button>`).join('');
}

function htmlRecette(r0) {
  const cuis = !!r0.cuiseur && !!rec.cuiseur[r0.id];
  const r = cuis ? { ...r0, ...r0.cuiseur, repos: r0.cuiseur.repos || '' } : r0;
  const cle = r0.id + (cuis ? ':c' : '');
  const base = Number(r.portions) || 1;
  const n = rec.portions[cle] ?? base;
  const k = n / base;
  const faits = rec.faits[cle] || (rec.faits[cle] = {});
  const coche = (nom) => (faits[nom] ? 'fait' : '');
  const temps = [r.tempsPreparation && `Préparation ${duree(r.tempsPreparation)}`, r.tempsCuisson && `Cuisson ${duree(r.tempsCuisson)}`, r.repos && `Repos ${duree(r.repos)}`].filter(Boolean);
  return `
    <h2 class="r-grand">${echapper(iconePlat(r0))} ${echapper(r0.titre)}</h2>
    <p class="r-infos">${temps.map(echapper).join(' · ')}</p>
    ${r0.cuiseur ? `<div class="ligne-boutons"><button type="button" class="btn ${cuis ? '' : 'actif'}" data-version="0">Recette d'origine</button><button type="button" class="btn ${cuis ? 'actif' : ''}" data-version="1">Version cuiseur</button></div>` : ''}
    <div class="r-colonnes">
      <section class="carte">
        <div class="r-portions">
          <button type="button" class="btn" data-portions="-1" aria-label="Moins">−</button>
          <span>${echapper(quantite(n))} ${echapper(r.unitePortions || 'personnes')}</span>
          <button type="button" class="btn" data-portions="1" aria-label="Plus">+</button>
        </div>
        <ul class="r-ingredients">${(r.ingredients || []).map((i, x) => `<li class="${coche('i' + x)}" data-cocher="i${x}">
          <b>${echapper(i.quantite == null ? '' : quantite(i.quantite * k, i.unite))} ${echapper(i.unite || '')}</b> ${echapper(i.nom)}</li>`).join('')}</ul>
      </section>
      <section>
        <ol class="r-etapes">${(r.etapes || []).map((e, x) => `<li class="${coche('e' + x)}" data-cocher="e${x}"><span class="r-num">${faits['e' + x] ? '✓' : x + 1}</span><span>${echapper(e)}</span></li>`).join('')}</ol>
        ${cuis && (r0.cuiseur.hypotheses || []).length ? `<p class="aide">À vérifier : ${r0.cuiseur.hypotheses.map(echapper).join(' · ')}</p>` : ''}
        ${r.notes ? `<p class="r-notes">${echapper(r.notes)}</p>` : ''}
      </section>
    </div>`;
}

function afficherRecettes() {
  const r = rec.liste.find((x) => x.id === rec.id);
  $('recettes-titre').textContent = r ? 'Recette' : 'Recettes';
  $('btn-recettes-retour').hidden = !r;
  $('recettes-etat').textContent = rec.charge ? 'Mise à jour…' : rec.message;
  $('recettes-recherche').hidden = !!r;
  $('recettes-contenu').innerHTML = r ? htmlRecette(r) : htmlListe();
}
function ouvrirRecettes() { $('recettes').hidden = false; chargerRecettes(); }
function fermerRecettes() { $('recettes').hidden = true; derniereInteraction = Date.now(); tic(true); }

function clicRecettes(ev) {
  const t = ev.target.closest('[data-ouvrir],[data-cocher],[data-portions],[data-version]');
  if (!t) return;
  if (t.dataset.ouvrir) { rec.id = t.dataset.ouvrir; afficherRecettes(); $('recettes').scrollTop = 0; return; }
  const r = rec.liste.find((x) => x.id === rec.id); if (!r) return;
  if (t.dataset.version !== undefined) rec.cuiseur[r.id] = t.dataset.version === '1';
  const cuis = !!r.cuiseur && !!rec.cuiseur[r.id];
  const cle = r.id + (cuis ? ':c' : '');
  if (t.dataset.cocher) { const f = rec.faits[cle]; f[t.dataset.cocher] = !f[t.dataset.cocher]; }
  if (t.dataset.portions) {
    const base = Number((cuis ? r.cuiseur : r).portions) || 1;
    rec.portions[cle] = Math.max(1, Math.round((rec.portions[cle] ?? base) + Number(t.dataset.portions)));
  }
  afficherRecettes();
}

function brancherRecettes() {
  $('btn-recettes').addEventListener('click', ouvrirRecettes);
  $('btn-recettes-fermer').addEventListener('click', fermerRecettes);
  $('btn-recettes-retour').addEventListener('click', () => { rec.id = null; afficherRecettes(); });
  $('recettes-contenu').addEventListener('click', clicRecettes);
  $('recettes-recherche').addEventListener('input', (e) => { rec.q = e.target.value; $('recettes-contenu').innerHTML = htmlListe(); });
}
