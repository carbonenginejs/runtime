import { meta, type } from "#schema";

/**
 * The fields one tuple length fills, where a file mixes tuple shapes under one key (a face mapping's four- and
 * seven-slot tuples; `CjsCharacterDataListFormRecords.tupleByLength`).
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataTupleShape",
  members: [
    [ meta.ATTR, "length", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "fields", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataTupleShape
{

    /** The tuple's length. */
    @type.uint32
    length = 0;

    /** The fields its leading items fill, in order. */
    @type.string.array()
    fields = [];

}
