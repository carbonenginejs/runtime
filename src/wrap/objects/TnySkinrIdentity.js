import { meta, type } from "#schema";
import { ICjsGraphRoot } from "../../global/graph/ICjsGraphRoot.js";

/**
 * A SKINR design a ship wears, read-only. Ours. Its look (pattern and mesh
 * colours) is DNA and values, not identity. Null where it is not known.
 * @cjs
 */
@meta.define({
  name: "TnySkinrIdentity",
  members: [
    [ meta.ATTR, "name", meta.READ ],
    [ meta.ATTR, "author", meta.READ ],
    [ meta.ATTR, "line", meta.READ ],
    [ meta.ATTR, "seller", meta.READ ]
  ],
  chainTo: ICjsGraphRoot
})
export class TnySkinrIdentity extends ICjsGraphRoot
{

    /**
     * The design's name.
     * @type {string|null}
     * @cjs
     */
    @type.string
    name = null;

    /**
     * Who designed it.
     * @type {string|null}
     * @cjs
     */
    @type.string
    author = null;

    /**
     * The design line it belongs to.
     * @type {string|null}
     * @cjs
     */
    @type.string
    line = null;

    /**
     * Who sells it.
     * @type {string|null}
     * @cjs
     */
    @type.string
    seller = null;

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     * @cjs
     */
    static className = "TnySkinrIdentity";

}
