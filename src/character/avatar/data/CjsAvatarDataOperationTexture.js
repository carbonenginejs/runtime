import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";
import { OperationTextureRole, OperationTextureValueType } from "../compose/composeVocabulary.js";

/**
 * One texture binding of a compositing operation, as data: the effect's texture parameter, what it binds, and which of
 * the two that is (`valueType`): `role`, a layer texture role (`texture`, `zone`, `coverage`, `mask`, `pattern`) the
 * layer names a path for; or `path`, a texture path the operation always binds. The compositor switches on the type
 * and never reads the value to tell them apart (`CjsAvatarCompositor.getLayer`).
 *
 * Ours: the operations' texture rows are data (`CjsAvatarDataOperation.textures`). Carbon ships
 * no paper doll compositor; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOperationTexture",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "valueType", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOperationTexture extends ICjsGraphRoot
{

    /** What a binding's `value` is (`valueType`): a layer texture role, or a texture path. */
    static ValueType = OperationTextureValueType;

    /**
     * The layer texture roles a `role` binding names (`value`), each a key of the layer's textures the sources write
     * (`CjsAvatarLayer.textures`): `texture`, the layer's own map, which the output it reads (`CjsAvatarLayer.reads`)
     * or its bake replaces (`CjsAvatarCompositor.getLayer`, `getBake`); `zone`, `coverage`, `mask` and `pattern`.
     */
    static Role = OperationTextureRole;

    /** The effect's texture parameter (`DetailMap`). */
    @type.string
    name = "";

    /** What it binds: a layer texture role (`Role`), or a texture path (`valueType`). */
    @type.string
    value = "";

    /** What `value` is (`ValueType`): `role`, a layer texture role; or `path`, a texture path. */
    @type.enum("ValueType")
    @type.string
    valueType = "role";

}
