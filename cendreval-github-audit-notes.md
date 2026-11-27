# Audit read-only — Cendreval GitHub

Audit effectué le 26 novembre 2026. Dépôt public candidat trouvé via la recherche GitHub : https://github.com/kevirevikevi/Cendreval ; branche main ; HEAD audité `1a3a4a39752d576ae73f6c7bb197abe7c2291401` (commit du 3 juillet 2026, « Fix: Sera collider alignment + restore Animator parameters after crash »). Le dépôt semble ne pas être le projet actuellement lié à Manus : `webdev.config GET config` rapporte `git_repository.provider=manus`; le repo local `/home/ubuntu/cendreval` est un projet web/Three.js (package.json déclare `three ^0.186.1`) tandis que le dépôt public est Unity 6.4 (`6000.4.11f1`) avec Rigidbody2D.

Constats statiques vérifiés :
- `ProjectSettings/EditorBuildSettings.asset` référence `Assets/Scenes/SampleScene.unity`, mais ce fichier n’existe pas dans le dépôt; les seules scènes suivies sont `Assets/Scenes/MainMenu.unity` et `Assets/Settings/Scenes/URP2DSceneTemplate.unity`.
- La scène `MainMenu.unity` contient Sera, Ground, GroundCheck et Main Camera; aucun Canvas/EventSystem. Le composant CameraFollow a `target: {fileID: 0}`. GroundCheck est une racine de scène (`m_Father: {fileID: 0}`), pas un enfant de Sera.
- `PlayerController.cs` lit `Input.GetAxisRaw("Horizontal")` et `Input.GetKeyDown(Space)`, applique la vélocité et saute dans `Update`, détecte le sol avec `~LayerMask.GetMask("Player")` plutôt que le champ `groundLayer`, puis force `IsTurning` et `IsMovingLeft` à false chaque frame.
- `ProjectSettings.asset` indique `activeInputHandler: 2` (Both), et `InputSystem_Actions.inputactions` définit des actions clavier, gamepad et tactile; le PlayerController n’utilise pas cet asset.
- Seuls deux scripts C# sont suivis (`PlayerController.cs`, `CameraFollow.cs`). Aucun fichier de test ou `.asmdef`, aucun workflow `.github/workflows`, aucun fichier Markdown/README suivi. Le package Unity Test Framework est néanmoins présent dans `Packages/manifest.json`.
- Le contrôleur Animator déclare Speed, IsGrounded, IsTurning, IsMovingLeft et Jump. Les animations comprennent plusieurs attaques/défenses, mais aucun autre script C# d’attaque ou combat n’est présent.

Sources du code audité :
- https://github.com/kevirevikevi/Cendreval/blob/main/Assets/Scripts/Player/PlayerController.cs
- https://github.com/kevirevikevi/Cendreval/blob/main/Assets/Scripts/Systems/CameraFollow.cs
- https://github.com/kevirevikevi/Cendreval/blob/main/Assets/Scenes/MainMenu.unity
- https://github.com/kevirevikevi/Cendreval/blob/main/ProjectSettings/EditorBuildSettings.asset
- https://github.com/kevirevikevi/Cendreval/blob/main/ProjectSettings/ProjectSettings.asset
- https://github.com/kevirevikevi/Cendreval/blob/main/Assets/InputSystem_Actions.inputactions
- https://github.com/kevirevikevi/Cendreval/blob/main/Assets/Animations/Sera/SeraAnimator.controller

Aucune modification n’a été faite au dépôt local ou distant. Aucun build Unity n’a été exécuté; les constats sont statiques.
