import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * One garment simulated as cloth: its model and the mesh of it that is cloth, whose document is built from the mesh
 * (`dynamic:/cloth/`, `CjsCharacterClothBuilder`). The generic holds these in a list keyed by `model`
 * (`CjsCharacterGeneric.cloth`), empty by default, so no garment simulates until a row names it.
 *
 * Ours (no Carbon counterpart): Carbon's actors named an APEX asset (`Tr2ClothingActor.resPath`).
 */
@meta.define({
  name: "CjsCharacterDataCloth",
  members: [
    [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "mesh", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: ICjsGraphRoot
})
export class CjsCharacterDataCloth extends ICjsGraphRoot
{
  /** The garment model's resource path, its `.black`, compared without case. */
  @type.string
  model = "";

  /** The name of the model's mesh that is cloth (`SkirtShape`). */
  @type.string
  mesh = "";
}
