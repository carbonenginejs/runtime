import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * The entry an area draws in place of a shipped effect when its character is handed scene inputs that effect was not
 * written for: by the shipped effect path, the entry an area draws, and the entry an area in its mesh's transparent
 * list draws. The generic holds these rows in `v5Effects`; the factory's area effect setup reads them.
 *
 * Ours: Carbon's characters take no scene inputs.
 * Its shape is Carbon's SOF data row: an `IRoot` class per row type, held in a list of the data and copied by the
 * manager into a plain record (`EveSOFDataGenericString`, trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:63-74).
 */
@meta.define({
  name: "CjsAvatarLibDataSceneEffect",
  inherit: [ IRoot ],
  members: [
    [ meta.ATTR, "effect", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "entry", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "transparentEntry", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsAvatarLibDataSceneEffect extends IRoot
{

    /** The shipped effect path an area draws, normalised as a res path. */
    @type.string
    effect = "";

    /** The entry an area draws in its place, outside its mesh's transparent list. */
    @type.string
    entry = "";

    /** The entry an area in its mesh's transparent list draws in its place. */
    @type.string
    transparentEntry = "";

}
