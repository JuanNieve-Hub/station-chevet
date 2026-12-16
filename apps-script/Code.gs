/**
 * Station de chevet — passerelle Google Agenda
 * Renvoie les évènements des 8 prochains jours de l'agenda principal (titre + horaires seulement).
 * Protégé par un jeton secret stocké dans les « Propriétés du script » (jamais dans ce fichier).
 *
 * Mise en place : voir README.md, section « Agenda Google ».
 */

function doGet(e) {
  var jeton = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!jeton || !e || !e.parameter || e.parameter.token !== jeton) {
    return json_({ error: 'unauthorized' });
  }
  var tz = Session.getScriptTimeZone();
  var maintenant = new Date();
  var debut = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  var fin = new Date(debut.getTime() + 8 * 24 * 3600 * 1000);

  var evenements = CalendarApp.getDefaultCalendar().getEvents(debut, fin).map(function (ev) {
    var journee = ev.isAllDayEvent();
    return {
      t: ev.getTitle(),
      s: journee ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') : ev.getStartTime().toISOString(),
      e: journee ? Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd') : ev.getEndTime().toISOString(),
      a: journee
    };
  });
  return json_({ events: evenements, updated: maintenant.toISOString() });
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
