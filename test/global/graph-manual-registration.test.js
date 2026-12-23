import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

test("importing Blue does not publish graph values for manual class registrations", () =>
{
    const url = path => JSON.stringify(new URL("../../npm/dist/" + path, import.meta.url).href);
    const source = `
        import assert from "node:assert/strict";
        import { meta } from ${url("blue/exposure/index.js")};
        import { ClassInfo } from ${url("blue/exposure/ClassInfo.js")};
        import { BeClasses, createInstance } from ${url("blue/exposure/registry.js")};

        class Early {}
        class Late {}
        class Standalone {}
        ClassInfo.registerClassInfo({ name: "ManualBridgeEarly", type: Early });
        meta.define({ name: "ManualBridgeStandalone" })(Standalone);
        const info = ClassInfo.exposeToBlue(Standalone);
        const checkEarly = () =>
        {
            assert.equal(createInstance("ManualBridgeEarly").constructor, Early);
            assert.equal(ClassInfo.getData(Early).exposed, false);
        };
        assert.equal(BeClasses, null);
        checkEarly();

        await import(${url("blue/index.js")});
        checkEarly();

        ClassInfo.registerClassInfo({ name: "ManualBridgeLate", type: Late });
        assert.equal(createInstance("ManualBridgeLate").constructor, Late);
        assert.equal(ClassInfo.getData(Late).exposed, false);
        assert.equal(ClassInfo.exposeToBlue(Standalone), info);
    `;
    const result = spawnSync(process.execPath, [ "--input-type=module", "--eval", source ], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || (result.error ?? {}).message);
});
