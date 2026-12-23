// Ours: whether a resource keeps its decoded CPU copy once its GPU copy exists (TriTextureRes.textureCpuDataMode).
// Carbon keeps a texture's m_loadedBitmap for the resource's lifetime (TriTextureRes.cpp:606).
import { blueEnums } from "#enums/CjsBlueEnumRegistry";

/**
 * When a resource lets go of its decoded CPU copy.
 */
export const CpuDataMode = {
  /** Never: the CPU copy stays for the resource's lifetime. */
  ALWAYS: 0,

  /** Once the GPU copy exists; a CPU reader's request loads it again. */
  ON_REQUEST: 1
};

// Ours, with no Carbon exposure: registered under its own name so a setting can name it (meta.setting `enum`).
blueEnums.Create("CpuDataMode", CpuDataMode, {
  members: [
    { name: "ALWAYS", value: CpuDataMode.ALWAYS, description: "Never: the CPU copy stays for the resource's lifetime." },
    { name: "ON_REQUEST", value: CpuDataMode.ON_REQUEST, description: "Once the GPU copy exists; a CPU reader's request loads it again." }
  ]
});
