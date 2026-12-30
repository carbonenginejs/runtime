import assert from "node:assert/strict";
import test from "node:test";
import builds from "@carbonenginejs/runtime/client-builds.json" with { type: "json" };
import { clientBuild } from "./support/clientBuild.js";

test("tests read exact client builds from the runtime package", () =>
{
    assert.deepEqual(Object.keys(builds).sort(), [ "eve", "frontier", "infinity", "serenity" ]);
    assert.equal(clientBuild(), builds.eve);
    for (const target of Object.keys(builds))
    {
        if (builds[target] !== null) assert.match(builds[target], /^[1-9][0-9]*$/u);
        assert.equal(clientBuild(target), builds[target]);
    }
    assert.throws(() => clientBuild("unknown"), RangeError);
});
