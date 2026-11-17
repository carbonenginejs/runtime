import test from "node:test";
import assert from "node:assert/strict";
import { CjsCharacterLibraryManager, CjsPaperDollCompositor, CjsPaperDollMaterialLayer } from "../../../npm/dist/character/index.js";
import { Tr2Effect } from "../../../npm/dist/trinity/shader/Tr2Effect.js";
import { blue } from "../../../npm/dist/blue/blue.js";

test("unsupported slots remain null through palette, category default and provided colours", async t =>
{
    const library = new CjsCharacterLibraryManager();
    const option = { category: "makeup/eyelashes", typePath: null };
    const palette = { name: "default", path: "res:/default.color", areas: [ 1, 2, 3 ] };
    const values = [ [ .1, .2, .3, 1 ], [ .4, .5, .6, 1 ], [ .7, .8, .9, 1 ] ];
    let palettes = [ palette ], supported = [ 2 ];
    t.mock.method(library, "FetchPalettes", async () => palettes);
    t.mock.method(library, "FetchColorAreas", async () => supported.slice());
    t.mock.method(library, "FetchPalette", async () => ({ colors: values, specularColors: values, pattern: null }));

    const authored = await library.ResolveColors(option);
    assert.deepEqual(authored.colors, [ null, values[1], null ]);
    assert.deepEqual(authored.specularColors, [ null, values[1], null ]);
    const provided = await library.ResolveColors(option, { colors: values, specularColors: values });
    assert.deepEqual(provided.colors, [ null, Float32Array.from(values[1]), null ]);
    assert.deepEqual(provided.specularColors, [ null, Float32Array.from(values[1]), null ]);

    palettes = [];
    const defaults = await library.ResolveColors(option);
    assert.deepEqual(defaults.colors, [ null, Float32Array.of(0, 0, 0, 1), null ]);
    assert.deepEqual(defaults.specularColors, [ null, null, null ]);

    supported = [];
    for (const available of [ [], [ palette ] ])
    {
        palettes = available;
        const absent = await library.ResolveColors(option, { colors: values, specularColors: values });
        assert.deepEqual(absent.colors, [ null, null, null ]);
        assert.deepEqual(absent.specularColors, [ null, null, null ]);
    }
});

test("nullable colour vectors stay unset in prepared effects and later material writes", async t =>
{
    const previous = blue.resMan;
    t.after(() => { blue.resMan = previous; });
    blue.resMan = { Ready: async () => {} };
    t.mock.method(Tr2Effect.prototype, "SetEffectPathName", () => {});
    const writes = [];
    t.mock.method(Tr2Effect.prototype, "SetParameter__Vector4", (name, value) => writes.push([ name, Array.from(value) ]));
    const compositor = new CjsPaperDollCompositor(null, new AbortController().signal);
    const value = [ 0, 0, 0, 0 ];
    const effect = await compositor.Effect("unused", {}, { Color1: null, Color2: value, Color3: null });
    assert.deepEqual(writes, [ [ "Color2", value ] ], "null stays unset; zero is a supplied vector");
    writes.length = 0;
    CjsPaperDollMaterialLayer.setColors(effect, [ null, value, null ]);
    assert.deepEqual(writes, [ [ "Color2", value ] ]);
});
