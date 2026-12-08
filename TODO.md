# Cendreval — TODO vivant

Ce fichier résume les décisions actuellement confirmées et organise le travail restant. Il complète les archives originales `TODO_Cendreval_mis_a_jour.pdf` et `TODO_Cendreval_mis_a_jour-b47a9d30c8ee-p1-8.txt`, qui sont conservées pour garder l’historique complet.

## Vision du jeu

- Jeu solo d’action et d’exploration en 3D isométrique, d’abord conçu pour Android.
- Prototype web en TypeScript, Three.js et Vite; aucune application Android native n’est encore livrée.
- Première partie : enquête dans le village désert, puis traversée des bois, de l’église et des catacombes.
- Durée visée : 45 à 60 minutes pour le parcours principal selon la difficulté, plus environ 10 à 15 minutes d’exploration facultative. Ce sont des objectifs, pas des mesures actuelles.
- Les zones voisines sont revisitable; les sentiers doivent varier, guider le joueur et préserver la lisibilité des combats.
- Fin de la bêta : défaite scénarisée contre le Prêtre, morsure, réveil dix ans plus tard, puis fin immédiate sans rendre le contrôle. La deuxième partie reste hors périmètre.

## Canon confirmé

### Chevalier

- Jeune homme de 23 ans, humain et anonyme; son heaume fermé cache tout son visage.
- Enquêteur prudent et plutôt défensif, il observe les adversaires et prend des notes après certains combats.
- Son épée bénie porte une flamme chaude dans l’obscurité et sert aussi de repère lumineux.
- Dans la première partie, il subit l’impureté; ce n’est pas encore une soif de sang vampirique.
- Les choix exacts d’armure, de matériaux et de symboles doivent rester cohérents avec le personnage et les références partagées. N’ajoute pas des traits non confirmés comme des cornes ou des yeux rouges visibles sous le heaume.

### Monde et ennemis

- Les bêtes contaminées sont assoiffées de sang, agressives, avec des yeux entièrement noirs et des veines noires.
- Les créatures des catacombes à l’apparence enfantine craignent la flamme, mais attaquent; elles sont rapides et plus réfléchies que les autres bêtes.
- Le Prêtre garde une apparence humaine sous sa robe blanche tachée de sang; il a des yeux rouges, des dents pointues et un comportement sadique.
- Le squelette géant de dragon dans la forêt est un élément de décor et d’atmosphère, jamais un combat.
- Pas de nouveaux monstres ou boss ajoutés à la légère : respecter les créatures et rôles déjà établis dans les notes.

### Direction artistique

- Dark fantasy gothique, médiévale, réaliste et cinématographique. Dark Souls, Blasphemous et Hades restent des références d’atmosphère et de genre; Cendreval conserve des visuels, symboles, personnages, lieux et musiques originaux.
- Décors riches en matières et en détails, mais les chemins, dangers et espaces de combat doivent rester lisibles sur un écran Android.
- L’obscurité doit construire l’ambiance sans rendre le jeu illisible; la flamme du chevalier est un accent chaud, pas l’unique source de compréhension de la scène.
- Les chemins doivent raconter le lieu avec des repères cohérents : architecture, débris, végétation, traces, mobilier et variations de sol.

## Déjà présent dans le prototype

- Quatre zones procédurales : village, bois, église et catacombes; les liens de progression et les retours entre zones voisines sont décrits dans `src/game/zone-catalog.ts`.
- Combat à l’épée, esquive, garde/parade, ennemis de test, barre de vie, objets cassables de soin et affrontement contre le Prêtre.
- Commandes clavier/souris et interface tactile avec joystick mobile et gestes de combat.
- Système d’impureté et prière, observations du chevalier, interfaces de jeu et séquence de fin de bêta en cours de prototypage.
- Matériaux PBR externes documentés. Le sol de l’église et des catacombes utilise les trois cartes 1K de Monastery Stone Floor, téléchargées de Poly Haven sous CC0.
- Lanternes low-poly originales dans l’église et les catacombes, conçues comme repères de navigation sans bloquer les couloirs. Elles s’inspirent d’une référence Sketchfab; le modèle de cette référence n’est pas intégré.
- Le rendu et la compilation de production passent par Vite. Le jeu reste un prototype : les formes procédurales et les réglages ne sont pas encore les assets finaux.

## Prochaines étapes

### Priorité 0 — solidifier le parcours jouable

- [ ] Parcourir le jeu du début à la fin et vérifier les transitions, collisions, chemins, objets interactifs et retour entre zones.
- [ ] Vérifier que l’enquête mène naturellement du village à la forêt, puis à l’église et aux catacombes; conserver la trace de sang comme repère lisible.
- [ ] Faire un passage complet sur téléphone Android : orientation paysage, commandes tactiles, tailles de boutons, lisibilité de l’interface, confort du combat.
- [ ] Vérifier la prière et la pause après les combats ainsi que leur fonctionnement distinct pendant le combat scénarisé du Prêtre.
- [ ] Vérifier la séquence de défaite, morsure et réveil; elle doit terminer la bêta sans redonner le contrôle.
- [ ] Ajuster luminosité, contraste et exposition pour montrer les textures et les silhouettes sans perdre l’atmosphère sombre.

### Priorité 1 — remplacer le blockout par une DA cohérente

- [ ] Donner à chaque zone une identité lisible par ses formes, matériaux, accessoires et repères de navigation.
- [ ] Enrichir les rues et intérieurs du village avec des détails racontant sa disparition, sans encombrer les voies.
- [ ] Varier le sol, la végétation, les arbres, les ruines et les vestiges dans les bois; conserver le squelette de dragon comme paysage.
- [ ] Détailler l’église et les catacombes : maçonnerie, autels, niches, sépultures, traces et lanternes cohérentes avec leur fonction.
- [ ] Remplacer progressivement le chevalier et les ennemis de test par des modèles originaux; garder le heaume fermé, les proportions crédibles et la silhouette lisible de dessus.
- [ ] Affiner les attaques et fenêtres de parade/esquive pour qu’elles restent lisibles sur petit écran.
- [ ] Vérifier les mécaniques d’impureté, de prière, de soin, de notes d’enquête et de sauvegarde à partir des règles de conception.

### Priorité 2 — finition et livraison mobile

- [ ] Ajouter les effets et le son utiles au combat et à l’exploration : impacts, pas, sons d’ambiance et indices audio, sans gêner la lecture.
- [ ] Préparer des personnages humanoïdes originaux compatibles avec un rig; utiliser Mixamo seulement pour les animations compatibles et conserver les crédits/licences nécessaires.
- [ ] Mesurer les performances sur Android réel et réduire textures, ombres, appels de rendu ou géométrie si les mesures le demandent.
- [ ] Décider et réaliser le mode de distribution mobile : site web installable ou application native. Aucun APK n’est actuellement fourni.
- [ ] Faire un dernier contrôle du contenu, des crédits et des licences de chaque asset externe.

## Ressources et licences

- **Poly Haven** : matériaux CC0 déjà utilisés; préférer les résolutions adaptées au mobile et consigner chaque asset dans `ASSET_CREDITS.md`.
- **Sketchfab** : examiner la licence de chaque modèle séparément. La lanterne actuelle est une géométrie originale, pas un modèle téléchargé.
- **Mixamo** : source d’animations envisagée pour des humanoïdes riggés; aucun fichier Mixamo n’est actuellement intégré.
- Ne pas remplacer un asset existant par un asset externe sans vérifier l’apparence, le poids, l’échelle, l’orientation et la licence.

## Commandes de développement

```bash
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

Les détails d’installation, d’essai Android et la structure des fichiers sont dans `README.md`. Toute information non confirmée par les notes ou par l’utilisateur doit rester une proposition, pas devenir automatiquement une règle du canon.

## Journal technique — 2026-12-08

Nettoyage technique sans changement de gameplay (aucune valeur de `beta-tuning.ts` modifiée).

- Supprimé le code hérité du starter « Sky Cores », jamais importé par le jeu : `actors.ts`, `arena.ts`, `rogue-config.ts`, `drones.ts`, `collectibles.ts`, `player.ts`, `world.ts`, `tuning.ts`. `config.ts` ne garde que les réglages de la caméra.
- `Game` reçoit un générateur aléatoire injectable (3e paramètre, `Math.random` par défaut), utilisé seulement pour le tirage de 1 % contre le Prêtre. Le hasard des effets visuels reste séparé.
- Tests : environnement `happy-dom` ajouté pour les tests qui créent la scène ; tests du Prêtre adaptés (la barre de vie 3D `priestHealthBar` n'existe plus) ; test des vagues du village attend la fin du hitstop après une blessure.
- Vérifié : `pnpm typecheck`, `pnpm test` (53/53) et `pnpm build` passent. Non vérifié : tactile sur appareil réel, `smoke.mjs` (cible encore Sky Cores).
- Restant (non traité) : textes français encore en dur (i18n non branchée, dictionnaires `en`/`zh-CN` encore ceux de Sky Cores), `game.ts` à découper, `engine/physics.ts`, `engine/assets.ts`, `engine/audio.ts` non utilisés, fichiers parasites à la racine (Unity `.cs`, `.codex/`, anciens skills).
