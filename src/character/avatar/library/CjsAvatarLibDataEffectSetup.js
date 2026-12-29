import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataPath } from "../../../global/data/CjsDataPath.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";

/**
 * The setup an area takes when it draws another effect in place of the one it authors (the generic's `bodyEffects`,
 * `garmentEffects`, `meshDependantEffects`): the textures and Vector4 parameters, by name, set over what the area
 * authors, keyed by the effect path it then draws. The generic holds these rows in `swapEffectSetups`.
 *
 * Modelled on: EveSOFDataGenericShader (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2224-2246)
 * A generic row holding the default textures and parameters a shader takes, keyed by its path.
 */
@meta.define({
  name: "CjsAvatarLibDataEffectSetup",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "textures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataEffectSetup extends IRoot
{

    /** The effect path a swapped area draws, normalised as a res path. */
    @type.string
    effect = "";

    /** The textures set on the effect, by name and path, each replacing a binding of its name. */
    @type.list("CjsDataPath")
    textures = new BlueList();

    /** The Vector4 parameters set on the effect, each replacing the authored value of its name. */
    @type.list("CjsDataVector4")
    parameters = new BlueList();

}
