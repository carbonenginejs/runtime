import { meta } from "#schema";
import { IRoot } from "#blue";
import * as CcpLog from "#logging";

/**
 * @typedef {object} CjsAvatarLibPartTypeData
 * @property {string} name The part type's name.
 * @property {string} buildKind The build kind whose Setup builds its parts.
 * @property {string} bake The bake its parts are composited into; empty for none.
 * @property {CjsAvatarLibAreaBatchData[]} areaBatches The batch rules its parts' areas take, in order.
 * @property {string} consumer The consumer group its parts' areas join; empty for none.
 * @property {Array<{ region: string, batchType: string, consumer: string }>} areaConsumers Its areas' routing, in order.
 * @property {string[]} targets The composed targets its layers bake into.
 * @property {CjsAvatarLibNamedValue[]} regions The output region (`name`) each map region (`value`) draws into.
 * @property {CjsAvatarLibNamedValue[]} channelOperations The operation (`value`) its maps of a channel (`name`) draw with.
 * @property {string} blend How its look is composed (`PartBlend`); empty for none.
 * @property {boolean} archetype Whether it is the archetype.
 * @property {boolean} weighted Whether it draws at a weight its part value sets.
 * @property {boolean} uncovered Whether its maps all draw uncovered.
 * @property {boolean} coverageClear Whether its layers first clear the generic's coverage channels.
 * @property {number[][]} defaultColors The colours of areas 1 to 3 for a part that takes no colour set.
 * @property {boolean} paletteSpecular Whether a colour set also carries specular colours it reads.
 * @property {number} projectionMode The projection mode a projected part must have to draw; 0 for none.
 * @property {string} bakeEffect The effect a projected part is baked with; empty for none.
 * @property {number[]} bakeSize The bake target's size, in pixels.
 * @property {number[]} bakeClearColor The bake target's clear colour.
 * @property {CjsAvatarLibNamedValue[]} bakeTextures The bake effect's own textures, by parameter.
 * @property {CjsAvatarLibNamedValue[]} bakeVectors The bake effect's own vector parameters, by name.
 * @property {CjsAvatarLibNamedValue[]} bakeFloats The bake effect's own float parameters, by name.
 * @property {CjsAvatarLibNamedValue[]} bakeDecalTextures The projection's path field (`value`) by parameter.
 * @property {Array<{ parameter: string, component: number, field: string, weight: number }>} bakeDecalValues How the
 *   projection's fields pack into the bake effect's Vector4 parameters.
 * @property {CjsAvatarLibNamedValue[]} bakeDecalFloats The projection's field (`value`) by float parameter.
 */

/**
 * A named row as compose reads it: a name and its value.
 * @typedef {{ name: string, value: * }} CjsAvatarLibNamedValue
 */

/**
 * @typedef {object} CjsAvatarLibAreaBatchData
 * @property {string} effect A regular expression the area effect's name must match; empty for any.
 * @property {string} batchType The area's authored batch type, a `TriBatchType` name; empty for any.
 * @property {string} drawBatchType The batch type the area is drawn in, a `TriBatchType` name.
 */

/**
 * @typedef {object} CjsAvatarLibPartData
 * @property {string} name The part's name.
 * @property {string} category Its part type.
 * @property {string} geometryResFilePath The res path of its geometry; empty for none.
 * @property {import("../../trinity/trinityCore/Tr2SkinnedModel.js").Tr2SkinnedModel|null} model Its authored model,
 *   not initialized and never changed: a build copies its meshes. Null for none.
 * @property {string} partPath Its source folder below the sex root, as a recipe names it.
 * @property {string} variation The variation it was built from; empty for the base.
 * @property {string} colorVariant The colour variant it was built with; empty for none.
 * @property {Map<string, string>} maps By role, the res path of each map it offers.
 * @property {string[]} colorSets The colour sets it takes, by name.
 * @property {number} numColorAreas How many colour areas its maps carry.
 * @property {string[]} dependants The parts it brings with it, by name.
 * @property {string} morphTarget The blend shape it shows at full weight; empty for none.
 * @property {number} soleLift How far a sole lifts the foot, in metres.
 * @property {number} solePitch How far a sole pitches the foot, in degrees.
 */

/**
 * @typedef {object} CjsAvatarLibSexData
 * @property {string} name The sex's name.
 * @property {string} skeletonResFilePath The res path of its master skeleton.
 * @property {string} skeletonName The skeleton's name its body model authors.
 * @property {Float32Array} skinScale The skin scale its body model authors.
 * @property {string[]} soleBones The bones a sole lifts and pitches.
 * @property {string[]} headSkinMeshes The generic head's face-skin meshes, by name.
 * @property {string[]} headEyeMeshes The generic head's meshes that take the composed iris material, by name.
 * @property {string[]} headLashMeshes The generic head's meshes that take the composed lash material, by name.
 * @property {Map<string, CjsAvatarLibPartTypeData>} partTypes Its part types by name.
 * @property {Map<string, CjsAvatarLibPartData>} parts Its parts by name.
 */

/**
 * @typedef {object} CjsAvatarLibColorSetData
 * @property {string} name The colour set's name.
 * @property {Float32Array[]} colors The colours of areas 1 to 3.
 * @property {Float32Array[]} specularColors The specular colours of areas 1 to 3.
 */

/**
 * The installed generic: its values (`CjsAvatarLibDataGeneric.GetValues`), the plain rows compose and the factory read.
 * @typedef {object} CjsAvatarLibGenericData
 */

/**
 * Holds the installed character library: one derived record per item, generated once when the item is installed and
 * kept by name, which the plan and the factory read. Synchronous; the async door fetches and builds library data and
 * installs it here with `SetData` or the `Update*` methods.
 *
 * As Carbon's manager, an `Update*` keys the record by the caller's name and installs it whether or not one was
 * there, warning when none was (EveSOFDataMgr.cpp:365-379). A later edit to an installed item counts once it is
 * installed again.
 *
 * Modelled on: EveSOFDataMgr (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.h:839-901)
 * `SetData`, `Update*`, `Has*Data`, `Get*Data`, and the records it generates per item (`LoadHullData`,
 * `GenerateHullData`, EveSOFDataMgr.cpp:645-668, 674), the generic's among them (`LoadGenericData`,
 * `GenerateGenericData`, EveSOFDataMgr.cpp:1875-1892). The per-sex tables are ours: Carbon's races share every hull.
 */
@meta.define({
  name: "CjsAvatarLibDataMgr",
  inherit: [ IRoot ],
  members: [
    [ meta.METHOD, "SetData", meta.WRAP ],
    [ meta.METHOD, "UpdateSex", meta.WRAP ],
    [ meta.METHOD, "UpdatePartType", meta.WRAP ],
    [ meta.METHOD, "UpdatePart", meta.WRAP ],
    [ meta.METHOD, "UpdateColorSet", meta.WRAP ],
    [ meta.METHOD, "UpdateGeneric", meta.WRAP ],
    [ meta.METHOD, "HasSexData", meta.WRAP ],
    [ meta.METHOD, "HasPartTypeData", meta.WRAP ],
    [ meta.METHOD, "HasPartData", meta.WRAP ],
    [ meta.METHOD, "HasColorSetData", meta.WRAP ]
  ]
})
export class CjsAvatarLibDataMgr extends IRoot
{

    /**
     * Each installed sex's record by name.
     * @type {Map<string, CjsAvatarLibSexData>}
     */
    _sexData = new Map();

    /**
     * Each installed colour set's record by name.
     * @type {Map<string, CjsAvatarLibColorSetData>}
     */
    _colorSetData = new Map();

    /**
     * The installed generic's record, or null before one is installed.
     * @type {CjsAvatarLibGenericData|null}
     */
    _genericData = null;

    /**
     * Installs a whole library, clearing what was installed.
     *
     * Modelled on: EveSOFDataMgr::SetData (EveSOFDataMgr.cpp:514-589)
     * @param {import("./CjsAvatarLibData.js").CjsAvatarLibData} data The library.
     * @returns {boolean} False when an item repeats a name already installed, or the library has no generic; what came
     *   before it stays installed.
     */
    SetData(data)
    {
        this._sexData.clear();
        this._colorSetData.clear();
        this._genericData = null;

        if (data.female !== null && !this._LoadSexData(data.female)) return false;
        if (data.male !== null && !this._LoadSexData(data.male)) return false;

        for (let i = 0; i < data.colorSets.length; i++)
        {
            const colorSet = data.colorSets[i];
            if (this._colorSetData.has(colorSet.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate colour set name: %s", colorSet.name);
                return false;
            }
            this._colorSetData.set(colorSet.name, CjsAvatarLibDataMgr.generateColorSetData(colorSet));
        }
        CcpLog.CCP_LOGNOTICE("Character library: loaded %d colour sets", this._colorSetData.size);

        if (!this._LoadGenericData(data))
        {
            CcpLog.CCP_LOGERR("Error loading generic data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Character library: loaded generics");
        return true;
    }

    /**
     * Installs one sex whole, replacing its part types and parts.
     *
     * Modelled on: EveSOFDataMgr::UpdateRace (EveSOFDataMgr.cpp:407-421)
     * @param {string} name The sex's name.
     * @param {import("./CjsAvatarLibDataSex.js").CjsAvatarLibDataSex} sexData The sex.
     * @returns {boolean} False when an item repeats a name.
     */
    UpdateSex(name, sexData)
    {
        if (!this._sexData.has(name))
        {
            CcpLog.CCP_LOGWARN("Sex '%s' does not exist, by doing this you will not add it to the library data just to this instance of CjsAvatarLibDataMgr", name);
        }
        this._sexData.delete(name);
        return this._LoadSexData(sexData, name);
    }

    /**
     * Installs one part type of an installed sex.
     *
     * Modelled on: EveSOFDataMgr::UpdateHull (EveSOFDataMgr.cpp:365-379)
     * @param {string} sex The sex's name.
     * @param {string} name The part type's name.
     * @param {import("./CjsAvatarLibDataPartType.js").CjsAvatarLibDataPartType} partTypeData The part type.
     * @returns {boolean} True.
     */
    UpdatePartType(sex, name, partTypeData)
    {
        const partTypes = this._sexData.get(sex).partTypes;
        if (!partTypes.has(name))
        {
            CcpLog.CCP_LOGWARN("Part type '%s' does not exist, by doing this you will not add it to the library data just to this instance of CjsAvatarLibDataMgr", name);
        }
        partTypes.set(name, CjsAvatarLibDataMgr.generatePartTypeData(partTypeData));
        return true;
    }

    /**
     * Installs one part of an installed sex.
     *
     * Modelled on: EveSOFDataMgr::UpdateHull (EveSOFDataMgr.cpp:365-379)
     * @param {string} sex The sex's name.
     * @param {string} name The part's name.
     * @param {import("./CjsAvatarLibDataPart.js").CjsAvatarLibDataPart} partData The part.
     * @returns {boolean} True.
     */
    UpdatePart(sex, name, partData)
    {
        const parts = this._sexData.get(sex).parts;
        if (!parts.has(name))
        {
            CcpLog.CCP_LOGWARN("Part '%s' does not exist, by doing this you will not add it to the library data just to this instance of CjsAvatarLibDataMgr", name);
        }
        parts.set(name, CjsAvatarLibDataMgr.generatePartData(partData));
        return true;
    }

    /**
     * Installs one colour set.
     *
     * Modelled on: EveSOFDataMgr::UpdateHull (EveSOFDataMgr.cpp:365-379)
     * @param {string} name The colour set's name.
     * @param {import("./CjsAvatarLibDataColorSet.js").CjsAvatarLibDataColorSet} colorSetData The colour set.
     * @returns {boolean} True.
     */
    UpdateColorSet(name, colorSetData)
    {
        if (!this._colorSetData.has(name))
        {
            CcpLog.CCP_LOGWARN("Colour set '%s' does not exist, by doing this you will not add it to the library data just to this instance of CjsAvatarLibDataMgr", name);
        }
        this._colorSetData.set(name, CjsAvatarLibDataMgr.generateColorSetData(colorSetData));
        return true;
    }

    /**
     * Installs the generic, replacing the one installed.
     *
     * Modelled on: EveSOFDataMgr::UpdateGeneric (EveSOFDataMgr.cpp:501-507)
     * @param {import("./CjsAvatarLibDataGeneric.js").CjsAvatarLibDataGeneric} genericData The generic.
     * @returns {boolean} True.
     */
    UpdateGeneric(genericData)
    {
        this._genericData = CjsAvatarLibDataMgr.generateGenericData(genericData);
        return true;
    }

    /**
     * Modelled on: EveSOFDataMgr::GetGenericData (EveSOFDataMgr.cpp:356-359)
     * @returns {CjsAvatarLibGenericData|null} The installed generic's record, or null before one is installed.
     */
    GetGenericData()
    {
        return this._genericData;
    }

    /**
     * @param {string} name The sex's name.
     * @returns {boolean} Whether the sex is installed.
     */
    HasSexData(name)
    {
        return this._sexData.has(name);
    }

    /**
     * @param {string} name The sex's name.
     * @returns {CjsAvatarLibSexData|null} Its record, or null when it is not installed.
     */
    GetSexData(name)
    {
        return this._sexData.get(name) ?? null;
    }

    /**
     * @param {string} sex The sex's name.
     * @param {string} name The part type's name.
     * @returns {boolean} Whether the sex is installed with that part type.
     */
    HasPartTypeData(sex, name)
    {
        const sexData = this._sexData.get(sex);
        return sexData !== undefined && sexData.partTypes.has(name);
    }

    /**
     * @param {string} sex The sex's name.
     * @param {string} name The part type's name.
     * @returns {CjsAvatarLibPartTypeData|null} Its record, or null when it is not installed.
     */
    GetPartTypeData(sex, name)
    {
        const sexData = this._sexData.get(sex);
        return sexData === undefined ? null : sexData.partTypes.get(name) ?? null;
    }

    /**
     * @param {string} sex The sex's name.
     * @param {string} name The part's name.
     * @returns {boolean} Whether the sex is installed with that part.
     */
    HasPartData(sex, name)
    {
        const sexData = this._sexData.get(sex);
        return sexData !== undefined && sexData.parts.has(name);
    }

    /**
     * @param {string} sex The sex's name.
     * @param {string} name The part's name.
     * @returns {CjsAvatarLibPartData|null} Its record, or null when it is not installed.
     */
    GetPartData(sex, name)
    {
        const sexData = this._sexData.get(sex);
        return sexData === undefined ? null : sexData.parts.get(name) ?? null;
    }

    /**
     * @param {string} name The colour set's name.
     * @returns {boolean} Whether the colour set is installed.
     */
    HasColorSetData(name)
    {
        return this._colorSetData.has(name);
    }

    /**
     * @param {string} name The colour set's name.
     * @returns {CjsAvatarLibColorSetData|null} Its record, or null when it is not installed.
     */
    GetColorSetData(name)
    {
        return this._colorSetData.get(name) ?? null;
    }

    /**
     * Generates a sex's record, with its part types and parts, and installs it.
     *
     * Modelled on: EveSOFDataMgr::LoadHullData (EveSOFDataMgr.cpp:645-668)
     * @param {import("./CjsAvatarLibDataSex.js").CjsAvatarLibDataSex} sexData The sex.
     * @param {string} [name] The name to key it by; its own by default.
     * @returns {boolean} False when it or an item repeats a name; nothing of the sex is installed then.
     */
    _LoadSexData(sexData, name = sexData.name)
    {
        if (this._sexData.has(name))
        {
            CcpLog.CCP_LOGERR("Found a duplicate sex name: %s", name);
            return false;
        }

        const partTypes = new Map();
        for (let i = 0; i < sexData.partTypes.length; i++)
        {
            const partType = sexData.partTypes[i];
            if (partTypes.has(partType.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate part type name: %s", partType.name);
                return false;
            }
            partTypes.set(partType.name, CjsAvatarLibDataMgr.generatePartTypeData(partType));
        }

        const parts = new Map();
        for (let i = 0; i < sexData.parts.length; i++)
        {
            const part = sexData.parts[i];
            if (parts.has(part.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate part name: %s", part.name);
                return false;
            }
            parts.set(part.name, CjsAvatarLibDataMgr.generatePartData(part));
        }

        this._sexData.set(name, {
            name,
            skeletonResFilePath: sexData.skeletonResFilePath,
            skeletonName: sexData.skeletonName,
            skinScale: Float32Array.from(sexData.skinScale),
            soleBones: sexData.soleBones.slice(),
            headSkinMeshes: sexData.headSkinMeshes.slice(),
            headEyeMeshes: sexData.headEyeMeshes.slice(),
            headLashMeshes: sexData.headLashMeshes.slice(),
            partTypes,
            parts
        });
        CcpLog.CCP_LOGNOTICE("Character library: loaded %s, %d part types, %d parts", name, partTypes.size, parts.size);
        return true;
    }

    /**
     * Generates the library's generic record and installs it.
     *
     * Modelled on: EveSOFDataMgr::LoadGenericData (EveSOFDataMgr.cpp:1875-1885)
     * @param {import("./CjsAvatarLibData.js").CjsAvatarLibData} data The library.
     * @returns {boolean} False when the library has no generic.
     */
    _LoadGenericData(data)
    {
        if (data.generic === null) return false;

        this._genericData = CjsAvatarLibDataMgr.generateGenericData(data.generic);
        return true;
    }

    /**
     * Generates the generic's record: its values, which copy every row, so a later edit to the generic counts once it
     * is installed again.
     *
     * Modelled on: EveSOFDataMgr::GenerateGenericData (EveSOFDataMgr.cpp:1892)
     * @param {import("./CjsAvatarLibDataGeneric.js").CjsAvatarLibDataGeneric} generic The generic.
     * @returns {CjsAvatarLibGenericData} Its record.
     */
    static generateGenericData(generic)
    {
        return generic.GetValues({ skipGUIDs: true });
    }

    /**
     * Generates a part type's record.
     *
     * Modelled on: EveSOFDataMgr::GenerateHullData (EveSOFDataMgr.cpp:674)
     * @param {import("./CjsAvatarLibDataPartType.js").CjsAvatarLibDataPartType} partType The part type.
     * @returns {CjsAvatarLibPartTypeData} Its record.
     */
    static generatePartTypeData(partType)
    {
        const areaBatches = [];
        for (let i = 0; i < partType.areaBatches.length; i++)
        {
            const row = partType.areaBatches[i];
            areaBatches.push({ effect: row.effect, batchType: row.batchType, drawBatchType: row.drawBatchType });
        }
        const areaConsumers = [];
        for (let i = 0; i < partType.areaConsumers.length; i++)
        {
            const row = partType.areaConsumers[i];
            areaConsumers.push({ region: row.region, batchType: row.batchType, consumer: row.consumer });
        }
        const bakeDecalValues = [];
        for (let i = 0; i < partType.bakeDecalValues.length; i++)
        {
            const row = partType.bakeDecalValues[i];
            bakeDecalValues.push({ parameter: row.parameter, component: row.component, field: row.field, weight: row.weight });
        }
        const named = CjsAvatarLibDataMgr.namedValues;

        return {
            name: partType.name, buildKind: partType.buildKind, bake: partType.bake, areaBatches,
            consumer: partType.consumer, areaConsumers,
            targets: partType.targets.slice(), regions: named(partType.regions), channelOperations: named(partType.channelOperations),
            blend: partType.blend, archetype: partType.archetype, weighted: partType.weighted, uncovered: partType.uncovered,
            coverageClear: partType.coverageClear, defaultColors: partType.defaultColors.map(color => Array.from(color)),
            paletteSpecular: partType.paletteSpecular, projectionMode: partType.projectionMode,
            bakeEffect: partType.bakeEffect, bakeSize: Array.from(partType.bakeSize), bakeClearColor: Array.from(partType.bakeClearColor),
            bakeTextures: named(partType.bakeTextures), bakeVectors: named(partType.bakeVectors), bakeFloats: named(partType.bakeFloats),
            bakeDecalTextures: named(partType.bakeDecalTextures), bakeDecalValues, bakeDecalFloats: named(partType.bakeDecalFloats)
        };
    }

    /**
     * Copies a list of named rows (`CjsDataString`, `CjsDataFloat`, `CjsDataVector4`) into plain rows; a vector value
     * is copied.
     *
     * @param {Array<{ name: string, value: * }>} list The rows.
     * @returns {CjsAvatarLibNamedValue[]} The plain rows.
     */
    static namedValues(list)
    {
        const out = [];
        for (let i = 0; i < list.length; i++)
        {
            const value = list[i].value;
            out.push({ name: list[i].name, value: typeof value === "object" ? Array.from(value) : value });
        }
        return out;
    }

    /**
     * Generates a part's record. Measured facts are fields the library builder wrote, copied here as Carbon copies
     * `m_boundingSphere` (EveSOFDataMgr.cpp:679).
     *
     * Modelled on: EveSOFDataMgr::GenerateHullData (EveSOFDataMgr.cpp:674)
     * @param {import("./CjsAvatarLibDataPart.js").CjsAvatarLibDataPart} part The part.
     * @returns {CjsAvatarLibPartData} Its record.
     */
    static generatePartData(part)
    {
        const maps = new Map();
        for (let i = 0; i < part.maps.length; i++) maps.set(part.maps[i].name, part.maps[i].resFilePath);

        return {
            name: part.name,
            category: part.category,
            geometryResFilePath: part.geometryResFilePath,
            model: part.model,
            partPath: part.partPath,
            variation: part.variation,
            colorVariant: part.colorVariant,
            maps,
            colorSets: part.colorSets.slice(),
            numColorAreas: part.numColorAreas,
            dependants: part.dependants.slice(),
            morphTarget: part.morphTarget,
            soleLift: part.soleLift,
            solePitch: part.solePitch
        };
    }

    /**
     * Generates a colour set's record.
     *
     * Modelled on: EveSOFDataMgr::GenerateFactionData (EveSOFDataMgr.cpp:1266)
     * @param {import("./CjsAvatarLibDataColorSet.js").CjsAvatarLibDataColorSet} colorSet The colour set.
     * @returns {CjsAvatarLibColorSetData} Its record.
     */
    static generateColorSetData(colorSet)
    {
        const colors = [], specularColors = [];
        for (let i = 0; i < colorSet.colors.length; i++) colors.push(Float32Array.from(colorSet.colors[i]));
        for (let i = 0; i < colorSet.specularColors.length; i++) specularColors.push(Float32Array.from(colorSet.specularColors[i]));
        return { name: colorSet.name, colors, specularColors };
    }

}
