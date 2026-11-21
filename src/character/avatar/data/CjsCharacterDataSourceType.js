import { meta, type } from "#schema";
import { CjsCharacterPdpType } from "../../formats/characterPdpType.js";

/**
 * One source type of the character library (`CjsCharacterGeneric.sourceTypes`): the record class its files read into,
 * the file shape it stores (`CjsCharacterRecord._pdpType`), and how the reader lays a file onto the record.
 *
 * Ours (no Carbon counterpart): the client's paper doll is Python.
 */
@meta.define({
  name: "CjsCharacterDataSourceType",
  members: [
    [ meta.ATTR, "name", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "className", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pdpType", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "envelope", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "generic", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "slots", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "pathOnly", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "derived", meta.READWRITE | meta.PERSIST ]
  ]
})
export class CjsCharacterDataSourceType
{

    /**
     * The file shapes a source type stores (`pdpType`): the character formats' shared `CjsCharacterPdpType`, held as
     * a class static so `type.enum` names it.
     */
    static PdpType = CjsCharacterPdpType;

    /** The source type's name (`cameras`); the library's list of its records has this name. */
    @type.string
    name = "";

    /** The record class its files read into (`CjsCharacterCamera`). */
    @type.string
    className = "";

    /** The file shape the reader sets on each record (`PdpType`). */
    @type.enum("PdpType")
    @type.uint32
    pdpType = 0;

    /** Whether the file is the record's `value` (an envelope: the record's `name` is its path). */
    @type.boolean
    envelope = false;

    /** Whether its records are the generic's, not the library's own lists. */
    @type.boolean
    generic = false;

    /** For an envelope file that is one tuple: the fields its items fill, in order. */
    @type.string.array()
    slots = [];

    /** Whether its files are only indexed by path, never read. */
    @type.boolean
    pathOnly = false;

    /** Whether its records are made by the library (a part join), not read from a file. */
    @type.boolean
    derived = false;

}
