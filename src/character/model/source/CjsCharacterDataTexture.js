import { meta, type } from "#schema";

/**
 * One shader texture, by name: a generic area shader's default texture (`CjsCharacterDataShader`).
 *
 * Modelled on: EveSOFDataTexture (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:94-106)
 */
@meta.define({
  name: "CjsCharacterDataTexture",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "resFilePath", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataTexture
{

    /** The effect resource's name (`FresnelLookupMap`). */
    @type.string
    name = "";

    /** The texture's `res:` path. */
    @type.string
    resFilePath = "";

}
