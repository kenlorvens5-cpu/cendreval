# Cendreval — Les Cendres du Serment

Prototype bêta jouable, solo et hors ligne, en français. La première partie suit le chevalier du village désert jusqu’aux catacombes et s’arrête à son réveil dix ans plus tard.

Le projet utilise Three.js. Les environnements et personnages actuels sont des géométries temporaires de blockout; ils ne définissent pas l’apparence finale.

## Démarrer

```sh
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm build
```

Vite sert le jeu sur le port 5173. `pnpm build` vérifie les types, construit `dist/` et applique le budget JavaScript.

## Organisation

- `src/engine/` : entrée, boucle fixe, physique, rendu, audio, sauvegarde et localisation.
- `src/game/` : règles pures, combat, réglages provisoires et blockouts.
- `src/ui/` : interface et reconnaissance des gestes tactiles.
- `src/i18n/` : dictionnaires conservés du starter. L’interface de la bêta est en français.
- `tests/` : tests Vitest.

## Règles du projet

- Le TODO mis à jour et les notes de conception sont la source des choix confirmés. Garder le PDF source et son contenu.
- Ne pas inventer de récit, de comportement final, de visuel final ou de commandes de combat non confirmés. Les réglages non décidés restent provisoires dans `src/game/beta-tuning.ts`.
- La direction générale confirmée est dark fantasy gothique. Le traitement graphique exact reste à préciser dans les notes de conception et le TODO.
- Le chevalier commence sur la place d’un village désert. Les 25 bêtes apparaissent progressivement en six vagues; la route vers les bois s’ouvre après leur défaite.
- Les quatre zones sont reliées et revisitable : village, bois, église et catacombes. L’orientation mobile est paysage.
- Sur mobile, le joystick gauche déplace le chevalier. Un tap attaque ou tente une parade pendant la fenêtre ennemie; un swipe directionnel esquive.
- La bêta conserve le combat défensif, l’impureté, la prière, les pots de soin, la régénération après cinq secondes sans dégâts, la réapparition directe et la persistance des ennemis vaincus et pots cassés.
- Le combat du prêtre peut durer tant que le joueur se défend. Chaque coup du chevalier garde la chance confirmée de 1 % de retirer un quart de sa vie; le réveil dix ans plus tard termine la bêta sans rendre le contrôle.
- La simulation avance dans `step()`; le dessin reste dans `render()`. Les règles pures restent dans `rules.ts`.
- Les géométries de blockout sont temporaires. La production du modèle final et de son portrait attend les choix d’apparence notés dans le TODO.

## Preview Tweak

Quand les réglages de prévisualisation sont utilisés, ne garder que les paramètres consommés par le jeu et conserver les identifiants stables des paramètres existants. Les changements de prévisualisation restent séparés des valeurs source et ne sont pas enregistrés dans le stockage local. Garder les limites d’activation adaptées au paramètre et préserver le marquage des parties non classées lorsque des valeurs de gameplay non standard sont actives. Un indicateur côté client n’autorise pas un classement ou une partie multijoueur côté serveur.

Cendreval reste hors ligne pour cette bêta. Aucun paramètre de gameplay n’est autorisé pour un futur mode multijoueur sans contrôle serveur explicite.

## Commandes

Mobile paysage : joystick virtuel gauche; tap pour attaquer ou parer pendant l’attaque ennemie; swipe pour esquiver. Le bouton contextuel sert à interagir avec les pots et les passages.

Clavier de prototype : WASD/flèches pour se déplacer, Entrée pour attaquer, F pour esquiver, E pour interagir et Échap pour ouvrir la pause lorsque le délai requis est écoulé.

Les modèles finaux, dialogues complets, portraits et animations de production restent à définir selon les notes de conception.
