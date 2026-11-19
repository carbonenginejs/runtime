import { meta, type } from "#schema";
import { vec4 } from "#math/vec4";

// Discovery: organization docs, research/character-data-map/discovery/info.yaml
// Resource pattern: res:/graphics/character/*

/**
 * Authored material attributes. The file writes each colour as a one-element list holding an RGB tuple; the
 * reader translates it into the colour field (`CjsCharacterLibraryConfiguration.sourceLists`), opaque. `transparency` is read as a colour too,
 * as the file's other RGB attributes are (unverified: it may be a per-channel opacity).
 */
@meta.define({
  name: "CjsCharacterAttributes",
  members: [
    [ meta.ATTR, "ambientColor", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "color", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "incandescence", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transparency", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterAttributes
{

    /** The `ambientColor` RGB colour, opaque. */
    @type.color
    ambientColor = vec4.fromValues(0, 0, 0, 1);

    /** The `color` RGB colour, opaque. */
    @type.color
    color = vec4.fromValues(0, 0, 0, 1);

    /** The `incandescence` RGB colour, opaque. */
    @type.color
    incandescence = vec4.fromValues(0, 0, 0, 1);

    /** The `transparency` RGB colour, opaque. */
    @type.color
    transparency = vec4.fromValues(0, 0, 0, 1);

}
