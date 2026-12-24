import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarNextPartDataListEntry } from "./CjsAvatarNextPartDataListEntry.js";
import { copyItem, itemFromValues } from "./copyItem.js";

/**
 * The part listing and its copy-returning lookups.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 * Lookups on the list are ours; Carbon keeps its kind-specific lookups on EveSOFDataMgr.
 */
@meta.define({
    name: "CjsAvatarNextPartDataList",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "itemClass", meta.READ ],
        [ meta.ATTR, "listing", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataList extends IRoot
{
    /** The registered item class built by Create. */
    @type.string
    itemClass = "CjsAvatarNextPartDataItem";

    /** The available items, in listing order. */
    @type.list("CjsAvatarNextPartDataListEntry")
    listing = new BlueList();

    /** The manager which builds lazy items; installed by its SetData. */
    _dataMgr = null;

    /** Runtime-only sex owner, installed by the manager. */
    _owner = null;

    /**
     * Installs the manager for lazy reads.
     * @param {CjsAvatarNextDataMgr} dataMgr The manager owning this library.
     * @param {CjsAvatarNextLibrarySex} owner The sex owning these items.
     * @returns {void}
     */
    SetDataMgr(dataMgr, owner)
    {
        this._dataMgr = dataMgr;
        this._owner = owner;
    }

    /**
     * Answers from the listing, without loading an item.
     * @param {string} name The listed name.
     * @returns {boolean} Whether the name is listed.
     */
    Has(name)
    {
        return this._Find(name) !== null;
    }

    /**
     * Returns listed names in their stored order.
     * @returns {string[]} The listed names.
     */
    ListNames()
    {
        const names = [];
        for (const entry of this.listing)
        {
            names.push(entry.name);
        }
        return names;
    }

    /**
     * Returns an independent item of its own class, building a lazy entry first.
     * @param {string} name The listed name.
     * @returns {Promise<CjsAvatarNextPartDataItem|null>} An independent item, or null when its failure rule skips it.
     */
    async Fetch(name)
    {
        const entry = this._Get(name);
        if (entry.item === null) entry.item = await this._dataMgr.BuildItem(this.itemClass, entry, this, this._owner);
        return entry.item === null ? null : copyItem(entry.item);
    }

    /**
     * Stores a new item copied from values; refuses an existing listed name.
     * @param {string} name The new listed name.
     * @param {object} values Plain item values.
     * @returns {void}
     */
    Create(name, values = {})
    {
        if (this.Has(name)) throw new Error("An entry already exists: " + name);
        const entry = new CjsAvatarNextPartDataListEntry();
        entry.name = name;
        entry.item = itemFromValues(this.itemClass, values);
        entry.item.name = entry.name;
        entry.item = copyItem(entry.item);
        this.listing.push(entry);
    }

    /**
     * Replaces an existing listed item's data with an independent copy.
     * @param {string} name The existing listed name.
     * @param {CjsAvatarNextPartDataItem} item An edited item returned by Fetch.
     * @returns {void}
     */
    Set(name, item)
    {
        const entry = this._Get(name);
        entry.item = copyItem(item);
        entry.item.name = entry.name;
    }

    /**
     * Removes one listed item and its data.
     * @param {string} name The listed name to remove.
     * @returns {void}
     */
    Remove(name)
    {
        this.listing.Remove(this.listing.FindKey(this._Get(name)));
    }

    /**
     * Finds a listing row, or null.
     * @param {string} name The listed name.
     * @returns {CjsAvatarNextPartDataListEntry|null} The row, or null when absent.
     */
    _Find(name)
    {
        return this.listing.find(entry => entry.name === name) ?? null;
    }

    /**
     * Finds a required listing row.
     * @param {string} name The listed name.
     * @returns {CjsAvatarNextPartDataListEntry} The required row; throws when absent.
     */
    _Get(name)
    {
        const entry = this._Find(name);
        if (entry === null) throw new Error("No entry: " + name);
        return entry;
    }
}
