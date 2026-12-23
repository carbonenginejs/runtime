// The .shp reader: Carbon's Tr2SHProbeRes::DoLoad parse (Tr2SHProbeRes.cpp at trinity 848a0e725~1), CE-389's set stepping
// fixed and CE-390's version refusal reproduced, and every shipped file read with nothing dropped. Game files are never
// committed: the corpus test reads them through tools-core's service and skips when it is not running.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsShpFormat } from "@carbonenginejs/runtime/resource/formats/shp";
import { clientResources } from "../../../../support/clientResources.js";

const resources = await clientResources();

/**
 * A .shp file's bytes: the version, then each set's resolutions, transform and three matrices per probe, the k-th float
 * of every matrix k plus the matrix's index times 16 in the set.
 * @param {number} version The version.
 * @param {number[][]} resolutions Each set's resolutions.
 * @returns {Uint8Array}
 */
function Shp(version, resolutions)
{
  const floats = resolutions.reduce((sum, [ x, y, z ]) => sum + 19 + x * y * z * 48, 2);
  const view = new DataView(new ArrayBuffer(floats * 4));
  view.setUint32(0, version, true);
  view.setUint32(4, resolutions.length, true);
  let offset = 8;
  for (const [ x, y, z ] of resolutions)
  {
    [ x, y, z ].forEach((value, i) => view.setUint32(offset + i * 4, value, true));
    for (let i = 0; i < 16; i++) view.setFloat32(offset + 12 + i * 4, i === 0 || i === 5 || i === 10 || i === 15 ? 1 : 0, true);
    offset += 76;
    for (let i = 0; i < x * y * z * 48; i++, offset += 4) view.setFloat32(offset, i, true);
  }
  return new Uint8Array(view.buffer);
}

test("a version 2 file's set: resolutions, transform and three matrices per probe to the end of the file", () =>
{
  const file = CjsShpFormat.read(Shp(2, [ [ 2, 3, 4 ] ]));
  assert.equal(file.version, 2);
  assert.equal(file.sets.length, 1);
  const [ set ] = file.sets;
  assert.deepEqual([ set.resolutionX, set.resolutionY, set.resolutionZ ], [ 2, 3, 4 ]);
  assert.deepEqual(Array.from(set.transform), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
  assert.equal(set.shData.length, 2 * 3 * 4 * 48);
  assert.equal(set.shData[100], 100);
  assert.equal(file.byteLength, 8 + 76 + 2 * 3 * 4 * 3 * 64);
});

test("a file of another version, or shorter than its header, is refused (CE-390)", () =>
{
  assert.equal(CjsShpFormat.read(Shp(20110118, [ [ 2, 2, 2 ] ])), null);
  assert.equal(CjsShpFormat.read(new Uint8Array(4)), null);
});

test("a second set is found three matrices per probe on (fixes CE-389)", () =>
{
  const file = CjsShpFormat.read(Shp(2, [ [ 2, 2, 2 ], [ 3, 3, 3 ] ]));
  assert.equal(file.sets.length, 2);
  // Carbon's step of one matrix per probe would land at the first set's ninth matrix.
  const second = file.sets[1];
  assert.deepEqual([ second.resolutionX, second.resolutionY, second.resolutionZ ], [ 3, 3, 3 ]);
  assert.deepEqual(Array.from(second.transform), [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ]);
  assert.equal(second.shData.length, 3 * 3 * 3 * 48);
  assert.equal(second.shData[5], 5);
});

test("every shipped .shp file reads with nothing dropped, but the _defaultcell files, which CE-390 refuses", { skip: resources.skip ?? false, timeout: 300000 }, async () =>
{
  const paths = resources.Paths(".shp");
  assert.ok(paths.length > 0, "the build ships .shp files");
  const refused = [];
  for (const path of paths)
  {
    const bytes = await resources.Read(path);
    const file = CjsShpFormat.read(bytes);
    if (file === null)
    {
      refused.push(path);
      continue;
    }
    assert.equal(file.sets.length, 1, `${path} holds one set`);
    const [ set ] = file.sets, probes = set.resolutionX * set.resolutionY * set.resolutionZ;
    assert.equal(8 + 76 + probes * 3 * 64, bytes.byteLength, `${path}: the header, the set and three matrices per probe fill the file`);
    assert.equal(set.shData.length, probes * 48, `${path}'s matrices`);
  }
  assert.deepEqual(refused.sort(), paths.filter(path => path.endsWith("_defaultcell.shp")).sort(), "CE-390: the version 20110118 files are refused");
  assert.ok(refused.length < paths.length, "the other files read");
});
