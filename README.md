# Cendreval — Les Cendres du Serment

Cendreval est un jeu solo d’action et d’exploration en 3D isométrique, dans un univers médiéval de dark fantasy gothique. La première partie est une enquête qui conduit un jeune chevalier d’un village désert vers une forêt sans soleil, une vieille église et les catacombes qui se trouvent dessous.

Le projet contient un prototype jouable dans un navigateur, écrit en TypeScript avec Three.js et Vite. Il est conçu pour être testé sur ordinateur et sur navigateur Android. **Ce dépôt ne produit pas encore un APK ni une application Android native.**

## Direction artistique et conception

- Ambiance réaliste et cinématographique, gothique, médiévale et sinistre. Blasphemous, Hades et Dark Souls sont des références de genre et d’atmosphère; le monde, les personnages, les noms, les symboles et les modèles de Cendreval restent originaux.
- La silhouette du chevalier est humaine et crédible. Son heaume fermé dissimule entièrement son visage. Son épée bénie porte une flamme chaude qui sert aussi de repère visuel dans l’obscurité.
- Les décors doivent être détaillés et texturés, tout en gardant les chemins, les obstacles et les zones de combat visibles sur les petits écrans. L’éclairage sombre ne doit pas masquer le jeu.
- La grande carcasse de dragon dans les bois est un élément de décor et d’atmosphère, pas un ennemi ni un combat.
- La première partie se termine par la défaite scénarisée du chevalier face au Prêtre, sa morsure et son réveil dix ans plus tard. Le jeu ne rend pas le contrôle au joueur après ce réveil. La suite de l’histoire est reportée.
- La durée visée est de 45 à 60 minutes pour le parcours principal, selon la difficulté, et de 10 à 15 minutes pour les chemins d’exploration optionnels. Ces durées restent des objectifs de conception, pas des mesures du prototype actuel.

Les décisions narratives et les systèmes confirmés sont conservés dans [Notes de conception — Cendreval](Notes%20de%20conception%20%E2%80%94%20Cendreval.md). Les prochaines étapes et leur état sont dans [TODO.md](TODO.md). Le PDF initial du TODO et ses notes extraites sont conservés comme archives de conception.

## État actuel

Le prototype comprend quatre zones reliées dans l’ordre village → bois → église → catacombes. Le catalogue de zones autorise les retours entre zones voisines. Les environnements sont encore des blockouts procéduraux et n’ont pas la finition d’une carte de jeu complète.

Le prototype contient le chevalier, des ennemis de test, des combats à l’épée, une barre de vie, des contenants cassables pour récupérer de la vie, une mécanique d’impureté et de prière, ainsi qu’un affrontement scénarisé contre le Prêtre. Les détails visuels et les réglages de combat restent à consolider. Consulte [TODO.md](TODO.md) avant d’ajouter des fonctionnalités ou de remplacer des choix existants.

Les zones ont reçu des matériaux PBR libres et documentés. Les sols de l’église et des catacombes utilisent les cartes 1K de Monastery Stone Floor de Poly Haven. Des lanternes low-poly originales renforcent les repères visuels de ces lieux sans encombrer leur axe de déplacement. Les crédits et licences sont dans [ASSET_CREDITS.md](ASSET_CREDITS.md).

## Prérequis et commandes

Prérequis : Node.js et pnpm. Depuis le dossier du projet :

```bash
pnpm install
pnpm dev
```

Autres commandes disponibles :

```bash
pnpm typecheck   # Vérifie les types TypeScript
pnpm test        # Lance les tests Vitest
pnpm build       # Typecheck, build de production et contrôle du poids du bundle
pnpm preview     # Sert le build local sur le port 4173 après le build
```

Vite affiche l’adresse locale après `pnpm dev`. Sur cet ordinateur, ouvre cette adresse dans un navigateur. Pour arrêter le serveur, reviens dans le terminal et appuie sur `Ctrl+C`.

## Essayer sur Android

1. Connecte l’ordinateur et le téléphone au même réseau Wi-Fi.
2. Sur l’ordinateur, lance `pnpm dev` dans le dossier du projet.
3. Repère l’adresse réseau affichée par Vite. Si nécessaire, utilise `ipconfig` sous Windows pour trouver l’adresse IPv4 de l’adaptateur Wi-Fi.
4. Sur le téléphone, ouvre un navigateur récent et saisis `http://<adresse-IP-ordinateur>:5173` (par exemple `http://192.168.1.25:5173`). N’utilise pas `localhost` : sur le téléphone, il désigne le téléphone lui-même.
5. Tourne le téléphone en paysage et commence une partie.
6. Essaie le joystick virtuel à gauche et les commandes tactiles à droite. Les gestes de combat et leur timing sont décrits dans l’écran d’accueil.

Si la page ne s’ouvre pas, vérifie que les deux appareils utilisent le même réseau et que le pare-feu autorise Node/Vite sur le réseau privé. Cette procédure teste le jeu web sur le réseau local; elle ne crée pas d’application native et ne garantit pas encore un mode hors ligne.

## Structure du code

- `src/main.ts` : démarrage du jeu et raccordement des commandes.
- `src/engine/` : boucle, entrées et rendu Three.js.
- `src/game/game.ts` : état du jeu, zones, exploration, combats et progression.
- `src/game/village.ts` : géométrie procédurale du village.
- `src/game/zone-blockout.ts` et `src/game/zone-catalog.ts` : géométrie temporaire, limites et liens des autres zones.
- `src/game/surface-textures.ts` : surfaces et chargement des cartes PBR.
- `src/game/combat-core.ts`, `combat-input.ts` et `sword-combo.ts` : règles, fenêtres de parade et commandes de combat.
- `src/game/rules.ts` et `beta-tuning.ts` : état et paramètres temporaires de la bêta.
- `src/ui/` et `src/styles/` : interface, gestes tactiles et présentation.
- `tests/` : tests des règles, combats, sauvegarde, zones, interface et gestes.
- `public/assets/textures/cendreval/` : textures utilisées par le prototype.

## Ressources externes

Les ressources gratuites sont ajoutées seulement après vérification de leur licence et de leur poids. Poly Haven fournit des textures CC0 utilisées pour les matériaux du jeu. Les lanternes des zones souterraines sont des modèles procéduraux originaux inspirés de références Sketchfab; le modèle Sketchfab lui-même n’est pas inclus. Mixamo est prévu pour animer les personnages humanoïdes après création et rigging de modèles compatibles. Les attributions et l’état d’intégration sont suivis dans `ASSET_CREDITS.md`.
