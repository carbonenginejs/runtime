import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterAppearanceResolver, CjsPaperDollDefinition, CjsPaperDollInstance } from "../../../npm/dist/character/index.js";
import { CjsCharacterYamlFormat } from "../../../npm/dist/resource/formats/character/index.js";

/** One authored request or occlusion, read by the format, then by the resolver. */
const decodeUtilityShape = text => CjsCharacterAppearanceResolver.decodeUtilityShape(CjsCharacterYamlFormat.decodeModifier(text, "###", "test"));
const decodeUtilityOcclusion = text => CjsCharacterAppearanceResolver.decodeUtilityOcclusion(CjsCharacterYamlFormat.decodeModifier(text, "#", "test"));

/** A worn item: its owner, its requests and its occlusions, each decoded and carrying the owner. */
function Item(owner, requests = [], occlusions = [])
{
    return {
        owner,
        requests: requests.map(value => ({ ...decodeUtilityShape(value), owner })),
        occlusions: occlusions.map(value => ({ ...decodeUtilityOcclusion(value), protectedOwner: null, owner }))
    };
}

const none = { suppressed: [], cyclic: [] };

test("a suppressed owner's item is inactive and adds no shapes", () =>
{
    const definition = new CjsPaperDollDefinition();
    const items = [ Item("topOuter", [ "utilityshapes/pinchbootankleshape" ]), Item("feet", [ "utilityshapes/pantstuckshinshape" ]) ];
    const fitting = CjsPaperDollInstance.fitting(definition, items, { suppressed: [ "topOuter" ], cyclic: [ "outer" ] });
    assert.deepEqual(fitting, { weights: { pantstuckshinshape: 1 }, suppressed: [], conflicts: [], inactive: [ "topOuter" ], cyclic: [ "outer" ] });
});

test("an occlusion suppresses a request, and unweighted requests with differing weights are a conflict", () =>
{
    const definition = new CjsPaperDollDefinition();
    const items = [
        Item("bottomOuter", [ "utilityshapes/pinchbootankleshape", "utilityshapes/pantstuckshinshape###0.5" ]),
        Item("feet", [ "utilityshapes/pantstuckshinshape" ], [ "utilityshapes/pinchbootankleshape" ])
    ];
    const fitting = CjsPaperDollInstance.fitting(definition, items, none);
    assert.deepEqual(fitting.weights, {});
    assert.deepEqual(fitting.suppressed, [ "utilityshapes/pinchbootankleshape" ]);
    assert.deepEqual(fitting.conflicts, [ "utilityshapes/pantstuckshinshape" ]);
});

test("a weighted conflict resolves to the paper doll part in the higher layer", () =>
{
    const definition = new CjsPaperDollDefinition();
    assert.ok(definition.GetLayer("outer") > definition.GetLayer("topOuter"), "the jacket layers over the top");
    const items = [ Item("topOuter", [], [ "utilityshapes/pushdrapeshape#0.25" ]), Item("outer", [], [ "utilityshapes/pushdrapeshape#0.0" ]) ];
    assert.deepEqual(CjsPaperDollInstance.fitting(definition, items, none).weights, { pushdrapeshape: 0 });
});

test("a body carrier has no layer: its own setting applies, and a conflict with a part has no rule", () =>
{
    const definition = new CjsPaperDollDefinition();
    assert.deepEqual(CjsPaperDollInstance.fitting(definition, [ Item("carrier", [], [ "utilityshapes/pushdrapeshape#0.25" ]) ], none).weights, { pushdrapeshape: 0.25 });
    const items = [ Item("carrier", [], [ "utilityshapes/pushdrapeshape#0.25" ]), Item("outer", [], [ "utilityshapes/pushdrapeshape#0.0" ]) ];
    assert.throws(() => CjsPaperDollInstance.fitting(definition, items, none), /No paper doll rule for utilityshapes\/pushdrapeshape/);
});

test("fitting item labels own and promoted shapes without mutating their sources", () =>
{
    const ownRequest = { modifierPath: "utilityshapes/own", targetName: "own", weight: 1 };
    const ownOcclusion = { modifierPath: "utilityshapes/own", protectedOwner: "old" };
    const dependantRequest = { modifierPath: "utilityshapes/tuck", targetName: "tuck", weight: .5 };
    const dependantOcclusion = { modifierPath: "utilityshapes/tuck", protectedOwner: "topMiddle" };
    const record = { path: "topmiddle/shirt", occludes: [ "topunderwear" ],
        utility: { requests: [ ownRequest ], occlusions: [ ownOcclusion ] } };
    const promoted = { requests: [ dependantRequest ], occlusions: [ dependantOcclusion ] };
    const item = CjsPaperDollInstance.CreateFittingItem("topMiddle", "topmiddle", record, promoted);
    assert.deepEqual(item, {
        owner: "topMiddle", category: "topmiddle", path: "topmiddle/shirt", occludes: [ "topunderwear" ],
        requests: [ { ...ownRequest, owner: "topMiddle" }, { ...dependantRequest, owner: "topMiddle" } ],
        occlusions: [ { ...ownOcclusion, protectedOwner: null, owner: "topMiddle" },
            { ...dependantOcclusion, owner: "topMiddle" } ]
    });
    item.requests[0].owner = "changed";
    item.occlusions[1].protectedOwner = "changed";
    assert.equal(ownRequest.owner, undefined);
    assert.equal(ownOcclusion.protectedOwner, "old");
    assert.equal(dependantOcclusion.protectedOwner, "topMiddle");
    assert.equal(CjsPaperDollInstance.CreateFittingItem("carrier", "body", record).occlusions[0].protectedOwner, null);
});

function garmentOption()
{
    const own = decodeUtilityShape("utilityshapes/own###0.4");
    const first = decodeUtilityShape("utilityshapes/first###0.7");
    const second = decodeUtilityShape("utilityshapes/second###0.3");
    const ownOcclusion = { ...decodeUtilityOcclusion("utilityshapes/unrelated"), protectedOwner: "old" };
    const promotedOcclusion = { ...decodeUtilityOcclusion("utilityshapes/another"), protectedOwner: "bottomOuter" };
    const dependant = { path: "dependants/first/standard", requests: [first, first], occlusions: [promotedOcclusion] };
    const option = {
        path: "topmiddle/fixture", occludes: [ "topunderwear" ], dependants: [dependant.path, "dependants/second/standard"],
        utility: { requests: [], occlusions: [] },
        fitting: { utility: { requests: [own], occlusions: [ownOcclusion] }, promoted: {
            dependants: [dependant, { path: "dependants/second/standard", requests: [second], occlusions: [] }, dependant]
        } }
    };
    return { option, own, first, second, ownOcclusion, promotedOcclusion };
}

test("garment fitting preserves dependant order and duplicates, annotates copies and retains path arrays", () =>
{
    const f = garmentOption(), before = structuredClone(f.option);
    const item = CjsPaperDollInstance.CreateGarmentFittingItem("topMiddle", f.option, []);
    assert.equal(item.owner, "topMiddle");
    assert.equal(item.category, "topmiddle");
    assert.equal(item.path, f.option.path);
    assert.equal(item.occludes, f.option.occludes);
    assert.equal(item.dependants, f.option.dependants);
    assert.deepEqual(item.requests, [f.own, f.first, f.first, f.second, f.first, f.first].map(value => ({ ...value, owner: "topMiddle" })));
    assert.deepEqual(item.occlusions, [
        { ...f.ownOcclusion, owner: "topMiddle", protectedOwner: null },
        { ...f.promotedOcclusion, owner: "topMiddle" }, { ...f.promotedOcclusion, owner: "topMiddle" }
    ]);
    assert.notEqual(item.requests[1], item.requests[2], "duplicate inputs still produce independent annotated records");
    item.requests[0].weight = 9;
    item.occlusions[1].protectedOwner = "changed";
    assert.deepEqual(f.option, before);
});

test("garment fitting removes only occluded dependant shapes before the existing aggregate fitting walk", () =>
{
    const f = garmentOption(), definition = new CjsPaperDollDefinition();
    const item = CjsPaperDollInstance.CreateGarmentFittingItem("topMiddle", f.option, [["dependants/first"]]);
    assert.deepEqual(item.requests.map(value => value.targetName), [f.own.targetName, f.second.targetName]);
    assert.equal(item.occlusions.length, 1, "the removed dependants contribute no occlusions");
    assert.equal(item.dependants, f.option.dependants, "metadata paths stay intact even when their shapes are hidden");
    assert.deepEqual(CjsPaperDollInstance.fitting(definition, [item], none).weights, { own: .4, second: .3 });
    assert.deepEqual(CjsPaperDollInstance.fitting(definition, [item], { suppressed: ["topMiddle"], cyclic: [] }).weights, {});
    const all = CjsPaperDollInstance.CreateGarmentFittingItem("topMiddle", f.option, []);
    assert.deepEqual(CjsPaperDollInstance.fitting(definition, [all], none).weights, { own: .4, first: .7, second: .3 });
});

test("garment fitting preserves projection errors before category lookup and category errors before annotation", () =>
{
    const f = garmentOption(), failure = Error("dependant requests failed");
    Object.defineProperty(f.option.fitting.promoted.dependants[0], "requests", { get() { throw failure; } });
    assert.throws(() => CjsPaperDollInstance.CreateGarmentFittingItem("unknown", f.option, []), error => error === failure);
    const valid = garmentOption().option;
    Object.defineProperty(valid.fitting, "utility", { get() { assert.fail("category lookup precedes own utility access"); } });
    assert.throws(() => CjsPaperDollInstance.CreateGarmentFittingItem("unknown", valid, []), { message: "No paper doll part unknown" });
    const malformed = garmentOption().option;
    malformed.fitting.promoted.dependants = null;
    assert.throws(() => CjsPaperDollInstance.CreateGarmentFittingItem("topMiddle", malformed, []), TypeError);
});
