import { meta, type } from "#schema";

/**
 * @typedef {import("../../blue/resman/BlueAsyncRes.js").BlueAsyncRes} BlueAsyncRes
 */


/**
 * One texture or geometry a doll's slot holds: its res path and the resource requested from it. The path stays when
 * `CjsAvatarDoll.RemoveCachedData` empties the resource, so the doll requests it again at use.
 *
 * Ours (extensions register): Carbon owners keep a path beside the resource they hold (`Tr2Mesh`'s
 * `m_geometryResPath` and `m_geometry`); a doll slot keeps one per texture and geometry, by name.
 */
@meta.define("CjsAvatarDollSlotResource")
export class CjsAvatarDollSlotResource
{

    /** The res path the resource is requested from. */
    @type.path
    path = "";

    /** @type {BlueAsyncRes|null} The resource requested from `path`, or null until requested and after expiry. */
    @type.resource("BlueAsyncRes")
    resource = null;

}
