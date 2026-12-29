import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One row of a projected part type's bake packing: a projection field that adds, times its weight, to one component
 * of a Vector4 parameter of the bake effect (`CjsAvatarSources.getBake`). A parameter's components no row reaches are
 * 0; a flag field adds 1 or 0. A part type lists these in `bakeDecalValues`.
 *
 * Modelled on: EveSOFDataGenericString (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74)
 * A plain record of the generic's data. The packing follows the shipped bake shader
 * (`res:/graphics/effect/managed/interior/avatar/skinnedavatartattoobaking.fx`).
 */
@meta.define({
  name: "CjsAvatarLibDataBakeValue",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "component", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "field", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "weight", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataBakeValue extends IRoot
{

    /** The bake effect's Vector4 parameter (`TattooOptions`). */
    @type.string
    parameter = "";

    /** The component, 0 to 3, the field adds to. */
    @type.uint32
    component = 0;

    /** The projection's field (`flipy`). */
    @type.string
    field = "";

    /** What the field is multiplied by. */
    @type.float32
    weight = 1;

}
