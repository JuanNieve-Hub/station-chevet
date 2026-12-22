# Station de chevet

Tableau de bord plein écran pour une Galaxy Tab S5e posée sur la table de nuit : heure, météo, agenda Google, horloge en grand, mode nuit et réveil progressif (aube simulée + musique qui monte doucement).

Adresse : **https://juannieve-hub.github.io/station-chevet/**

Ce dépôt est public : il ne contient **aucun** jeton, mot de passe ni adresse privée. Tout ce qui est personnel (agenda, réveil, musique) se règle sur la tablette, dans ⚙ Réglages, et reste sur la tablette.

---

## 1. Installer sur la tablette

1. Ouvrir l'adresse ci-dessus dans **Chrome**.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** → **Installer**.
3. Lancer « Chevet » depuis l'écran d'accueil (il s'ouvre en plein écran, sans barre d'adresse).
4. Toucher l'écran une fois (cela « arme » le son du réveil).

Une fois installée, l'appli fonctionne **sans réseau** : l'horloge, le mode nuit et le réveil n'ont besoin de rien d'autre que la tablette. Seules la météo et l'agenda utilisent Internet (les dernières données restent affichées en cas de coupure).

Les polices de `fonts/` sont sous licence OFL (textes joints). « ui » est Inter. Les logos de `icons/` appartiennent à leurs marques.

## 2. Les modes

| Mode | Ce qu'on voit | Comment on y entre | Comment on en sort |
|---|---|---|---|
| **Jour** | Heure, date, météo, agenda, boutons YouTube · Brave · Spotify · Recettes · Nuit · Réglages (appui long sur ⚙ : bouton VPN pendant 20 s) | Toucher l'horloge, appui long en mode nuit, ou fin du réveil | — |
| **Horloge** | Heure seule, en grand, qui change de place chaque minute | Option désactivée par défaut (⚙ : 5, 10 ou 30 min sans toucher) | Un appui |
| **Nuit** | Heure seule, rouge-ambre très sombre ; un appui l'éclaircit 5 s | Bouton ☾ Nuit · retour de YouTube | Appui long (1 s), ou le réveil |
| **Réveil** | L'écran passe du noir au rouge, à l'orange puis au blanc chaud ; la musique monte de 0 au maximum | Automatique à l'heure de chaque réveil actif | Toucher l'écran n'importe où |

Anti-marquage OLED : fond noir pur, pas de blanc pur fixe, tout l'affichage se décale de quelques pixels chaque minute. Le réveil s'arrête tout seul 30 min après l'heure s'il n'est pas coupé.

## 3. Réglages (⚙)

- **Réveils** (toucher la ligne ⏰ du tableau de bord, ou ⚙ → Gérer les réveils) : liste de réveils comme sur l'Horloge des Pixel. Bouton **+** pour en ajouter. Chaque réveil a son interrupteur, son heure, ses jours (aucun jour coché = une seule fois, il se désactive après avoir sonné), un libellé, et ses propres durées d'aube et de montée du son. « Ignorer le prochain » pour un jour férié, « Supprimer » avec possibilité d'annuler. Bouton « Tester un réveil (2 min) » pour tout vérifier en accéléré.
- **Musique** : son intégré (nappe douce générée par l'appli, libre de droits) ou n'importe quel MP3 de la tablette.
- **Horloge et nuit** : délai avant l'horloge en grand, intensité de l'horloge de nuit, luminosité du mode jour (aussi utilisée par l'horloge en grand).
- **Météo** : ville (Carcassonne par défaut).
- **Agenda** : adresse du script + jeton (voir ci-dessous).
- **Applis** : noms des paquets ouverts par les boutons (`app.revanced.android.youtube`, `com.brave.browser`, `com.spotify.music` par défaut). À ne changer que si un bouton n'ouvre pas la bonne appli.

> Le volume de la tablette n'est pas réglable par une page web : garder le **volume multimédia** autour de 60 %. MacroDroid le remet à ce niveau après YouTube.

## 4. Agenda Google (une seule fois, sur le PC)

1. Aller sur **https://script.google.com** → **Nouveau projet**. Le renommer « Station de chevet ».
2. Effacer le contenu et coller tout le fichier [`apps-script/Code.gs`](apps-script/Code.gs). Enregistrer (💾).
3. ⚙ **Paramètres du projet** → Fuseau horaire : **(GMT+01:00) Paris**.
4. Dans la liste des fonctions en haut, choisir **genererJeton** → **Exécuter**. Accepter les autorisations (compte Google personnel → « Paramètres avancés » → « Accéder à Station de chevet »).
5. Le **journal d'exécution** affiche le jeton : le copier dans un bloc-notes.
6. **Déployer** → **Nouveau déploiement** → type **Application Web** :
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   → **Déployer** → copier l'**URL de l'application Web** (elle finit par `/exec`).
7. Sur la tablette : ⚙ Réglages → Agenda Google → coller l'URL et le jeton → Enregistrer.
   Astuce : avec scrcpy, copier sur le PC puis Ctrl+V dans la fenêtre de la tablette.

« Tout le monde » est nécessaire pour que la tablette puisse lire le script sans compte Google, mais le script ne répond rien sans le jeton. Pour tout couper : **Déployer → Gérer les déploiements → Archiver**. Pour changer de jeton : relancer `genererJeton` et recopier le nouveau sur la tablette.

## Recettes

L'écran **Recettes** lit (sans le modifier) le Google Sheet de « Mes recettes » par le même script que l'agenda. Dans `Code.gs`, renseigner `ID_RECETTES`, lancer une fois `testerRecettes` (autorisation), puis **Déployer → Gérer les déploiements → ✏ → Nouvelle version** : l'adresse et le jeton ne changent pas.

## 5. Lien avec MacroDroid

- Le bouton **▶ YouTube** ouvre YouTube ReVanced ; la macro « minuteur » de MacroDroid se déclenche à l'ouverture de l'appli.
- À la fin du minuteur, MacroDroid rouvre **Chevet** (action « Lancer une application »). Si plus de 5 minutes se sont écoulées depuis l'appui sur le bouton, l'appli passe toute seule en **mode nuit**.
- Variante : faire ouvrir par MacroDroid l'adresse `https://juannieve-hub.github.io/station-chevet/?mode=nuit` pour forcer le mode nuit.

## 6. Mettre à jour

Les mises à jour du dépôt arrivent toutes seules au prochain lancement avec réseau. Pour forcer : fermer l'appli (bouton récents → balayer) et la rouvrir.
