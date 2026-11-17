import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterDataPartGroup, CjsCharacterDataString, CjsCharacterLibrary, CjsCharacterLibraryManager, CjsPaperDoll, CjsPaperDollInstance, CjsPaperDollManager, CjsPaperDollTopMiddle, CjsPaperDollTopOuter } from "../../../npm/dist/character/index.js";

import { installBlueServices } from "../../../npm/dist/blue/blue.js";

const library = new CjsCharacterLibraryManager();
installBlueServices({ characterLibrary: library }, false);

/** The shipped groups (the generic's `exclusiveParts`, in `factory/defaults/generic.js`). */
const GROUPS = library.GetExclusiveParts();

/** A definition holding only the two tops, each on or off with an option. */
function Tops(topMiddle, topOuter)
{
    const part = (Type, [ enabled, option ]) => Object.assign(new Type(), { enabled, option });
    return { topMiddle: part(CjsPaperDollTopMiddle, topMiddle), topOuter: part(CjsPaperDollTopOuter, topOuter) };
}

test("the top and the over top are never worn together: the one switched on last stays", () =>
{
    const last = new Map();
    const definition = Tops([ true, "tshirtf01" ], [ false, "shirtmilf01" ]);
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(definition, last, GROUPS), []);
    definition.topOuter.enabled = true;
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(definition, last, GROUPS), [ "topMiddle" ]);
    assert.equal(definition.topMiddle.enabled, false);
    definition.topMiddle.enabled = true;
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(definition, last, GROUPS), [ "topOuter" ]);
    assert.equal(definition.topOuter.enabled, false);
});

test("with no earlier state the outer part stays, and a part with no option is not worn", () =>
{
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(Tops([ true, "tshirtf01" ], [ true, "shirtmilf01" ]), new Map(), GROUPS), [ "topMiddle" ]);
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(Tops([ true, "tshirtf01" ], [ true, "" ]), new Map(), GROUPS), []);
});

test("the groups are the library's, the shipped generic their default; the paper doll applies the groups it is given", () =>
{
    assert.deepEqual(GROUPS, [ [ "topMiddle", "topOuter" ] ]);
    assert.equal("exclusive" in new CjsPaperDollInstance(), false, "the instance holds no groups of its own");
    const library = new CjsCharacterLibraryManager();
    library.GetExclusiveParts()[0].length = 0;
    assert.deepEqual(library.GetExclusiveParts(), GROUPS, "the caller's own copy");
    assert.deepEqual(CjsPaperDollInstance.exclusiveParts(Tops([ true, "tshirtf01" ], [ true, "shirtmilf01" ]), new Map(), []), [], "no groups: both worn");
});

test("an installed library that holds groups replaces the shipped set whole", () =>
{
    const installed = new CjsCharacterLibrary(), group = new CjsCharacterDataPartGroup();
    group.members.push(Object.assign(new CjsCharacterDataString(), { str: "hair" }), Object.assign(new CjsCharacterDataString(), { str: "headwear" }));
    installed.generic.exclusiveParts.push(group);
    assert.deepEqual(new CjsCharacterLibraryManager(installed).GetExclusiveParts(), [ [ "hair", "headwear" ] ], "not merged with the shipped tops");
});

/** A complete doll with both tops and both head parts selected, without external resources. */
function DressedDoll()
{
    const doll = new CjsPaperDoll();
    const names = [ "topMiddle", "topOuter", "hair", "headwear" ];
    for (let i = 0; i < names.length; i++)
    {
        const name = names[i];
        doll.definition[name].Configure([ { id: name, colorAreas: [] } ], { option: name });
    }
    const noop = () => {};
    doll.front = new CjsPaperDollInstance().Initialize({ error: message => assert.fail(message), foundation: noop,
        skin: noop, surface: noop, eyes: noop, head: noop, body: noop });
    return doll;
}

test("an instance applies only supplied groups, including an explicit empty set", t =>
{
    const doll = DressedDoll();
    t.mock.method(library, "GetExclusiveParts", () => assert.fail("rules application must not query the installed library"));
    doll.front.Update(doll.definition, []);
    assert.equal(doll.definition.topMiddle.enabled, true);
    assert.equal(doll.definition.topOuter.enabled, true);

    doll.front.Update(doll.definition, GROUPS);
    assert.equal(doll.definition.topMiddle.enabled, false);
    assert.equal(doll.definition.topOuter.enabled, true);
});

test("a manager applies replacement library groups supplied on the next update", () =>
{
    const currentLibrary = new CjsCharacterLibraryManager();
    const doll = DressedDoll();
    const manager = new CjsPaperDollManager({ AddDynamic() {}, RemoveDynamic() {} });
    manager.AddDoll(doll);
    manager.Update(currentLibrary.GetExclusiveParts());
    assert.equal(doll.definition.topMiddle.enabled, false);
    assert.equal(doll.definition.hair.enabled, true);
    assert.equal(doll.definition.headwear.enabled, true);

    const installed = new CjsCharacterLibrary(), group = new CjsCharacterDataPartGroup();
    group.members.push(Object.assign(new CjsCharacterDataString(), { str: "hair" }), Object.assign(new CjsCharacterDataString(), { str: "headwear" }));
    installed.generic.exclusiveParts.push(group);
    currentLibrary.InstallLibrary(installed);
    doll.definition.topMiddle.enabled = true;
    doll.definition.topMiddle.OnModified("enabled");
    manager.Update(currentLibrary.GetExclusiveParts());
    assert.equal(doll.definition.topMiddle.enabled, true, "replacement groups no longer exclude the tops");
    assert.equal(doll.definition.topOuter.enabled, true);
    assert.equal(doll.definition.hair.enabled, false);
    assert.equal(doll.definition.headwear.enabled, true);
});
