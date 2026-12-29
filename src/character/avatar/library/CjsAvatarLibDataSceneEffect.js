import { meta, type } from "#schema";
import { IRoot } from "#blue";

/**
 * The entry an area draws in place of a shipped effect when its character is handed scene inputs that effect was not
 * written for: by the shipped effect path, the entry an area draws, and the entry an area in its mesh's transparent
 * list draws. The generic holds these rows in `v5Effects`; the factory's area effect setup reads them.
 *
 * Modelled on: EveSOFDataGenericVariant (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:2295-2313)
 * A generic row naming what an area takes, with its transparent form.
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
