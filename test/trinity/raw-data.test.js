// RawData / TriPoolAllocator: the GPU-free constant-data system. The store owns
// reflected offsets; engines only realize and bind its terminal byte ranges.
import test from "node:test";
import assert from "node:assert/strict";
import { CjsConstantPayload } from "../../npm/dist/trinity/core/rawData/CjsConstantPayload.js";
import { mat4 } from "../../npm/dist/global/math/mat4.js";
import { RawData, TriPoolAllocator } from "../../npm/dist/trinity/index.js";


const EPSILON = 1e-6;
const Type = TriPoolAllocator.Type;

// The store computes its own offsets - from CjsPerObjectLayouts for a Carbon
// struct, by tight packing otherwise. This mirrors the tight rule, for the one
// test that builds a RawData directly rather than through the store.
function tightLayout(def)
{
  const fields = {};
  let offset = 0;

  for (const field of def)
  {
    fields[field.name] = { offset, size: field.size, elements: field.elements, encoding: field.encoding };
    offset += field.size * field.elements;
  }

  return { fields, stride: offset };
}

function assertClose(actual, expected, message)
{
  assert.ok(Math.abs(actual - expected) <= EPSILON, `${message}: expected ${expected}, got ${actual}`);
}

// A rotating + translating matrix so transpose is detectable (an identity or
// pure-translation matrix cannot catch an orientation error).
function MakeWorld()
{
  const m = mat4.create();
  mat4.translate(m, m, [10, 20, 30]);
  mat4.rotateY(m, m, 0.7);
  mat4.scale(m, m, [2, 3, 4]);
  return m;
}

// A store with one ad hoc struct resolved by Trinity's tight-layout fallback.
/** A store with one struct; `chunkSize` replaces Carbon's 256 KB m_chunkSize, in bytes. */
function MakeStore(name, def, chunkSize = 256 * 1024)
{
  const store = new TriPoolAllocator();
  store._chunkSize = chunkSize;
  store.RegisterStruct(name, def);
  return store;
}

test("an ad-hoc struct lays out tight: fields in order, no padding", () =>
{
  const def = TriPoolAllocator.normalizeDef([
    { name: "world",     size: 16, encoding: Type.MATRIX },
    { name: "shipData",  size: 4,  encoding: Type.VECTOR },
    { name: "masks",     size: 16, elements: 2, encoding: Type.MATRIX }
  ]);
  const layout = tightLayout(def);

  assert.equal(layout.fields.world.offset, 0, "world at 0");
  assert.equal(layout.fields.shipData.offset, 16, "shipData after world");
  assert.equal(layout.fields.masks.offset, 20, "masks after shipData");
  assert.equal(layout.stride, 52, "16 + 4 + 32");
});

test("SetAndTranspose stores the TRANSPOSE (translation moves to [3],[7],[11])", () =>
{
  const vs = MakeStore("VS", [{ name: "world", size: 16, encoding: Type.MATRIX }]).Allocate("VS");
  const world = MakeWorld();

  vs.SetAndTranspose("world", world);
  const packed = vs.GetData();
  const expected = mat4.transpose(mat4.create(), world);

  for (let i = 0; i < 16; i++)
  {
    assertClose(packed[i], expected[i], `packed[${i}]`);
  }
  assertClose(packed[3], world[12], "translation x transposed to [3]");
  assertClose(packed[7], world[13], "translation y transposed to [7]");
  assertClose(packed[11], world[14], "translation z transposed to [11]");
  // An asymmetric off-diagonal basis element ([2]/[8] carry rotateY's +/-sin).
  assert.notEqual(packed[2], world[2], "off-diagonal basis element transposed");
  assertClose(packed[2], world[8], "packed[2] == logical[8]");
});

test("the worldInverse idiom needs no raw write: Inverse(Mt) == Inverse(M)t", () =>
{
  // Carbon computes its inverses FROM the already-transposed matrix
  // (EveSpaceObjectDecal.cpp:358), which used to need a raw, unencoded write.
  // Because inverting a transpose gives the transpose of the inverse
  // (carbon-math-conventions F2), inverting the LOGICAL matrix and letting
  // SetAndTranspose encode it produces the same bytes - so there is one matrix
  // convention and no bypass.
  const vs = MakeStore("VS", [
    { name: "world",        size: 16, encoding: Type.MATRIX },
    { name: "worldInverse", size: 16, encoding: Type.MATRIX }
  ]).Allocate("VS");
  const world = MakeWorld();

  vs.SetAndTranspose("world", world);
  vs.SetAndTranspose("worldInverse", mat4.invert(mat4.create(), world));

  // Carbon's route: invert the matrix already stored in GPU form.
  const carbonRoute = mat4.invert(mat4.create(), mat4.clone(vs.GetData().subarray(0, 16)));
  const stored = vs.GetData().subarray(16, 32);

  for (let i = 0; i < 16; i++)
  {
    assertClose(stored[i], carbonRoute[i], `worldInverse[${i}] matches Carbon's route`);
  }
});

test("Set(UINT) bit-casts into the uint lanes; Set(VECTOR) copies", () =>
{
  const vs = MakeStore("VS", [
    { name: "shipData",    size: 4, encoding: Type.VECTOR },
    { name: "boneOffsets", size: 4, encoding: Type.UINT }
  ]).Allocate("VS");

  vs.Set("shipData", [0.5, 1.5, 2.5, 3.5]);
  vs.Set("boneOffsets", [7, 0xdeadbeef, 0, 42]);

  const floats = vs.GetData();
  assertClose(floats[0], 0.5, "vector copied straight");
  assertClose(floats[3], 3.5, "vector copied straight");

  const uints = new Uint32Array(floats.buffer, floats.byteOffset, floats.length);
  assert.equal(uints[4], 7, "uint bit-cast");
  assert.equal(uints[5], 0xdeadbeef, "uint bit-cast preserves high bit");
  assert.equal(uints[7], 42, "uint bit-cast");
});

test("Set(MATRIX_3X4) packs a mat4 column-stride into 12 floats (gotcha 7)", () =>
{
  const vs = MakeStore("VS", [{ name: "bone", size: 12, encoding: Type.MATRIX_3X4 }]).Allocate("VS");
  const m = Float32Array.from({ length: 16 }, (_, i) => i);

  vs.Set("bone", m);
  const packed = vs.GetData();
  assert.deepEqual(Array.from(packed.subarray(0, 12)), [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14]);
});

test("Copy writes OUT into a caller buffer and is NOT a live reference", () =>
{
  const vs = MakeStore("VS", [{ name: "shipData", size: 4, encoding: Type.VECTOR }]).Allocate("VS");
  vs.Set("shipData", [1, 2, 3, 4]);

  const out = new Float32Array(4);
  vs.Copy("shipData", out);
  assert.deepEqual(Array.from(out), [1, 2, 3, 4], "copied out");

  out[0] = 999;
  assertClose(vs.GetData()[0], 1, "mutating the copy does not touch the payload");
});

test("defaults are applied on Allocate; unwritten non-default fields are arena garbage", () =>
{
  // The 32-byte chunk size matches the frame's usage so Clear takes Carbon's
  // KEEP arm (cpp:129-136) - the only arm that preserves the backing buffer and
  // its stale bytes. A resize arm hands out fresh zeroed memory, which is
  // equally valid "garbage" under the write-what-you-rely-on contract.
  const store = MakeStore("VS", [
    { name: "shipData", size: [0, 1, 0, 1], encoding: Type.VECTOR }, // size-as-defaults
    { name: "extra",    size: 4, encoding: Type.VECTOR }
  ], 32);

  const a = store.Allocate("VS");
  assert.deepEqual(Array.from(a.GetData().subarray(0, 4)), [0, 1, 0, 1], "defaults applied");
  a.Set("extra", [5, 6, 7, 8]);

  store.Clear();
  const b = store.Allocate("VS");
  assert.deepEqual(Array.from(b.GetData().subarray(0, 4)), [0, 1, 0, 1], "defaults re-applied on realloc");
  assert.deepEqual(Array.from(b.GetData().subarray(4, 8)), [5, 6, 7, 8], "unwritten field keeps stale bytes");
});

test("arena: consecutive Allocates get non-overlapping slots; Clear's keep arm rewinds and reuses", () =>
{
  const store = MakeStore("VS", [{ name: "v", size: 4, encoding: Type.VECTOR }], 32);

  const a = store.Allocate("VS");
  const b = store.Allocate("VS");
  a.Set("v", [1, 1, 1, 1]);
  b.Set("v", [2, 2, 2, 2]);
  assertClose(a.GetData()[0], 1, "a untouched by b");
  assertClose(b.GetData()[0], 2, "b distinct from a");

  store.Clear();
  const c = store.Allocate("VS");
  assert.equal(c.GetData().buffer, a.GetData().buffer, "same backing ArrayBuffer after a keep-arm Clear");
  assert.equal(c.GetData().byteOffset, a.GetData().byteOffset, "c reuses a's slot");
});

test("Clear adapts the pool: an oversized pool shrinks, an outgrown chunk grows (cpp:117-128)", () =>
{
  // Frame uses 16 of 262144 bytes: the shrink arm frees the chunk and halves the
  // chunk size, rounding up past the next 256-byte multiple.
  const shrink = MakeStore("VS", [{ name: "v", size: 4, encoding: Type.VECTOR }]);
  const before = shrink.Allocate("VS");
  shrink.Clear();
  const after = shrink.Allocate("VS");
  assert.notEqual(after.GetData().buffer, before.GetData().buffer, "shrink arm reallocates");
  assert.equal(shrink._chunkSize, 131328, "half of 256 KB, rounded up past the next 256 bytes");

  // Frame overflows the chunk: a 48-byte chunk holds one 32-byte struct (AddChunk wants room for 16 bytes more,
  // cpp:141-145), so the second spills; the grow arm resizes to the frame's total, so the next frame fits in ONE chunk.
  const grow = MakeStore("VS", [{ name: "v", size: 4, encoding: Type.VECTOR }, { name: "w", size: 4, encoding: Type.VECTOR }], 48);
  const first = grow.Allocate("VS");
  const spilled = grow.Allocate("VS");
  assert.notEqual(first.GetData().buffer, spilled.GetData().buffer, "second alloc overflowed into a new chunk");
  grow.Clear();
  const a = grow.Allocate("VS");
  const b = grow.Allocate("VS");
  assert.equal(a.GetData().buffer, b.GetData().buffer, "after the grow arm one pool holds the frame");
});

test("arena grows into new chunks without invalidating earlier views", () =>
{
  const store = MakeStore("Big", [{ name: "v", size: 4, encoding: Type.VECTOR }], 32);

  const a = store.Allocate("Big");
  a.Set("v", [1, 2, 3, 4]);
  store.Allocate("Big");           // fills chunk 0
  const c = store.Allocate("Big"); // spills into chunk 1
  c.Set("v", [9, 9, 9, 9]);

  assert.notEqual(a.GetData().buffer, c.GetData().buffer, "c is in a new chunk");
  assert.deepEqual(Array.from(a.GetData()), [1, 2, 3, 4], "earlier view still valid across growth");
});

test("Alloc throws for an unregistered struct; Has reflects registration", () =>
{
  const store = new TriPoolAllocator();
  assert.equal(store.Has("VS"), false);
  assert.throws(() => store.Allocate("VS"), /not registered/);

  store.RegisterStruct("VS", [{ name: "world", size: 16, encoding: Type.MATRIX }]);
  assert.equal(store.Has("VS"), true);
  const vs = store.Allocate("VS");
  assert.throws(() => vs.Set("missing", [0]), /unknown field/);
});

test("a Carbon struct resolves from the catalog, def and stages included", () =>
{
  // There is no injected packer. The physical layout is not backend-specific:
  // WGSL declares `array<vec4<f32>, N>`, GLSL declares `vec4 cbN[N]` or a
  // std140 block wrapping `vec4 data[N]`, and std140's stride for an array of
  // vec4 is 16 bytes - the same as tight C++ packing. So Trinity owns the
  // offsets outright.
  const store = new TriPoolAllocator();
  store.RegisterStruct("EveSpaceObjectVSData");

  const data = store.Allocate("EveSpaceObjectVSData");
  assert.equal(data.GetLayout().stride, 116, "EveSpaceObject2.h:99");
  assert.deepEqual(data.GetLayout().stages, ["vs"]);

  // A struct the catalog does not cover, with no def, fails rather than guessing.
  assert.throws(() => store.RegisterStruct("NotACarbonStruct"), /not in CjsPerObjectLayouts/);
});


test("catalog defaults are applied on Alloc, including per element", () =>
{
  const store = new TriPoolAllocator();
  store.RegisterStruct("EveSpaceObjectVSData");

  const data = store.Allocate("EveSpaceObjectVSData");

  // EveSpaceObject2.cpp:195 - the constructor's shipData.
  assert.deepEqual(Array.from(data.Get("shipData")), [1, 1, 0, 1]);

  // EveCustomMask::ZeroPerObjectData writes IDENTITY into an unused mask slot,
  // and it does so for EVERY slot - so the default repeats across elements.
  for (const slot of [0, 1])
  {
    const matrix = data.GetIndex("customMaskMatrix", slot);
    assert.equal(matrix[0], 1, `slot ${slot} identity`);
    assert.equal(matrix[5], 1, `slot ${slot} identity`);
    assert.equal(matrix[1], 0, `slot ${slot} identity`);
  }
});

test("an ad-hoc struct tight-packs; a def-less unknown one fails loud", () =>
{
  const store = new TriPoolAllocator();

  // Not a Carbon struct, but a def was supplied, so it tight-packs.
  store.RegisterStruct("AdHoc", [
    { name: "a", size: 4, encoding: Type.VECTOR },
    { name: "b", size: 4, encoding: Type.VECTOR }
  ]);
  assert.equal(store.Has("AdHoc"), true);
  assert.equal(store.Allocate("AdHoc").GetLayout().stride, 8, "no padding");

  // No def and no catalog entry: nothing to guess from, so it fails naming it.
  assert.throws(
    () => store.RegisterStruct("Unknown"),
    /not in CjsPerObjectLayouts/,
    "fails loud at registration, naming the struct"
  );
  assert.equal(store.Has("Unknown"), false);
});

test("Register bulk-registers a struct map, resolving each by name", () =>
{
  const store = new TriPoolAllocator().Register({
    VS: [{ name: "a", size: 4, encoding: Type.VECTOR }, { name: "b", size: 4, encoding: Type.VECTOR }],
    PS: [{ name: "c", size: 4, encoding: Type.VECTOR }]
  });

  assert.equal(store.Has("VS"), true);
  assert.equal(store.Has("PS"), true);

  const vs = store.Allocate("VS");
  vs.Set("a", [1, 1, 1, 1]);
  vs.Set("b", [2, 2, 2, 2]);
  assertClose(vs.GetData()[4], 2, "b follows a with no padding");
  assert.equal(vs.GetLayout().stride, 8);

  // The name is what selects Carbon's declared layout over tight packing.
  const carbon = new TriPoolAllocator();
  carbon.RegisterStruct("EveSpaceObjectVSData");
  assert.equal(carbon.Allocate("EveSpaceObjectVSData").GetLayout().stride, 116);
});

test("direct construction: a persistent (self-owned) payload bypasses the arena", () =>
{
  const layout = tightLayout(TriPoolAllocator.normalizeDef([
    { name: "world", size: 16, encoding: Type.MATRIX }
  ]));
  layout.defaults = [];
  const floats = new Float32Array(layout.stride);
  const uints = new Uint32Array(floats.buffer);
  const payload = new RawData(layout, floats, uints);

  assert.equal(payload instanceof CjsConstantPayload, true);
  payload.SetAndTranspose("world", MakeWorld());
  assertClose(payload.GetData()[3], 10, "self-owned payload encodes identically");
});

test("Set(INT) stores signed two's complement (reflection can type i32 vs u32)", () =>
{
  const store = MakeStore("Interior", [
    { name: "lightCount", size: 1, encoding: Type.INT },
    { name: "padding",    size: 3, encoding: Type.INT }
  ]);
  const data = store.Allocate("Interior");

  data.Set("lightCount", [-1]);
  data.Set("padding", [7, -8, 9]);

  const floats = data.GetData();
  const ints = new Int32Array(floats.buffer, floats.byteOffset, floats.length);
  assert.equal(ints[0], -1, "-1 round-trips through the signed lane");
  assert.equal(ints[1], 7, "positive int");
  assert.equal(ints[2], -8, "negative int in an array field");
  assert.equal(ints[3], 9, "tail int");
});

test("per-element Set writes ONE slot; the unwritten tail keeps its arena bytes", () =>
{
  // Carbon fills m_turretTranslation[turretIndex] for VISIBLE turrets only
  // (EveTurretSet.cpp:2323-2341); slots past the visible count stay garbage.
  // A 128-byte chunk size matches the frame so Clear keeps the buffer (the KEEP
  // arm is the one that preserves previous-tenant bytes).
  const store = MakeStore("TurretVS", [
    { name: "turretTranslation", size: 4, elements: 4, encoding: Type.VECTOR },
    { name: "turretRotation",    size: 4, elements: 4, encoding: Type.VECTOR }
  ], 128);

  // First tenant dirties the arena so the tail is detectably non-zero.
  const first = store.Allocate("TurretVS");
  first.Set("turretTranslation", [9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]);
  store.Clear();

  const data = store.Allocate("TurretVS");
  data.SetIndex("turretTranslation", 0, [1, 2, 3, 4]);
  data.SetIndex("turretTranslation", 1, [5, 6, 7, 8]);

  assertClose(data.GetData()[0], 1, "element 0 written");
  assertClose(data.GetData()[4], 5, "element 1 written");
  assertClose(data.GetData()[8], 9, "element 2 is previous-tenant bytes (Carbon parity)");

  const out = data.CopyIndex("turretTranslation", 1, new Float32Array(4));
  assertClose(out[0], 5, "per-element Copy reads one slot");

  data.SetIndex("turretRotation", 2, [11, 12, 13, 14]);
  assertClose(data.GetData()[16 + 8], 11, "per-element write offsets into the array");

  assert.throws(() => data.SetIndex("turretTranslation", 4, [0, 0, 0, 0]), /out of range/, "element index bounds-checked");
  assert.throws(() => data.SetIndex("turretTranslation", -1, [0, 0, 0, 0]), /out of range/, "negative element rejected");
  assert.throws(() => data.SetIndex("turretTranslation", 1.5, [0, 0, 0, 0]), /out of range/, "fractional element rejected");
});

test("stages: defs declare their binding slots; the engine reads GetLayout().stages", () =>
{
  const store = new TriPoolAllocator();

  // Default: a single vertex-stage payload (EveBasicPerObjectData).
  store.RegisterStruct("BasicVS", [{ name: "world", size: 16, encoding: Type.MATRIX }]);
  assert.deepEqual([...store.Allocate("BasicVS").GetLayout().stages], ["vs"], "stages default to [vs]");

  // Same bytes bound to BOTH slots (sphere pin, lensflare): one struct, two stages.
  store.RegisterStruct(
    "SpherePin",
    [{ name: "worldMatrix", size: 16, encoding: Type.MATRIX }],
    { stages: ["vs", "ps"] }
  );
  assert.deepEqual([...store.Allocate("SpherePin").GetLayout().stages], ["vs", "ps"], "dual-bound payload declares both");

  assert.throws(
    () => store.RegisterStruct("Bad", [{ name: "a", size: 4, encoding: Type.VECTOR }], { stages: ["fragment"] }),
    /unknown stage "fragment"/,
    "stages validated against TriPoolAllocator.Stages"
  );
  assert.throws(
    () => store.RegisterStruct("Bad", [{ name: "a", size: 4, encoding: Type.VECTOR }], { stages: [] }),
    /non-empty/,
    "empty stages rejected"
  );
  assert.throws(
    () => store.RegisterStruct("Bad", [{ name: "a", size: 4, encoding: Type.VECTOR }], { stages: ["vs", "vs"] }),
    /duplicate stage/,
    "duplicate stages rejected"
  );
});

test("a distinct VS+PS pair is TWO Allocs returned as a { vs, ps } record", () =>
{
  // Carbon's dominant composite (turret, decal, booster): two structs, two
  // constant buffers. The batch pipeline threads the record through untouched.
  const store = new TriPoolAllocator().Register({
    DecalVS: [{ name: "worldMatrix", size: 16, encoding: Type.MATRIX }],
    DecalPS: { def: [{ name: "displayData", size: 4, encoding: Type.VECTOR }], stages: ["ps"] }
  });

  const perObjectData = { vs: store.Allocate("DecalVS"), ps: store.Allocate("DecalPS") };
  perObjectData.vs.SetAndTranspose("worldMatrix", MakeWorld());
  perObjectData.ps.Set("displayData", [1, 2, 3, 4]);

  assert.deepEqual([...perObjectData.vs.GetLayout().stages], ["vs"], "vs half binds the vertex slot");
  assert.deepEqual([...perObjectData.ps.GetLayout().stages], ["ps"], "Register accepts { def, stages }");
  assertClose(perObjectData.vs.GetData()[3], 10, "vs half encoded (transposed translation)");
  assertClose(perObjectData.ps.GetData()[0], 1, "ps half is its own slice");
  assert.notEqual(perObjectData.vs.GetData(), perObjectData.ps.GetData(), "two independent arena slots");
});

test("SetWithoutTransposing preserves prepared bytes, dirty tracking and matrix guards", () =>
{
  const data = MakeStore("Copy", [
    { name: "matrices", size: 16, elements: 3, encoding: Type.MATRIX },
    { name: "vector", size: 4, encoding: Type.VECTOR }
  ]).Allocate("Copy");
  const world = MakeWorld();
  data.GetData().fill(99);
  data.ClearDirty();
  data.SetWithoutTransposingIndex("matrices", 1, world);
  assert.deepEqual(data.GetIndex("matrices", 1), world);
  assert.ok(data.IsDirty());
  assert.ok(data.GetIndex("matrices", 0).every(value => value === 99));
  assert.ok(data.GetIndex("matrices", 2).every(value => value === 99));
  assert.ok(data.Get("vector").every(value => value === 99));
  const matrices = Float32Array.from({ length: 48 }, (_, index) => index + 0.5);
  data.SetWithoutTransposing("matrices", matrices);
  assert.deepEqual(data.Get("matrices"), matrices);
  data.SetWithoutTransposingIndex("matrices", 2, data.GetIndex("matrices", 1));
  assert.deepEqual(data.GetIndex("matrices", 2), matrices.slice(16, 32));
  data.ClearDirty();
  const before = data.GetData().slice();
  assert.throws(() => data.Set("matrices", matrices), /Matrices must be explicitly set with or without transposing: use SetAndTranspose or SetWithoutTransposing/);
  assert.throws(() => data.SetIndex("matrices", 0, world), /matrix/);
  assert.throws(() => data.SetWithoutTransposing("vector", world), /not a matrix/);
  assert.throws(() => data.SetWithoutTransposing("missing", world), /unknown field/);
  assert.throws(() => data.SetWithoutTransposingIndex("matrices", 3, world), /out of range/);
  assert.throws(() => data.SetWithoutTransposing("matrices", world), /exactly 48/);
  assert.deepEqual(data.GetData(), before);
  assert.equal(data.IsDirty(), false);
});
