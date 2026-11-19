import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animationdata.yaml
// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * One named animation-data record.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterAnimationDataEntry",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "female", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "male", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterAnimationDataEntry
{

    /** The entry name, its key in the file. */
    @type.string
    name = "";

    /** Authored female settings. */
    @type.object.ref("CjsCharacterFemale")
    female = null;

    /** Authored male settings. */
    @type.object.ref("CjsCharacterMale")
    male = null;

}
