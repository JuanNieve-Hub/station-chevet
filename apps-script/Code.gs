/**
 * Station de chevet — passerelle Google Agenda
 * Renvoie les évènements des 8 prochains jours de tous les agendas (titre + horaires seulement).
 * Protégé par un jeton secret stocké dans les « Propriétés du script » (jamais dans ce fichier).
 *
 * Mise en place : voir README.md, section « Agenda Google ».
 */

function doGet(e) {
  var jeton = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!jeton || !e || !e.parameter || e.parameter.token !== jeton) {
    return json_({ error: 'unauthorized' });
  }
  if (e.parameter.type === 'recettes') return recettes_();
  var tz = Session.getScriptTimeZone();
  var maintenant = new Date();
  var debut = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  var fin = new Date(debut.getTime() + 8 * 24 * 3600 * 1000);

  // Tous les agendas affichables (principal, abonnements, jours fériés, Famille…), sauf les numéros de semaine
  var evenements = [];
  CalendarApp.getAllCalendars().forEach(function (agenda) {
    if (agenda.isHidden() || agenda.getId().indexOf('#weeknum@') !== -1) return;
    agenda.getEvents(debut, fin).forEach(function (ev) {
      var journee = ev.isAllDayEvent();
      evenements.push({
        t: ev.getTitle(),
        s: journee ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') : ev.getStartTime().toISOString(),
        e: journee ? Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd') : ev.getEndTime().toISOString(),
        a: journee
      });
    });
  });
  return json_({ events: evenements, updated: maintenant.toISOString() });
}

/** Identifiant du Google Sheet « Mes recettes » (dans son adresse, entre /d/ et /edit). */
var ID_RECETTES = '';

/** Lecture seule du carnet de recettes : onglet « recettes », colonne E = supprimée, colonne F = fiche JSON. */
function lireRecettes_() {
  var lignes = SpreadsheetApp.openById(ID_RECETTES).getSheetByName('recettes').getDataRange().getValues();
  var liste = [];
  for (var i = 1; i < lignes.length; i++) {
    var l = lignes[i];
    if (!l[0] || String(l[4] || '').trim()) continue;
    try {
      var r = JSON.parse(l[5]);
      r.id = String(l[0]);
      liste.push(r);
    } catch (err) { /* ligne illisible : ignorée */ }
  }
  return liste;
}
function recettes_() {
  try { return json_({ recettes: lireRecettes_() }); }
  catch (err) { return json_({ error: String(err.message || err) }); }
}

/** À lancer UNE fois après la mise à jour : demande l'autorisation de lire le Sheet. */
function testerRecettes() {
  Logger.log(lireRecettes_().length + ' recette(s) lue(s).');
}

/** À lancer UNE fois depuis l'éditeur : crée le jeton secret et l'affiche dans le journal d'exécution. */
function genererJeton() {
  var jeton = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  PropertiesService.getScriptProperties().setProperty('TOKEN', jeton);
  Logger.log('Jeton à recopier dans les réglages de la tablette : ' + jeton);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
