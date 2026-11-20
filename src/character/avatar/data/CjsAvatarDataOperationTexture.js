import { meta, type } from "#schema";

/**
 * One texture binding of a compositing operation, as data: the effect's texture parameter, what it binds, and which of
 * the two that is (`valueType`): `role`, a layer texture role (`texture`, `zone`, `coverage`, `mask`, `pattern`) the
 * layer names a path for; or `path`, a texture path the operation always binds. The compositor switches on the type
 * and never reads the value to tell them apart (`CjsAvatarCompositor.getLayer`).
 *
 * Ours (extensions register): the texture rows of today's `CjsPaperDollCompositor` methods, moved into data
 * (`CjsAvatarDataOperation.textures`). Carbon ships no paper doll compositor; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOperationTexture",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "valueType", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOperationTexture
{

    /** What a binding's `value` is (`valueType`): a layer texture role, or a texture path. */
    static ValueType = { role: "role", path: "path" };

    /** The effect's texture parameter (`DetailMap`). */
    @type.string
    name = "";

    /** What it binds: a layer texture role, or a texture path (`valueType`). */
    @type.string
    value = "";

    /** What `value` is (`ValueType`): `role`, a layer texture role; or `path`, a texture path. */
    @type.enum("ValueType")
    @type.string
    valueType = "role";

}
