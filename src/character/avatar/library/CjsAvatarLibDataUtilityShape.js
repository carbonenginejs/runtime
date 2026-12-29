import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One utility shape a part requests or occludes, decoded from its metadata by the library builder: the modifier's
 * lower-case path from the sex root, the morph target it drives, and its weight. A part lists its own requests and
 * occlusions and its dependants' (`CjsAvatarLibDataPart.utilityRequests` and the others); the plan resolves every
 * worn part's into the morph slot's weights.
 *
 * Ours: Carbon has no utility shapes.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataUtilityShape",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "modifierPath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "targetName", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataUtilityShape extends IRoot
{

    /** Its lower-case path from the sex root, starting with the utility-shape folder; the plan keys it by this. */
    @type.string
    modifierPath = "";

    /** The morph target it drives. */
    @type.string
    targetName = "";

    /** Its weight, a double, as the metadata gives it. */
    @type.float64
    weight = 0;

}
