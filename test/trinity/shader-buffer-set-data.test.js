import assert from "node:assert/strict";
import test from "node:test";
import { Tr2ShaderBuffer } from "../../npm/dist/trinity/index.js";

test("SetDataFromScript hands the script's data and size to SetData (Tr2ShaderBuffer.cpp:50-53)", () =>
{
  const buffer = new Tr2ShaderBuffer();
  const data = new Uint8Array([ 1, 2, 3, 4, 5 ]);
  buffer.SetDataFromScript(data, 4);
  assert.equal(buffer.size, 4);
  assert.deepEqual([ ...buffer.data ], [ 1, 2, 3, 4 ]);
  assert.notEqual(buffer.data, data, "the bytes are copied");

  buffer.SetDataFromScript(data, 0);
  assert.equal(buffer.size, 0, "zero clears the buffer");
});
