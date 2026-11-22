import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("importing Blue does not publish graph values for manual class registrations", () =>
{
    const url = path => JSON.stringify(new URL("../../src/" + path, import.meta.url).href);
    const source = `
        import assert from "node:assert/strict";
        import { meta } from ${url("blue/schema/index.js")};
        import { ClassInfo } from ${url("global/blueexposure/ClassInfo.js")};
        import { CjsGraph } from ${url("global/graph/CjsGraph.js")};
        import { BeClasses, createInstance } from ${url("global/blueexposure/registry.js")};

        class Early {}
        class Late {}
        class Standalone {}
        ClassInfo.registerClassInfo({ name: "ManualBridgeEarly", type: Early });
        meta.define({ name: "ManualBridgeStandalone" })(Standalone);
        const info = CjsGraph.getClassInfo(Standalone);
        const checkEarly = () =>
        {
            assert.equal(createInstance("ManualBridgeEarly").constructor, Early);
            assert.equal(CjsGraph.isDefined(Early), false);
        };
        assert.equal(BeClasses, null);
        assert.deepEqual(CjsGraph.get(CjsGraph.from(Standalone, { __bluemetadata__: { note: "no store yet" } }), { full: true }), {});
        checkEarly();

        await import(${url("blue/index.js")});
        checkEarly();

        ClassInfo.registerClassInfo({ name: "ManualBridgeLate", type: Late });
        assert.equal(createInstance("ManualBridgeLate").constructor, Late);
        assert.equal(CjsGraph.isDefined(Late), false);
        assert.equal(CjsGraph.getClassInfo(Standalone), info);

        const metadata = { note: "importing Blue installs its store" };
        const make = () => CjsGraph.from(Standalone, { __bluemetadata__: metadata });
        assert.deepEqual(CjsGraph.get(make(), { metadata: true, full: true }), { __bluemetadata__: metadata });
    `;
    const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", source ], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
});
