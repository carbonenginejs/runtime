import assert from "node:assert/strict";
import test from "node:test";
import { CjsPaperDoll } from "../../../npm/dist/character/index.js";
import { TriTextureParameter, TriTextureRes } from "../../../npm/dist/trinity/index.js";

/** A caller-controlled asynchronous preparation. */
function Deferred()
{
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

/** A real texture parameter with isolated binding observation and no device work. */
function Parameter(resource)
{
    const parameter = new TriTextureParameter();
    parameter.GetResource = () => resource;
    parameter.SetResource = value => { resource = value; };
    return parameter;
}

/** A compositor result with observable ownership completion. */
function Prepared(parameter, resource)
{
    return {
        bindings: new Map([ [ parameter, resource ] ]),
        accepted: [],
        complete(value) { this.accepted.push(value); }
    };
}

test("publication draws live outputs until every compositor completes and adopts them together", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal;
    const first = Parameter("working 1"), second = Parameter("working 2");
    const effects = [ { resources: [ first, second ] } ];
    doll.compositors = [ Prepared(first, "old 1"), Prepared(second, "old 2") ]
        .map(value => ({ PublishMaterials: async () => value }));
    await doll.PublishMaterials(effects, signal);
    assert.equal(doll.publicationNeeded, false);

    const one = Deferred(), two = Deferred(), seen = [];
    doll.compositors = [ one, two ].map(wait => ({ PublishMaterials()
    {
        seen.push([ first.GetResource(), second.GetResource() ]);
        return wait.promise;
    } }));
    first.SetResource("new 1");
    second.SetResource("new 2");
    const pending = doll.PublishMaterials(effects, signal);
    assert.equal(doll.PublishMaterials(effects, signal), pending);
    assert.deepEqual(seen, [ [ "new 1", "new 2" ], [ "new 1", "new 2" ] ], "inputs captured synchronously");
    const preparedOne = Prepared(first, "published 1"), preparedTwo = Prepared(second, "published 2");
    one.resolve(preparedOne);
    await Promise.resolve();
    assert.equal(first.GetResource(), "new 1");
    assert.deepEqual(preparedOne.accepted, []);
    two.resolve(preparedTwo);
    await pending;
    assert.deepEqual([ first.GetResource(), second.GetResource() ], [ "published 1", "published 2" ]);
    assert.deepEqual(preparedOne.accepted, [ true ]);
    assert.deepEqual(preparedTwo.accepted, [ true ]);
    assert.equal(doll.publication, null);
});

test("a later publication finds the live target behind a published copy", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal;
    const live = new TriTextureRes();
    live.wrappedRenderTarget = {};
    const parameter = Parameter(live), effects = [ { resources: [ parameter ] } ];
    doll.compositors = [ { PublishMaterials: async () => Prepared(parameter, "published") } ];
    await doll.PublishMaterials(effects, signal);
    const wait = Deferred();
    doll.compositors = [ { PublishMaterials()
    {
        assert.equal(parameter.GetResource(), live);
        return wait.promise;
    } } ];
    const pending = doll.PublishMaterials(effects, signal);
    wait.resolve(Prepared(parameter, "next"));
    await pending;
    assert.equal(parameter.GetResource(), "next");
});

test("failure discards prepared outputs, restores bindings and retries the captured selection", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal;
    const parameter = Parameter("working"), effects = [ { resources: [ parameter ] } ];
    doll.compositors = [ { PublishMaterials: async () => Prepared(parameter, "completed") } ];
    await doll.PublishMaterials(effects, signal);
    parameter.SetResource("new working");
    const discarded = Prepared(parameter, "discarded");
    doll.compositors = [ { PublishMaterials: async () => discarded },
        { PublishMaterials: async () => { throw new Error("readback failed"); } } ];
    await assert.rejects(doll.PublishMaterials(effects, signal), /readback failed/);
    assert.deepEqual(discarded.accepted, [ false ]);
    assert.equal(parameter.GetResource(), "completed");
    assert.equal(doll.publicationNeeded, true);
    doll.compositors = [ { PublishMaterials: async () =>
    {
        assert.equal(parameter.GetResource(), "new working");
        return Prepared(parameter, "retried");
    } } ];
    await doll.PublishMaterials(effects, signal, false);
    assert.equal(parameter.GetResource(), "retried");
    assert.equal(doll.publicationNeeded, false);
});

test("a synchronous preparation failure waits for and discards earlier successful preparations", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal, wait = Deferred();
    const parameter = Parameter(null), result = Prepared(parameter, "unused");
    doll.compositors = [ { PublishMaterials: () => wait.promise },
        { PublishMaterials() { throw new Error("snapshot failed"); } } ];
    const pending = doll.PublishMaterials([ { resources: [ parameter ] } ], signal);
    const rejected = assert.rejects(pending, /snapshot failed/);
    wait.resolve(result);
    await rejected;
    assert.deepEqual(result.accepted, [ false ]);
    assert.equal(doll.publication, null);
});

test("a rollback setter failure still discards prepared resources", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal;
    const parameter = Parameter("working"), effects = [ { resources: [ parameter ] } ];
    doll.compositors = [ { PublishMaterials: async () => Prepared(parameter, "completed") } ];
    await doll.PublishMaterials(effects, signal);
    parameter.SetResource("new working");
    const discarded = Prepared(parameter, "discarded");
    doll.compositors = [ { PublishMaterials: async () => discarded }, { PublishMaterials()
    {
        parameter.SetResource = () => { throw new Error("rollback failed"); };
        throw new Error("snapshot failed");
    } } ];
    await assert.rejects(doll.PublishMaterials(effects, signal), /rollback failed/);
    assert.deepEqual(discarded.accepted, [ false ]);
});

test("aborting one character discards late outputs without touching disposed materials or a sibling", async () =>
{
    const doll = new CjsPaperDoll(), sibling = new CjsPaperDoll();
    const abort = new AbortController(), siblingSignal = new AbortController().signal;
    const parameter = Parameter("working"), siblingParameter = Parameter("sibling");
    const wait = Deferred(), result = Prepared(parameter, "discarded");
    doll.compositors = [ { PublishMaterials: () => wait.promise } ];
    sibling.compositors = [ { PublishMaterials: async () => Prepared(siblingParameter, "sibling published") } ];
    const pending = doll.PublishMaterials([ { resources: [ parameter ] } ], abort.signal);
    abort.abort();
    parameter.SetResource = () => { throw new Error("disposed material touched"); };
    wait.resolve(result);
    await assert.rejects(pending, { name: "AbortError" });
    await sibling.PublishMaterials([ { resources: [ siblingParameter ] } ], siblingSignal);
    assert.deepEqual(result.accepted, [ false ]);
    assert.equal(siblingParameter.GetResource(), "sibling published");
});

test("doll destruction rejects a late publication without rebinding", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal, wait = Deferred();
    const parameter = Parameter(null), result = Prepared(parameter, "discarded");
    doll.compositors = [ { PublishMaterials: () => wait.promise } ];
    const pending = doll.PublishMaterials([ { resources: [ parameter ] } ], signal);
    doll.Destruct();
    parameter.SetResource = () => { throw new Error("destroyed material touched"); };
    wait.resolve(result);
    await assert.rejects(pending, /Paper doll is destroyed/);
    assert.deepEqual(result.accepted, [ false ]);
    assert.throws(() => doll.PublishMaterials([], signal), /Paper doll is destroyed/);
});

test("already aborted work never starts and non-texture parameters are not inspected", async () =>
{
    const doll = new CjsPaperDoll(), abort = new AbortController();
    abort.abort();
    assert.throws(() => doll.PublishMaterials([], abort.signal), { name: "AbortError" });
    const unrelated = { GetResource() { throw new Error("not a texture parameter"); }, SetResource() {} };
    const parameter = Parameter(null);
    await doll.PublishMaterials([ { resources: [ unrelated, parameter ] } ], new AbortController().signal);
    assert.equal(parameter.GetResource(), null);
    assert.equal(doll.publicationNeeded, false);
});


test("material retirement waits for captured publication and removes future rollback and retry references", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal, gate = Deferred();
    const parameter = Parameter("working"), effects = [ { resources: [ parameter ] } ];
    doll.compositors = [ { PublishMaterials: () => gate.promise } ];
    const pending = doll.PublishMaterials(effects, signal);
    let retired = false;
    const retirement = doll.RetireMaterials(effects).then(() => { retired = true; });
    await Promise.resolve();
    assert.equal(retired, false);
    gate.resolve(Prepared(parameter, "published"));
    await pending;
    await retirement;
    assert.equal(parameter.GetResource(), "published");
    parameter.SetResource = () => assert.fail("retired parameter received a publication write");
    doll.compositors = [ { PublishMaterials: async () => { throw Error("next failed"); } } ];
    await assert.rejects(doll.PublishMaterials([], signal), /next failed/);
    doll.compositors = [];
    await doll.PublishMaterials([], signal, false);
});

test("failed publication also releases requested bindings before material retirement", async () =>
{
    const doll = new CjsPaperDoll(), signal = new AbortController().signal, gate = Deferred();
    const parameter = Parameter("working"), effects = [ { resources: [ parameter ] } ];
    doll.compositors = [ { PublishMaterials: () => gate.promise } ];
    const pending = doll.PublishMaterials(effects, signal);
    const rejected = assert.rejects(pending, /readback failed/);
    const retirement = doll.RetireMaterials(effects);
    gate.reject(Error("readback failed"));
    await rejected;
    await retirement;
    parameter.SetResource = () => assert.fail("retired parameter received a retry write");
    doll.compositors = [];
    await doll.PublishMaterials([], signal, false);
});
