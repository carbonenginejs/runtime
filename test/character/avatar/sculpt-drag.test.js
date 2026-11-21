// The sculpt drag and pick doors (character plan, layer 10; Graphene gap list R4): `GetSculptDragWeightData` turns a
// location's morphs, their weights at the press and the pixels dragged into the weights `SetSculpt` takes, by the
// generic's `sculptDragScale` and `sculptDragAxes`; `PickSculptZone` picks the scene once over every sculpt region and
// once over each alone, names the region pressed, and gives its zone, location, morphs and their weights.
//
// The drag's data is Graphene's old rule (graphene 017e43f `sculptPicking.js:74, 135-159`, `DRAG_SCALE` and
// `DragWeights`), copied below with its site, and the door's answer is compared with it, held to `SetSculpt`'s range.
// Headless, over the shipped catalogue data; no game file is read.
import test from "node:test";
import assert from "node:assert/strict";
import {
    CjsAvatarController, CjsAvatarDataMgr, CjsAvatarDefinition, CjsAvatarFactory, CjsAvatarPart
} from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { ITr2PickableScene } from "../../../npm/dist/trinity/index.js";

/** Graphene's `DRAG_SCALE` (graphene 017e43f `sculptPicking.js:74`). */
const DRAG_SCALE = 1 / 150;

/**
 * Graphene's `DragWeights`, as it was (graphene 017e43f `sculptPicking.js:144-159`), over a direction map whose missing
 * morphs are "" (the controller's `GetSculptMorphData`) where Graphene's were null.
 * @param {Object<string, string>} morphs Each direction's morph, "" for none.
 * @param {Map<string, number>} start Each morph's weight at the press.
 * @param {number} dx Pixels dragged right.
 * @param {number} dy Pixels dragged down.
 * @returns {Map<string, number>}
 */
function DragWeights(morphs, start, dx, dy, scale = DRAG_SCALE)
{
    const weight = name => (name ? start.get(name) ?? 0 : 0);
    const sideways = !!(morphs.left || morphs.right);
    const vertical = weight(morphs.up) - weight(morphs.down) - (sideways ? dy : dy + dx) * scale;
    const horizontal = weight(morphs.right) - weight(morphs.left) + dx * scale;
    const out = new Map();
    if (morphs.up) out.set(morphs.up, Math.max(0, vertical));
    if (morphs.down) out.set(morphs.down, Math.max(0, -vertical));
    if (sideways)
    {
        if (morphs.right) out.set(morphs.right, Math.max(0, horizontal));
        if (morphs.left) out.set(morphs.left, Math.max(0, -horizontal));
    }
    return out;
}

/**
 * A controller over a real avatar factory and a catalogue of the shipped data (or the data a test changes), its sculpt
 * limits stood in for: the drag door reads only the drag data and the sculpt ranges.
 * @param {import("node:test").TestContext} t The test.
 * @param {(data: object) => void} [change] Changes the shipped data before the catalogue takes it.
 * @returns {{ controller: CjsAvatarController, factory: CjsAvatarFactory }}
 */
function Controller(t, change = () => {})
{
    const data = CjsAvatarDataMgr.shippedData();
    change(data);
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    // Every face limit starts at 0 in the shipped files; these stand in for one bloodline's.
    t.mock.method(factory, "GetSculptLimitData", () => [ { name: "nosetip_upshape", min: 0, max: 0.3 }, { name: "nosetip_downshape", min: 0, max: 0.2 } ]);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    t.after(() => { CjsAvatarController.characterSculptRestricted = false; });
    return { controller, factory };
}

/** A location with every direction's morph. */
const FOUR = { up: "nosetip_upshape", down: "nosetip_downshape", left: "nosetip_leftshape", right: "nosetip_rightshape" };

/** A location with only its up and down morphs (one mode). */
const UP_DOWN = { up: "chin_upshape", down: "chin_downshape", left: "", right: "" };

/** A location with only its left and right morphs. */
const LEFT_RIGHT = { up: "", down: "", left: "ears_leftshape", right: "ears_rightshape" };

/** A location with only its up morph. */
const UP_ONLY = { up: "jaw_upshape", down: "", left: "", right: "" };

/**
 * Every morph of a location at a weight, by name.
 * @param {Object<string, string>} morphs The location's morphs.
 * @param {number[]} values A weight per direction in up, down, left, right order.
 * @returns {Object<string, number>}
 */
function Start(morphs, values)
{
    const out = {};
    [ "up", "down", "left", "right" ].forEach((direction, i) => { if (morphs[direction] !== "") out[morphs[direction]] = values[i]; });
    return out;
}

test("the drag's scale and axes are the data's, Graphene's DRAG_SCALE and DragWeights pairs", t =>
{
    const { factory } = Controller(t);
    assert.deepEqual(factory.GetSculptDragData(), {
        scale: DRAG_SCALE,
        axes: [
            { name: "vertical", direction: "up", negativeDirection: "down", drag: [ 0, -1 ], oneModeDrag: [ -1, -1 ] },
            { name: "horizontal", direction: "right", negativeDirection: "left", drag: [ 1, 0 ], oneModeDrag: [ 1, 0 ] }
        ]
    });
    const first = factory.GetSculptDragData();
    first.axes[0].drag[1] = 5;
    assert.equal(factory.GetSculptDragData().axes[0].drag[1], -1, "a copy, not the catalogue's");
});

test("each axis moves its pair: up and down on a vertical drag, right and left on a horizontal one, from the press's weights", t =>
{
    const { controller } = Controller(t);
    const start = Start(FOUR, [ 0.2, 0, 0, 0.1 ]);

    // 30 pixels up: up gains 30/150, the horizontal pair keeps its weights.
    const up = controller.GetSculptDragWeightData(FOUR, start, 0, -30);
    assert.ok(Math.abs(up.nosetip_upshape - 0.4) < 1e-12);
    assert.deepEqual({ ...up, nosetip_upshape: 0 }, { nosetip_upshape: 0, nosetip_downshape: 0, nosetip_rightshape: 0.1, nosetip_leftshape: 0 });

    // 60 pixels down from 0.2 up: the value passes 0 and the down morph takes its size.
    const down = controller.GetSculptDragWeightData(FOUR, start, 0, 60);
    assert.equal(down.nosetip_upshape, 0);
    assert.ok(Math.abs(down.nosetip_downshape - 0.2) < 1e-12);

    // 45 pixels left from 0.1 right: right goes to 0 and left takes 0.2; the vertical pair keeps its weights.
    const left = controller.GetSculptDragWeightData(FOUR, start, -45, 0);
    assert.equal(left.nosetip_rightshape, 0);
    assert.ok(Math.abs(left.nosetip_leftshape - 0.2) < 1e-12);
    assert.ok(Math.abs(left.nosetip_upshape - 0.2) < 1e-12);
    assert.equal(left.nosetip_downshape, 0);

    // Nothing dragged: every morph at its press weight.
    assert.deepEqual(controller.GetSculptDragWeightData(FOUR, start, 0, 0), start);
});

test("a location with only up and down puts both drag axes on them, left acting as up and right as down", t =>
{
    const { controller } = Controller(t);
    const start = Start(UP_DOWN, [ 0, 0, 0, 0 ]);
    const left = controller.GetSculptDragWeightData(UP_DOWN, start, -30, 0);
    assert.ok(Math.abs(left.chin_upshape - 0.2) < 1e-12);
    assert.equal(left.chin_downshape, 0);
    const right = controller.GetSculptDragWeightData(UP_DOWN, start, 30, 0);
    assert.equal(right.chin_upshape, 0);
    assert.ok(Math.abs(right.chin_downshape - 0.2) < 1e-12);
    // Up and left add; up and right cancel.
    assert.ok(Math.abs(controller.GetSculptDragWeightData(UP_DOWN, start, -30, -30).chin_upshape - 0.4) < 1e-12);
    assert.deepEqual(controller.GetSculptDragWeightData(UP_DOWN, start, 30, -30), { chin_upshape: 0, chin_downshape: 0 });

    // Only left and right: a vertical drag moves nothing. Only an up morph: it alone is written.
    assert.deepEqual(controller.GetSculptDragWeightData(LEFT_RIGHT, Start(LEFT_RIGHT, [ 0, 0, 0.1, 0 ]), 0, -90), { ears_leftshape: 0.1, ears_rightshape: 0 });
    assert.deepEqual(Object.keys(controller.GetSculptDragWeightData(UP_ONLY, Start(UP_ONLY, [ 0, 0, 0, 0 ]), -15, 0)), [ "jaw_upshape" ]);

    // A location with none: nothing.
    assert.deepEqual(controller.GetSculptDragWeightData({ up: "", down: "", left: "", right: "" }, {}, 10, 10), {});
});

test("the door gives Graphene's DragWeights, held to SetSculpt's range, over every kind of location", t =>
{
    const { controller } = Controller(t);
    const held = (name, weight) =>
    {
        const range = controller.GetSculptRangeData(name);
        return Math.min(range.max, Math.max(range.min, weight));
    };
    for (const restricted of [ false, true ])
    {
        CjsAvatarController.characterSculptRestricted = restricted;
        for (const morphs of [ FOUR, UP_DOWN, LEFT_RIGHT, UP_ONLY ])
        {
            for (const values of [ [ 0, 0, 0, 0 ], [ 0.2, 0, 0, 0.1 ], [ 0, 0.5, 0.3, 0 ], [ 0.9, 0, 0, 0.9 ] ])
            {
                const start = Start(morphs, values);
                for (const [ dx, dy ] of [ [ 0, 0 ], [ 17, -40 ], [ -90, 25 ], [ 300, 300 ], [ -300, -300 ], [ 5, 0 ], [ 0, -5 ] ])
                {
                    const old = DragWeights(morphs, new Map(Object.entries(start)), dx, dy);
                    const expected = Object.fromEntries([ ...old ].map(([ name, weight ]) => [ name, held(name, weight) ]));
                    const actual = controller.GetSculptDragWeightData(morphs, start, dx, dy);
                    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), JSON.stringify({ restricted, morphs, values, dx, dy }));
                    for (const name in expected) assert.ok(Math.abs(actual[name] - expected[name]) < 1e-12, JSON.stringify({ restricted, name, values, dx, dy, actual, expected }));
                }
            }
        }
    }
});

test("each weight is held to its morph's range: the data's free range, or the archetype's limits while restricted", t =>
{
    const { controller } = Controller(t);
    const start = Start(FOUR, [ 0, 0, 0, 0 ]);

    // Free: 300 pixels up would be 2; the shipped range holds it at 1. A limit-less morph keeps the range restricted too.
    assert.equal(controller.GetSculptDragWeightData(FOUR, start, 0, -300).nosetip_upshape, 1);
    assert.equal(controller.GetSculptDragWeightData(FOUR, start, 0, 300).nosetip_downshape, 1);
    CjsAvatarController.characterSculptRestricted = true;
    assert.equal(controller.GetSculptDragWeightData(FOUR, start, 0, -300).nosetip_upshape, 0.3);
    assert.equal(controller.GetSculptDragWeightData(FOUR, start, 0, 300).nosetip_downshape, 0.2);
    assert.equal(controller.GetSculptDragWeightData(FOUR, start, 300, 0).nosetip_rightshape, 1);
});

test("the scale per pixel and the axes come from the data", t =>
{
    const start = Start(FOUR, [ 0, 0, 0, 0 ]);
    const { controller: scaled } = Controller(t, data => { data.generic.sculptDragScale = 0.01; });
    assert.ok(Math.abs(scaled.GetSculptDragWeightData(FOUR, start, 0, -30).nosetip_upshape - 0.3) < 1e-12);

    // An axis turned round: a drag down raises up.
    const { controller: turned } = Controller(t, data => { data.generic.sculptDragAxes[0].drag[1] = 1; });
    assert.ok(Math.abs(turned.GetSculptDragWeightData(FOUR, start, 0, 30).nosetip_upshape - 0.2) < 1e-12);

    // A one-mode location that keeps only its vertical drag.
    const { controller: plain } = Controller(t, data => { data.generic.sculptDragAxes[0].oneModeDrag[0] = 0; });
    assert.deepEqual(plain.GetSculptDragWeightData(UP_DOWN, Start(UP_DOWN, [ 0, 0, 0, 0 ]), -30, 0), { chin_upshape: 0, chin_downshape: 0 });
});

test("the catalogue refuses a drag axis naming a direction the morph names do not use", () =>
{
    const data = CjsAvatarDataMgr.shippedData();
    data.generic.sculptDragAxes[1].negativeDirection = "west";
    assert.throws(() => new CjsAvatarDataMgr().SetData(data), /Sculpt drag axis horizontal has an unknown negativeDirection "west"/);
});

/**
 * A controller over a stand-in factory and avatar, and a stand-in scene whose pick answers by the region
 * `BeginSculptPick` showed: the pick door's order, region match and answers, with no device.
 * @param {Object<string, ?number[]>} hits The point each pick hits the avatar at, by region shown ("" for every region);
 *   null for a miss.
 * @param {?{ value: number, location: string }} zone The zone at the texel.
 * @param {Object<string, string>} morphs The location's morphs.
 */
function Picker(hits, zone, morphs)
{
    const { PICK_OBJECT, PICK_POSITION, PICK_UV } = ITr2PickableScene.PickComponent;
    const calls = [], doll = {}, avatar = { GetFrontDoll: () => doll };
    let shown = null;
    const factory = {
        GetArchetypeName: () => "archetype",
        GetDefaultMorphData: () => [ { name: "nosetip_downshape", value: 0.25 } ],
        GetSculptData: () => ({ regions: [ { name: "head", zoneMap: "", pattern: "", zones: [] }, { name: "body", zoneMap: "", pattern: "", zones: [] } ] }),
        BeginSculptPick: (definition, front, region) => { assert.equal(front, doll); calls.push([ "Begin", region ]); shown = region; },
        EndSculptPick: () => { calls.push([ "End" ]); shown = null; },
        GetSculptZoneData: (region, u, v) => { calls.push([ "Zone", region, u, v ]); return zone; },
        GetSculptMorphData: (definition, front, location) => { calls.push([ "Morphs", location ]); return { ...morphs }; }
    };
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    const definition = new CjsAvatarDefinition();
    definition.SetPart("archetype", CjsGraph.from(CjsAvatarPart, { option: "archetypes/cdshape", sculpt: { nosetip_upshape: 0.5 } }));
    controller._definition = definition;
    controller._avatar = avatar;

    let reads = 0;
    const scene = {
        Pick(x, y, projection, view, viewport, components)
        {
            assert.deepEqual([ x, y, projection, view, viewport ], [ 10, 20, "projection", "view", "viewport" ]);
            assert.equal(components, PICK_OBJECT | PICK_POSITION | PICK_UV);
            assert.notEqual(shown, null, "each pick renders between BeginSculptPick and EndSculptPick");
            calls.push([ "Pick", shown ]);
            const point = hits[shown];
            // Every pick is asked for before any read back is awaited.
            return Promise.resolve().then(() =>
            {
                reads++;
                return new Map([ [ PICK_OBJECT, point ? avatar : null ], [ PICK_POSITION, point ? point.slice() : null ], [ PICK_UV, [ 0.25, 0.75 ] ] ]);
            });
        }
    };
    const Pick = () => controller.PickSculptZone(scene, 10, 20, "projection", "view", "viewport");
    return { calls, Pick, reads: () => reads };
}

test("the pick door picks over every region, then each alone, and names the region whose own pick hits the same point", async () =>
{
    const { calls, Pick } = Picker({ "": [ 0, 1.6, 0.1 ], head: [ 0, 1.6, 0.1 ], body: [ 0, 1.5, 0.2 ] },
        { value: 20, location: "NoseTip" }, FOUR);
    const zone = await Pick();
    assert.deepEqual(calls, [
        [ "Begin", "" ], [ "Pick", "" ], [ "End" ],
        [ "Begin", "head" ], [ "Pick", "head" ], [ "End" ],
        [ "Begin", "body" ], [ "Pick", "body" ], [ "End" ],
        [ "Zone", "head", 0.25, 0.75 ], [ "Morphs", "NoseTip" ]
    ]);
    // Each morph's weight now: its sculpt, else the sex's default morph, else 0.
    assert.deepEqual(zone, {
        region: "head", zone: 20, location: "NoseTip", position: [ 0, 1.6, 0.1 ], uv: [ 0.25, 0.75 ], morphs: FOUR,
        weights: { nosetip_upshape: 0.5, nosetip_downshape: 0.25, nosetip_leftshape: 0, nosetip_rightshape: 0 }
    });

    // The body's own pick at the same point: the body.
    const body = await Picker({ "": [ 0, 1, 0 ], head: [ 0, 1.6, 0 ], body: [ 0, 1, 0 ] }, { value: 50, location: "Chest" }, UP_DOWN).Pick();
    assert.equal(body.region, "body");
    assert.deepEqual(body.weights, { chin_upshape: 0, chin_downshape: 0 }, "only the morphs the body carries");
});

test("the pick door answers null where the pixel misses, no region hits the same point, the texel is no zone's, or the body carries none of its morphs", async () =>
{
    const zone = { value: 20, location: "NoseTip" };
    assert.equal(await Picker({ "": null, head: null, body: null }, zone, FOUR).Pick(), null);
    assert.equal(await Picker({ "": [ 0, 1, 0 ], head: [ 0, 1, 0.0001 ], body: null }, zone, FOUR).Pick(), null);
    const noZone = Picker({ "": [ 0, 1, 0 ], head: [ 0, 1, 0 ], body: null }, null, FOUR);
    assert.equal(await noZone.Pick(), null);
    assert.equal(noZone.calls.some(call => call[0] === "Morphs"), false);
    assert.equal(await Picker({ "": [ 0, 1, 0 ], head: [ 0, 1, 0 ], body: null }, zone, { up: "", down: "", left: "", right: "" }).Pick(), null);
});
