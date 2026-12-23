<p align="center">
  <img src="../../store-assets/promo/readme-banner.svg" alt="TimeTrack" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml"><img src="https://github.com/DrummingBird1/timetrack-extension/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="https://github.com/DrummingBird1/timetrack-extension/releases/latest"><img src="https://img.shields.io/github/v/release/DrummingBird1/timetrack-extension?label=release" alt="Latest release"></a>
  <a href="https://drummingbird1.github.io/timetrack-extension/"><img src="https://img.shields.io/badge/website-live-6366f1" alt="Website"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.he.md">עברית</a> ·
  <a href="README.ar.md">العربية</a> ·
  <a href="README.ru.md">Русский</a> ·
  <a href="README.es.md">Español</a> ·
  <b>Français</b>
</p>

# TimeTrack — un suivi du temps de navigation respectueux de la vie privée

Une extension Chrome moderne qui mesure le temps actif que vous passez sur chaque site web — une alternative à Webtime Tracker respectueuse de la vie privée et axée sur le local, avec des analyses approfondies, des objectifs, une sauvegarde cloud et l'export de données.

**[🧩 Ajouter à Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp)** · **[🌐 Site web](https://drummingbird1.github.io/timetrack-extension/)** · **[📋 Journal des modifications](../../CHANGELOG.md)** · **[🔒 Politique de confidentialité](../PRIVACY.md)**

*Créé avec l’aide de l’IA et relu par le développeur.*

> Toutes les données sont stockées **localement** sur votre appareil. Rien n'est envoyé nulle part, sauf si vous activez une sauvegarde, ou la synchronisation entre vos ordinateurs, vers un endroit que vous contrôlez.

<p align="center"><img src="../../docs/images/demo.webp" width="800" alt="La vue d’ensemble d’une semaine"></p>

<p align="center">
  <img src="../../store-assets/screenshots/fr/02-site-detail.jpg" width="49%" alt="Le détail d’un site">
  <img src="../../store-assets/screenshots/fr/03-insights.jpg" width="49%" alt="Analyses : quand vous naviguez">
</p>
<p align="center">
  <img src="../../store-assets/screenshots/fr/04-popup.jpg" width="49%" alt="La fenêtre de l’extension">
  <img src="../../store-assets/screenshots/fr/05-time-limit.jpg" width="49%" alt="Quand le temps est écoulé">
</p>

## ✨ Fonctionnalités

- **Voyez où passe votre temps** sur chaque site : par heure, par jour et sur une année.
- **Des sessions de concentration** qui bloquent les sites distrayants, avec des pauses.
- **Des limites et des objectifs** qui préviennent, ou ferment le site jusqu’à la remise à zéro.
- **Un score de concentration quotidien** selon des catégories que vous pouvez modifier.
- **Synchronisation et sauvegarde chiffrée** vers un endroit que vous contrôlez. Les deux sont désactivées tant que vous ne les activez pas.
- **Privé :** sans compte, et toutes les données restent sur votre appareil.

<details>
<summary><b>Toutes les fonctionnalités</b></summary>

- **Suivi intelligent et automatique** — compte le site devant vous pendant que vous l'utilisez, et aussi pendant que vous regardez ou écoutez sans rien toucher. Un écran verrouillé, un ordinateur en veille et une fenêtre derrière d'autres ne comptent pas, et chaque total montre comment il a été compté : actif, visionnage ou incertain.
- **Design moderne** — thèmes sombre/clair/automatique, prise en charge complète du RTL, graphiques fluides conçus sur mesure.
- **Tableau de bord riche** avec 4 onglets :
  - **Vue d'ensemble** — cartes récapitulatives (aujourd'hui / période / moyenne / score de concentration / série en cours), un graphique de tendance dans le temps, une répartition par catégorie et les sites les plus visités.
  - **Sites** — un tableau consultable et triable avec le temps, les visites, la part et une limite par site ; **épinglez** des sites en haut de la liste, et recherchez dans **tout l'historique**, pas seulement la période sélectionnée.
  - **Analyses intelligentes** — une carte de chaleur jour de la semaine × heure, la répartition horaire, le temps productif par rapport au temps de distraction, et votre heure la plus chargée.
  - **Paramètres** — un contrôle complet, avec une **barre de recherche des paramètres** pour tout retrouver rapidement.
- **Catégories intelligentes** — classification automatique d'environ un millier de sites populaires (productivité, réseaux sociaux, divertissement, actualités, et plus encore) + un **score de concentration de 0 à 100**. Chaque classification est modifiable.
- **Mode concentration (Pomodoro)** — des cycles travail→pause qui bloquent les sites distrayants, un mode « liste blanche » (bloque tout sauf ce que vous autorisez), des **pauses longues** toutes les quelques cycles, un blocage/autorisation par **domaine spécifique** (pas seulement par catégorie), et des raccourcis clavier (Alt+Maj+F).
- **Sites non suivis** — une liste de sites qui ne sont jamais comptabilisés, gérée depuis les Paramètres ou directement depuis la vue détaillée d'un site (« Ne pas suivre ce site »), où vous pouvez aussi **fusionner l'historique entre domaines** (par exemple lors du changement de nom d'un site) et consulter la **première/dernière visite**.
- **Analyses automatisées** — « Réseaux sociaux en hausse de 30 % par rapport à la semaine dernière », votre jour le plus chargé, et plus encore.
- **Import CSV et vraies icônes de site (optionnel)** — un chemin de migration depuis d'autres outils de suivi.
- **Objectifs et limites** — une limite de temps quotidienne, une limite par site, des objectifs quotidiens et hebdomadaires, un **avertissement à l'approche des 80 %** avant l'alerte de dépassement (avec un bouton de report d'une heure directement sur la notification), et un résumé hebdomadaire automatique.
- **Comparaison de périodes et détail par site** — cette semaine par rapport à la semaine dernière, et cliquer sur un site ouvre une chronologie quotidienne **ainsi qu'une répartition horaire** (les heures de pointe de ce site).
- **Périodes personnalisées** — en plus des périodes rapides (aujourd'hui / 7 / 30 / 90 jours / tout).
- **Sauvegarde cloud chiffrée** — synchronisation avec Google ou un serveur personnalisé (HTTPS), avec un chiffrement optionnel par phrase secrète AES-256 (zero-knowledge, avec un **indicateur de robustesse de la phrase secrète**), et un **aperçu avant restauration** (période, temps total, nombre de sites) pour ne jamais restaurer à l'aveugle.
- **Tags, réussites et palette de commandes** — regroupez des sites dans vos propres tags avec des limites quotidiennes et des budgets hebdomadaires, obtenez des réussites locales, allez partout avec Ctrl/Cmd+K et profitez d'analyses plus fines (usage nocturne, nouveaux sites, votre heure la plus productive).
- **Plus de moyens de protéger vos données** — sauvegardes planifiées vers un dossier de votre ordinateur ou un serveur WebDAV avec historique des versions, vérification d'un fichier de sauvegarde sans le restaurer, restauration d'une plage de dates ou des réglages seulement, rapports HTML hebdomadaires ou mensuels, et alerte quand les sauvegardes cessent de fonctionner.
- **Synchronisation entre vos ordinateurs** — facultative et désactivée par défaut : via votre dossier WebDAV, un dossier que Dropbox ou Drive garde identique, ou la synchronisation Google (jours récents seulement). Temps, tags et catégories apparaissent ensemble, les limites et objectifs portent sur le total, vous voyez ce qu'apporte chaque ordinateur avant de vous connecter, et elle suit le chiffrement des sauvegardes.
- **Export/import** — JSON (sauvegarde complète) et CSV (tout, ou seulement la vue actuelle).
- **Six langues** — hébreu, anglais, arabe, russe, espagnol et français, avec changement en direct.
- **Confidentialité** — aucune permission `host` obligatoire, aucun suivi externe, aucun appel réseau involontaire (les icônes sont générées localement), suppression automatique des anciennes données.
- **Budgets hebdomadaires par catégorie** — plafonnez le temps par catégorie chaque semaine, avec des barres de progression dans la Vue d'ensemble et des alertes à 80 % et 100 %.
- **Plus d'analyses** — tendance hebdomadaire du score de concentration avec votre meilleure semaine, série d'objectifs atteints, et comparaison de deux périodes au choix avec les plus grands changements par site.
- **Sessions de concentration plus malignes** — démarrage automatique planifié, mode strict sans sortie anticipée, option « pause de 10 minutes » sur la page de blocage et historique des sessions.
- **Journal des visites optionnel** — désactivé par défaut : enregistre l'heure de début et la durée de chaque visite pour voir combien de temps durent vos visites sur un site. Il reste sur votre appareil.
- **Pensé pour les gros historiques** — des milliers de sites s'affichent instantanément ; sélectionnez-en plusieurs pour les catégoriser, les limiter, les épingler ou arrêter de les suivre d'un coup.
- **Import CSV souple et données de démo** — importez des CSV TimeTrack ou de type RescueTime, ou essayez le tableau de bord avec des données de démo supprimables en un clic.
- **Accessible** — navigation au clavier, étiquettes pour lecteurs d'écran et contraste de texte AA, vérifiés automatiquement avec axe-core.
- **Des limites qui arrêtent vraiment** — chaque limite peut seulement avertir, ou fermer le site jusqu'à sa remise à zéro, avec quelques « 5 minutes de plus » par jour si vous le souhaitez. Les **heures bloquées** ferment des sites, catégories ou tags à heures fixes, même après minuit.
- **Une pause avant d'assouplir une règle (facultatif)** — avec le verrou des règles, une limite plus longue ou moins de sites bloqués attend 10 minutes, une heure ou jusqu'au lendemain. Cela aide à tenir une décision, sans empêcher de supprimer l'extension.
- **Vos propres catégories** — ajoutez des catégories avec nom, couleur et score, modifiez le score de toute catégorie ou de tout site, et classez en un clic les sites encore sans catégorie.
- **Une année en un coup d'œil** — plages d'un an et de tout l'historique par mois, carte des 12 derniers mois et suppression de l'historique d'un seul site, avec annulation.
- **Import depuis d'autres outils de suivi** — lit les exports d'historique courants en JSON et CSV et montre le contenu du fichier avant tout ajout.

</details>

## 🚀 Installation

**Depuis le Chrome Web Store (recommandé) :** [Ajouter à Chrome](https://chromewebstore.google.com/detail/icdbdpbaikdclkmichehckncihdgaofp).

**Mode développeur :** pour exécuter le code de ce dépôt (il peut être plus récent que la version du store), chargez-le manuellement :

1. Ouvrez `chrome://extensions`
2. Activez le **mode développeur** (en haut à droite)
3. Cliquez sur **Charger l'extension non empaquetée**
4. Sélectionnez le dossier **`extension/`** (c'est ce dossier qui est chargé/envoyé au store)
5. Épinglez l'extension à votre barre d'outils — et commencez à naviguer 🎉

Cliquer sur l'icône ouvre une popup rapide ; le bouton « Ouvrir le tableau de bord complet » ouvre le tableau de bord.

## ☁️ Configurer la sauvegarde cloud

- **Synchronisation Google** — activez « Synchroniser avec le compte Google » dans les Paramètres. Les données sont sauvegardées automatiquement via le mécanisme de synchronisation propre à Chrome (plafonné à ~100 Ko ; les jours les plus anciens sont supprimés si nécessaire, mais vos données locales restent complètes).
- **Serveur personnalisé** — indiquez une URL (et un jeton optionnel) pour un point de terminaison que vous contrôlez ; l'extension y envoie la sauvegarde complète en `POST`.
- **WebDAV ou un dossier** — chaque sauvegarde vers votre serveur WebDAV ou un dossier de votre ordinateur est un nouveau fichier : les versions précédentes sont conservées.
- **Synchronisation entre ordinateurs** — dans les Paramètres, sous « Synchronisation entre vos appareils », choisissez un canal et appuyez sur « Connecter » ; un aperçu s'affiche d'abord. Faites de même sur chaque ordinateur.
- **Fichier** — vous pouvez toujours exporter en JSON/CSV manuellement et l'enregistrer où vous le souhaitez.

## 🔧 Développement

Aucune étape de build ni dépendance dans l'extension elle-même — du JavaScript modulaire pur. Les outils de développement se lancent depuis la racine du dépôt (tests unitaires, d'intégration, en navigateur réel et d'accessibilité, plus une vérification des types) :

```bash
pnpm test                                    # unit + integration tests (no browser needed)
pnpm install                                 # dev tooling: Puppeteer, TypeScript, axe-core
pnpm typecheck                               # tsc --checkJs over the extension
pnpm exec puppeteer browsers install chrome  # one-time: download Chrome for Testing
pnpm test:e2e                                # real-browser tests
pwsh scripts/build.ps1                       # builds the upload zips into dist/
```

Pour l'architecture, le modèle de données et la carte des fichiers, voir **[AGENTS.md](../../AGENTS.md)** ; pour contribuer (ou ajouter une langue), voir **[CONTRIBUTING.md](../CONTRIBUTING.md)**.

## 📁 Structure

```
extension/               ← the shippable extension (load/upload this folder)
  manifest.json          — extension config (MV3)
  _locales/              — name, description and shortcut labels per language (Web Store listing)
  background.js          — the tracking engine (service worker)
  src/lib/                — shared logic (storage, stats, charts, backup, crypto, i18n)
  src/lib/locales/        — UI languages (JSON, one file each)
  src/popup/               — the quick popup
  src/dashboard/            — the full dashboard
  src/blocked/              — the focus-mode block page
  icons/                  — icons
store-assets/            ← store assets: listing copy, screenshots, promo images, icons
docs/                    ← documents: privacy policy, contributing, roadmap; translated READMEs in docs/readme/
site/                    ← marketing website source (published to GitHub Pages)
scripts/                 ← build scripts and generators
tests/                   ← unit, integration and real-browser (e2e/) tests
dist/                    ← the packages to upload, one folder per browser: chrome/, edge/, firefox/ (git-ignored)
archive/                 ← superseded assets (old images/build versions)
```

## 🔒 Permissions et pourquoi elles sont nécessaires

| Permission | Utilisation |
|---|---|
| `storage` / `unlimitedStorage` | Stocker les données de temps et les paramètres localement |
| `tabs` | Identifier le domaine de l'onglet actif |
| `idle` | Arrêter le comptage pendant votre inactivité |
| `alarms` | Enregistrement périodique et sauvegarde automatique |
| `notifications` | Alertes pour les limites de temps |
| `favicon` (optionnel) | Vraies icônes de site depuis le cache local de Chrome — uniquement si activé manuellement |

Aucune permission `host` n'est exigée, et il n'y a aucun accès au contenu des pages : uniquement le nom de domaine. L'accès à votre serveur WebDAV ou de sauvegarde est facultatif : Chrome ne le demande que lorsque vous appuyez sur son bouton. Il ne sert qu'aux sauvegardes et à la synchronisation.

<!-- solvaris-links:start -->

---

<p align="center">
  <b>Créé par Solvaris</b><br>
  <a href="https://solvaris-website.pages.dev/fr/projects/timetrack/">Page du projet</a> · <a href="https://solvaris-website.pages.dev/fr/">Plus d’applications, de jeux et d’extensions</a>
</p>

<p align="center">
  <a href="https://www.youtube.com/@solvaris-studio"><img src="https://img.shields.io/badge/YouTube-FF0000?logo=youtube&amp;logoColor=white" alt="YouTube"></a>
  <a href="https://www.instagram.com/sol.varis/"><img src="https://img.shields.io/badge/Instagram-E4405F?logo=instagram&amp;logoColor=white" alt="Instagram"></a>
  <a href="https://www.tiktok.com/@solvaris1"><img src="https://img.shields.io/badge/TikTok-000000?logo=tiktok&amp;logoColor=white" alt="TikTok"></a>
</p>

<p align="center">
  Ce projet est gratuit. S’il vous est utile, vous pouvez soutenir son développement :
</p>

<p align="center">
  <a href="https://ko-fi.com/solvaris1"><img src="https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&amp;logoColor=white" alt="Ko-fi"></a>
  <a href="https://buymeacoffee.com/solvaris"><img src="https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&amp;logoColor=black" alt="Buy Me a Coffee"></a>
  <a href="https://www.patreon.com/c/Solvaris"><img src="https://img.shields.io/badge/Patreon-FF424D?logo=patreon&amp;logoColor=white" alt="Patreon"></a>
</p>

<!-- solvaris-links:end -->
