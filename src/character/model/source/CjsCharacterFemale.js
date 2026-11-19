import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animationdata.yaml
// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * Female animation settings, retaining the authored female record.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterFemale",
  members: [
    [ meta.ATTR, "BlinkMult", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterFemale
{

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    BlinkMult = 0;

}
