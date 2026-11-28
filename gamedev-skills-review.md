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
