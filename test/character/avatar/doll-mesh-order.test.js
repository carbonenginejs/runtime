// An update's meshes join the doll's model where a build of the doll puts them, by the build order the factory hands
// the doll (`CjsAvatarDoll.EndUpdate`), and no drawn mesh but a replaced slot's leaves the model's list: a character's
// transparent areas draw in the reverse of its mesh order (Tr2InteriorScene.cpp:610-631).
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatarDoll, CjsAvatarDollSlot } from "../../../npm/dist/character/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { Tr2Mesh } from "../../../npm/dist/trinity/index.js";

/** The build order of the slots these tests use. */
const ORDER = [ "head", "hair", "top" ];

/**
 * Sets a slot holding `count` meshes named `prefix0`, `prefix1` and so on, and adds them, as a build class does.
 * @param {CjsAvatarDoll} doll The doll.
 * @param {string} name The slot's name.
 * @param {number} count How many meshes.
 * @param {string} [prefix] The meshes' name prefix; the slot's name when omitted.
 * @returns {void}
 */
function Put(doll, name, count, prefix = name)
{
    const slot = new CjsAvatarDollSlot();
    doll.SetSlot(name, slot);
    const meshes = [];
    for (let i = 0; i < count; i++)
    {
        const mesh = new Tr2Mesh();
        mesh.name = prefix + i;
        meshes.push(mesh);
    }
    doll.AddMeshes(slot, meshes);
}

/**
 * The names of the doll's model's meshes, in list order.
 * @param {CjsAvatarDoll} doll The doll.
 * @returns {string[]}
 */
function Names(doll)
{
    return Array.from(doll.model.meshes, mesh => mesh.name);
}

/**
 * A doll built from the slots given, in that order, with a model of its own.
 * @param {Array<[string, number]>} slots Each slot's name and mesh count.
 * @returns {CjsAvatarDoll}
 */
function Built(slots)
{
    const doll = new CjsAvatarDoll();
    doll.model = new Tr2SkinnedModel();
    for (const [ name, count ] of slots) Put(doll, name, count);
    return doll;
}

test("a rebuilt slot's meshes join where the replaced ones were, and no other drawn mesh leaves the list", () =>
{
    const doll = Built([ [ "head", 1 ], [ "hair", 2 ], [ "top", 1 ] ]);
    assert.deepEqual(Names(doll), [ "head0", "hair0", "hair1", "top0" ]);
    const meshes = doll.model.meshes, remove = meshes.Remove, removed = [];
    meshes.Remove = function (key)
    {
        removed.push(this[key].name);
        return remove.call(this, key);
    };

    doll.StartUpdate();
    Put(doll, "hair", 2, "newhair");
    doll.EndUpdate(null, null, null, ORDER);
    assert.equal(doll.IsUpdatePending(), true);
    assert.equal(doll.CommitUpdate(), true);

    assert.deepEqual(Names(doll), [ "head0", "newhair0", "newhair1", "top0" ]);
    assert.deepEqual(removed, [ "hair0", "hair1" ], "only the replaced hair's meshes leave");
});

test("a slot an update adds joins between the slots around it in build order; one the order does not name joins last", () =>
{
    const doll = Built([ [ "head", 1 ], [ "top", 2 ] ]);

    doll.StartUpdate();
    Put(doll, "hair", 1);
    Put(doll, "cape", 1);
    doll.EndUpdate(null, null, null, ORDER);
    assert.equal(doll.CommitUpdate(), true);

    assert.deepEqual(Names(doll), [ "head0", "hair0", "top0", "top1", "cape0" ]);
});

test("CE-501: a build moves the first slots' meshes to the front, in the names' order, and an update in that order keeps them there", () =>
{
    const doll = Built([ [ "head", 2 ], [ "top", 1 ], [ "hair", 2 ], [ "glasses", 1 ] ]);
    doll.MoveMeshesFirst([ "hair", "glasses", "missing" ]);
    assert.deepEqual(Names(doll), [ "hair0", "hair1", "glasses0", "head0", "head1", "top0" ], "the rest keep their order after them");

    // The order an update joins by, as CjsAvatarFactory.meshOrder gives it: the first slots, then the rest in build order.
    doll.StartUpdate();
    Put(doll, "glasses", 1, "newglasses");
    Put(doll, "head", 1, "newhead");
    doll.EndUpdate(null, null, null, [ "hair", "glasses", "head", "top" ]);
    assert.equal(doll.CommitUpdate(), true);
    assert.deepEqual(Names(doll), [ "hair0", "hair1", "newglasses0", "newhead0", "top0" ]);
});
