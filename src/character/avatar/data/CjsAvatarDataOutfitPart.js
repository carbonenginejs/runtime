import { meta, type } from "#schema";

/**
 * One part type a random outfit dresses, as data: its name and the chance it is worn. The generic holds them in the
 * order they are picked (`CjsAvatarDataGeneric.outfitParts`); a part type it does not name is left as it is.
 *
 * Ours (extensions register): Graphene's `OUTFIT` (`TrinityCharacter.js:184-191`, read by `RandomizeOutfit` at
 * :366-386), moved into data. The paper doll is ours; the client's is Python.
 */
@meta.define({
    name: "CjsAvatarDataOutfitPart",
    members: [
        [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
        [ meta.ATTR, "chance", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarDataOutfitPart
{

    /** The part type's name (`topMiddle`). */
    @type.string
    name = "";

    /** The chance, 0 to 1, that the outfit wears it. */
    @type.float32
    chance = 1;

}
