import test from 'node:test';
import assert from 'node:assert/strict';
import { CjsPaperDollInstance } from "../../../npm/dist/character/index.js";

test('head roles resolve library names independently of mesh order and geometry indices', () =>
{
    const eyes = { name: 'iris', meshIndex: 0 }, skin = { name: 'face', meshIndex: 7 }, lashes = { name: 'lashes', meshIndex: 4 };
    const model = { meshes: [ eyes, lashes, skin ] };
    const facts = { headSkinMeshes: [ 'face' ], headEyeMeshes: [ 'iris' ], headLashMeshes: [ 'lashes' ] };
    const groups = CjsPaperDollInstance.ResolveHeadMeshes(model, facts);
    assert.deepEqual(groups, { skin: [ skin ], eyes: [ eyes ], lashes: [ lashes ] });
    model.meshes.length = 0;
    assert.equal(groups.skin[0], skin, 'the references survive moving the meshes to the shared host');
});

test('head roles honour an empty installed selection and reject ambiguous or absent names', () =>
{
    const facts = { headSkinMeshes: [], headEyeMeshes: [], headLashMeshes: [] };
    assert.deepEqual(CjsPaperDollInstance.ResolveHeadMeshes({ meshes: [ { name: 'face' } ] }, facts), { skin: [], eyes: [], lashes: [] });
    facts.headSkinMeshes = [ 'face' ];
    assert.throws(() => CjsPaperDollInstance.ResolveHeadMeshes({ meshes: [] }, facts), /found 0/);
    assert.throws(() => CjsPaperDollInstance.ResolveHeadMeshes({ meshes: [ { name: 'face' }, { name: 'face' } ] }, facts), /found 2/);
});
