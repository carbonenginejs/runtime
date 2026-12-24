// The doll: `CjsAvatarDoll` holds a `Tr2SkinnedModel` and each part type's slot, keeps the
// res path of every texture and geometry a slot holds, and is the notify target for them. Created empty; slots hold
// and release; a held resource expired through resMan's notify sweep empties its slot and keeps the path, and the next
// use requests it again and gives the same doll; a morph-baked geometry is baked again once per reload;
// `KeepAlive()` renews every resource the doll's members reach.
//
// Game files are never committed (org rule). The real-content tests read one body carrier geometry and two textures
// of the body folder the catalogue names through tools-core's service, and skip when it is not running
// (CJS_TOOLS_SERVER, default http://127.0.0.1:5510). Expiry is driven as the resource tests drive it: the manager's
// activity time moves past the link expiry and `notify.Update` sweeps.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsAvatar, CjsAvatarDataMgr, CjsAvatarDoll, CjsAvatarDollSlot } from "../../../npm/dist/character/index.js";
import { BlueResMan, MotherLode, blue } from "../../../npm/dist/blue/index.js";
import { Tr2SkinnedModel } from "../../../npm/dist/character/trinity/trinityCore/Tr2SkinnedModel.js";
import { configureResourceManager } from "../../support/configuredResMan.js";
import "../../support/frameLoop.js";
import { clientResources } from "../../support/clientResources.js";

const resources = await clientResources();

/** The link expiry the tests set, in seconds, and a time past it. */
const EXPIRY = 1, PAST_EXPIRY = 5000;

/**
 * The content: the first body carrier's geometry and the first two `.dds` textures of the body folder, for the
 * female sex, as the catalogue names them.
 * @returns {{ geometry: string, textures: string[] }}
 */
function ContentPaths()
{
    const mgr = new CjsAvatarDataMgr();
    assert.equal(mgr.SetData(CjsAvatarDataMgr.shippedData()), true);
    const generic = mgr.GetGenericData();
    const sex = generic.sexes.find(value => value.name === "female");
    const carrier = sex.root + generic.bodyCarriers[0].path + "/";
    const body = sex.root + sex.body + "/";
    const geometry = resources.Paths(".gr2").filter(path => path.startsWith(carrier))[0];
    const textures = resources.Paths(".dds").filter(path => path.startsWith(body)).slice(0, 2);
    assert.ok(geometry, "the carrier ships a geometry");
    assert.equal(textures.length, 2, "the body folder ships two textures");
    return { geometry, textures };
}

/**
 * A manager reading the client's files, with a clock the test moves, installed as `blue.resMan` for one test.
 * @returns {Promise<{ manager: BlueResMan, Expire: () => void, Advance: (ms: number) => void }>}
 */
async function Manager(t)
{
    const previous = blue.resMan;
    let time = 1000;
    const manager = new BlueResMan({ motherLode: new MotherLode({ now: () => time }), autoPurgePolicy: false, source: { Read: path => resources.Read(path) } });
    await configureResourceManager(manager);
    manager.linkExpirySeconds = EXPIRY;
    manager.activityTime = time;
    t.after(() =>
    {
        try { manager.Clear(); }
        finally { blue.resMan = previous; }
    });
    return {
        manager,
        /** Moves the clock past the link expiry with no use, then sweeps the links. */
        Expire()
        {
            time += PAST_EXPIRY;
            manager.activityTime = time;
            manager.notify.Update(time);
        },
        /** Moves the clock on by a step, then sweeps the links. */
        Advance(ms)
        {
            time += ms;
            manager.activityTime = time;
            manager.notify.Update(time);
        }
    };
}

/** A slot holding one geometry and the given textures. */
function Slot(geometry, textures)
{
    const slot = new CjsAvatarDollSlot();
    if (geometry !== null) slot.SetGeometry(geometry);
    textures.forEach(path => slot.SetTexture(path));
    return slot;
}

/** Every resource a slot holds. */
function Held(slot)
{
    return [ ...slot.textures, ...slot.geometry ].map(entry => entry.resource);
}

/** The resources this doll is linked to, as a set. */
function Linked(manager, doll)
{
    return new Set(manager.notify.GetByOwner(doll).map(link => link.resource));
}

test("the debug mode the avatar hands each frame marks nothing changed until it binds or ends", t =>
{
    const doll = new CjsAvatarDoll();
    const walks = t.mock.method(blue.traversal, "GetResources");
    for (let frame = 0; frame < 5; frame++)
    {
        doll.SetDebugMode(CjsAvatar.DebugMode.DEBUG_NONE);
        doll.KeepAlive();
    }
    assert.equal(walks.mock.callCount(), 1, "the members are walked once, not each frame");

    for (let frame = 0; frame < 5; frame++)
    {
        doll.SetDebugMode(CjsAvatar.DebugMode.DEBUG_FLAT);
        doll.KeepAlive();
    }
    assert.equal(walks.mock.callCount(), 1, "a debug mode with nothing to bind changes nothing");

    doll.SetDebugMode(CjsAvatar.DebugMode.DEBUG_NONE);
    doll.KeepAlive();
    doll.KeepAlive();
    assert.equal(walks.mock.callCount(), 2, "ending the debug mode walks once");
});

test("a doll is created empty", () =>
{
    const doll = new CjsAvatarDoll();
    assert.equal(doll.model, null);
    assert.equal(doll.GetSlot("body"), null);
    assert.deepEqual(blue.traversal.GetResources(doll, []), []);
    assert.equal(doll.IsGood(), true, "nothing held, nothing pending");
    assert.deepEqual(blue.resMan.notify.GetByOwner(doll), []);
});

test("slots round-trip, link what they hold, and a slot set over a filled one drops only the old links", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const { manager } = await Manager(t);
    const { geometry, textures } = ContentPaths();
    const doll = new CjsAvatarDoll();

    const body = Slot(geometry, textures);
    doll.SetSlot("body", body);
    assert.equal(doll.GetSlot("body"), body);
    const [ texture0, texture1, carrier ] = Held(body);
    assert.ok(texture0 && texture1 && carrier, "each path is requested through resMan");
    assert.deepEqual([ ...body.textures, ...body.geometry ].map(entry => entry.path), [ ...textures, geometry ]);
    assert.deepEqual(Linked(manager, doll), new Set([ texture0, texture1, carrier ]));

    await Promise.all([ texture0, texture1, carrier ].map(resource => manager.Ready(resource)));
    assert.equal(doll.IsGood(), true);
    assert.equal(doll.GetTexture("body", textures[0]), texture0);
    assert.equal(doll.GetGeometry("body", geometry), carrier);
    assert.deepEqual(new Set(blue.traversal.GetResources(doll, [])), new Set([ texture0, texture1, carrier ]), "every held resource is reachable");

    // Another part type holds the first texture too; a link is one per owner and resource.
    doll.SetSlot("head", Slot(null, [ textures[0] ]));
    assert.equal(doll.GetSlot("head").GetTextureByPath(textures[0]).resource, texture0, "one handle per path");

    // The body slot is replaced by one holding only the second texture: the geometry's link goes, the first
    // texture's stays for the head, the second's is renewed.
    const replacement = Slot(null, [ textures[1] ]);
    doll.SetSlot("body", replacement);
    assert.equal(doll.GetSlot("body"), replacement);
    assert.deepEqual(Linked(manager, doll), new Set([ texture0, texture1 ]));
    assert.equal(doll.IsGood(), true);

    // Teardown drops every link the doll holds and empties its slots.
    doll.OnDestruct();
    assert.deepEqual(manager.notify.GetByOwner(doll), []);
    assert.equal(doll.GetSlot("body"), null);
});

test("an expired resource empties its slot and keeps its path; the next use requests it again and the doll is the same", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const run = await Manager(t);
    const { manager } = run;
    const { geometry, textures } = ContentPaths();
    const doll = new CjsAvatarDoll();
    const model = new Tr2SkinnedModel();
    model.geometryResPath = geometry;
    model.Initialize();
    doll.model = model;
    const body = Slot(geometry, textures);
    doll.SetSlot("body", body);
    const held = Held(body);
    await Promise.all([ ...held, model.geometryRes ].map(resource => manager.Ready(resource)));
    assert.equal(doll.IsGood(), true);
    const paths = [ ...body.textures, ...body.geometry ].map(entry => entry.path);

    // Expiry empties every entry and the model's geometry, and keeps every path.
    run.Expire();
    assert.deepEqual(Held(body), [ null, null, null ]);
    assert.deepEqual([ ...body.textures, ...body.geometry ].map(entry => entry.path), paths);
    assert.equal(model.geometryRes, null);
    assert.equal(model.geometryResPath, geometry);
    assert.deepEqual(manager.notify.GetByOwner(doll), []);

    // A use requests the one entry again, the same handle, linked again.
    assert.equal(doll.GetTexture("body", textures[1]), held[1]);
    assert.equal(body.GetTextureByPath(textures[1]).resource, held[1]);
    assert.deepEqual(Linked(manager, doll), new Set([ held[1] ]));

    // IsGood requests the rest again, never throws, and the doll is the same.
    assert.doesNotThrow(() => doll.IsGood());
    assert.deepEqual(Held(body), held);
    assert.equal(model.geometryRes, held[2], "the model's geometry is requested again from its path");
    assert.deepEqual(Linked(manager, doll), new Set(held));
    assert.equal(doll.IsGood(), true);
    for (const resource of held) assert.equal(resource.IsGood(doll), true);

    // Expired again with no use in between: still no throw, same doll.
    run.Expire();
    assert.equal(doll.IsGood(), true);
    assert.deepEqual(Held(body), held);
});

test("a morph-baked geometry is baked again once per reload, and once when requested again after expiry", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const run = await Manager(t);
    const { manager } = run;
    const { geometry, textures } = ContentPaths();
    const doll = new CjsAvatarDoll();
    const bakes = [];
    const morphs = { weights: [ { name: "a", value: 0.5 } ] };
    doll.morphBake = (owner, resource, value) => bakes.push([ owner, resource, value ]);
    doll.SetMorphBake(geometry, morphs);

    const body = Slot(geometry, textures);
    doll.SetSlot("body", body);
    const carrier = body.GetGeometryByPath(geometry).resource;
    await Promise.all(Held(body).map(resource => manager.Ready(resource)));
    assert.equal(bakes.length, 1, "baked once the geometry is good; no texture bakes");
    assert.deepEqual(bakes[0], [ doll, carrier, morphs ]);

    bakes.length = 0;
    carrier.Reload();
    await manager.Ready(carrier);
    assert.equal(carrier.IsGood(), true);
    assert.equal(bakes.length, 1, "a reload brings back the unmorphed file; the bake runs again once");
    assert.equal(bakes[0][1], carrier);

    bakes.length = 0;
    run.Expire();
    assert.equal(body.GetGeometryByPath(geometry).resource, null);
    assert.equal(doll.GetGeometry("body", geometry), carrier);
    assert.equal(bakes.length, 1, "requested again while prepared: the link's rebuild bakes once");

    // Without its key, a geometry is not baked.
    bakes.length = 0;
    doll.RemoveMorphBake(geometry);
    carrier.Reload();
    await manager.Ready(carrier);
    assert.equal(bakes.length, 0);
});

test("KeepAlive renews every resource the doll's members reach, its model's included", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const { manager } = await Manager(t);
    const { geometry, textures } = ContentPaths();
    const doll = new CjsAvatarDoll();
    const model = new Tr2SkinnedModel();
    model.geometryResPath = geometry;
    model.Initialize();
    doll.model = model;
    doll.SetSlot("body", Slot(null, textures));
    doll.SetSlot("head", Slot(geometry, []));
    const held = [ ...Held(doll.GetSlot("body")), ...Held(doll.GetSlot("head")), model.geometryRes ];
    await Promise.all(held.map(resource => manager.Ready(resource)));

    const renewed = [];
    for (const resource of new Set(held))
    {
        const keepAlive = resource.KeepAlive;
        resource.KeepAlive = function()
        {
            renewed.push(this);
            return keepAlive.call(this);
        };
    }
    doll.KeepAlive();
    assert.deepEqual(new Set(renewed), new Set(held), "each held resource");
    assert.equal(renewed.length, new Set(held).size, "once each");
    assert.deepEqual(new Set(doll._gathered), new Set(held), "the gathered list is what the members reach");
});

test("a hidden doll keeps what it holds through expiry with no walk per frame, and walks once after a swap", { skip: resources.skip ?? false, timeout: 300000 }, async t =>
{
    const run = await Manager(t);
    const { manager } = run;
    const { geometry, textures } = ContentPaths();
    const doll = new CjsAvatarDoll();
    const model = new Tr2SkinnedModel();
    model.geometryResPath = geometry;
    model.Initialize();
    doll.model = model;
    doll.SetSlot("body", Slot(null, textures));
    await Promise.all([ ...Held(doll.GetSlot("body")), model.geometryRes ].map(resource => manager.Ready(resource)));
    const walks = t.mock.method(blue.traversal, "GetResources");

    // Ten frames, each a little under the link expiry: one walk in all, and everything held at the end.
    for (let frame = 0; frame < 10; frame++)
    {
        doll.KeepAlive();
        run.Advance(600);
    }
    assert.equal(walks.mock.callCount(), 1, "the members are walked once, not each frame");
    assert.ok(Held(doll.GetSlot("body")).every(resource => resource !== null), "the slot's resources survive expiry");

    // A swap changes what the doll holds: the next frame walks once, and later frames do not.
    doll.SetSlot("head", Slot(geometry, []));
    doll.KeepAlive();
    doll.KeepAlive();
    assert.equal(walks.mock.callCount(), 2, "one walk after the swap");

    // Without KeepAlive the same frames expire the slot's links.
    for (let frame = 0; frame < 10; frame++) run.Advance(600);
    assert.ok(Held(doll.GetSlot("body")).every(resource => resource === null), "unrenewed, the slot's resources expire");
});