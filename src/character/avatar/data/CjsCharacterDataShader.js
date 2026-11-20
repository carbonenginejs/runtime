import { meta, type } from "#schema";
import "./CjsCharacterDataString.js";
import "./CjsCharacterDataParameter.js";
import "./CjsCharacterDataTexture.js";
import "./CjsCharacterDataShaderRule.js";

/**
 * One area shader's generic data: the parameters it takes, the textures and parameters every area drawn with it
 * starts from, and the rules that set more on some of its areas. The generic holds these in `areaShaders`; the
 * shipped defaults are `avatar/data/defaults/generic.js`.
 *
 * Modelled on: EveSOFDataGenericShader (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2224-2247)
 * Carbon's `m_transparencyTextureName` and `m_doGenerateDepthArea` serve the SOF's depth areas, which the paper doll
 * has none of, so they are not kept. `rules` is ours (`CjsCharacterDataShaderRule`).
 */
@meta.define({
  name: "CjsCharacterDataShader",
  members: [
    [ meta.ATTR, "shader", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultTextures", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "defaultParameters", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rules", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataShader
{

    /** The shader's file name, lowercase (`skinnedavatarbrdflinear.fx`), by which areas find it. */
    @type.string
    shader = "";

    /**
     * Every parameter the shader takes. Kept for Carbon's shape: Carbon filters the hull's parameters by it
     * (EveSOF.cpp:820-827), which the paper doll has none of, so nothing reads it. Each is one string record, as
     * Carbon holds `EveSOFDataGenericString` records (EveSOFData.h:2241).
     */
    @type.list("CjsCharacterDataString")
    parameters = [];

    /** The textures an area starts from, each filling only a slot the area leaves empty. */
    @type.list("CjsCharacterDataTexture")
    defaultTextures = [];

    /** The parameters an area starts from. */
    @type.list("CjsCharacterDataParameter")
    defaultParameters = [];

    /** The rules that set more parameters on some of its areas. */
    @type.list("CjsCharacterDataShaderRule")
    rules = [];

}
