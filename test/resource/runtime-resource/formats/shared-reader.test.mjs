import assert from "node:assert/strict";
import { test } from "node:test";

import { CjsByteReader } from "@carbonenginejs/resources/format";
import { CjsReader } from "@carbonenginejs/resources/format";
import { CjsCarbonEffectReader } from "@carbonenginejs/resources/format";
import { DxbcReader } from "../../../../node_modules/@carbonenginejs/resources/src/formats/dxbc/core/DxbcReader.js";
import { DxbcReadError } from "../../../../node_modules/@carbonenginejs/resources/src/formats/dxbc/core/DxbcReadError.js";
import { YamlReader } from "../../../../npm/dist/blue/formats/yaml/YamlReader.js";
import { IRootReaderBase } from "../../../../npm/dist/blue/format/IRootReaderBase.js";
import { CjsYamlReader } from "../../../../node_modules/@carbonenginejs/resources/src/formats/yaml/core/CjsYamlReader.js";
import { BeClasses } from "../../../../npm/dist/blue/exposure/registry.js";

test("YamlReader stands on Carbon's stream base", () =>
{
    // IRootReaderBase is YamlReader's fourth C++ base (YamlReader.h:31-35), which `extends` does not carry.
    const reader = new YamlReader();
    assert.equal(BeClasses.DynamicCast(reader, IRootReaderBase), reader);
});

test("byte-cursor readers share one little-endian implementation", () =>
{
    // Both backend chunk readers are gone. WebgpuReader went with the WebGPU
    // chunk package and WebglReader with the WebGL one; both backends read
    // through CjsCarbonEffectReader now, which this list covers. HlslReader, which the build does not emit, is
    // covered from source by hlsl/binary-reader.test.js.
    for (const Reader of [ DxbcReader, CjsCarbonEffectReader ])
    {
        assert.equal(Reader.prototype instanceof CjsByteReader, true);
        assert.equal(Reader.prototype instanceof CjsReader, true);
        assert.notEqual(Reader.ReadError, undefined);
        assert.equal(typeof Reader.endOfDataMessage, "string");
    }
    assert.equal(CjsByteReader.prototype instanceof CjsReader, true);

    // Each format keeps its own error identity while sharing the cursor.
    const bytes = new Uint8Array(2);
    assert.throws(
        () => new CjsCarbonEffectReader(bytes).ReadUint32(),
        /Unexpected end of Carbon effect data/u
    );

    // DXBC reports its own error class and keeps the message it used before it
    // became a subclass; the base default would silently read "end of data".
    assert.throws(() => new DxbcReader(bytes).ReadUint32(), DxbcReadError);
    assert.throws(() => new DxbcReader(bytes).ReadUint32(), /Unexpected end of effect data/);

    // The source name reaches the detail bag through the shared _error path.
    assert.throws(
        () => new DxbcReader(bytes, { source: "shader.dxbc" }).ReadUint32(),
        (error) => error.details.source === "shader.dxbc" && error.details.requested === 4
    );
});

test("YAML shares only the generic construction-bound lifecycle", () =>
{
    assert.equal(CjsYamlReader.prototype instanceof CjsReader, true);
    assert.equal("dispose" in CjsReader.prototype, false);
    assert.equal("clear" in CjsReader.prototype, false);
});
