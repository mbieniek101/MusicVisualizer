# modes

A mode bundles one complete look: a scene, its sliders, and its mapping (see `types.ts`).

Two so far: `forest.ts` (driven by MusicSuite's body tracking) and `vhsLake.ts` (driven by guitar audio). `index.ts` lists
them and defines the **Look** dropdown that picks one. A new look means a new file here plus one entry at the end
of `MODES`; the windows don't change. The VHS-failure FX passes join the lake mode in milestone 2.
