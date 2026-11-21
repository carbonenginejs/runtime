// Sources and the tattoo bake (character plan, layer 6). The catalogue answers each item's maps and palettes by its
// part type's rules (`GetPartMapData`, `GetPartPaletteData`), and `CjsAvatarSources.getLayers` turns them and a part's
// settings into bake layers as data: every item of every part type that composes, both sexes, yields its layers, each
// into one of its part type's targets. A layer's paths requested through a doll reach IsGood. The findings rows that
// records can decide are cases here. The tattoo bake draws only the named head meshes, in bind pose, through its
// override effect, on Carbon's stub backend.
//
// Game files are never committed (org rule). The real-content tests read through tools-core's service and skip when it
// is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510); the build is the one the service calls latest.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarDollSlot, CjsAvatarPart, CjsAvatarSources, CjsAvatarTattooBake,
    CjsCharacterTextureRoles, Tr2SkinnedModel
} from "../../../npm/dist/character/index.js";
import { BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import { Tr2RenderBatch } from "../../../npm/dist/trinity/core/index.js";
import { Topology } from "../../../npm/dist/global/consts/renderContext/index.js";
import { RenderingMode, TriBatchType } from "../../../npm/dist/global/consts/graphics/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { StubContext } from "../../support/stubContext.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();

/** The part types whose layers are composed (their `blend`; a meshed accessory composes its own outputs). */
const COMPOSING = [ "DECAL", "COLORIZE", "MATERIAL", "PROJECTION", "MESH" ];

/** Part types whose items may hold no map of a region they draw (hair and beards draw their own targets: layer 8). */
const MAY_BE_EMPTY = [ "hair", "beard" ];

/**
 * A manager reading the client's files, installed as `blue.resMan` for one test.
 * @returns {Promise<BlueResMan>}
 */
async function Manager(t)
{
    const previous = blue.resMan;
    const manager = new BlueResMan({ motherLode: new MotherLode(), autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(manager);
    t.after(() =>
    {
        try { manager.Clear(); }
        finally { blue.resMan = previous; }
    });
    return manager;
}

/**
 * Every item option of a part type for one sex, with where its maps are: for a part type whose options are `.type`s,
 * each `.type` directly in an item (its part folder, variation and colour variant); else the item itself.
 * @returns {Array<{ item: string, partName: string, variation: string, colorVariant: string, id: string }>}
 */
function ListOptions(mgr, sex, partType)
{
    const options = [];
    for (const item of mgr.ListPartNames(sex.name, partType.name))
    {
        if (partType.options !== "type")
        {
            options.push({ item, partName: item, variation: "", colorVariant: "", id: item });
            continue;
        }
        const part = mgr.GetPartData(item);
        if (part === null) continue;
        for (const type of part.types)
        {
            if (type._pdpID.lastIndexOf("/types/") !== item.length) continue;
            options.push({ item, partName: sex.root + type.partPath.toLowerCase(), variation: type.variation, colorVariant: type.colorVariant, id: type._pdpID });
        }
    }
    return options;
}

/**
 * Loads what one part type's options read: its items, the part folders their types name, their variation folders,
 * their dependants and the category's shared palette folder.
 */
async function LoadOptions(mgr, sex, partType, generic)
{
    await mgr.LoadPartData(mgr.ListPartNames(sex.name, partType.name));
    const options = ListOptions(mgr, sex, partType), names = new Set();
    for (const option of options)
    {
        names.add(option.partName);
        if (option.variation !== "" && mgr.ListFolderNames(option.partName).includes(option.partName + "/" + option.variation)) names.add(option.partName + "/" + option.variation);
    }
    const shared = sex.root + partType.category + "/" + generic.sharedPaletteFolder;
    if (mgr.ListFolderNames(sex.root + partType.category).includes(shared)) names.add(shared);
    await mgr.LoadPartData(Array.from(names));

    // The dependants a garment's metadata names, for their cut masks.
    const dependants = new Set();
    for (const name of names)
    {
        const record = mgr.GetPartData(name);
        if (record === null || record.metadata === null) continue;
        for (const modifier of record.metadata.dependantModifiers)
        {
            const folder = sex.root + modifier.path.toLowerCase();
            if (mgr.ListFolderNames(folder.slice(0, folder.lastIndexOf("/"))).includes(folder)) dependants.add(folder);
        }
    }
    await mgr.LoadPartData(Array.from(dependants));
    return options;
}

/** What the factory hands the sources for one option. */
function SourceData(mgr, generic, option, palette = "", colorVariation = "")
{
    return {
        maps: mgr.GetPartMapData(option.partName, option.item, option.variation),
        palettes: mgr.GetPartPaletteData(option.partName, option.item, option.variation, palette, colorVariation, option.colorVariant),
        targets: generic.targetOrder,
        coverageClears: generic.coverageClears,
        coverageClearOperation: generic.coverageClearOperation,
        coverageChannel: generic.coverageChannel,
        colorizedOperation: generic.colorizedOperation,
        colorizedPlainOperation: generic.colorizedPlainOperation,
        patternOperation: generic.patternOperation
    };
}

/** Every texture path a layer reads, its bake's included. */
function LayerPaths(layer)
{
    return [ ...Object.values(layer.textures), ...(layer.bake === null ? [] : Object.values(layer.bake.textures)) ];
}

/** Each layer of every option of every composing part type, both sexes, read once for the cases below. */
let corpus = null;

async function Corpus(t)
{
    if (corpus !== null) return corpus;
    await Manager(t);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData(), rows = [], failures = [], counts = [];
    for (const sex of generic.sexes)
    {
        for (const name of mgr.ListPartTypeNames())
        {
            const partType = mgr.GetPartTypeData(name);
            if (!COMPOSING.includes(partType.blend)) continue;
            const options = await LoadOptions(mgr, sex, partType, generic);
            let layered = 0;
            for (const option of options)
            {
                try
                {
                    const data = SourceData(mgr, generic, option);
                    const layers = CjsAvatarSources.getLayers(new CjsAvatarPart(), partType, data);
                    rows.push({ sex: sex.name, partType, option, data, layers });
                    if (layers.length > 0) layered++;
                    else if (!MAY_BE_EMPTY.includes(name)) failures.push(option.id + ": no layers");
                }
                catch (error)
                {
                    failures.push(option.id + ": " + error.message);
                }
            }
            counts.push(sex.name + " " + name + " " + layered + "/" + options.length);
        }
    }
    corpus = { mgr, generic, rows, failures, counts };
    return corpus;
}

test("every option of every part type that composes, both sexes, yields its layers from data", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { rows, failures, counts } = await Corpus(t);
    t.diagnostic("layered/options: " + counts.join(", "));
    assert.deepEqual(failures, []);
    assert.ok(rows.length > 0);
    for (const { partType, option, layers } of rows)
    {
        for (const layer of layers)
        {
            assert.ok(partType.targets.includes(layer.target), option.id + " draws into " + layer.target);
            assert.ok(layer.channel !== "" && layer.region !== "" && layer.operation !== "", option.id + " has a whole layer");
            for (const path of LayerPaths(layer)) assert.match(path, /^(res|dynamic):\//u, option.id + " reads " + path);
        }
    }
});

test("a layer's paths, requested through a doll, reach IsGood", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    const { rows } = await Corpus(t);
    const manager = await Manager(t);
    const doll = new CjsAvatarDoll();

    // The first option with layers of each composing part type, female.
    const seen = new Set();
    for (const { sex, partType, layers } of rows)
    {
        if (sex !== "female" || layers.length === 0 || seen.has(partType.name)) continue;
        seen.add(partType.name);
        const slot = new CjsAvatarDollSlot();
        layers.flatMap(LayerPaths).forEach(path => slot.SetTexture(path));
        doll.SetSlot(partType.name, slot);
    }
    assert.ok(seen.size > 10, "every composing part type has an option with layers: " + Array.from(seen).join(", "));

    const held = Array.from(seen).flatMap(name => Array.from(doll.GetSlot(name).textures.values(), entry => entry.resource));
    await Promise.all(held.map(resource => manager.Ready(resource)));
    assert.equal(doll.IsGood(), true);
});

// A-V52 ("masktuck waist masks stay in the top-tuck path") disagrees with today's library, which draws a garment's
// masktuck dependant's cut mask with its own (`CjsCharacterLibraryManager.FetchOptionMaps`, :341-349). The plan falls
// back to today's behaviour, so this case holds today's and reports how many garments cut with a masktuck mask.
test("findings rows from records (A-V49, A-V50; A-V52 as today's): body cut layers are comp_*_m maps at the quality's tier", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { rows } = await Corpus(t);
    const tiers = CjsCharacterTextureRoles.tierOrder();
    let cuts = 0;
    const tucks = new Set();
    for (const { option, layers } of rows)
    {
        for (const layer of layers.filter(value => value.channel === "CutMaskMap"))
        {
            cuts++;
            const path = layer.textures.texture;
            assert.match(path, /\/comp_[a-z]+_m(_4k|_512|_256)?\.png$/u, option.id + " cuts with " + path);
            if (path.includes("/masktuck/")) tucks.add(option.id);
            // A-V50: the tier is the first, in the quality's order, at which the map exists.
            const [ stem, tier ] = CjsCharacterTextureRoles.splitTier(path);
            const first = tiers.find(value => blue.paths.FileExists(stem + value + ".png"));
            assert.equal(tier, first, option.id + " picks " + path);
        }
    }
    assert.ok(cuts > 0);
    t.diagnostic("A-V52: " + tucks.size + " garment options cut with a masktuck dependant's mask, as today's library does");
});

test("findings row A-V87: a weighted part's weight and a palette's specular colours and gloss reach the layers", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { mgr, generic, rows } = await Corpus(t);

    const blush = rows.find(row => row.partType.name === "blush" && row.layers.length > 0);
    const weighted = new CjsAvatarPart();
    weighted.weight = 0.3;
    const layers = CjsAvatarSources.getLayers(weighted, blush.partType, SourceData(mgr, generic, blush.option));
    assert.ok(layers.length > 0);
    for (const layer of layers) assert.equal(layer.weight, weighted.weight);

    const lipstick = rows.find(row => row.partType.name === "lipstick" && row.layers.some(layer => layer.channel === "SpecularMap"));
    assert.ok(lipstick, "a lipstick draws a specular");
    const own = new CjsAvatarPart();
    own.customColors = true;
    own.specularColor1 = [ 0.1, 0.2, 0.3, 0.75 ];
    const specular = CjsAvatarSources.getLayers(own, lipstick.partType, SourceData(mgr, generic, lipstick.option)).filter(layer => layer.channel === "SpecularMap");
    assert.deepEqual(specular.map(layer => layer.operation), lipstick.partType.channelOperations.map(entry => entry.value));
    for (const layer of specular)
    {
        assert.deepEqual(Array.from(layer.colours[0]), [ 0.1, 0.2, 0.3, 0.75 ].map(Math.fround), "the specular colour, its W the gloss");
        assert.ok(layer.textures.zone && layer.textures.mask, "drawn through the zone map inside the detail");
    }
});

test("findings rows B-32 and B-47: a hair style that names its own palette is coloured from its folder; an option's maps are its own", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { rows } = await Corpus(t);

    // B-32: a style whose type names a palette of its own (aura) takes its folder's palettes.
    const aura = rows.filter(row => row.partType.name === "hair" && row.option.colorVariant !== ""
        && blue.paths.FileExists(row.option.item + "/" + row.option.colorVariant + ".color"));
    assert.ok(aura.length > 0, "a hair style names its own palette");
    for (const { option, data } of aura)
    {
        for (const palette of data.palettes.palettes) assert.ok(palette.path.startsWith(option.item + "/"), option.id + " offers " + palette.path);
        assert.equal(data.palettes.palette.slice(data.palettes.palette.lastIndexOf("/") + 1), option.colorVariant + ".color");
    }

    // B-47: an option's maps lie in its own folders (a garment's cut masks also in its dependants'; a projection's bake
    // reads the textures its .proj names). An accessory's maps lie across its folders, which its metadata can name
    // elsewhere (the `accessory` maps rule, `CjsAvatarDataMgr._GetAccessoryFolders`).
    for (const { partType, option, layers } of rows)
    {
        if (partType.coverageClear || partType.maps === "accessory") continue;
        for (const path of layers.flatMap(layer => Object.values(layer.textures)))
        {
            if (path.startsWith("dynamic:/")) continue;
            assert.ok(path.startsWith(option.partName + "/") || path.startsWith(option.item + "/"), option.id + " reads " + path);
        }
    }
});

test("a head tattoo's layer carries its projection's bake, from the part type's data and its .proj", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    const { rows } = await Corpus(t);
    const tattoos = rows.filter(row => row.partType.name === "tattoo" && row.layers.length > 0);
    assert.ok(tattoos.length > 0);
    for (const { partType, data, layers } of tattoos)
    {
        assert.equal(layers.length, 1);
        const [ layer ] = layers, decal = data.maps.projectedDecal;
        assert.equal(layer.bake.effect, partType.bakeEffect);
        assert.deepEqual(layer.bake.size, Array.from(partType.bakeSize));
        for (const entry of partType.bakeVectors) assert.deepEqual(layer.bake.parameters[entry.name], Array.from(entry.value));
        for (const entry of partType.bakeFloats) assert.equal(layer.bake.parameters[entry.name], entry.value);
        assert.equal(layer.bake.textures.TattooTextureMap, decal.texturePath);
        assert.equal(layer.bake.textures.TattooTextureMask, decal.maskPath);
        assert.deepEqual(layer.bake.parameters.TattooPosition, [ decal.posx, decal.posy, decal.posz, decal.scale ]);
        // The packing the shipped bake effect reads (Graphene `tattoos.js:62-68`).
        assert.deepEqual(layer.bake.parameters.TattooOptions, [ decal.angleRotation, (decal.flipx ? 1 : 0) + (decal.flipy ? 10 : 0), decal.offsety, decal.offsetx ]);
        assert.deepEqual(layer.bake.parameters.TattooDimensions, [ decal.radius, decal.height, decal.maskPathEnabled ? 1 : 0, 0 ]);
        assert.deepEqual(layer.bake.parameters.TattooYawPitchRoll, [ decal.yaw, decal.pitch, decal.roll, decal.mode ]);
        assert.equal(layer.bake.parameters.TattooAspectRatio, decal.aspectRatio);
        assert.ok(layer.textures.zone.endsWith(".png"));
    }
});

/** A shader that draws one pass, and a material holding it, as `render-batches-submission.test.js` stands them in. */
function OverrideEffect()
{
    const shader = { GetTechniqueIndex: name => (name === "Main" ? 0 : -1), GetPassCount: () => 1, GetShaderTypeMask: () => 0b11, ApplyAllStateForPass() {} };
    return { applied: 0, IsGood: () => true, CompatibleWithGdr: () => false, GetShaderStateInterface: () => shader, ApplyMaterialDataForPass() { this.applied++; } };
}

/**
 * A model standing in for a doll's: three meshes, each committing one opaque batch with its own material while
 * displayed, recording the per-object data it was handed.
 */
function HeadModel()
{
    const area = { GetJointMappingAnimRig: () => [ 0, 4, 0xffffffff ] };
    const own = OverrideEffect();
    const mesh = name => ({ name, display: true, GetAreas: type => (type === TriBatchType.TRIBATCHTYPE_OPAQUE ? [ area ] : null) });
    const model = {
        meshes: [ mesh("meshShape"), mesh("Eyelashes_GeoShape"), mesh("TeethUpper_GeoShape") ],
        drawn: [], data: [], own,
        GetMeshes() { return this.meshes; },
        GetBatches(batches, batchType, matrix, data)
        {
            this.data.push(data);
            if (batchType !== TriBatchType.TRIBATCHTYPE_OPAQUE) return;
            for (const value of this.meshes)
            {
                if (!value.display) continue;
                this.drawn.push(value.name);
                const batch = new Tr2RenderBatch();
                batch.shader = own.GetShaderStateInterface();
                batch.material = own;
                batch.renderingMode = RenderingMode.RM_ANY;
                batch.topology = Topology.TOP_TRIANGLES;
                batch.vertexStreams = [ { id: "stream0" }, null ];
                batch.stride = [ 32, 0 ];
                batch.indexBuffer = { id: "indices" };
                batch.indexStride = 2;
                batch.indexCountPerInstance = 36;
                batch.instanceCount = 1;
                batches.Commit(batch);
            }
        }
    };
    return model;
}

test("the tattoo bake draws only the named head meshes, in bind pose, through its override effect", () =>
{
    const context = StubContext();
    const al = context.GetRenderContextAL();
    al.BeginScene();

    const model = HeadModel(), effect = OverrideEffect();
    const bake = new CjsAvatarTattooBake();
    bake.model = model;
    bake.meshNames = [ "meshShape" ];
    bake.effectOverride = effect;

    const before = al.GetDrawCount();
    bake.Execute(0, 0, context);
    assert.equal(al.GetDrawCount() - before, 1, "one draw: the one head mesh");
    assert.deepEqual(model.drawn, [ "meshShape" ]);
    assert.equal(effect.applied, 1, "drawn with the override effect");
    assert.equal(model.own.applied, 0, "not with the mesh's own material");
    assert.deepEqual(model.meshes.map(mesh => mesh.display), [ true, true, true ], "each mesh's display put back");

    // Bind pose: an identity palette over every joint the head's areas map, and an identity world.
    const data = model.data[0], palette = data.GetSkinningMatrices();
    assert.equal(palette.length, 5 * 12);
    for (let i = 0; i < 5; i++) assert.deepEqual(Array.from(data.GetSkinningMatrix(i)), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0 ]);
    assert.ok(model.data.every(value => value === data), "one per-object data for every batch type");
});

test("a bake builds its override effect from the layer's bake values", () =>
{
    const layer = {
        bake: {
            effect: "res:/graphics/effect/managed/interior/avatar/skinnedavatartattoobaking.fx", size: [ 2048, 1024 ], clearColor: [ 0, 0, 0, 0 ],
            textures: { TattooTextureMap: "res:/a.png", CutMaskMap: "dynamic:/color/1,1,1,1" },
            parameters: { TransformUV0: [ 0.5, 0, 1, 0.5 ], CutMaskInfluence: 0 }
        }
    };
    const doll = new CjsAvatarDoll(), model = new Tr2SkinnedModel();
    doll.model = model;
    const bake = CjsAvatarTattooBake.bake(doll, layer, [ "meshShape" ]);
    assert.ok(bake.renderable === null, "the step's ITr2Renderable stays empty");
    assert.ok(bake.model === model, "the bake draws the doll's model");
    assert.deepEqual(bake.meshNames, [ "meshShape" ]);
    const effect = bake.effectOverride;
    assert.equal(effect.GetEffectPathName(), layer.bake.effect);
    assert.deepEqual(Array.from(effect.GetParameterByName("TransformUV0").value), [ 0.5, 0, 1, 0.5 ]);
    assert.equal(effect.GetParameterByName("CutMaskInfluence").value, 0);
    assert.equal(effect.GetResourceByName("TattooTextureMap").resourcePath, "res:/a.png");
    assert.equal(effect.GetResourceByName("CutMaskMap").resourcePath, "dynamic:/color/1,1,1,1");

    // The bake built the effect, so ending the bake ends it.
    assert.equal(bake.Destruct(), true);
    assert.equal(effect.IsDestructed(), true);
    assert.ok(CjsGraph.isDestructed(model) === false, "the model is the doll's: ending the bake leaves it");
    model.Destruct();
});
