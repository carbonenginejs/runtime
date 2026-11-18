import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("importing Blue does not publish graph values for manual class registrations", () =>
{
    const url = path => JSON.stringify(new URL("../../src/" + path, import.meta.url).href);
    const source = `
        import assert from "node:assert/strict";
        import { CjsSchema } from ${url("blue/schema/index.js")};
        import { CjsGraph } from ${url("global/graph/CjsGraph.js")};
        import { BeClasses, createInstance } from ${url("global/blueexposure/registry.js")};

        class Early {}
        class Late {}
        class Standalone {}
        CjsSchema.setConstructor("ManualBridgeEarly", Early);
        CjsSchema.setConstructor("ManualBridgeEarlyAlias", Early);
        CjsSchema.setConstructor("ManualBridgeStandaloneAlias", Standalone);
        const info = CjsGraph.define(Standalone, { name: "ManualBridgeStandalone" });
        const definition = info.declared;
        const checkEarly = () =>
        {
            assert.equal(createInstance("ManualBridgeEarly").constructor, Early);
            assert.equal(createInstance("ManualBridgeEarlyAlias").constructor, Early);
            assert.equal(CjsGraph.isDefined(Early), false);
        };
        assert.equal(BeClasses, null);
        assert.deepEqual(CjsGraph.get(CjsGraph.from(Standalone, { __bluemetadata__: { note: "no store yet" } }), { full: true }), {});
        checkEarly();

        await import(${url("blue/index.js")});
        checkEarly();
        const { CjsBlueGraph } = await import(${url("blue/formats/graph/CjsBlueGraph.js")});
        checkEarly();

        CjsSchema.setConstructor("ManualBridgeLate", Late);
        assert.equal(createInstance("ManualBridgeLate").constructor, Late);
        assert.equal(CjsGraph.isDefined(Late), false);
        assert.equal(createInstance("ManualBridgeStandaloneAlias").constructor, Standalone);
        assert.equal(CjsGraph.getClassInfo(Standalone), info);
        assert.equal(info.declared, definition);

        const published = CjsBlueGraph.define(Early, "ManualBridgeEarly");
        assert.equal(CjsGraph.getClassInfo(Early), published);
        assert.equal(CjsGraph.from(null, { _type: "ManualBridgeEarlyAlias" }).constructor, Early);
        const metadata = { note: "Blue values installs its store" };
        const make = () => CjsGraph.from(Early, { __bluemetadata__: metadata });
        assert.deepEqual(CjsGraph.get(make(), { metadata: true, full: true }), { __bluemetadata__: metadata });
        CjsBlueGraph.register();
        assert.deepEqual(CjsGraph.get(make(), { metadata: true, full: true }), { __bluemetadata__: metadata });
    `;
    const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", source ], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
});
