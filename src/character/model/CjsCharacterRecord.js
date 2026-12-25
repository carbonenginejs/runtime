import { meta, type } from "#schema";
import { ICjsGraphRoot } from "#exposure/graph/ICjsGraphRoot";

/**
 * Base for one character library item: a record read from a file, or a part folder's join the catalogue makes
 * (`CjsAvatarDataMgr`). `_pdpID` and `_pdpType` travel with the item through its values, so a copy handed out can
 * be matched back to its item and written in the shape it was read from. Both are read-only to callers: a reader or
 * the part join sets `_pdpType`, and the catalogue sets `_pdpID` as it reads the item (the avatar factory also tags
 * a recipe it reads).
 */
@meta.define({
  name: "CjsCharacterRecord",
  members: [
    [ meta.ATTR, "_pdpID", meta.READ | meta.PERSIST ],
    [ meta.ATTR, "_pdpType", meta.READ | meta.PERSIST ]
  ]
})
export class CjsCharacterRecord extends ICjsGraphRoot
{

    /**
     * The item's library ID: opaque outside the catalogue; never parse it. The catalogue sets it as it reads the item
     * (`CjsAvatarDataMgr.loadRecord`): today its `res:` path (a part's folder). Were it to become a graphic ID, the
     * catalogue would keep the path in a member of its own.
     */
    @type.string
    _pdpID = "";

    /**
     * The file shape the reader read the item from (`CjsCharacterPdpType`; `NONE` for an item no reader made).
     */
    @type.uint32
    _pdpType = 0;

}
