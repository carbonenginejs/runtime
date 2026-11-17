import assert from 'node:assert/strict';
import test from 'node:test';
import { blue, installBlueServices } from '../../../npm/dist/blue/blue.js';
import { CjsCharacterDataCategory, CjsCharacterLibrary, CjsCharacterLibraryManager, CjsPaperDollMaterialSource } from '../../../npm/dist/character/index.js';

function fixture(t)
{
    const library = new CjsCharacterLibraryManager();
    const installed = new CjsCharacterLibrary();
    installed.generic.garmentDiffuseMap = 'CustomDiffuse';
    installed.generic.garmentSurfaceMaps = [ 'CustomSurface' ];
    installed.generic.categories.push(Object.assign(new CjsCharacterDataCategory(), { name: 'feet', partFailure: 'error' }));
    library.InstallLibrary(installed);
    const previous = blue.characterLibrary;
    installBlueServices({ characterLibrary: library }, false);
    t.after(() => installBlueServices({ characterLibrary: previous }, false));
    return { library, installed, hair: new CjsPaperDollMaterialSource({}, {}, 'hair'), feet: new CjsPaperDollMaterialSource({}, {}, 'feet') };
}

test('caller skip/error rules cross the material source even when hair has no category policy', t =>
{
    const f = fixture(t);
    assert.throws(() => f.library.GetGarmentRules('hair'), /Incomplete garment rules/);
    assert.throws(() => f.hair.GetGarmentRules(), /Incomplete garment rules/);
    for (const failure of [ 'skip', 'error' ])
    {
        const options = Object.freeze({ failure });
        assert.deepEqual(f.hair.GetGarmentRules(options), f.library.GetGarmentRules('hair', options));
        assert.equal(f.hair.GetGarmentRules(options).failure, failure);
        assert.equal(f.feet.GetGarmentRules(options).failure, failure);
    }
    assert.equal(f.feet.GetGarmentRules().failure, 'error');
    assert.equal(f.feet.GetGarmentRules({ failure: undefined }).failure, 'error');
    assert.throws(() => f.hair.GetGarmentRules({ failure: undefined }), /Incomplete garment rules/);
});

test('explicit invalid failure outcomes reject instead of falling back to installed policy', t =>
{
    const f = fixture(t);
    for (const failure of [ null, '', 'bad', false ])
    {
        assert.throws(() => f.library.GetGarmentRules('feet', { failure }), /Incomplete garment rules/);
        assert.throws(() => f.feet.GetGarmentRules({ failure }), /Incomplete garment rules/);
        assert.throws(() => f.hair.GetGarmentRules({ failure }), /Incomplete garment rules/);
    }
});

test('returned caller rules are independent and never mutate installed or shipped defaults', t =>
{
    const f = fixture(t), baseline = f.feet.GetGarmentRules();
    const first = f.feet.GetGarmentRules({ failure: 'skip' });
    const second = f.feet.GetGarmentRules({ failure: 'skip' });
    assert.notEqual(first, second);
    assert.notEqual(first.surface, second.surface);
    assert.notEqual(first.support, second.support);
    first.surface.push('mutated'); first.support.length = 0; first.failure = 'bad'; first.diffuse = 'mutated';
    assert.deepEqual(f.feet.GetGarmentRules(), baseline);
    assert.deepEqual(second, { ...baseline, failure: 'skip' });
    assert.deepEqual(f.installed.generic.garmentSurfaceMaps, [ 'CustomSurface' ]);
    assert.equal(f.installed.generic.garmentDiffuseMap, 'CustomDiffuse');
    assert.equal(f.installed.generic.categories.find(value => value.name === 'feet').partFailure, 'error');
    assert.throws(() => f.library.GetGarmentRules('hair'), /Incomplete garment rules/);
    assert.equal(new CjsCharacterLibraryManager().GetGarmentRules('feet').failure, 'skip');
});
