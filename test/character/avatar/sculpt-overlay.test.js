// The sculpt highlight in runtime: the zone under a pick read from its region's zone map as
// data (`CjsAvatarDataMgr.GetSculptZoneData`), the highlight (`CjsAvatarSculptOverlay`, modelled on Carbon's
// `EveMeshOverlayEffect`, realized as copies of the region's areas in their meshes' transparent lists), and the
// pick-time swaps (`CjsAvatarSculptPick`).
//
// Headless on Carbon's stub AL, on real content. Game files are never committed (org rule): the test reads through
// tools-core's service and skips when it is not running (CJS_TOOLS_SERVER, default http://127.0.0.1:5510).
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarBuildBody, CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory, CjsAvatarSculptOverlay, CjsAvatarSculptPick, Tr2InteriorScene
} from "../../../npm/dist/character/index.js";
import { BluePaths, BlueResMan, BlueResFileSystemRemote, RemoteFileCache, blue } from "../../../npm/dist/blue/index.js";
import {
    Tr2Mesh, Tr2MeshArea, Tr2RenderContext_GetMainThreadRenderContext, Tr2RenderJobs, Tr2Renderer, TriDevice, TriPoolAllocator, trinity
} from "../../../npm/dist/trinity/index.js";
import { TriGeometryRes } from "../../../npm/dist/trinity/resources/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/index.js";
import { TriRenderBatchAccumulator } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/TriRenderBatchAccumulator.js";
import { Tr2RenderBatch } from "../../../npm/dist/trinity/core/batch/TriRenderBatch/Tr2RenderBatch.js";
import { Tr2RenderContextALStub } from "../../../npm/dist/trinityal/index.js";
import { resolveBindingPlan } from "../../../npm/dist/trinityal/vertexLayoutMatch.js";
import { CarbonVertexElements } from "../../../npm/dist/trinity/core/vertex/vertexUsage.js";
import { TriBatchType, TriD3DRenderState } from "../../../npm/dist/global/consts/graphics/index.js";
import { CjsPngFormat } from "../../../npm/dist/resource/formats/index.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import { prepareResourceFixture } from "../../support/resourceFixtures.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();
const base = resources.skip ? null : (process.env.CJS_TOOLS_SERVER ?? "http://127.0.0.1:5510") + "/eve/" + resources.build;

const SECOND = 10000000;
const FRAME = SECOND / 30;

let index = null;

/** Blue's services reading the character content and effects from tools-core, for one test (the build test's). */
async function Content(t)
{
    index ??= (await (await fetch(base + "/app/resfileindex.txt")).text()).split("\n").filter(line => line.startsWith("res:/graphics/"));
    const cache = new RemoteFileCache();
    cache.AddFileIndex(index.join("\n"));
    const paths = new BluePaths();
    paths.RegisterFileSystem(new BlueResFileSystemRemote(cache));
    const resMan = new BlueResMan({ autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(resMan);
    const previous = { paths: blue.paths, resMan: blue.resMan };
    Object.assign(blue, { paths, resMan });
    t.after(() =>
    {
        Object.assign(blue, previous);
        resMan.Clear();
    });
    CjsAvatarFactory.registerObjectBuilders(resMan);
    return resMan;
}

/** Carbon's stub backend on the main-thread context and a device holding one `Tr2RenderJobs` (the bindings test's). */
function Device(t)
{
    const oldResources = TriDevice.resources._resourcesRegistered, oldGenerations = TriDevice.resources._registeredGenerations;
    const previousActiveTime = TriDevice.activeTime, previousDevice = trinity.device;
    const context = Tr2RenderContext_GetMainThreadRenderContext(), previousAL = context.GetRenderContextAL();
    TriDevice.resources._resourcesRegistered = [];
    TriDevice.resources._registeredGenerations = [];
    TriDevice.activeTime = 1000 * SECOND;

    const al = new Tr2RenderContextALStub();
    al.CreateDevice({ mode: { width: 64, height: 64 } });
    context.SetRenderContextAL(al);
    t.mock.method(Tr2Renderer, "IsResourceCreationAllowed", () => true);
    Tr2Renderer.prepareDeviceResources();

    const device = new TriDevice();
    device.SetRenderJobs(new Tr2RenderJobs());
    trinity.device = device;
    t.after(() =>
    {
        trinity.device = previousDevice;
        context.SetRenderContextAL(previousAL);
        TriDevice.activeTime = previousActiveTime;
        TriDevice.resources._resourcesRegistered = oldResources;
        TriDevice.resources._registeredGenerations = oldGenerations;
    });
    return device;
}

/** A controller over a new catalogue holding the shipped data, its factory and that catalogue. */
function Controller()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return { controller, factory, mgr };
}

/** Ticks the device's preparation until a test holds, letting loads progress between ticks. */
async function Until(device, good, what)
{
    for (let i = 0; i < 12000; i++)
    {
        TriDevice.resources._PreparePendingResources();
        if (good()) return;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(what + " never became good");
}

/** Copies of the batches an object commits for one batch type: Commit takes a batch by value, and a builder reuses its own. */
function Batches(object, type)
{
    const accumulator = new TriRenderBatchAccumulator().SetTriPoolAllocator(new TriPoolAllocator().RegisterCatalog());
    const committed = [];
    const commit = accumulator.Commit.bind(accumulator);
    accumulator.Commit = batch => { committed.push(new Tr2RenderBatch().Copy(batch)); return commit(batch); };
    object.GetBatches(accumulator, type, object.GetPerObjectData(accumulator));
    return committed;
}

/**
 * Each region's source areas, as the highlight copies them: per mesh of the doll, its opaque, transparent and decal areas
 * whose effect is in the region's consumer group.
 * @returns {Map<string, Array<{ mesh: object, areas: object[] }>>}
 */
function RegionAreas(doll, generic)
{
    const regions = new Map();
    for (const map of generic.sculptZoneMaps)
    {
        const effects = doll.consumers.get(map.consumer);
        assert.ok(effects !== undefined && effects.length > 0, map.consumer + " is a group of the doll");
        const meshes = [];
        for (const mesh of doll.model.GetMeshes())
        {
            const areas = [ ...mesh.opaqueAreas, ...mesh.transparentAreas, ...mesh.decalAreas ].filter(area => effects.includes(area.effect));
            if (areas.length > 0) meshes.push({ mesh, areas });
        }
        regions.set(map.name, meshes);
    }
    return regions;
}

/**
 * Binds an avatar's meshes to its rig through Carbon's drive (the animation test's): it joins a scene, and the device tick
 * and the scene's update run frame by frame until every given area has its joints.
 */
async function Bind(t, device, avatar, areas)
{
    const scene = new Tr2InteriorScene();
    t.after(() => scene.Destruct());
    scene.AddDynamic(avatar);
    for (let frame = 1; frame < 3000; frame++)
    {
        device.OnTick(frame * FRAME, frame * FRAME);
        scene.Update(frame * FRAME, frame * FRAME);
        if (areas.every(area => area.GetJointCount() > 0)) return scene;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error("the meshes never bound to the rig");
}

/** A shader constant's authored default, read from the effect's stages as `Tr2Effect.PopulateParameters` seeds one. */
function Authored(effect, name)
{
    for (const stage of Tr2Effect.iterateShaderStages(effect.shader))
    {
        for (const constant of stage.constants) if (constant.name === name) return Array.from(Tr2Effect.readVector4(constant, stage.constantValues, 0));
    }
    throw new Error("no constant " + name);
}

/** The value Graphene's decode rules and tables give a texel (`sculptPicking.js:24-33, 104-121`): the oracle. */
function GrapheneZone(region, r, g, b, zones)
{
    const value = region === "head" ? (g === 255 ? r : 0) : (r === b && r >= 10 ? r : 0);
    const row = zones.find(zone => zone.value === value);
    return row === undefined ? null : { value, location: row.location };
}

test("every sculpt zone round-trips from its texel; edge band and anti-aliased texels give none", { skip: resources.skip ?? false, timeout: 600000 }, async t =>
{
    await Content(t);
    const { mgr } = Controller();
    assert.equal(await mgr.LoadSculptZoneData(), true);
    const generic = mgr.GetGenericData();

    for (const map of generic.sculptZoneMaps)
    {
        // The map decoded apart from the catalogue, as Graphene decodes it (`sculptPicking.js:188-192`).
        const bitmap = await CjsPngFormat.readAsync(await resources.Read(map.zoneMap), { emit: "rgba" });
        const zones = generic.sculptZones.filter(zone => zone.region === map.name);
        const found = new Set(), counts = { none: 0, edge: 0, aliased: 0 };

        for (let y = 0; y < bitmap.height; y++)
        {
            for (let x = 0; x < bitmap.width; x++)
            {
                const i = (y * bitmap.width + x) * 4, [ r, g, b ] = [ bitmap.data[i], bitmap.data[i + 1], bitmap.data[i + 2] ];
                const zone = mgr.GetSculptZoneData(map.name, (x + 0.5) / bitmap.width, (y + 0.5) / bitmap.height);
                assert.deepEqual(zone, GrapheneZone(map.name, r, g, b, zones), map.name + " texel " + x + "," + y + " (" + [ r, g, b ] + ")");
                if (zone !== null) found.add(zone.location);
                else counts.none++;
                if (zone === null && r === b && r > 0 && g === 0) counts.edge++;
                if (zone === null && r === b && r > 0 && g === 255) counts.aliased++;
            }
        }

        assert.deepEqual([ ...found ].sort(), zones.map(zone => zone.location).sort(), map.name + ": every zone is found from its texels");
        if (map.name === "head") assert.ok(counts.edge > 0, "the head map's edge band gives none");
        if (map.name === "body") assert.ok(counts.aliased > 0, "the body map's anti-aliasing gives none");
        t.diagnostic(map.name + ": " + bitmap.width + "x" + bitmap.height + ", " + JSON.stringify(counts));
    }

    // Outside the map, the nearest texel; a region the generic does not name throws.
    assert.deepEqual(mgr.GetSculptZoneData("head", -1, -1), mgr.GetSculptZoneData("head", 0, 0));
    assert.throws(() => mgr.GetSculptZoneData("tail", 0, 0), /no sculpt region tail/u);
    // The morph names come in the bake's spelling, lower case.
    assert.deepEqual(mgr.GetSculptMorphData("NoseTip"), { up: "nosetip_upshape", down: "nosetip_downshape", left: "nosetip_leftshape", right: "nosetip_rightshape" });
});

test("the highlight adds a copy of each region area to the transparent batches, with its effect and joints, and Hide restores them", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    let notGood = 0;
    for (const sex of [ "female", "male" ])
    {
        const { controller, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();

        // A Show before its effect is good shows nothing: the avatar's own highlight, made as the controller built it
        // (the second sex finds the effect loaded).
        const own = avatar._sculptOverlay;
        if (!own.transparentEffects[0].IsGood())
        {
            notGood++;
            assert.equal(own.Show(doll, "head", 10, [ 0, 1, 0 ]), false, sex + ": nothing shows before the effect is good");
            assert.equal(own._added.length, 0);
        }
        await Until(device, () => doll.IsGood(), sex + "'s doll");
        const generic = mgr.GetGenericData();

        const overlay = new CjsAvatarSculptOverlay();
        overlay.Setup(generic, mgr.GetSculptData(sex));
        await Until(device, () => overlay.transparentEffects.every(effect => effect.IsGood()), sex + "'s highlight effects");

        // The effects, as the data says, drawn with the shipped pass states; the data's values over the authored ones.
        assert.equal(overlay.transparentEffects.length, generic.sculptZoneMaps.length);
        for (const [ i, map ] of generic.sculptZoneMaps.entries())
        {
            const effect = overlay.transparentEffects[i];
            assert.equal(effect.effectFilePath, generic.sculptOverlayEffect);
            assert.equal(effect.GetResourceByName(generic.sculptZoneMapParameter).resourcePath, map.zoneMap);
            // The region's vein atlas for the sex (graphene fe8b5cd sculptPicking.js:291-292), not the hex tile.
            const pattern = "res:/graphics/character/global/facesetup/" + sex + "_" + map.name + "_fx.png";
            assert.equal(effect.GetResourceByName(generic.sculptPatternParameter).resourcePath, pattern, sex + " " + map.name + " pattern");
            assert.equal(own.transparentEffects[i].GetResourceByName(generic.sculptPatternParameter).resourcePath, pattern, sex + " " + map.name + ": the avatar's own highlight");
            // The pre-cutover editor's values (OverlayVectors, fe8b5cd sculptPicking.js:173-181): tiling 1, white, radius 0.06.
            const value = name => Array.from(effect.FindParameterByName(name).value);
            assert.deepEqual(value("SculptingTexture"), [ 1, 0, 0, 0 ]);
            assert.deepEqual(value(generic.sculptZoneParameter), [ 1, 1, 1, 0 ]);
            assert.deepEqual(value(generic.sculptPositionParameter), [ 0, 0, 0, Math.fround(0.06) ]);
            assert.equal(effect.FindParameterByName("SculptingMouseColor"), null, "the pointer colour stays authored");

            const pass = effect.shader.GetEffectDescription().techniques[0].passes[0];
            const states = new Map(pass.renderStateValues.map(entry => [ entry.state, entry.value ]));
            assert.equal(states.get(TriD3DRenderState.D3DRS_ZFUNC), 8, "ZFUNC ALWAYS, as shipped (depth deferred)");
            assert.equal(states.get(TriD3DRenderState.D3DRS_ZWRITEENABLE), 0);
            assert.equal(states.get(TriD3DRenderState.D3DRS_SRCBLEND), 2, "ONE");
            assert.equal(states.get(TriD3DRenderState.D3DRS_DESTBLEND), 2, "ONE");
            assert.equal(states.get(TriD3DRenderState.D3DRS_CULLMODE), 1, "NONE");
        }
        const authored = overlay.transparentEffects[0];
        const mouseColor = Authored(authored, "SculptingMouseColor"), mousePos = Authored(authored, "SculptingMousePos");
        const texture = Authored(authored, "SculptingTexture"), zoneColor = Authored(authored, generic.sculptZoneParameter);
        assert.deepEqual(mouseColor.map(Math.fround), [ 0.2, 0.2, 1, 1 ].map(Math.fround), "the pointer colour is the authored blue");
        assert.equal(mousePos[3], 0.5, "the authored pointer radius is 0.5, which the data's 0.06 replaces");
        assert.equal(texture[0], 40, "the authored pattern tiling is 40, which the data's 1 replaces");
        t.diagnostic(sex + ": authored SculptingMouseColor " + mouseColor + ", MousePos " + mousePos + ", ZoneColor " + zoneColor + ", Texture " + texture);

        const regions = RegionAreas(doll, generic);
        const scene = await Bind(t, device, avatar, [ ...regions.values() ].flat().flatMap(entry => entry.areas));
        const transparent = () => Array.from(doll.model.GetMeshes(), mesh => mesh.transparentAreas.length);
        const before = Batches(avatar, TriBatchType.TRIBATCHTYPE_TRANSPARENT), lengths = transparent();

        for (const [ index, map ] of generic.sculptZoneMaps.entries())
        {
            const effect = overlay.transparentEffects[index], position = [ 0.25, 1.5, -0.125 ];
            for (let cycle = 0; cycle < 3; cycle++)
            {
                assert.equal(overlay.Show(doll, map.name, 40, position), true);

                // One copy per region area, on its own mesh; drawn where its source draws.
                const copies = regions.get(map.name).reduce((sum, entry) => sum + entry.areas.length, 0);
                assert.equal(overlay._added.reduce((sum, [ , added ]) => sum + added.length, 0), copies, sex + " " + map.name + ": a copy per area");
                const drawn = regions.get(map.name).filter(entry => entry.mesh.display).flatMap(entry => entry.areas.filter(area => area.display));
                const after = Batches(avatar, TriBatchType.TRIBATCHTYPE_TRANSPARENT);
                const added = after.filter(batch => batch.material === effect);
                assert.equal(after.length - before.length, drawn.length, sex + " " + map.name + ": a transparent batch per drawn area");
                assert.equal(added.length, drawn.length, "each new batch draws the region's effect");
                assert.deepEqual(added.map(batch => batch.objectData.GetJointCount()).sort((a, b) => a - b),
                    drawn.map(area => area.GetJointCount()).sort((a, b) => a - b), "each copy skins with its source's joints");
                assert.ok(drawn.every(area => area.GetJointCount() > 0), "the sources are bound");

                // The zone and the point over the data's values, whose other components a show keeps.
                assert.deepEqual(Array.from(effect.FindParameterByName(generic.sculptZoneParameter).value), [ 1, 1, 1, Math.fround(40 / 255) ]);
                assert.deepEqual(Array.from(effect.FindParameterByName(generic.sculptPositionParameter).value), [ ...position.map(Math.fround), Math.fround(0.06) ]);
                assert.deepEqual(Array.from(effect.FindParameterByName("SculptingTexture").value), [ 1, 0, 0, 0 ]);

                overlay.Hide();
                assert.deepEqual(transparent(), lengths, sex + " " + map.name + ": Hide restores every transparent list");
                assert.equal(Batches(avatar, TriBatchType.TRIBATCHTYPE_TRANSPARENT).length, before.length);
            }
        }
        t.diagnostic(sex + ": " + [ ...regions ].map(([ name, meshes ]) => name + " " + meshes.length + " meshes, "
            + meshes.reduce((sum, entry) => sum + entry.areas.length, 0) + " areas").join("; "));

        scene.RemoveDynamic(avatar);

        // Kept alive while hidden: every resource it reaches is renewed.
        overlay.KeepAlive();
        assert.ok(overlay.transparentEffects.every(effect => effect.IsGood()));
        // The effects were gathered once after Setup: later frames do not walk the overlay.
        const walks = t.mock.method(blue.traversal, "GetResources");
        overlay.KeepAlive();
        overlay.KeepAlive();
        assert.equal(walks.mock.callCount(), 0, sex + ": no walk per frame");
        walks.mock.restore();

        // Destruct hides and ends the effects.
        assert.equal(overlay.Show(doll, "body", 20, [ 0, 0, 0 ]), true);
        const effects = Array.from(overlay.transparentEffects);
        overlay.Destruct();
        assert.deepEqual(transparent(), lengths, sex + ": Destruct leaves no copy");
        assert.ok(doll.model.GetMeshes().every(mesh => mesh.transparentAreas.every(area => !effects.includes(area.effect))));
        for (const effect of effects) assert.equal(effect.IsDestructed(), true, "the effect is ended");
        assert.equal(overlay.transparentEffects, null, "the ended overlay's list is released");
    }
    assert.ok(notGood > 0, "a Show before the effect was good was tried");
});

test("a region mesh the effect's vertex inputs are not all on still takes copies", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);
    const { controller, mgr } = Controller();
    const avatar = await controller.LoadDefault("female");
    t.after(() => avatar.Destruct());
    const doll = avatar.GetFrontDoll();
    await Until(device, () => doll.IsGood(), "the doll");
    const generic = mgr.GetGenericData();
    const overlay = new CjsAvatarSculptOverlay();
    overlay.Setup(generic, mgr.GetSculptData("female"));
    t.after(() => overlay.Destruct());
    await Until(device, () => overlay.transparentEffects.every(effect => effect.IsGood()), "the highlight effects");

    // The vertex stage's pipeline inputs against each region mesh's declaration, as the AL matches them.
    const effect = overlay.transparentEffects[0];
    const inputs = effect.shader.GetEffectDescription().techniques[0].passes[0].stageInputs[0].signature.pipelineInputs;
    assert.ok(inputs.length > 0);
    let lacking = 0;
    for (const [ index, map ] of generic.sculptZoneMaps.entries())
    {
        assert.equal(overlay.Show(doll, map.name, 10, [ 0, 0, 0 ]), true);
        for (const { mesh } of RegionAreas(doll, generic).get(map.name))
        {
            const plan = resolveBindingPlan(CarbonVertexElements(mesh.GetGeometryResource().GetMeshVertexElements(mesh.GetMeshIndex())), inputs);
            const missing = plan.entries.filter(entry => entry.element === null);
            if (missing.length > 0)
            {
                lacking++;
                assert.ok(missing.every(entry => entry.fallbackType !== null), "an unmatched input has its fallback type");
            }
            assert.ok(overlay._added.some(([ added ]) => added === mesh), mesh.name + " takes copies" + (missing.length > 0 ? " without usage " + missing.map(entry => entry.usage + ":" + entry.usageIndex).join(", ") : ""));
            assert.ok(mesh.transparentAreas.some(area => area.effect === overlay.transparentEffects[index]));
        }
        overlay.Hide();
    }
    t.diagnostic("shipped region meshes lacking a vertex input of the effect: " + lacking);

    // A body mesh carrying positions only: every other input is unmatched, with its fallback, and it still takes copies.
    const geometry = new TriGeometryRes();
    geometry.ReadCMFFile({ meshes: [ {
        bounds: { min: [ 0, 0, 0 ], max: [ 1, 1, 0 ] },
        decl: [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ],
        vertex: { position: [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ] },
        indices: [ { faces: [ 0, 1, 2 ] } ], areas: [ { firstElement: 0, elementCount: 1 } ]
    } ] });
    prepareResourceFixture(geometry);
    const bare = new Tr2Mesh(), area = new Tr2MeshArea();
    bare.SetGeometryRes(geometry);
    area.SetMaterial(doll.consumers.get(generic.sculptZoneMaps.find(map => map.name === "body").consumer)[0]);
    bare.AddArea(TriBatchType.TRIBATCHTYPE_OPAQUE, area);
    doll.model.AddMesh(bare);

    const plan = resolveBindingPlan(CarbonVertexElements(geometry.GetMeshVertexElements(0)), inputs);
    assert.equal(plan.unmatched, inputs.length - 1, "only the position is matched");
    assert.ok(plan.entries.every(entry => entry.element !== null || entry.fallbackType !== null), "each unmatched input has its fallback");
    assert.equal(overlay.Show(doll, "body", 10, [ 0, 0, 0 ]), true);
    const added = overlay._added.find(([ mesh ]) => mesh === bare);
    assert.ok(added !== undefined && added[1].length === 1, "the bare mesh takes its copy");
    assert.equal(bare.transparentAreas[0].effect, overlay.transparentEffects[generic.sculptZoneMaps.findIndex(map => map.name === "body")]);
    overlay.Hide();
    assert.equal(bare.transparentAreas.length, 0);
    doll.model.meshes.Remove(doll.model.meshes.FindKey(bare));
});

test("a sculpt pick shows the regions' bare skin, joins their decal areas to the opaque ones, and puts everything back", { skip: resources.skip ?? false, timeout: 3600000 }, async t =>
{
    await Content(t);
    const device = Device(t);

    for (const sex of [ "female", "male" ])
    {
        const { controller, factory, mgr } = Controller();
        const avatar = await controller.LoadDefault(sex);
        t.after(() => avatar.Destruct());
        const doll = avatar.GetFrontDoll();
        await Until(device, () => doll.IsGood(), sex + "'s doll");
        const generic = mgr.GetGenericData();

        // The doll's body carriers with their meshes: each carrier's slot, named by its model's path (`BeginSculptPick`'s read).
        const root = mgr.GetGenericData().sexes.find(entry => entry.name === sex).root;
        const carriers = doll.build.rules.carriers.map(carrier => ({ carrier, meshes: Array.from(doll.GetSlot(factory._dataMgr.GetPartModelData(root + carrier.path, "")).built) }));

        const meshes = Array.from(doll.model.GetMeshes());
        const displays = meshes.map(mesh => mesh.display), lists = meshes.map(mesh => [ Array.from(mesh.opaqueAreas), Array.from(mesh.decalAreas) ]);
        const owners = area => area.GetOwnerMeshes().length;
        const ownerCounts = lists.map(([ opaque, decal ]) => [ ...opaque, ...decal ].map(owners));
        const regions = RegionAreas(doll, generic);
        const inRegion = name => new Set(regions.get(name).map(entry => entry.mesh));
        const worn = new Set(carriers.flatMap(({ carrier, meshes: own }) => carrier.garment ? own : CjsAvatarBuildBody.carrierShells(own, generic)));

        const pick = new CjsAvatarSculptPick();
        for (const region of [ "", ...generic.sculptZoneMaps.map(map => map.name) ])
        {
            pick.BeginPick(doll, generic, carriers, region);
            const expected = region === "" ? new Set(generic.sculptZoneMaps.flatMap(map => [ ...inRegion(map.name) ])) : inRegion(region);
            for (const mesh of worn) expected.delete(mesh);
            for (const [ i, mesh ] of meshes.entries())
            {
                assert.equal(mesh.display, expected.has(mesh), sex + " pick '" + region + "': " + mesh.name);
                const joined = expected.has(mesh) ? [ ...lists[i][0], ...lists[i][1] ] : lists[i][0];
                assert.deepEqual(Array.from(mesh.opaqueAreas), joined);
            }
            pick.EndPick();

            assert.deepEqual(meshes.map(mesh => mesh.display), displays, sex + " pick '" + region + "': every display is back");
            for (const [ i, mesh ] of meshes.entries())
            {
                assert.deepEqual(Array.from(mesh.opaqueAreas), lists[i][0]);
                assert.deepEqual(Array.from(mesh.decalAreas), lists[i][1]);
                assert.deepEqual([ ...lists[i][0], ...lists[i][1] ].map(owners), ownerCounts[i], "the areas' owner records are back");
            }
        }
        assert.ok(inRegion("head").size > 0 && inRegion("body").size > 0);
        t.diagnostic(sex + ": " + worn.size + " worn carrier or shell meshes hidden in a pick");
    }
});
