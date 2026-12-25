import assert from "node:assert/strict";
import test from "node:test";
import {mkdtemp, mkdir, writeFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

test("parity audit distinguishes native obligations from Blue exposure", async () =>
{
  const schema = await mkdtemp(join(tmpdir(), "cjs-native-parity-"));
  try
  {
    await mkdir(join(schema,"trinityCore"));
    // Synthetic exposure deliberately targets a method with no Carbon stamp.
    await writeFile(join(schema,"trinityCore","Tr2GpuBuffer.json"), JSON.stringify({
      blueClass:"Tr2GpuBuffer", family:"trinityCore",
      // A method with no macro is a pure virtual the class must implement.
      methods:[{blueName:"CreateBuffer",target:"CreateBuffer",macro:"MAP_METHOD"},{target:"GetGpuBuffer",pureVirtual:true},{target:"MissingPureVirtual",pureVirtual:true}],
      nativeMethods:[{cppName:"CreateBuffer"},{cppName:"GetName"},{cppName:"MissingRegressionMethod"}]
    }));
    await mkdir(join(schema,"eve"));
    await writeFile(join(schema,"eve","SplineTunnelGroup.json"), JSON.stringify({
      blueClass:"SplineTunnelGroup", family:"eve", methods:[], nativeMethods:[{cppName:"CreateSplineTunnels"}]
    }));
    await mkdir(join(schema,"shader"));
    await writeFile(join(schema,"shader","Tr2EffectTechniqueInputs.json"), JSON.stringify({
      blueClass:"Tr2EffectTechniqueInputs", cppClass:"Tr2EffectTechniqueInputs", family:"shader", methods:[], declarations:[{source:"trinity/trinity/Shader/Tr2Material.h", line:168}],
      nativeMethods:[{cppName:"swap", declaredOn:"Tr2EffectTechniqueInputs"}]
    }));
    await writeFile(join(schema,"shader","TriTextureParameter.json"), JSON.stringify({
      blueClass:"TriTextureParameter", family:"shader", methods:[], nativeMethods:[{cppName:"CacheTexture"}]
    }));
    await writeFile(join(schema,"eve","SwarmVehicle.json"), JSON.stringify({
      blueClass:"SwarmVehicle", family:"eve", methods:[], nativeMethods:[]
    }));
    await writeFile(join(schema,"eve","EveVirtualCamera.json"), JSON.stringify({
      blueClass:"EveVirtualCamera", family:"eve", methods:[],
      nativeMethods:[{cppName:"ClassType"}]
    }));
    await mkdir(join(schema,"sprite2d"));
    await writeFile(join(schema,"sprite2d","Tr2Sprite2dPolygon.json"), JSON.stringify({
      blueClass:"Tr2Sprite2dPolygon", family:"sprite2d",
      methods:[{blueName:"AppendVertices",target:"PyAppendVertices",macro:"MAP_METHOD"}],
      nativeMethods:[{cppName:"PyAppendVertices"}]
    }));
    await writeFile(join(schema,"trinityCore","TriVectorSequencer.json"), JSON.stringify({
      blueClass:"TriVectorSequencer", family:"trinityCore", methods:[], nativeMethods:[{cppName:"PyGetValueDoubleDotAt"}]
    }));
    const result = spawnSync(process.execPath, [
      fileURLToPath(new URL("../../scripts/trinity/audit_public_method_parity.js", import.meta.url)),
      "--schema-root", schema, "--json"
    ], {encoding:"utf8",windowsHide:true,maxBuffer:8*1024*1024});
    const output = result.stdout;
    const report = JSON.parse(output.slice(0,output.indexOf("\n}\n")+2));
    const rows = [...report.omissions,...report.unexposed].filter(row=>row.className === "Tr2GpuBuffer");
    assert.equal(rows.some(row=>row.method === "GetName"), false, "implemented native-only callback needs no Blue exposure decorator");
    assert.ok(report.unexposed.some(row=>row.className === "Tr2GpuBuffer" && row.method === "CreateBuffer"), "an explicit Blue declaration still requires exposure");
    assert.ok(report.omissions.some(row=>row.className === "Tr2GpuBuffer" && row.method === "MissingRegressionMethod"), "missing native obligations still fail");
    assert.equal(rows.some(row=>row.method === "GetGpuBuffer"), false, "an implemented pure virtual needs no Blue exposure");
    assert.ok(report.omissions.some(row=>row.className === "Tr2GpuBuffer" && row.method === "MissingPureVirtual"), "a missing one still fails");
    assert.equal(report.omissions.some(row=>row.className === "SplineTunnelGroup"), false, "@renamed names the Carbon method it ports");
    assert.equal(report.omissions.some(row=>row.className === "Tr2EffectTechniqueInputs"), false, "a method Carbon's header does not declare is not owed");
    assert.ok(report.notInCarbon.some(row=>row.className === "Tr2EffectTechniqueInputs" && row.method === "swap"), "it is listed as not in Carbon's source");
    assert.equal(report.omissions.some(row=>row.className === "TriTextureParameter" && row.method === "CacheTexture"), false,
      "a method the class decorator's bag lists unused is deliberately absent");
    assert.equal(report.missingSchemas.some(row=>row.className === "SwarmVehicle"), false, "a Carbon struct with no methods has a schema");
    assert.ok(report.methodlessSchemas.some(row=>row.className === "SwarmVehicle"), "and is counted as nothing to compare");
    assert.equal(report.unresolvedBases.some(row=>row.className === "EveVirtualCamera"), false,
      "the actual shared-interface superclass must resolve");
    assert.equal(report.omissions.some(row=>row.className === "EveVirtualCamera" && row.method === "ClassType"), false,
      "a concrete IRoot method is reachable through the shared interface");
    assert.equal(report.omissions.some(row=>row.className === "Tr2Sprite2dPolygon"), false,
      "a C++ method an exposure row maps is judged under the exposed name only");
    assert.ok(report.omissions.some(row=>row.className === "TriVectorSequencer" && row.method === "PyGetValueDoubleDotAt"),
      "glue no row maps stays owed");
    assert.equal(result.status, 1);
  }
  finally { await rm(schema,{recursive:true,force:true}); }
});
