import { meta } from "#schema";
import { IRoot } from "#blue";
import * as CcpLog from "#logging";

/**
 * @typedef {object} CjsAvatarLibPartTypeData
 * @property {string} name The part type's name.
 * @property {string} partCategory The folder below the sex root its parts' items live in, in lower case.
 * @property {boolean} carrier Whether a worn part of this type dresses the brow carrier.
 * @property {string} buildKind The build kind whose Setup builds its parts.
 * @property {string} bake The bake its parts are composited into; empty for none.
 * @property {CjsAvatarLibAreaBatchData[]} areaBatches The batch rules its parts' areas take, in order.
 * @property {string} maps How its parts' maps are read (`composed`, `variation`, `name`, `garment`, `accessory`).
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
 * @property {Map<string, string[]>} mapTiers By role, the other sizes each map ships at (`CjsAvatarLibDataMap.tiers`).
 * @property {string[]} colorSets The colour sets it takes, by name.
 * @property {number} numColorAreas How many colour areas its maps carry.
 * @property {string[]} dependants The parts it brings with it, by name.
 * @property {string} morphTarget The blend shape it shows at full weight; empty for none.
 * @property {object|null} projectedDecal Its projection's values (`CjsProjectedDecal`), or null for none.
 * @property {CjsAvatarLibUtilityShapeData[]} utilityRequests The utility shapes it requests, in order.
 * @property {CjsAvatarLibUtilityShapeData[]} utilityOcclusions The utility shapes it occludes.
 * @property {CjsAvatarLibUtilityShapeData[]} dependantUtilityRequests The utility shapes its dependants request.
 * @property {CjsAvatarLibUtilityShapeData[]} dependantUtilityOcclusions The utility shapes its dependants occlude.
 * @property {CjsAvatarLibMapRole[]} roles Its maps decoded against the generic's texture roles, in the order of its
 *   maps; empty before a generic is installed.
 * @property {number} soleLift How far a sole lifts the foot, in metres.
 * @property {number} solePitch How far a sole pitches the foot, in degrees.
 * @property {string[]} occludes The folders it covers, below the sex root, in lower case.
 * @property {string[]} modifierDependants The garment body pieces it brings, by folder below the sex root.
 * @property {Array<{ carrier: string, share: number }>} meshCopies How much of each body carrier its meshes cover.
 * @property {string[]} meshOccludes The mesh dependants it hides, by folder below the sex root.
 * @property {number} version For a mesh dependant's version part, the version its owner's state picks.
 */

/**
 * @typedef {object} CjsAvatarLibSexData
 * @property {string} name The sex's name.
 * @property {string} skeletonResFilePath The res path of its master skeleton.
 * @property {string} skeletonName The skeleton's name its body model authors.
 * @property {Float32Array} skinScale The skin scale its body model authors.
 * @property {CjsAvatarLibNamedValue[]} soleBones The bones a sole moves, each its name and [x, y, z, role].
 * @property {string} genericHead The generic head's folder below the sex root, in lower case.
 * @property {string[]} headSkinMeshes The generic head's face-skin meshes, by name.
 * @property {string[]} headEyeMeshes The generic head's meshes that take the composed iris material, by name.
 * @property {string[]} headLashMeshes The generic head's meshes that take the composed lash material, by name.
 * @property {string} eyeWetMesh The generic head's eye-wet mesh, by name.
 * @property {import("../../../trinity/shader/Tr2Effect.js").Tr2Effect|null} eyeWetEffect The effect its area draws,
 *   inert; null for none.
 * @property {CjsAvatarLibNamedValue[]} defaultMorphs The morph weights every character of the sex starts from.
 * @property {Map<string, CjsAvatarLibPartTypeData>} partTypes Its part types by name.
 * @property {Map<string, CjsAvatarLibPartData>} parts Its parts by name.
 */

/**
 * A utility shape a part requests or occludes: the modifier's path, the morph target it drives and its weight.
 * @typedef {{ modifierPath: string, targetName: string, weight: number }} CjsAvatarLibUtilityShapeData
 */

/**
 * One map of a part, decoded as compose reads it: its res path (the base file) and the other sizes it ships at (its
 * map's `tiers`; the build picks one), its name's family (`comp`, `colorize`; empty for a garment's or an accessory's),
 * region and suffix, and its texture role's property, operation, the role it is an input of, `replace` or `add`, and
 * whether it draws through the diffuse coverage. An empty `operation` or `inputOf` is none.
 * @typedef {{ path: string, tiers: string[], family: string, region: string, suffix: string, property: string,
 *   operation: string, inputOf: string, plan: string, covered: boolean }} CjsAvatarLibMapRole
 */

/**
 * @typedef {object} CjsAvatarLibPatternData
 * @property {string} name The pattern's name.
 * @property {string} resFilePath The pattern texture's res path.
 * @property {Float32Array[]} colors The three colours the texture's R, G and B select.
 * @property {Float32Array[]} areaColors The colours of areas 2 and 3 under it.
 * @property {Float32Array} transform Its placement: offset x, y; repeat x, y.
 * @property {number} rotation Its rotation, in degrees.
 */

/**
 * @typedef {object} CjsAvatarLibColorSetData
 * @property {string} name The colour set's name.
 * @property {Array<?Float32Array>} colors The colours of areas 1 to 3; null for an area the set leaves unset.
 * @property {Array<?Float32Array>} specularColors The specular colours of areas 1 to 3; null for an unset area.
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
    [ meta.METHOD, "UpdatePattern", meta.WRAP ],
    [ meta.METHOD, "UpdateGeneric", meta.WRAP ],
    [ meta.METHOD, "HasSexData", meta.WRAP ],
    [ meta.METHOD, "HasPartTypeData", meta.WRAP ],
    [ meta.METHOD, "HasPartData", meta.WRAP ],
    [ meta.METHOD, "HasColorSetData", meta.WRAP ],
    [ meta.METHOD, "HasPatternData", meta.WRAP ]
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
     * Each installed pattern's record by name.
     * @type {Map<string, CjsAvatarLibPatternData>}
     */
    _patternData = new Map();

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
        // Fix (EveSOFDataMgr.cpp:522-526; Carbon known defect CE-353): Carbon clears the other tables and not the
        // patterns, so a second SetData meets each pattern as a duplicate and fails; ours clears the patterns too.
        this._patternData.clear();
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

        if (!this._LoadPatternData(data)) return false;

        if (!this._LoadGenericData(data))
        {
            CcpLog.CCP_LOGERR("Error loading generic data!");
            return false;
        }
        CcpLog.CCP_LOGNOTICE("Character library: loaded generics");

        this._DecodeMapRoles(null, null, null);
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
        const loaded = this._LoadSexData(sexData, name);
        this._DecodeMapRoles(null, null, null);
        return loaded;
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
        this._DecodeMapRoles(name, null, null);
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
        this._DecodeMapRoles(null, sex, name);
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
     * Installs one pattern.
     *
     * Modelled on: EveSOFDataMgr::UpdatePattern (EveSOFDataMgr.cpp:449)
     * @param {string} name The pattern's name.
     * @param {import("./CjsAvatarLibDataPattern.js").CjsAvatarLibDataPattern} patternData The pattern.
     * @returns {boolean} True.
     */
    UpdatePattern(name, patternData)
    {
        if (!this._patternData.has(name))
        {
            CcpLog.CCP_LOGWARN("Pattern '%s' does not exist, by doing this you will not add it to the library data just to this instance of CjsAvatarLibDataMgr", name);
        }
        this._patternData.set(name, CjsAvatarLibDataMgr.generatePatternData(patternData));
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
        this._DecodeMapRoles(null, null, null);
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
     * @param {string} name The pattern's name.
     * @returns {boolean} Whether the pattern is installed.
     */
    HasPatternData(name)
    {
        return this._patternData.has(name);
    }

    /**
     * Modelled on: EveSOFDataMgr::GetPatternData (EveSOFDataMgr.cpp:297)
     * @param {string} name The pattern's name.
     * @returns {CjsAvatarLibPatternData|null} Its record, or null when it is not installed.
     */
    GetPatternData(name)
    {
        return this._patternData.get(name) ?? null;
    }

    /**
     * Installs every pattern of a library.
     *
     * Modelled on: EveSOFDataMgr::LoadPatternData (EveSOFDataMgr.cpp:1798)
     * @param {import("./CjsAvatarLibData.js").CjsAvatarLibData} data The library.
     * @returns {boolean} False when a pattern repeats a name.
     */
    _LoadPatternData(data)
    {
        for (let i = 0; i < data.patterns.length; i++)
        {
            const pattern = data.patterns[i];
            if (this._patternData.has(pattern.name))
            {
                CcpLog.CCP_LOGERR("Found a duplicate pattern name: %s", pattern.name);
                return false;
            }
            this._patternData.set(pattern.name, CjsAvatarLibDataMgr.generatePatternData(pattern));
        }
        CcpLog.CCP_LOGNOTICE("Character library: loaded %d patterns", this._patternData.size);
        return true;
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
            soleBones: CjsAvatarLibDataMgr.namedValues(sexData.soleBones),
            genericHead: sexData.genericHead,
            headSkinMeshes: sexData.headSkinMeshes.slice(),
            headEyeMeshes: sexData.headEyeMeshes.slice(),
            headLashMeshes: sexData.headLashMeshes.slice(),
            eyeWetMesh: sexData.eyeWetMesh,
            eyeWetEffect: sexData.eyeWetEffect,
            defaultMorphs: CjsAvatarLibDataMgr.namedValues(sexData.defaultMorphs),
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
     * Decodes the map roles of the installed parts against the installed generic, each part's record replaced by one
     * holding its roles, so an installed record never changes; nothing before a generic is installed. A part whose part
     * type is not installed takes no roles.
     *
     * @param {string|null} category Only this part type's parts; null for any.
     * @param {string|null} sex Only this sex's parts; null for both.
     * @param {string|null} name Only the part of this name; null for any.
     * @returns {void}
     */
    _DecodeMapRoles(category, sex, name)
    {
        if (this._genericData === null) return;
        const table = CjsAvatarLibDataMgr.roleTable(this._genericData);
        for (const [ sexName, sexData ] of this._sexData)
        {
            if (sex !== null && sexName !== sex) continue;
            for (const [ partName, part ] of sexData.parts)
            {
                if ((category !== null && part.category !== category) || (name !== null && partName !== name)) continue;
                const partType = sexData.partTypes.get(part.category);
                const roles = partType === undefined ? [] : CjsAvatarLibDataMgr.decodeMapRoles(part, partType, this._genericData, table);
                sexData.parts.set(partName, { ...part, roles });
            }
        }
    }

    /**
     * The generic's texture roles by key, for a decode pass.
     *
     * @param {CjsAvatarLibGenericData} generic The generic's record.
     * @returns {Map<string, object>} Each role row by its `name`.
     */
    static roleTable(generic)
    {
        const table = new Map();
        for (let i = 0; i < generic.textureRoles.length; i++) table.set(generic.textureRoles[i].name, generic.textureRoles[i]);
        return table;
    }

    /**
     * A part's maps decoded against the generic's texture roles, by its part type's `maps` rule:
     * - `garment`: each map's kind is the first of the generic's `textureGarmentMaps` whose file name its file has
     *   (`<part>` the part's folder name; a leading `*` any name ending in the rest); its suffix is the entry of the
     *   generic's `textureGarmentRoles` for that kind whose suffix ends the file's name, else the kind's first; its
     *   region the part type's first `regions` entry;
     * - `accessory`: the region and suffix its name gives (`acc_l`, `head_n`), the role by suffix;
     * - any other: the family, region and suffix of a `comp_` or `colorize_` file name, the role keyed
     *   `<family>_<suffix>` before the suffix's own and sourced for the family; a map of another name is not composed
     *   and gives no role.
     *
     * Modelled on: EveSOFDataMgr::GenerateHullData (trinity/trinity/Eve/SpaceObjectFactory/EveSOFDataMgr.cpp:674)
     * The derived record an item's install generates, here each map's role from the generic's tables. The decode is
     * the old catalogue's (`CjsCharacterTextureRoles.lookup`, `_GetGarmentRoles`, `_GetAccessoryRoles`).
     * @param {CjsAvatarLibPartData} part The part's record.
     * @param {CjsAvatarLibPartTypeData} partType Its part type's record.
     * @param {CjsAvatarLibGenericData} generic The generic's record.
     * @param {Map<string, object>} table The generic's texture roles by key (`roleTable`).
     * @returns {CjsAvatarLibMapRole[]} The roles, in the order of its maps. A map the tables do not source, or a garment
     *   map no garment map name matches, is logged and skipped, so one odd file never stops an install.
     */
    static decodeMapRoles(part, partType, generic, table)
    {
        const skip = (path, why) => CcpLog.CCP_LOGERR("Character library: skipped the map %s of %s: %s", path, part.name, why);
        let tiers = null;
        const role = (path, family, region, suffix, entry) => ({
            path, tiers, family, region, suffix, property: entry.property, operation: entry.operation, inputOf: entry.inputOf,
            plan: entry.plan, covered: entry.covered
        });

        const roles = [];
        for (const [ name, path ] of part.maps)
        {
            tiers = part.mapTiers.get(name);
            const file = path.slice(path.lastIndexOf("/") + 1), stem = file.slice(0, file.lastIndexOf("."));
            if (partType.maps === "garment")
            {
                const folder = part.partPath.slice(part.partPath.lastIndexOf("/") + 1);
                const row = generic.textureGarmentMaps.find(entry =>
                {
                    const value = entry.value.replace("<part>", folder);
                    return value.startsWith("*") ? stem.endsWith(value.slice(1)) : stem === value;
                });
                if (row === undefined)
                {
                    skip(path, "no garment map name matches it");
                    continue;
                }
                const kinds = generic.textureGarmentRoles.filter(entry => entry.name === row.name);
                const ending = stem.slice(stem.lastIndexOf("_") + 1);
                const suffix = (kinds.find(entry => entry.value === ending) ?? kinds[0]).value;
                const entry = table.get(suffix);
                if (entry === undefined)
                {
                    skip(path, "no texture role " + suffix);
                    continue;
                }
                roles.push(role(path, "", partType.regions[0].value, suffix, entry));
            }
            else if (partType.maps === "accessory")
            {
                const split = name.lastIndexOf("_"), suffix = name.slice(split + 1), entry = table.get(suffix);
                if (entry === undefined)
                {
                    skip(path, "no texture role " + suffix);
                    continue;
                }
                roles.push(role(path, "", name.slice(0, split), suffix, entry));
            }
            else
            {
                const match = /^(comp|colorize)_([a-z]+)_([a-z]+)$/u.exec(stem);
                if (match === null) continue;
                const [ , family, region, suffix ] = match;
                if (!generic.textureRegions.includes(region))
                {
                    skip(path, "unknown texture region " + region);
                    continue;
                }
                const entry = table.get(family + "_" + suffix) ?? table.get(suffix);
                if (entry === undefined || !entry.families.includes(family))
                {
                    skip(path, "unknown texture role " + family + "_" + suffix);
                    continue;
                }
                roles.push(role(path, family, region, suffix, entry));
            }
        }
        return roles;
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
            name: partType.name, partCategory: partType.partCategory, buildKind: partType.buildKind, bake: partType.bake, areaBatches,
            maps: partType.maps, consumer: partType.consumer, areaConsumers,
            targets: partType.targets.slice(), regions: named(partType.regions), channelOperations: named(partType.channelOperations),
            blend: partType.blend, archetype: partType.archetype, carrier: partType.carrier, weighted: partType.weighted, uncovered: partType.uncovered,
            coverageClear: partType.coverageClear, defaultColors: partType.defaultColors.map(color => Array.from(color)),
            paletteSpecular: partType.paletteSpecular, projectionMode: partType.projectionMode,
            bakeEffect: partType.bakeEffect, bakeSize: Array.from(partType.bakeSize), bakeClearColor: Array.from(partType.bakeClearColor),
            bakeTextures: named(partType.bakeTextures), bakeVectors: named(partType.bakeVectors), bakeFloats: named(partType.bakeFloats),
            bakeDecalTextures: named(partType.bakeDecalTextures), bakeDecalValues, bakeDecalFloats: named(partType.bakeDecalFloats)
        };
    }

    /**
     * Copies a list of utility shape rows (`CjsAvatarLibDataUtilityShape`) into plain rows.
     *
     * @param {Array<{ modifierPath: string, targetName: string, weight: number }>} list The rows.
     * @returns {CjsAvatarLibUtilityShapeData[]} The plain rows.
     */
    static utilityShapes(list)
    {
        const out = [];
        for (let i = 0; i < list.length; i++) out.push({ modifierPath: list[i].modifierPath, targetName: list[i].targetName, weight: list[i].weight });
        return out;
    }

    /**
     * Copies a list of mesh copy rows (`CjsAvatarLibDataMeshCopy`) into plain rows.
     *
     * @param {Array<{ carrier: string, share: number }>} list The rows.
     * @returns {Array<{ carrier: string, share: number }>} The plain rows.
     */
    static meshCopies(list)
    {
        const out = [];
        for (let i = 0; i < list.length; i++) out.push({ carrier: list[i].carrier, share: list[i].share });
        return out;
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
        const maps = new Map(), mapTiers = new Map();
        for (let i = 0; i < part.maps.length; i++)
        {
            maps.set(part.maps[i].name, part.maps[i].resFilePath);
            mapTiers.set(part.maps[i].name, part.maps[i].tiers.slice());
        }

        return {
            name: part.name,
            category: part.category,
            geometryResFilePath: part.geometryResFilePath,
            model: part.model,
            partPath: part.partPath,
            variation: part.variation,
            colorVariant: part.colorVariant,
            maps,
            mapTiers,
            colorSets: part.colorSets.slice(),
            numColorAreas: part.numColorAreas,
            dependants: part.dependants.slice(),
            morphTarget: part.morphTarget,
            projectedDecal: part.projectedDecal === null ? null : part.projectedDecal.GetValues({ skipGUIDs: true }),
            utilityRequests: CjsAvatarLibDataMgr.utilityShapes(part.utilityRequests),
            utilityOcclusions: CjsAvatarLibDataMgr.utilityShapes(part.utilityOcclusions),
            dependantUtilityRequests: CjsAvatarLibDataMgr.utilityShapes(part.dependantUtilityRequests),
            dependantUtilityOcclusions: CjsAvatarLibDataMgr.utilityShapes(part.dependantUtilityOcclusions),
            roles: [],
            soleLift: part.soleLift,
            solePitch: part.solePitch,
            occludes: part.occludes.slice(),
            modifierDependants: part.modifierDependants.slice(),
            meshCopies: CjsAvatarLibDataMgr.meshCopies(part.meshCopies),
            meshOccludes: part.meshOccludes.slice(),
            version: part.version
        };
    }

    /**
     * Generates a pattern's record.
     *
     * Modelled on: EveSOFDataMgr::GeneratePatternData (EveSOFDataMgr.cpp:1552)
     * @param {import("./CjsAvatarLibDataPattern.js").CjsAvatarLibDataPattern} pattern The pattern.
     * @returns {CjsAvatarLibPatternData} Its record.
     */
    static generatePatternData(pattern)
    {
        const colors = [], areaColors = [];
        for (let i = 0; i < pattern.colors.length; i++) colors.push(Float32Array.from(pattern.colors[i]));
        for (let i = 0; i < pattern.areaColors.length; i++) areaColors.push(Float32Array.from(pattern.areaColors[i]));
        return {
            name: pattern.name, resFilePath: pattern.resFilePath, colors, areaColors,
            transform: Float32Array.from(pattern.transform), rotation: pattern.rotation
        };
    }

    /**
     * Generates a colour set's record: its colours and specular colours by area, areas 1 to 3, each from the row named
     * by the area; null for an area with no row, as the sources take an area a palette leaves unset. A row named for no
     * area is logged and skipped.
     *
     * Modelled on: EveSOFDataMgr::GenerateFactionData (EveSOFDataMgr.cpp:1266)
     * @param {import("./CjsAvatarLibDataColorSet.js").CjsAvatarLibDataColorSet} colorSet The colour set.
     * @returns {CjsAvatarLibColorSetData} Its record.
     */
    static generateColorSetData(colorSet)
    {
        const byArea = rows =>
        {
            const out = [ null, null, null ];
            for (let i = 0; i < rows.length; i++)
            {
                const area = Number(rows[i].name);
                if (area === 1 || area === 2 || area === 3) out[area - 1] = Float32Array.from(rows[i].value);
                else CcpLog.CCP_LOGERR("Character library: colour set %s names no colour area: %s", colorSet.name, rows[i].name);
            }
            return out;
        };
        return { name: colorSet.name, colors: byArea(colorSet.colors), specularColors: byArea(colorSet.specularColors) };
    }

}
