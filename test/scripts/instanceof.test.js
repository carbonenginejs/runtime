import assert from "node:assert/strict";
import { test } from "node:test";
import { findOwnedInstanceof } from "../../scripts/lint-instanceof.js";

test("only the graph cast's native check is exempt, not other methods or files", () =>
{
    const file = "/runtime/src/global/graph/CjsGraph.js";
    const source = "class CjsGraph { static cast(value, Contract) { return value instanceof Contract; } Other(value, Contract) { return value instanceof Contract; } }";
    assert.deepEqual(findOwnedInstanceof(source, file), [ "Contract" ]);
    assert.deepEqual(findOwnedInstanceof(source, "/runtime/src/global/graph/Other.js"), [ "Contract", "Contract" ]);
    assert.deepEqual(findOwnedInstanceof(source.replace("class CjsGraph", "class Other"), file), [ "Contract", "Contract" ]);
});

for (const [source, expected] of [
    ["if (value instanceof EveEntity) use(value);", ["EveEntity"]],
    ["const ok = item instanceof models.Tr2MeshArea;", ["models"]],
    ["@meta.define({ className: \"A\" }) class A { Is(x) { return x instanceof A; } }", ["A"]],
    ["function f(value) { if (!(value instanceof Tr2Mesh)) return; }", ["Tr2Mesh"]]
]) test(`instanceof lint counts ${source}`, () =>
{
    assert.deepEqual(findOwnedInstanceof(source), expected);
});

for (const source of [
    "const ok = value instanceof Map;",
    "const ok = value instanceof Uint8Array;",
    "const words = \"implements import inline instanceof interface layout\";",
    "const text = `a instanceof Thing`;",
    "// value instanceof EveEntity\nconst ok = true;",
    "/* value instanceof EveEntity */ const ok = true;"
]) test(`instanceof lint ignores ${source}`, () =>
{
    assert.deepEqual(findOwnedInstanceof(source), []);
});
