import { meta, type } from "#schema";

/**
 * One row of the consumer binding table, as data: the composed output a group of built areas samples through one of
 * their texture parameters. The build classes name each group of areas they build (`CjsAvatarBuildBody.consumers`; a
 * part type's `consumer` or `areaConsumers`; a mesh dependant's path); once the doll is composed, each row binds its
 * output to that parameter of every area effect of its group that has the parameter (`CjsAvatarBuildLayer.bind`). An
 * output no group the doll holds samples is not composed.
 *
 * Ours (extensions register): the old consumer lists, handed to each composer in code (Graphene
 * `TrinityCharacter.js:1474-1503, 1517, 1548, 1572-1573, 1588-1590, 1600`; `CjsPaperDollSkinComposer.js:120`,
 * `CjsPaperDollSurfaceComposer.js:81`, `CjsPaperDollEyesComposer.js:95`), moved into data. Carbon ships no paper doll;
 * the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataBinding",
    members: [
        [ meta.ATTR, "consumer", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "parameter", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "output", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataBinding
{

    /** The group of built areas that samples the output (`bodyCarriers`, `headSkinMeshes`, `garment`, ...). */
    @type.string
    consumer = "";

    /** The texture parameter of each area effect the output binds to (`DiffuseMap`). */
    @type.string
    parameter = "";

    /** The composed output's name (`CjsAvatarDataOutput.name`). */
    @type.string
    output = "";

}
