import { meta, type } from "#schema";

// Discovery: organization docs, research/character-data-map/discovery/animationdata.yaml
// Resource pattern: res:/graphics/character/global/facesetup/*

/**
 * Male animation settings, kept separate from the female record.
 * Storage defaults initialize empty records; they are not inferred authored defaults.
 */
@meta.define({
  name: "CjsCharacterMale",
  members: [
    [ meta.ATTR, "BlinkMult", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterMale
{

    /** Authored numeric value, retained at JavaScript number precision. */
    @type.float64
    BlinkMult = 0;

}
