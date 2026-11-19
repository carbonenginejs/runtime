import { meta, type } from "#schema";
import { CjsCharacterRecord } from "../CjsCharacterRecord.js";

/** Character library value record; no resource decoding or character construction. */
@meta.define({
    name: "CjsCharacterPart",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "metadata", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "types", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "colorVariations", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "projectedDecals", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "dependantModifiers", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "occludesModifiers", meta.READWRITE | meta.PERSIST ]
    ],
    chainTo: CjsCharacterRecord
})
export class CjsCharacterPart extends CjsCharacterRecord
{

    /** Canonical part folder identity. */
    @type.string
    name = "";

    /** Optional source metadata. */
    @type.object.ref("paperDoll.AvatarPartMetaData")
    metadata = null;

    /** The part's types, each identified by its library ID (`_pdpID`, its file). */
    @type.list("CjsCharacterType")
    types = [];

    /** The part's colour variations, each identified by its library ID (`_pdpID`, its file). */
    @type.list("CjsCharacterColorVariation")
    colorVariations = [];

    /** The part's projections, each identified by its library ID (`_pdpID`, its file). */
    @type.list("paperDoll.ProjectedDecal")
    projectedDecals = [];

    /** Parsed dependencies beside the raw metadata strings. */
    @type.list("CjsCharacterModifier")
    dependantModifiers = [];

    /** Parsed occlusions beside the raw metadata strings. */
    @type.list("CjsCharacterModifier")
    occludesModifiers = [];

}
