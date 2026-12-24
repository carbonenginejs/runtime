import { meta, type } from "#schema";
import { IRoot } from "#blue";
import "./CjsAvatarNextPartDataPatternLayer.js";

/** @typedef {import("./CjsAvatarNextPartDataPatternLayer.js").CjsAvatarNextPartDataPatternLayer} CjsAvatarNextPartDataPatternLayer */

/**
 * A pattern, named, with its layers. Its `name` is unique in the library (`m_name`: the game's `pattern`,
 * `CamoJungle`; ours, `smiley`). A palette names it by `pattern`; the library holds the list
 * (`library.patterns`) beside its palettes, as SOF's `m_pattern` beside `m_material`
 * (EveSOFData.h:2406-2419). The game's patterns each use one layer (a `.color` names one texture).
 *
 * Modelled on: EveSOFDataPattern (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:541-561)
 * It keeps `m_name` and Carbon's two layers `m_layer1`, `m_layer2`. Left out: its per-hull placements (`m_projections`,
 * `EveSOFDataPatternPerHull`, `EveSOFDataPatternTransform`), `m_applicationGroups`, `m_sof6` and the material
 * overrides (`EveSOFDataPatternMaterialOverride`, :409-421): a character pattern's placement and colours come from its
 * colour record, and nothing overrides its targets per item yet.
 */
@meta.define({
    name: "CjsAvatarNextPartDataPattern",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "layer1", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "layer2", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataPattern extends IRoot
{
    /** The item name within its list. */
    @type.string
    name = "";

    /** Its first layer (`m_layer1`), or null. */
    @type.object.ref("CjsAvatarNextPartDataPatternLayer")
    layer1 = null;

    /** Its second layer (`m_layer2`), drawn after the first, or null; no shipped character pattern uses one. */
    @type.object.ref("CjsAvatarNextPartDataPatternLayer")
    layer2 = null;
}
