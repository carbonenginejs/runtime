import assert from "node:assert/strict";
import { test } from "node:test";
import { CjsGraph } from "../../npm/dist/global/graph/index.js";
import { Tr2CurveScalarKey } from "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import { Tr2ShaderOption } from "../../npm/dist/trinity/shader/reflection/Tr2ShaderOption.js";
import { Tr2ConstantEffectParameter } from "../../npm/dist/trinity/shader/parameter/Tr2ConstantEffectParameter.js";
import { Locator } from "../../npm/dist/trinity/eve/locator/Locator.js";
import { EveSofDataMeshInstance } from "../../npm/dist/sof/shared/EveSofDataMeshInstance.js";
import { Tr2SamplerOverride } from "../../npm/dist/trinity/shader/sampler/Tr2SamplerOverride.js";

// Carbon declares these as structure-list records, without an IRoot query interface:
// Curves/Tr2CurveScalar.h:54; Shader/Tr2EffectDescription.h:273; Shader/Tr2Effect.h:23,41;
// Eve/SpaceObject/Utils/EveLocatorSets.h:10; Eve/SpaceObjectFactory/EveSOFData.h:112.
const records = [
  [ "Tr2CurveScalarKey", Tr2CurveScalarKey ],
  [ "Tr2ShaderOption", Tr2ShaderOption ],
  [ "Tr2ConstantEffectParameter", Tr2ConstantEffectParameter ],
  [ "Locator", Locator ],
  [ "EveSofDataMeshInstance", EveSofDataMeshInstance ],
  [ "Tr2SamplerOverride", Tr2SamplerOverride ]
];

for (const [ name, Record ] of records)
{
  test(`${name} admits its exact declared record without a self IID in full and pruned walks`, () =>
  {
    class Root { child = null; }
    const info = CjsGraph.getClassInfo(Record), value = new Record(), root = new Root();
    assert.equal(info.declared.name, name);
    assert.equal(info.compiled.interfaces.has(name), false);
    root.child = value;
    for (const type of [ Record, name ])
    {
      CjsGraph.define(Root, { name: `ExactStructRoot${name}`, members: [
        { name: "child", type: "rootRef", edge: { kind: "embed", type } }
      ] });
      const selection = CjsGraph.compileSelection({ matchClass: candidate => candidate === info });
      const visited = [];
      assert.equal(CjsGraph.traverse(root, object => { visited.push(object); }), 2);
      assert.deepEqual(visited, [ root, value ]);
      assert.deepEqual(Select(root, selection), [ value ]);
      assert.deepEqual(Full(root, selection), [ value ]);
      root.child = new (records.find(([, Other]) => Other !== Record)[1])();
      assert.throws(() => CjsGraph.traverse(root, () => {}), /not assignable/);
      assert.throws(() => Select(root, selection), /not assignable/);
      assert.throws(() => Full(root, selection), /not assignable/);
      root.child = value;
    }
    assert.equal(info.compiled.interfaces.has(name), false, "admission does not invent a query interface");
  });
}

/** The objects a plan matches, through select. */
function Select(root, selection)
{
  const found = [];
  CjsGraph.select(root, selection, object => { found.push(object); });
  return found;
}

/** The objects a plan matches, by a full traverse over the plan's edges and members: what select must equal. */
function Full(root, selection)
{
  const found = [];
  CjsGraph.traverse(root, (object, info) => { if (selection.matchClass(info)) found.push(object); }, selection);
  return found;
}
