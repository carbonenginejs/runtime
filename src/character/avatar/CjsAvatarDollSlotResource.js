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

    /**
     * The route variant the resource is requested on: Carbon's `ex` argument to `BeResMan->GetResource`
     * (`IBlueResMan.h:50`), "" for the extension's own route. A morph source is requested raw, as Carbon requests the
     * Granny file it samples or bakes from (`Tr2GrannyAnimation.cpp:333`).
     */
    @type.string
    ex = "";

    /** @type {BlueAsyncRes|null} The resource requested from `path`, or null until requested and after expiry. */
    @type.resource("BlueAsyncRes")
    resource = null;

}
