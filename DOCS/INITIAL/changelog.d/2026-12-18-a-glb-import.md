### 3D Space: import a GLB model

#### Added
- **Import GLB** in a frame's 3D Space: the model is fitted to a quarter of the frame's shorter side, placed in front of the frame, selected, and taken out again by one undo.
- Supported: self-contained, static glTF 2.0 triangle meshes with solid materials, up to 8 MiB, 512 nodes, 100,000 vertices and 100,000 triangles. Textures, extensions, compression, animation, rigs and morph targets are refused with a message, and the project is left as it was.

#### Fixed
- A saved 3D Space reopened with no height: `scene3d` layers now keep their `frame.*` box and `positioning`.
- Dragging a primitive's size handle swaps that shape's geometry instead of rebuilding the scene.
