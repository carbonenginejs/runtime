import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import "../../../global/data/CjsDataInt32.js";
import { CjsAvatarNextPartDataShapes } from "./CjsAvatarNextPartDataShapes.js";
import { CjsAvatarNextPartDataFlags } from "./CjsAvatarNextPartDataFlags.js";
import "./CjsAvatarNextPartDataColor.js";
import { CjsAvatarNextPartDataPalette } from "./CjsAvatarNextPartDataPalette.js";
import "./CjsAvatarNextPartDataMapTier.js";
import { CjsAvatarNextDataString } from "./CjsAvatarNextDataString.js";
import { CjsAvatarNextPartDataMap } from "./CjsAvatarNextPartDataMap.js";
import { CjsAvatarNextPartDataModifier } from "./CjsAvatarNextPartDataModifier.js";

/**
 * One option: a `.type` file, flat, with its folder's facts resolved for its variation. Its `name` is the file's name
 * without `.type` (`pantsalf_01_blackleather`).

 * Modelled on: EveSOFDataHullPlaneSetItem (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:669-696)
 */
@meta.define({
    name: "CjsAvatarNextPartDataItem",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "typeID", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "excludedRaces", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "folder", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "variation", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "model", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "maps", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "occludes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "dependants", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "dependantParts", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "shapes", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "numColorAreas", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "flags", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "palette", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "color", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "offeredPalettes", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataItem extends IRoot
{
    /** The item name within its list. */
    @type.string
    name = "";

    /** The game item's type ID, in `value`; null until a source gives one. */
    @type.object.ref("CjsDataInt32")
    typeID = null;

    /** The races that may not wear it, a mask of the SDE's race IDs (Caldari 1, Minmatar 2, Amarr 4, Gallente 8); 0 for none, which every item has until a source gives one. */
    @type.uint32
    excludedRaces = 0;

    /** The part folder's name (`pantsalf_01`). */
    @type.string
    folder = "";

    /** The variation (`v2`), or "" for the folder itself: the folder its maps and metadata were resolved from. */
    @type.string
    variation = "";

    /** The model, or "" for a type that draws only into the composed maps. */
    @type.path("object")
    model = "";

    /** The folder's maps, each replaced by the variation's of the same role and region. */
    @type.list("CjsAvatarNextPartDataMap")
    maps = new BlueList();

    /** The metadata's `occludesModifiers` that are not utility shapes, as folder paths below the sex's root. */
    @type.list("CjsAvatarNextDataString")
    occludes = new BlueList();

    /** The metadata's `dependantModifiers` that are not utility shapes: dependant folders below the sex's root. */
    @type.list("CjsAvatarNextDataString")
    dependants = new BlueList();

    /** The non-utility dependant paths with their authored nullable weights. */
    @type.list("CjsAvatarNextPartDataModifier")
    dependantParts = new BlueList();

    /** The metadata's utility-shape entries: the `dependantModifiers` it requests and the `occludesModifiers` it occludes. */
    @type.object.embed("CjsAvatarNextPartDataShapes")
    shapes = new CjsAvatarNextPartDataShapes();

    /** The metadata's `numColorAreas`: the option paints areas 1 to this count; -1 takes its type's `numColorAreas`. */
    @type.int32
    numColorAreas = -1;

    /** The metadata's flags. */
    @type.object.embed("CjsAvatarNextPartDataFlags")
    flags = new CjsAvatarNextPartDataFlags();

    /** The shared palette it uses, by name in `library.palettes`; empty where it declares its own colours or names none. */
    @type.string
    palette = "";

    /** The colours it declares itself; null where it uses a shared palette or names none. */
    @type.object.ref("CjsAvatarNextPartDataColor")
    color = null;

    /** The palettes its folder offers apart from the option, where its `.type` names none; empty otherwise. */
    @type.list("CjsAvatarNextPartDataPalette")
    offeredPalettes = new BlueList();
}
