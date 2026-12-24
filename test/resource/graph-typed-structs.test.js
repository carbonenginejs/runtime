import assert from "node:assert/strict";
import { test } from "node:test";
import { blue } from "../../npm/dist/blue/index.js";
import { ClassInfo } from "../../npm/dist/blue/exposure/ClassInfo.js";
import { Tr2CurveScalarKey } from "../../npm/dist/trinity/curves/key/Tr2CurveScalarKey.js";
import { Tr2ShaderOption } from "../../npm/dist/trinity/shader/reflection/Tr2ShaderOption.js";
import { Tr2ConstantEffectParameter } from "../../npm/dist/trinity/shader/parameter/Tr2ConstantEffectParameter.js";
import { Locator } from "../../npm/dist/trinity/eve/locator/Locator.js";
import { EveSofDataMeshInstance } from "../../npm/dist/sof/shared/EveSofDataMeshInstance.js";
import { Tr2SamplerOverride } from "../../npm/dist/trinity/shader/sampler/Tr2SamplerOverride.js";
import { meta, type } from "../../npm/dist/blue/exposure/index.js";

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
  test(`${name} admits its exact declared record without a self IID in a walk`, () =>
  {
    const info = ClassInfo.exposeToBlue(Record), value = new Record();
    assert.equal(info.classId, name);
    assert.equal(info.compiled.interfaces.has(name), false);
    // The member's class as a constructor, then as its name.
    for (const [ index, target ] of [ Record, name ].entries())
    {
      class Root { child = null; }
      meta.decorateField(Root, "child", type.object.embed(target));
      meta.define({ name: `ExactStructRoot${name}${index}`, members: [ [ meta.ATTR, "child", meta.READWRITE | meta.PERSIST ] ] })(Root);
      const root = new Root();
      root.child = value;
      const visited = [];
      assert.equal(blue.traversal.Traverse(root, object => { visited.push(object); }), 2);
      assert.deepEqual(visited, [ root, value ]);
    }
    assert.equal(info.compiled.interfaces.has(name), false, "admission does not invent a query interface");
  });
}
