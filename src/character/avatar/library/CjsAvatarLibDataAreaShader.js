import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsDataPath } from "../../../global/data/CjsDataPath.js";
import { CjsDataVector4 } from "../../../global/data/CjsDataVector4.js";
import { CjsAvatarLibDataAreaShaderRule } from "./CjsAvatarLibDataAreaShaderRule.js";

/**
 * One area shader's generic data: the textures and parameters every area drawn with it starts from, and the rules
 * that set more on some of its areas. The generic holds these in `areaShaders`, keyed by `shader`; the factory's area
 * effect setup resolves each area from them.
 *
 * Modelled on: EveSOFDataGenericShader (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2224-2246)
 * Carbon's `m_transparencyTextureName` and `m_doGenerateDepthArea` serve the SOF's depth areas and `m_parameters`
 * filters a hull's parameters (EveSOF.cpp:820-827); a character has none of these, so they are not kept.
 */
@meta.define({
  name: "CjsAvatarLibDataAreaShader",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "shader", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultTextures", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "defaultParameters", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "rules", meta.READ | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataAreaShader extends IRoot
{

    /** The shader's file name, lowercase (`skinnedavatarbrdflinear.fx`), by which areas find it. */
    @type.string
    shader = "";

    /** The textures an area starts from, each filling only a slot the area leaves empty. */
    @type.list("CjsDataPath")
    defaultTextures = new BlueList();

    /**
     * The parameters an area starts from, each set as a Vector4 parameter; a one-component constant takes the first
     * value, as Carbon's `AddParameterFloat` stores a float in every component.
     */
    @type.list("CjsDataVector4")
    defaultParameters = new BlueList();

    /** The rules that set more parameters on some of its areas, in order. */
    @type.list("CjsAvatarLibDataAreaShaderRule")
    rules = new BlueList();

}
