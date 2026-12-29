import { meta, type } from "#schema";
import { IRoot } from "#blue";
import { OperationTextureRole, OperationTextureValueType } from "../compose/composeVocabulary.js";

/**
 * One texture binding of a compositing operation: the effect's texture parameter, what it binds, and which of the two
 * that is (`valueType`): `role`, a layer texture role the layer names a path for; or `path`, a texture path the
 * operation always binds. The compositor switches on the type and never reads the value to tell them apart
 * (`CjsAvatarCompositor.getLayer`).
 *
 * Ours: Carbon composes no layers.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataOperationTexture",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "valueType", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataOperationTexture extends IRoot
{

    /** What a binding's `value` is (`valueType`): a layer texture role, or a texture path. */
    static ValueType = OperationTextureValueType;

    /** The layer texture roles a `role` binding names: `texture`, `zone`, `coverage`, `mask` and `pattern`. */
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
