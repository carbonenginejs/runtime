import { meta, type } from "#schema";
import { IRoot, BlueList } from "#blue";
import { CjsAvatarNextPartDataPatternListEntry } from "./CjsAvatarNextPartDataPatternListEntry.js";
import { copyItem, itemFromValues } from "./copyItem.js";

/**
 * The pattern listing and its copy-returning lookups.
 * Modelled on: EveSOFDataHullPlaneSet (trinity/trinity/Eve/SpaceObjectFactory/EveSOFData.h:700-730)
 * Lookups on the list are ours; Carbon keeps its kind-specific lookups on EveSOFDataMgr.
 */
@meta.define({
    name: "CjsAvatarNextPartDataPatternList",
    inherit: [ IRoot ],
    members: [
        [ meta.ATTR, "listing", meta.READWRITE | meta.PERSIST ]
    ]
})
export class CjsAvatarNextPartDataPatternList extends IRoot
{
    /** The available items, in listing order. */
    @type.list("CjsAvatarNextPartDataPatternListEntry")
    listing = new BlueList();

    /** The manager which builds lazy items; installed by its SetData. */
    _dataMgr = null;

    /**
     * Installs the manager for lazy reads.
     * @param {CjsAvatarNextDataMgr} dataMgr The manager owning this library.
     * @returns {void}
     */
    SetDataMgr(dataMgr)
    {
        this._dataMgr = dataMgr;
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
     * @returns {Promise<CjsAvatarNextPartDataPattern>} An independent item.
     */
    async Fetch(name)
    {
        const entry = this._Get(name);
        if (entry.item === null) entry.item = await this._dataMgr.BuildItem("CjsAvatarNextPartDataPattern", entry);
        return copyItem(entry.item);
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
        const entry = new CjsAvatarNextPartDataPatternListEntry();
        entry.name = name;
        entry.item = itemFromValues("CjsAvatarNextPartDataPattern", values);
        entry.item.name = entry.name;
        entry.item = copyItem(entry.item);
        this.listing.push(entry);
    }

    /**
     * Replaces an existing listed item's data with an independent copy.
     * @param {string} name The existing listed name.
     * @param {CjsAvatarNextPartDataPattern} item An edited item returned by Fetch.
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
     * @returns {CjsAvatarNextPartDataPatternListEntry|null} The row, or null when absent.
     */
    _Find(name)
    {
        return this.listing.find(entry => entry.name === name) ?? null;
    }

    /**
     * Finds a required listing row.
     * @param {string} name The listed name.
     * @returns {CjsAvatarNextPartDataPatternListEntry} The required row; throws when absent.
     */
    _Get(name)
    {
        const entry = this._Find(name);
        if (entry === null) throw new Error("No entry: " + name);
        return entry;
    }
}
