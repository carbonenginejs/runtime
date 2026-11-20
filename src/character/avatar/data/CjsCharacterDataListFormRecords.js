import { meta, type } from "#schema";
import { CjsCharacterDataListForm } from "./CjsCharacterDataListForm.js";
import "./CjsCharacterDataTupleShape.js";

/**
 * A list form whose file key becomes a list of records (`ReadRecordList`): with `keyed` the file holds a mapping and
 * each key fills that field; without it the file holds a list. Each value fills its record by `tuple` (fields by
 * position) or `tupleByLength` (fields by the tuple's length, `rest` taking the trailing items), else whole into the
 * `value` field, else, a mapping, field by field.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataListFormRecords",
  members: [
    [ meta.ATTR, "keyed", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "value", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "tuple", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "tupleByLength", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "rest", meta.READWRITE | meta.PERSIST ]
  ],
  chainTo: CjsCharacterDataListForm
})
export class CjsCharacterDataListFormRecords extends CjsCharacterDataListForm
{

    /** The field a mapping's key fills, or "" for a file that holds a list. */
    @type.string
    keyed = "";

    /** The field a whole value fills, or "" for none. */
    @type.string
    value = "";

    /** The fields a tuple value fills by position, or none. */
    @type.string.array()
    tuple = [];

    /** The fields a tuple value fills by its length, where the file mixes shapes, or none. */
    @type.object.embed.array("CjsCharacterDataTupleShape")
    tupleByLength = [];

    /** The field the trailing items of a tuple fill as one list, or "" for none. */
    @type.string
    rest = "";

}
