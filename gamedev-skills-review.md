# Catalogue Game Development Agent Skills — vérification

Sources consultées le 26 novembre 2026 :
- Catalogue utilisateur : https://gamedev-skills.github.io/awesome-gamedev-agent-skills/
- README source du dépôt : https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/README.md
- Three.js scene setup : https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/web-engines/threejs-scene-setup/SKILL.md
- Three.js glTF loading : https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/web-engines/threejs-gltf-loading/SKILL.md
- Input systems : https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/input-systems/SKILL.md
- Level design : https://raw.githubusercontent.com/gamedev-skills/awesome-gamedev-agent-skills/main/skills/disciplines/level-design/SKILL.md
- Skill Three.js de l’utilisateur : /home/ubuntu/skills/threejs/SKILL.md

Le catalogue déclare 79 compétences orientées moteurs, disciplines, genres et workflows. Le README présente six skills web, dont `threejs-scene-setup` et `threejs-gltf-loading`, et inclut notamment les disciplines `input-systems`, `level-design`, `game-ai`, `dialogue-systems`, `game-feel` et le genre `roguelike`.

Pertinence pour Cendreval : les deux skills Three.js externes indiquent une cible r186, alignée sur `three ^0.186.1` présent dans `/home/ubuntu/cendreval/package.json`. `threejs-scene-setup` insiste sur le trio scene/camera/renderer, la boucle `setAnimationLoop`, la gestion du redimensionnement, et le respect de la version installée. `threejs-gltf-loading` conseille GLTF/GLB, `GLTFLoader`, un `AnimationMixer` par racine animée, l’avance en secondes à chaque frame, les transitions par cross-fade et la validation du modèle.

La compétence `input-systems` porte des principes utiles (actions nommées, séparation entrée/action, actions discrètes vs continues, buffer des pressions, deadzones, test des appareils), mais ses exemples de code sont surtout en Godot 4.7; ne pas transplanter ce code dans le projet Three.js. `level-design` recommande de mesurer d’abord les capacités du personnage, de réaliser un blockout, de tester le chemin critique et la lisibilité, puis d’habiller le niveau; pour Cendreval, cela soutient la construction successive du village, des bois, de l’église et des catacombes avant finition graphique.

Le skill Three.js utilisateur existe déjà et référence des sous-skills détaillés pour fondamentaux, loaders, animation, interaction et pipeline d’assets; il précise que le bundle cible r186, que l’architecture/runtime WebDev et les décisions utilisateur priment, et que les skills n’autorisent ni génération d’assets ni publication. Les docs externes Three.js sont donc complémentaires mais redondantes; pas besoin de les copier. Aucun skill externe n’a été installé et aucun fichier de projet n’a été modifié.


## Epic Developer Community — méthode de blockout

Source consultée le 28 novembre 2026 : [Designer 01 — Project Setup and Level Blockout (Unreal Engine 5.9)](https://dev.epicgames.com/documentation/unreal-engine/designer-01-project-setup-and-level-blockout-in-unreal-engine).

Le cours montre un puzzle d’aventure à la première personne dans l’éditeur Unreal. Ses gestes d’éditeur, exemples de portes/clefs et mesures en centimètres ne sont pas des spécifications pour Cendreval. Les idées transférables sont la méthode de blockout et les contrôles de lisibilité; le projet reste un jeu Three.js à caméra isométrique.

### Principes à appliquer à Cendreval

- Poser d’abord le plan des nœuds : espace, action du joueur, rencontre et transition. Conserver le parcours confirmé village → bois → église → catacombes, avec les retours entre zones déjà établis.
- Garder le blockout aussi simple que possible. Chaque forme doit aider le déplacement, la collision, la lecture du chemin, un combat ou une interaction; l’habillage final attend les choix d’apparence du TODO.
- Évaluer l’échelle depuis la caméra isométrique avec le chevalier de blockout comme étalon. Les mesures génériques du cours sont des repères, pas des valeurs à copier.
- Parcourir chaque zone en jeu et vérifier l’orientation, la visibilité des traces et des passages, les lignes de vue, les collisions, et l’espace nécessaire pour attaquer, parer et esquiver.
- Utiliser contraste, repères et révélations de destination pour guider le regard, puis vérifier en jouant que la lecture fonctionne réellement. Le parcours confirmé s’appuie déjà sur la place et la route du village, les traces de sang, le passage de l’église et les marques des catacombes.
- Évaluer le rythme des rencontres et des retours en jeu. Ne pas importer automatiquement les clefs, pièges, plateformes, énigmes ou patterns multijoueur du tutoriel.

### Vérifications avant l’habillage

1. Le joueur comprend où aller depuis l’entrée de chaque zone, y compris après un retour.
2. Les passages et limites bloquent uniquement les déplacements qui doivent l’être et restent cohérents avec leur apparence.
3. Les espaces de combat restent lisibles depuis la caméra et laissent de la place aux actions déjà confirmées.
4. Les indices de progression et les pots de soin sont visibles sans masquer les ennemis ni leur télégraphie.
5. Le parcours critique et les variantes réellement accessibles sont joués avant toute production d’art final.


## Ressources visuelles et licences pour la création

La direction générale confirmée de Cendreval est **dark fantasy gothique**. Ces ressources servent à comparer silhouettes, matériaux et proportions dans cette ambiance; elles ne fixent pas encore le traitement graphique exact (palette, niveau de stylisation et détails des personnages). Priorité aux fichiers **glTF/GLB**, qui s’intègrent le plus directement au runtime Three.js.

### Kits 3D pour le blockout et les essais de style

- [Medieval Village MegaKit — Quaternius](https://quaternius.com/packs/medievalvillagemegakit.html) : plus de 300 pièces modulaires de village; la fiche propose glTF et indique CC0. Utile pour tester rapidement façades, rues et silhouettes depuis la caméra isométrique.
- [Fantasy Props MegaKit — Quaternius](https://quaternius.com/packs/fantasypropsmegakit.html) : plus de 200 accessoires médiévaux (outils, armes, livres, potions, mobilier, pots à casser); faible nombre de polygones, quatre jeux de textures partagés, glTF; la fiche indique CC0.
- [Bestiary — Dungeon Monsters Kit — Quaternius](https://quaternius.com/packs/bestiarydungeonmonsterskit.html) : sept créatures humanoïdes riggées, trois variantes de couleur et fichiers GLB/glTF. Cette fiche indique la licence QAL : elle autorise l’usage dans un jeu commercial sans attribution, mais interdit de revendre ou redistribuer les fichiers d’assets eux-mêmes. Bon candidat pour tester l’échelle et les animations; pas une définition des bêtes de Cendreval.
- [Ultimate Modular Ruins Pack — Quaternius](https://quaternius.com/packs/ultimatemodularruins.html) : 90 pièces de ruines/donjons; formats FBX, OBJ et Blend, sans glTF indiqué sur la fiche. À garder comme référence de silhouettes ou à convertir dans Blender avant une intégration Three.js.

Les licences peuvent varier d’un pack Quaternius à l’autre; conserver la fiche et la licence affichées pour chaque téléchargement. Les pages des deux MegaKits ci-dessus indiquent CC0, tandis que la fiche Bestiary renvoie à QAL.

### Matériaux, sols et éclairage

- [Poly Haven](https://polyhaven.com/) fournit modèles 3D, textures PBR et HDRI sous CC0, pour usage commercial sans attribution obligatoire. Sa [licence](https://polyhaven.com/license) autorise aussi la redistribution des fichiers.
- [ambientCG](https://ambientcg.com/) fournit matériaux PBR, HDRI et modèles sous CC0; sa [licence officielle](https://docs.ambientcg.com/license/) autorise la modification et l’inclusion des fichiers dans un jeu, y compris commercial.
- [Ground 036 — ambientCG](https://ambientcg.com/a/Ground036) est un exemple de surface terre/boue, avec cartes JPG/PNG de 1K à 8K. Pour la première intégration web, commencer en 1K ou 2K et vérifier le poids des cartes avant de les ajouter au bundle.

Ces banques sont particulièrement utiles pour faire des essais de sols et de lumière gothiques. Leurs rendus photogrammétriques peuvent tirer vers le réalisme; tester leur rendu dans l’ambiance dark fantasy gothique et les harmoniser avant de les retenir.

### Rig et animations humaines

- [Mixamo — FAQ Adobe](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html) indique un accès gratuit avec Adobe ID et l’utilisation des personnages/animations dans des jeux personnels et commerciaux. L’auto-rig est destiné aux humanoïdes bipèdes; il ne convient pas aux animaux. La FAQ date de 2021 : revérifier les conditions en vigueur au moment d’un téléchargement. Pour Cendreval, cette piste concerne le chevalier seulement après définition confirmée de son apparence.

### Ordre conseillé pour Cendreval

1. Comparer d’abord les silhouettes et les proportions avec les kits village/props, en vue isométrique et comme placeholders.
2. Garder les créatures et le chevalier provisoires tant que leurs détails visuels restent ouverts dans le TODO.
3. Choisir ensuite une palette et des matériaux pour le village, les bois et les catacombes; limiter les résolutions et le nombre de jeux de textures pour le chargement navigateur.
4. Intégrer uniquement les assets retenus, en gardant la licence et la provenance dans le dépôt. Les références servent à guider un univers original, sans reprendre les personnages, cartes ou compositions d’une œuvre existante.


## Ressources ciblées — dark fantasy gothique

La direction générale gothique est confirmée. Les fiches suivantes correspondent plus directement aux lieux et à l’ambiance de Cendreval que les kits médiévaux génériques ci-dessus.

- [Gothic Frontier — Monastery & Wilderness](https://huitemade.itch.io/gothic-frontier-monastery-wilderness) : 462 assets statiques, dont modules de monastère, forêt, arbres brisés, village en ruine partielle, vitraux abîmés, bougies, statues et accessoires. GLB et glTF; environ 278 MB pour le pack complet, avec une démo de 30 MB. Licence indiquée : jeu commercial ou non commercial, modification permise, attribution facultative; redistribution des assets réutilisables seuls interdite. La fiche signale une création assistée par IA.
- [Gothic Frontier — Crypts, Catacombs & Chapels](https://huitemade.itch.io/gothic-frontier-crypts-catacombs-chapels) : 175 pièces de cryptes, catacombes, chapelles et cimetières; murs modulaires, niches, voûtes, sarcophages, autels, bancs, grilles et bougies. GLB/glTF; environ 193 MB, démo gratuite de 13 MB. La licence et la déclaration d’assistance IA suivent la même fiche de série.
- [Gothic Frontier — Village & Homesteads](https://huitemade.itch.io/gothic-frontier-village-homesteads) : maisons, rues, ateliers et accessoires usés/réparés, avec une palette sobre; GLB/glTF; démo gratuite de 21 MB. Fiche orientée vers des villages dark fantasy et jeux isométriques. Le pack complet est volumineux (473–474 MB), donc la démo est le meilleur premier essai.
- [PSX Church & Graveyard — Lowbit Lab](https://lowbitlab.itch.io/psx-church-graveyard) : 90 modèles GLB, dont église, clocher, vitraux, chandelles, cryptes et pierres tombales; atlas de texture 128×128 et look PS1 marqué. Six modèles sont disponibles en échantillon gratuit. La licence autorise les jeux commerciaux, mais interdit la redistribution des fichiers source.
- [Rustic Stone Wall — Poly Haven](https://polyhaven.com/a/rustic_stone_wall) : surface PBR CC0 pour tester des murs de pierre usés. Les cartes montent jusqu’à 8K; commencer par 1K/2K pour les essais web.

Les prix promotionnels changent; aucun prix n’est conservé comme décision de production. Les packs Gothic Frontier et PSX Church ont un look low-poly/PS1 plus précis que la seule confirmation « dark fantasy gothique ». Utiliser leurs démos pour comparer la direction, sans mélanger leurs traitements visuels avant d’avoir validé une cohérence pour Cendreval.
