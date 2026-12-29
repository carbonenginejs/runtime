import { meta } from "#schema";

/**
 * A short-lived edit session on an avatar: it holds the avatar and the character door, and each edit changes the
 * avatar's part data (`CjsAvatar.partData`), has the door install what the changed part data names
 * (`EnsurePartData`, the one async step), then plans it and builds the difference into the shown avatar
 * (`CjsAvatarLibFactory.CreatePlan`, `BuildDifference`): the slots the edit changes are built beside the drawn ones and
 * swapped in once good. A scale is written to the avatar's transform, with no build.
 *
 * Modelled on: EveModularObjectModifier (trinity/trinity/Eve/SpaceObject/Children/EveModularObjectModifier.h:15-62)
 * Created on an object and the factory it was built with; `AddHull` builds a part into the object through the factory
 * (`EveSOF::BuildChild`, EveModularObjectModifier.cpp:94-99) and `Remove` takes one out (:148-176), each edit at once.
 */
export class CjsAvatarModifier
{

    /** @type {import("../CjsAvatar.js").CjsAvatar|null} The avatar edited. */
    _avatar = null;

    /** @type {object|null} The character door the avatar was built with: `EnsurePartData` and its `factory`. */
    _door = null;

    /**
     * Starts the session on an avatar and the door it was built with.
     *
     * Carbon: EveModularObjectModifier::Create (EveModularObjectModifier.h:22)
     * @param {import("../CjsAvatar.js").CjsAvatar} avatar The avatar, built by the door's factory.
     * @param {object} door The character door.
     * @returns {void}
     */
    Create(avatar, door)
    {
        this._avatar = avatar;
        this._door = door;
    }

    /**
     * Wears a part: the part data's entry for its part type is replaced by this one, or added; then the edit is built
     * (`_Apply`).
     *
     * Modelled on: EveModularObjectModifier::AddHull (EveModularObjectModifier.cpp:94-99)
     * @param {import("./CjsAvatarPartDataEntry.js").CjsAvatarPartDataEntry} entry The part's entry.
     * @returns {Promise<boolean>} Whether the edited part data planned and its difference was built.
     */
    async SetPart(entry)
    {
        const parts = this._avatar.partData.parts, index = parts.findIndex(part => part.category === entry.category);
        if (index === -1) parts.Append(entry);
        else parts.Replace(index, entry);
        return this._Apply();
    }

    /**
     * Takes a part type's part off; then the edit is built (`_Apply`).
     *
     * Modelled on: EveModularObjectModifier::Remove (EveModularObjectModifier.cpp:148-176)
     * @param {string} category The part type.
     * @returns {Promise<boolean>} Whether a part of that type was worn, and the edit planned and built; false, with nothing
     *   changed, when none was worn.
     */
    async RemovePart(category)
    {
        const parts = this._avatar.partData.parts, index = parts.findIndex(part => part.category === category);
        if (index === -1) return false;
        parts.Remove(index);
        return this._Apply();
    }

    /**
     * Sets the avatar's uniform scale: the part data's, and the avatar's transform (`CjsAvatarLibFactory.SetupScale`),
     * with no build.
     *
     * Modelled on: EveModularObjectModifier::SetTransform (EveModularObjectModifier.cpp:180)
     * @param {number} scale The scale.
     * @returns {void}
     */
    SetScale(scale)
    {
        this._avatar.partData.scale = scale;
        this._door.factory.SetupScale(this._avatar, scale);
    }

    /**
     * Builds the edited part data into the avatar: the door installs what it names, the factory plans it for the
     * avatar's scene inputs and builds the difference beside what the avatar draws.
     *
     * @returns {Promise<boolean>} Whether the part data planned; false when it is not valid, nothing built.
     */
    async _Apply()
    {
        const partData = this._avatar.partData, factory = this._door.factory;
        await this._door.EnsurePartData(partData);
        const plan = factory.CreatePlan(partData, this._avatar.sceneInputs);
        if (plan === null) return false;
        factory.BuildDifference(this._avatar, plan);
        return true;
    }

}

meta.define(CjsAvatarModifier, { name: "CjsAvatarModifier" });
