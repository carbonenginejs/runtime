import { Copier } from "../../npm/dist/blue/exposure/Copier.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { VarEntry } from "../../npm/dist/blue/exposure/VarEntry.js";
import { EDITFLAGS } from "../../npm/dist/blue/exposure/consts/index.js";
import { classRows } from "../support/classRows.js";
import { blackBuilder, readBlack } from "../support/blackReader.js";
import { DictReader } from "../../npm/dist/blue/formats/graph/DictReader.js";
// Scene construction registers device resources; no device or GPU is created by this import.
import "../../npm/dist/trinity/core/device/TriDevice.js";
import { EveSpaceScene } from "../../npm/dist/trinity/eve/scene/EveSpaceScene.js";
import { Tr2Effect } from "../../npm/dist/trinity/shader/Tr2Effect.js";
import { Tr2ConstantEffectParameter } from "../../npm/dist/trinity/shader/parameter/Tr2ConstantEffectParameter.js";
import { TriTextureParameter } from "../../npm/dist/trinity/shader/parameter/TriTextureParameter.js";
const { memberRows } = classRows(ClassInfo);

// Fetch through tools-core /eve/3569502/resources/dx9/scene/universe/ into an external directory.
// No game bytes are committed. Checks graph round trips and compares hydration with DictReader from outside:
// the graph does not import DictReader. Everything runs initialize:false, because the family's initializers
// request resources. Set CJS_GRAPH_VALUE_BENCH for the timing run.
const corpus = process.env.CJS_GRAPH_SCENE_CORPUS;
const fixtures = [
  [ "a01_cube", "262d7ed669488bb23d7761a079b2866fa197d994c76c49357ace37dbf800ae51" ],
  [ "c04_cube", "46ce7a24df1fd1b111b20e813071395d9e3844f373630a8dddf13aa8eb986390" ],
  [ "g01_cube", "0c2fbab3084277efa912807defc6e81f39afb0f6b36b03748e145ca4c7658f8a" ],
  [ "m01_cube", "0177243c92779e94936510b804e9dfa9b592e4288a2496b0a77fc1c04b6807c9" ]
];
const persistOnly = { persistOnly: true };
const quiet = { notify: false, markDirty: false, reuseObjects: true, persistOnly: true };
// The old values path for these options: Blue's dictionary reader with live lists, telling no one.
const readQuiet = (target, values) => new DictReader().ReadIRoot(target, values);

/** Actual persistent declaration rows, kept outside the independent graph package. */
function persisted(ctor)
{
  return memberRows(ctor).filter(member =>
    (((member.editFlags & EDITFLAGS.PERSIST) !== 0) || ((member.editFlags & EDITFLAGS.PERSISTONLY) === EDITFLAGS.PERSISTONLY)));
}

function read(name, hash)
{
  const bytes = readFileSync(join(corpus, `${name}.black`));
  assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);

  const reader = blackBuilder(bytes, { initialize: false });
  const scene = reader.CreateObject();
  assert.equal(reader.GetErrorMessage(), "");
  return scene;
}

/** Both graphs must hold the same classes, storage types, values and sharing, walked by schema. */
function assertSameGraph(actual, expected)
{
  const pairs = new Map(), stack = [ [ actual, expected, "root" ] ];

  while (stack.length)
  {
    const [ a, b, path ] = stack.pop();
    if (a === null || b === null) { assert.equal(a, b, path); continue; }
    if (pairs.has(b)) { assert.equal(pairs.get(b), a, `${path}: topology`); continue; }
    pairs.set(b, a);

    assert.notEqual(a, b, `${path}: a separate graph`);
    assert.equal(a.constructor, b.constructor, `${path}: class`);

    for (const member of persisted(b.constructor))
    {
      const at = `${path}.${member.name}`;
      const left = member.index === undefined ? a[member.key] : a[member.key][member.index];
      const right = member.index === undefined ? b[member.key] : b[member.key][member.index];
      const kind = VarEntry.typeNameOf(member);

      if (kind === "list" || kind === "structList")
      {
        assert.equal(left.constructor, right.constructor, `${at}: list storage`);
        assert.equal(left.length, right.length, at);
        for (let i = 0; i < right.length; i++) stack.push([ left[i], right[i], `${at}[${i}]` ]);
      }
      else if ((member.structClass ?? (member.edgeType ?? [])[0] ?? null) || kind === "rootRef") stack.push([ left, right, at ]);
      else if (ArrayBuffer.isView(right))
      {
        assert.equal(left.constructor, right.constructor, `${at}: typed storage`);
        assert.notEqual(left.buffer, right.buffer, `${at}: independent storage`);
        assert.deepEqual(Array.from(left), Array.from(right), at);
      }
      else assert.ok(Object.is(left, right), `${at}: ${left} !== ${right}`);
    }
  }

  return pairs.size;
}

/** Alternates old and new in warmed batches, so neither runs on a colder JIT or heap. */
function measure(pairs)
{
  const iterations = 200, batches = 40, warmup = 10;
  const rows = [];

  for (const [ name, previous, next ] of pairs)
  {
    const samples = [ [], [] ], runs = [ previous, next ];

    for (let batch = 0; batch < batches; batch++)
    {
      for (let turn = 0; turn < 2; turn++)
      {
        const mode = (batch + turn) % 2, run = runs[mode];
        const start = performance.now();
        for (let i = 0; i < iterations; i++) run();
        if (batch >= warmup) samples[mode].push((performance.now() - start) / iterations * 1000);
      }
    }

    const [ old, neu ] = samples.map(sample => sample.sort((a, b) => a - b));
    const at = (sample, part) => sample[Math.floor(sample.length * part)];
    rows.push({ name, oldMedianUs: +at(old, 0.5).toFixed(1), newMedianUs: +at(neu, 0.5).toFixed(1),
      oldP95Us: +at(old, 0.95).toFixed(1), newP95Us: +at(neu, 0.95).toFixed(1),
      ratio: +(at(old, 0.5) / at(neu, 0.5)).toFixed(2) });
  }

  return rows;
}

test("the Copier clones and copies the exact-build scenes", {
  skip: !corpus && "Set CJS_GRAPH_SCENE_CORPUS to the externally fetched four-scene directory."
}, () =>
{
  for (const [ name, hash ] of fixtures)
  {
    const scene = read(name, hash);
    assert.equal(assertSameGraph(new Copier().CloneTo(scene), scene), 11);
    const target = new EveSpaceScene();
    assert.equal(new Copier().CopyTo(scene, target), target);
    assertSameGraph(target, scene);
  }
});

