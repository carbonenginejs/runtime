import assert from "node:assert/strict";
import test from "node:test";
import { CjsCharacterGeneric } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const expected = { hair: [ 1024, 1024 ], scalp: [ 2048, 1024 ] };
const fixture = t => installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []).library;

function installGeneric(library, values)
{
    const data = library.GetLibrary();
    data.generic = CjsGraph.from(CjsCharacterGeneric, values, { initialize: false });
    library.InstallLibrary(data);
}

test("hair target sizes have empty storage defaults, graph round-trip, and independent shipped dimensions", t =>
{
    const storage = new CjsCharacterGeneric();
    assert.deepEqual(Array.from(storage.hairTargetSize), [ 0, 0 ]);
    assert.deepEqual(Array.from(storage.hairScalpTargetSize), [ 0, 0 ]);
    assert.notEqual(storage.hairTargetSize, storage.hairScalpTargetSize);
    const values = { hairTargetSize: [ 256, 512 ], hairScalpTargetSize: [ 1024, 256 ] };
    const generic = CjsGraph.from(CjsCharacterGeneric, values, { initialize: false });
    const restored = CjsGraph.from(CjsCharacterGeneric, CjsGraph.get(generic, { full: true, roundTrip: true }), { initialize: false });
    assert.deepEqual(Array.from(restored.hairTargetSize), values.hairTargetSize);
    assert.deepEqual(Array.from(restored.hairScalpTargetSize), values.hairScalpTargetSize);
    const roles = fixture(t).GetTextureRoles();
    assert.deepEqual(roles.hairSizes, expected);
    assert.deepEqual(roles.accessorySizes, { body: [ 512, 1024 ], head: [ 1024, 512 ], hair: [ 512, 512 ], acc: [ 512, 512 ] });
});

test("hair sizes override independently, return isolated copies and refresh after library installation", t =>
{
    const library = fixture(t), original = library.GetTextureRoles();
    installGeneric(library, { hairTargetSize: [ 256, 512 ], hairScalpTargetSize: [ 0, 0 ], accessoryHairSize: [ 64, 128 ] });
    const first = library.GetTextureRoles();
    assert.deepEqual(first.hairSizes, { hair: [ 256, 512 ], scalp: expected.scalp });
    assert.deepEqual(first.accessorySizes.hair, [ 64, 128 ]);
    assert.deepEqual(first.atlas, original.atlas);
    assert.deepEqual(first.table, original.table);
    first.hairSizes.hair[0] = 1;
    first.hairSizes.scalp[1] = 1;
    assert.deepEqual(library.GetTextureRoles().hairSizes, { hair: [ 256, 512 ], scalp: expected.scalp });
    installGeneric(library, { hairTargetSize: [ 0, 0 ], hairScalpTargetSize: [ 512, 256 ] });
    assert.deepEqual(library.GetTextureRoles().hairSizes, { hair: expected.hair, scalp: [ 512, 256 ] });
    assert.deepEqual(library.GetTextureRoles().accessorySizes, original.accessorySizes);
    installGeneric(library, {});
    assert.deepEqual(library.GetTextureRoles().hairSizes, expected);
});

for (const field of [ "hairTargetSize", "hairScalpTargetSize" ])
{
    test(`${field} rejects incomplete, nonpositive and noninteger sizes without retaining failed installation facts`, t =>
    {
        const library = fixture(t);
        for (const size of [ [ 0, 1 ], [ 1, 0 ], [ -1, 2 ], [ 1, -2 ], [ 1.5, 2 ], [ 1, 2.5 ], [ NaN, 2 ], [ 1, NaN ], [ Infinity, 2 ] ])
        {
            installGeneric(library, { [field]: size });
            assert.throws(() => library.GetTextureRoles(), /two positive integers/);
        }
        installGeneric(library, { [field]: [ 128, 256 ] });
        assert.deepEqual(library.GetTextureRoles().hairSizes[field === "hairTargetSize" ? "hair" : "scalp"], [ 128, 256 ]);
    });
}
