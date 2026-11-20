import assert from "node:assert/strict";
import test from "node:test";
import { CjsLibrary } from "../../npm/dist/core/CjsLibrary.js";
import { TnyHangar } from "../../npm/dist/wrap/TnyHangar.js";
import { TnyShip } from "../../npm/dist/wrap/objects/TnyShip.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";
import { EveStation2 } from "../../npm/dist/trinity/eve/spaceObject/EveStation2.js";
import { EveShip2 } from "../../npm/dist/trinity/eve/spaceObject/EveShip2.js";
import { EveChildContainer } from "../../npm/dist/trinity/eve/child/EveChildContainer.js";
import { EveChildMesh } from "../../npm/dist/trinity/eve/child/EveChildMesh.js";
import { EveMultiEffect } from "../../npm/dist/trinity/eve/effect/multiEffect/EveMultiEffect.js";
import { Tr2Controller } from "../../npm/dist/trinity/controllers/Tr2Controller.js";
import { Tr2ControllerFloatVariable } from "../../npm/dist/trinity/controllers/expression/Tr2ControllerFloatVariable.js";

const DNA = "hangar:faction:race";

/**
 * A layout-built hangar: a small bay at (100, 0, 0) and a medium one at
 * (-200, 0, 0), each with its camera transition point, and one small exit
 * point beside the small bay.
 * @returns {EveStation2}
 */
function LayoutHangar()
{
    const station = new EveStation2();
    const layouts = new EveChildContainer();
    layouts.name = "layouts";
    for (const [ placement, size, translation, camera ] of [
        [ "small_dock_ships", "small", [ 100, 0, 0 ], [ 0, 10, 0 ] ],
        [ "medium_dock_ships", "medium", [ -200, 0, 0 ], [ 0, 20, 0 ] ] ])
    {
        const container = new EveChildContainer();
        container.name = placement;
        const hull = new EveChildMesh();
        hull.translation.set(translation);
        hull.ownedLocatorSets = [ { name: `${size}_dock_camera_transition_points`, locators: [ { position: camera } ] } ];
        container.objects.Append(hull);
        layouts.objects.Append(container);
    }
    const hull = new EveChildMesh();
    hull.name = "Hull";
    hull.ownedLocatorSets = [ { name: "small_dock_exit_points", locators: [ { position: [ 100, 0, 50 ] } ] } ];
    layouts.objects.Append(hull);
    station.effectChildren.Append(layouts);
    return station;
}

/**
 * A docker whose dissolve lasts the given seconds.
 * @param {number} seconds dematerializationDuration.
 * @returns {EveMultiEffect}
 */
function Docker(seconds)
{
    const effect = new EveMultiEffect(), controller = new Tr2Controller(), variable = new Tr2ControllerFloatVariable();
    Object.assign(variable, { name: "dematerializationDuration", value: seconds });
    controller.variables.Append(variable);
    effect.controllers.Append(controller);
    return effect;
}

/**
 * A library whose Fetch returns the hangar for DNA and a new docker for the docker path.
 * @param {object} t The test context.
 * @param {number} [seconds=30] Each docker's dissolve time.
 * @returns {Promise<{station: EveStation2, dockers: EveMultiEffect[], fetched: string[]}>}
 */
async function Library(t, seconds = 30)
{
    const library = new CjsLibrary();
    t.after(() => library.Shutdown());
    await library.Initialize({ sof: null, characterLibrary: null });
    const station = LayoutHangar(), dockers = [], fetched = [];
    t.mock.method(library, "Fetch", async source =>
    {
        fetched.push(source);
        if (source === DNA) return station;
        if (source === TnyHangar.docker)
        {
            dockers.push(Docker(seconds));
            return dockers.at(-1);
        }
        throw new Error(`unexpected fetch ${source}`);
    });
    return { station, dockers, fetched };
}

test("fetchInto builds the hangar into the caller's scene, leaves its values and finds its bays", async t =>
{
    const { station, fetched } = await Library(t);
    const scene = new EveSpaceScene(), bystander = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);
    scene.sunDiffuseColor.set([ 0.5, 0.25, 0.125, 1 ]);
    const postprocess = scene.postprocess;

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    assert.equal(hangar.wrapped, scene);
    assert.deepEqual(fetched, [ DNA ], "no scene file is fetched");
    assert.equal(hangar.hangar.wrapped, station);
    assert.deepEqual(Array.from(scene.objects), [ bystander, station ]);
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar ]);
    assert.deepEqual(Array.from(scene.sunDiffuseColor), [ 0.5, 0.25, 0.125, 1 ]);
    assert.equal(scene.postprocess, postprocess);

    assert.equal(hangar.kind, "layout");
    assert.deepEqual(hangar.GetBays(), [
        { index: 0, size: "small", occupied: false, position: [ 100, 0, 0 ], camera: [ 100, 10, 0 ] },
        { index: 1, size: "medium", occupied: false, position: [ -200, 0, 0 ], camera: [ -200, 20, 0 ] } ]);
    assert.deepEqual(hangar._bays[0].exit, [ 0, 0, 50, 50 ]);
    assert.equal(hangar._bays[1].exit, null);
});

test("fetchInto rejects anything but a live scene before fetching", async t =>
{
    const { fetched } = await Library(t);
    await assert.rejects(TnyHangar.fetchInto(new EveShip2(), { dna: DNA }), /live EveSpaceScene/);
    await assert.rejects(TnyHangar.fetchInto(null, { dna: DNA }), /live EveSpaceScene/);
    assert.deepEqual(fetched, []);
});

test("a ship built elsewhere docks with SetShip, and Destruct leaves the scene as it was", async t =>
{
    const { station, dockers } = await Library(t);
    const scene = new EveSpaceScene(), bystander = new EveShip2(), native = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);
    scene.objects.Append(native);
    const before = Array.from(scene.objects);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const ship = TnyShip.fromWrapped(native, { dna: "a:b:c" });
    assert.equal(await hangar.SetShip(ship, { bay: 1, entry: "docked" }), ship);
    assert.equal(hangar.GetShip(1), ship);
    assert.equal(hangar.active, 1);
    assert.equal(hangar.GetBays()[1].occupied, true);
    assert.equal(dockers.length, 1);
    assert.deepEqual(Array.from(scene.objects), [ ...before, station, dockers[0] ], "the ship was already there");
    assert.deepEqual(hangar.GetObjects(), [ hangar.hangar ]);
    assert.deepEqual(Array.from(native.translationCurve.curves[0].value), [ -200, 0, 0 ]);

    hangar.Destruct();
    assert.equal(scene.objects.length, before.length);
    before.forEach((object, index) => assert.equal(scene.objects[index], object));
    for (const curve of [ "translationCurve", "rotationCurve", "modelRotationCurve", "modelTranslationCurve" ])
        assert.equal(native[curve], null, `${curve} is the ship's own again`);
    assert.deepEqual(hangar.GetObjects(), []);
    assert.equal(hangar.GetShip(1), null);
});

test("Destruct takes out the ships the hangar added, including one still dissolving", async t =>
{
    const { dockers } = await Library(t, 30);
    const scene = new EveSpaceScene(), bystander = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(bystander);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    const first = TnyShip.fromWrapped(new EveShip2()), second = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(first, { bay: 0 });
    await hangar.SetShip(second, { bay: 0, entry: "appear" });
    assert.equal(hangar._timers.size, 1, "the first ship is dissolving");
    assert.ok(scene.objects.includes(first.wrapped));
    assert.ok(scene.objects.includes(dockers[0]));

    hangar.Destruct();
    assert.equal(hangar._timers.size, 0);
    assert.deepEqual(Array.from(scene.objects), [ bystander ]);
    assert.equal(first.wrapped.translationCurve, null);
    assert.equal(second.wrapped.translationCurve, null);
});

test("a dissolving ship the caller put in the scene stays there", async t =>
{
    const { dockers } = await Library(t, 0);
    const scene = new EveSpaceScene(), native = new EveShip2();
    t.after(() => scene.Destruct());
    scene.objects.Append(native);

    const hangar = await TnyHangar.fetchInto(scene, { dna: DNA });
    await hangar.SetShip(TnyShip.fromWrapped(native), { bay: 0 });
    const added = TnyShip.fromWrapped(new EveShip2());
    await hangar.SetShip(added, { bay: 0, entry: "appear" });
    await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(hangar._timers.size, 0);
    assert.ok(scene.objects.includes(native));
    assert.ok(!scene.objects.includes(dockers[0]));
    assert.equal(native.translationCurve, null);

    hangar.Destruct();
    assert.deepEqual(Array.from(scene.objects), [ native ]);
});
