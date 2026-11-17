import assert from "node:assert/strict";
import test from "node:test";
import { CjsCharacterGeneric } from "../../../npm/dist/character/index.js";
import { CjsGraph } from "../../../npm/dist/global/graph/CjsGraph.js";
import { installPartsLibrary } from "../../support/partsLibrary.js";

const expected = [ 2048, 1024 ];
const fixture = t => installPartsLibrary(t, "res:/graphics/character/female/paperdoll/", []).library;

function installGeneric(library, values)
{
    const data = library.GetLibrary();
    data.generic = CjsGraph.from(CjsCharacterGeneric, values, { initialize: false });
    library.InstallLibrary(data);
}

test("beard length size has empty storage default, graph round-trip and independent shipped dimensions", t =>
{
    const storage = new CjsCharacterGeneric();
    assert.deepEqual(Array.from(storage.beardLengthTargetSize), [ 0, 0 ]);
    assert.notEqual(storage.beardLengthTargetSize, storage.hairScalpTargetSize);
    const generic = CjsGraph.from(CjsCharacterGeneric, { beardLengthTargetSize: [ 512, 256 ] }, { initialize: false });
    const restored = CjsGraph.from(CjsCharacterGeneric, CjsGraph.get(generic, { full: true, roundTrip: true }), { initialize: false });
    assert.deepEqual(Array.from(restored.beardLengthTargetSize), [ 512, 256 ]);
    const roles = fixture(t).GetTextureRoles();
    assert.deepEqual(roles.beardSize, expected);
    assert.deepEqual(roles.hairSizes.scalp, expected, "equal shipped dimensions remain independent facts");
});

test("beard length size overrides independently, returns a copy and refreshes on install", t =>
{
    const library = fixture(t);
    installGeneric(library, { beardLengthTargetSize: [ 512, 256 ], hairScalpTargetSize: [ 128, 64 ] });
    const first = library.GetTextureRoles();
    assert.deepEqual(first.beardSize, [ 512, 256 ]);
    assert.deepEqual(first.hairSizes.scalp, [ 128, 64 ]);
    first.beardSize[0] = 1;
    assert.deepEqual(library.GetTextureRoles().beardSize, [ 512, 256 ]);
    installGeneric(library, { hairScalpTargetSize: [ 256, 128 ] });
    assert.deepEqual(library.GetTextureRoles().beardSize, expected);
    assert.deepEqual(library.GetTextureRoles().hairSizes.scalp, [ 256, 128 ]);
});

test("beard length size rejects incomplete and invalid dimensions without retaining failed facts", t =>
{
    const library = fixture(t);
    for (const size of [ [ 0, 1 ], [ 1, 0 ], [ -1, 2 ], [ 1.5, 2 ], [ NaN, 2 ], [ Infinity, 2 ] ])
    {
        installGeneric(library, { beardLengthTargetSize: size });
        assert.throws(() => library.GetTextureRoles(), /two positive integers/);
    }
    installGeneric(library, { beardLengthTargetSize: [ 128, 256 ] });
    assert.deepEqual(library.GetTextureRoles().beardSize, [ 128, 256 ]);
});
