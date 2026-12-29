import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * One row of the output binding table: the composed output a group of built areas samples through one of their
 * texture parameters. Once the doll is composed, each row binds its output to that parameter of every area effect of
 * its group that has the parameter. The generic holds the rows (`CjsAvatarLibDataGeneric.outputBindings`).
 *
 * Ours: Carbon binds no composed outputs.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataBinding",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "output", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataBinding extends IRoot
{

    /** The group of built areas that samples the output (`bodyCarriers`, `headSkinMeshes`, `garment`, ...). */
    @type.string
    consumer = "";

    /** The texture parameter of each area effect the output binds to (`DiffuseMap`). */
    @type.string
    parameter = "";

    /** The composed output's name (`CjsAvatarLibDataOutput.name`). */
    @type.string
    output = "";

}
