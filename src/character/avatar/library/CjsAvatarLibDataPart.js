import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarLibDataMap } from "./CjsAvatarLibDataMap.js";

/**
 * One part a sex offers, of the part type its `category` names: the geometry it draws, the maps it offers and the
 * colour sets it takes. A sex holds these in a list keyed by `name` (`CjsAvatarLibDataSex.parts`). Inert: the
 * library builder writes it from source files, the data manager generates its derived record once
 * (`CjsAvatarLibDataMgr.generatePartData`), and nothing reads raw geometry at run time.
 *
 * Modelled on: EveSOFDataHull (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:1531-1632)
 * `m_name`, `m_category` and `m_geometryResFilePath` keep Carbon's names; the rest are the paper doll's.
 */
@meta.define({
  name: "CjsAvatarLibDataPart",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "category", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "geometryResFilePath", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "variation", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "maps", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "colorSets", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "numColorAreas", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "dependants", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "soleLift", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "solePitch", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataPart extends IRoot
{

    /** The part's name, unique within its sex. */
    @type.string
    name = "";

    /** The part type it belongs to (`CjsAvatarLibDataPartType.name`). */
    @type.string
    category = "";

    /** The res path of the geometry it draws; empty for a part that draws none. */
    @type.string
    geometryResFilePath = "";

    /** The variation of its source part it was built from; empty for the base. */
    @type.string
    variation = "";

    /** The maps it offers, by role. */
    @type.list("CjsAvatarLibDataMap")
    maps = new BlueList();

    /** The colour sets it takes, by name (`CjsAvatarLibData.colorSets`); empty for a part that takes none. */
    @type.string.array()
    colorSets = [];

    /** How many colour areas its maps carry. */
    @type.uint32
    numColorAreas = 0;

    /** The parts it brings with it, by name in the same sex (an archetype's nude body carriers). */
    @type.string.array()
    dependants = [];

    /** How far a sole lifts the foot, in metres; zero for a flat part. */
    @type.float32
    soleLift = 0;

    /** How far a sole pitches the foot, in degrees, as the avatar applies it; zero for a flat part. */
    @type.float32
    solePitch = 0;

}
