# External asset credits

The following texture maps are used in Cendreval. Both asset sets are released under CC0 1.0 Universal and permit commercial use. They are listed here for provenance.

The earlier 1K source maps are resized to 768 × 768 and re-encoded as JPEG at quality 88. The new Monastery Stone Floor maps stay at their source 1K JPEG resolution; together they add about 2.2 MB to the build. All source maps are small enough for this Android-focused prototype, and the originals are included under their CC0 license.

| Asset | Use | Source | License |
| --- | --- | --- | --- |
| Mossy Stone Wall — 1K JPG maps | Village, church, and catacomb masonry | [Poly Haven](https://polyhaven.com/a/mossy_stone_wall) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Forest Floor — 1K JPG maps | Woodland ground | [Poly Haven](https://polyhaven.com/a/forest_floor) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Paving Stones 151 — 1K JPG maps | Village roads and plaza | [ambientCG](https://ambientcg.com/view?id=PavingStones151) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Monastery Stone Floor — 1K JPG albedo, OpenGL normal, and roughness maps | Church and catacomb floors; compressed source maps are loaded with the existing slate surface | [Poly Haven](https://polyhaven.com/a/monastery_stone_floor), by Amal Kumar | [CC0](https://polyhaven.com/license) |

## Design references and deferred sources

- The compact wall lanterns in the church and catacombs are original low-poly geometry made for Cendreval. Their silhouette was informed by [Medieval Street Lantern](https://sketchfab.com/3d-models/medieval-street-lantern-7c89d32b53aa401caf431cd25fc1011e) by Ishan Choudhury (CC BY). The Sketchfab model itself is not included; its download API requires account authentication.
- [Mixamo](https://www.mixamo.com/) remains the animation source for the knight and Priest once Cendreval humanoid meshes are rigged. The current characters are procedural meshes without skeletal rigs, so no Mixamo files are shipped or falsely represented as active animations.
