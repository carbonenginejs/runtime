import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * A SKINR design a ship wears, read-only. Ours. Its look (pattern and mesh
 * colours) is DNA and values, not identity. Unknown strings are empty.
 */
@meta.define({
  name: "TnySkinrIdentity",
  members: [
    [ meta.ATTR, "name", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "author", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "line", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "seller", meta.READ | meta.PERSIST ]
  ]
})
export class TnySkinrIdentity extends ICjsGraphRoot
{

    /**
     * The design's name.
     * @type {string}
     */
    @type.string
    name = "";

    /**
     * Who designed it.
     * @type {string}
     */
    @type.string
    author = "";

    /**
     * The design line it belongs to.
     * @type {string}
     */
    @type.string
    line = "";

    /**
     * Who sells it.
     * @type {string}
     */
    @type.string
    seller = "";

    /**
     * Stable identity for diagnostics and registration.
     * @type {string}
     */
    static className = "TnySkinrIdentity";

}
