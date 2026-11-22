// The stage's characters as catalogue data (`stagePlaces`, `stageCharacterNames` generic rows): where each character a
// host puts on its stage stands, and the names it gives them, read through the avatar controller
// (`GetStageCharacterData`), which needs no avatar. Each answer is the caller's own copy. A generic that names none
// gives empty lists. No content is read.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarController, CjsAvatarDataMgr, CjsAvatarFactory } from "../../../npm/dist/character/index.js";

/**
 * A controller over a new avatar factory and a catalogue of the given data.
 * @param {object} data The catalogue's data (`CjsAvatarDataMgr.SetData`).
 * @returns {CjsAvatarController}
 */
function Stage(data)
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(data), true);
    const factory = new CjsAvatarFactory();
    factory.SetDataMgr(mgr);
    const controller = new CjsAvatarController();
    controller.SetFactory(factory);
    return controller;
}

test("the shipped stage places each character from the first at the origin, with a name for each", () =>
{
    const controller = Stage(CjsAvatarDataMgr.shippedData());
    const { places, names } = controller.GetStageCharacterData();

    assert.ok(places.length > 1, "room for more than one character");
    assert.deepEqual(places[0], [ 0, 0, 0 ], "a stage of one stands it at the origin, facing +Z");
    for (const place of places) assert.ok(Array.isArray(place) && place.length === 3 && place.every(Number.isFinite), "x, z and heading");
    assert.equal(new Set(places.map(place => place.join())).size, places.length, "no two stand in one place");
    assert.ok(names.length >= places.length, "a name for every place");
    assert.equal(new Set(names).size, names.length, "no name twice");
});

test("each answer is the caller's own copy", () =>
{
    const controller = Stage(CjsAvatarDataMgr.shippedData());
    const first = controller.GetStageCharacterData();
    first.places[0][0] = 99;
    first.places.push([ 1, 2, 3 ]);
    first.names[0] = "changed";

    const second = controller.GetStageCharacterData();
    assert.deepEqual(second.places[0], [ 0, 0, 0 ]);
    assert.notEqual(second.places.length, first.places.length);
    assert.notEqual(second.names[0], "changed");
});

test("a catalogue that names no places or names gives empty lists", () =>
{
    const data = CjsAvatarDataMgr.shippedData();
    data.generic.stagePlaces = [];
    data.generic.stageCharacterNames = [];
    assert.deepEqual(Stage(data).GetStageCharacterData(), { places: [], names: [] });
});
