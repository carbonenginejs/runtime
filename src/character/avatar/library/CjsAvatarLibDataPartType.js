import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataAreaBatch } from "./CjsAvatarLibDataAreaBatch.js";

/**
 * One part type of a sex (`archetype`, `hair`, `feet`): a row, so a part type is data. A part names its part type
 * in `category`; the part type names the build kind whose Setup builds it. A sex holds these in a list keyed by
 * `name` (`CjsAvatarLibDataSex.partTypes`).
 *
 * Modelled on: EveSOFDataGenericHullCategory (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2317-2332)
 * A named category row; a hull names its category in `m_category` (EveSOFData.h:1568).
 */
@meta.define({
  name: "CjsAvatarLibDataPartType",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "buildKind", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "bake", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "areaBatches", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataPartType extends IRoot
{

    /** The part type's name, as a part's `category` names it. */
    @type.string
    name = "";

    /** The build kind whose Setup builds a part of this type (`skinnedMesh`, `hair`). */
    @type.string
    buildKind = "";

    /**
     * The bake its parts' maps and colours are composited into (`skin`), which names the bake's slot in the plan;
     * empty for a part type whose colours feed shader inputs.
     */
    @type.string
    bake = "";

    /** The batch its parts' areas are drawn in where it is not the one their `.black` authors, in order. */
    @type.list("CjsAvatarLibDataAreaBatch")
    areaBatches = new BlueList();

}
