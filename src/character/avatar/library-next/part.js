import { blueEnums } from "#enums/CjsBlueEnumRegistry";

/** Stable identifiers assigned by the character catalogue; engine code passes these values without branching. */
export const Part = Object.freeze({
    TOP_OUTER: 1,
    EARS_LOW: 3,
    HAIR: 4,
    EYES: 5,
    LIPSTICK: 6,
    BLUSH: 7,
    EYESHADOW: 8,
    OUTER: 9,
    FRECKLES: 10,
    NOSE: 11,
    LIPS: 12,
    AGING: 13,
    BEARD: 14,
    EYELINER: 15,
    EYELASHES: 16,
    EARS_HIGH: 17,
    EYEBROWS: 18,
    GLASSES: 19,
    FEET: 20,
    SCARRING: 21,
    BOTTOM_OUTER: 22,
    TOP_MIDDLE: 23,
    SCARS: 24,
    BROW: 25,
    PIERCINGS: 26,
    TATTOO: 27,
    ARCHETYPE: 28,
    CHIN: 29,
    TOP_UNDERWEAR: 30,
    BOTTOM_UNDERWEAR: 31,
    BOTTOM_MIDDLE: 32,
    SKIN: 33,
    ARM_RIGHT: 34,
    ARM_LEFT: 35,
    AUGMENTATIONS: 36,
    BODY_AUGMENTATION: 37,
    MASK: 38,
    EARS: 39
});

blueEnums.Create("CjsAvatarNextPartData.Part", Part, {
    members: Object.entries(Part).map(([ name, value ]) => ({ name, value }))
});
