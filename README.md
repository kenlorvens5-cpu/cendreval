# Cendreval — prototype bêta 3D isométrique

Cendreval est un jeu d’action et d’exploration en dark fantasy médiévale. La première partie suit un chevalier qui enquête sur une infection dans un village désert, puis progresse vers les bois, une vieille église et les catacombes.

Le dépôt contient un **prototype jouable dans un navigateur**, construit avec TypeScript, Three.js et Vite. Il ne s’agit pas encore d’une application Android installable : le test sur téléphone se fait dans le navigateur mobile.

## État du prototype

Le village est un blockout 3D construit de façon procédurale : place centrale, rues et chemins, maisons de pierre, toitures inclinées, portes ouvertes et pavés. Les bois, l’église et les catacombes sont également représentés par des espaces temporaires reliés entre eux.

Le jeu comprend notamment le déplacement tactile, le combat à l’épée, les vagues progressives de bêtes dans le village, les pots de soin, la prière et le combat contre le prêtre. Les 25 bêtes du village apparaissent progressivement, surtout par groupes de quatre; le passage vers les bois s’ouvre après leur défaite. Les formes et matériaux visibles sont encore des maquettes de développement : ce ne sont pas les graphismes ni les modèles finaux.

## Installation et commandes

Prérequis : Node.js et pnpm. À la première utilisation, depuis le dossier du dépôt :

```bash
pnpm install
```

Commandes disponibles dans `package.json` :

```bash
pnpm dev         # Lance Vite sur le port 5173
pnpm typecheck   # Vérifie les types TypeScript
pnpm test        # Lance les tests Vitest
pnpm build       # Typecheck, build de production et contrôle du bundle
pnpm preview     # Sert le build local sur le port 4173 (après pnpm build)
```

## Tester sur un téléphone Android

Le plus simple est de lancer le jeu depuis un ordinateur connecté au même réseau Wi-Fi que le téléphone :

1. Sur l’ordinateur, ouvre un terminal dans le dossier du dépôt et lance `pnpm dev`.
2. Repère l’adresse réseau affichée par Vite. Sinon, sous Windows, lance `ipconfig` et relève l’adresse IPv4 de l’adaptateur Wi-Fi; sous macOS ou Linux, utilise `ipconfig getifaddr en0` ou `hostname -I`.
3. Connecte le téléphone au même Wi-Fi, ouvre Chrome ou un autre navigateur récent et saisis `http://<adresse-IP-de-l-ordinateur>:5173`. Par exemple : `http://192.168.1.25:5173`.
4. Tourne le téléphone en paysage et choisis **Nouvelle partie**.
5. Essaie le joystick virtuel à gauche pour te déplacer. Sur la partie droite de l’écran, un tap déclenche une attaque; un tap au bon moment pendant l’attaque d’une bête tente une parade. Un swipe directionnel esquive. Enchaîne les taps au bon rythme pour atteindre le troisième coup du combo.
6. Déplace-toi pour déclencher la première vague, combats les groupes suivants et vérifie que le passage vers les bois reste fermé tant que les bêtes du village ne sont pas toutes vaincues.

Sur le téléphone, `localhost` désigne le téléphone lui-même : utilise l’adresse IP de l’ordinateur. Si la page ne s’ouvre pas, vérifie que les deux appareils sont sur le même réseau et autorise Node/Vite sur le réseau privé dans le pare-feu de l’ordinateur. Pour arrêter le serveur, reviens au terminal et appuie sur `Ctrl+C`.

Cette procédure teste la version web en développement; elle ne crée ni APK ni application native. Le serveur n’est accessible que depuis le réseau local. Certaines polices référencées ne sont pas encore présentes dans le dépôt et peuvent provoquer un avertissement de build, sans empêcher le serveur de démarrer.

## Organisation du code

- `src/main.ts` : démarrage du jeu et raccordement des commandes.
- `src/game/game.ts` : boucle de jeu, exploration, ennemis et combats.
- `src/game/village.ts` : géométrie procédurale du village.
- `src/game/zone-blockout.ts` et `src/game/zone-catalog.ts` : espaces, limites et liaisons entre zones.
- `src/game/combat-core.ts`, `combat-input.ts` et `sword-combo.ts` : règles et commandes de combat.
- `src/game/rules.ts` et `beta-tuning.ts` : état de la bêta et réglages temporaires.
- `src/ui/` et `src/styles/` : interface et présentation.
- `tests/` : tests Vitest des combats, gestes tactiles, zones, progression, sauvegarde et interface.

Les notes de conception du dépôt décrivent les choix narratifs et de gameplay. Les dimensions, réglages et éléments visuels du blockout restent ajustables avant la finition.
