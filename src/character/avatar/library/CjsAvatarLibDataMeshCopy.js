import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * How much of a body carrier one part's mesh of the same name covers: the carrier part's folder below the sex root and
 * the measured share of that carrier mesh's bind-pose vertices the part's mesh sits on. The library builder measures
 * it from the geometry; a part holds these in `CjsAvatarLibDataPart.meshCopies`, and the plan's carrier rules read
 * them against the generic's `meshCopyShare` and `meshReplaceShare`.
 *
 * Ours: Carbon measures no overlap between meshes. Its shape is Carbon's SOF data row: an `IRoot` class per row
 * type, held in a list of the data and copied by the manager into a plain record (`EveSOFDataGenericString`,
 * trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataMeshCopy",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "carrier", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "share", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataMeshCopy extends IRoot
{

    /** The carrier part's folder below the sex root (`topinner/torso_nude`). */
    @type.string
    carrier = "";

    /** The share, 0 to 1, of that carrier mesh's bind-pose vertices the part's mesh of the same name sits on. */
    @type.float64
    share = 0;

}
