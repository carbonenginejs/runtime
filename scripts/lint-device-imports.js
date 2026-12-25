// Nothing reaches the device by importing it, and nothing keeps it.
//
// Trinity holds the device as `trinity.device` (Carbon's gTriDev,
// TriDevice.h:347). The library builds it for the backend it chose and hands it
// to `trinity.SetDevice`, which can also replace it; every class reads `trinity.device` when it
// uses it. So:
//
// 1. Importing TriDevice.js elsewhere is refused. It brings back the import
//    cycles the holder removes and a second way to the device. Allowed:
//    CjsLibrary.js, which builds the device; the Trinity barrels that
//    re-export the class; and the device resources that call its static
//    registry as Carbon's do (TriDevice::RegisterResource), which TriDevice.js
//    never reaches by import (the Trinity index supplies what it needs).
//    CjsTrinity.js receives the host's device; it does not import TriDevice.
// 2. Storing `trinity.device` in a field or on an object is refused: a swapped
//    device would leave the stored one behind. A local variable inside one call
//    is fine.
//
// No baseline and no exception. Tests are out of scope: a test may import the
// class it tests. Checked on parsed source, so comments do not count.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "@babel/parser";
import { UNSHIPPED_SOURCE_DIRS } from "./lib/unshipped-source.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.join(root, "src");
const IMPORT_ALLOWED = new Set([
  // Entries citing only a Carbon header line register as a device resource (TriDevice.RegisterResource):
  // that header lists Tr2DeviceResource as a base, whose constructor registers (Tr2DeviceResource.cpp:12).
  "core/CjsLibrary.js", // builds the device (new TriDevice in AttachTrinity)
  "trinity/index.js", // barrel; re-exports TriDevice and calls TriDevice.registerClasses, which TriDevice.js cannot import
  "trinity/core/index.js", // barrel; re-exports the device directory
  "trinity/core/device/index.js", // barrel; re-exports TriDevice.js
  "trinity/core/device/Tr2DeviceResource.js", // registers in KeepAlive (TriDevice.resources.KeepAlive) where Carbon's constructor does, unregisters in _Destructor (Tr2DeviceResource.cpp:10-18), and reads Tr2Renderer.IsResourceCreationAllowed through TriDevice in PrepareResources (cpp:21-33)
  "trinity/core/Tr2GpuResourcePool/Tr2GpuResourcePool.js", // Tr2GpuResourcePool.h:41
  "trinity/core/Tr2ImpostorManager/Tr2ImpostorManager.js", // Tr2ImpostorManager.h:61
  "trinity/core/Tr2ProceduralBuffer.js", // s_buffers ports Carbon's file-private Tr2ProceduralResourceRegistry, a Tr2DeviceResource (Tr2ProceduralResources.cpp:10-11); it registers on its first GetResource
  "trinity/core/Tr2TextureAtlas.js", // Tr2TextureAtlas.h:36
  "trinity/core/TriDebugResourceHelper.js", // TriDebugResourceHelper.h:12
  "trinity/core/device/Tr2RingBuffer/Tr2RingBuffer.js", // Tr2RingBuffer.h:30
  "trinity/core/device/Tr2SuballocatedBuffer/Tr2SuballocatedBuffer.js", // Tr2SuballocatedBuffer.h:14
  "trinity/core/lighting/Tr2LightManager.js", // Tr2LightManager.h:76
  "trinity/core/scene/Tr2PrimitiveScene.js", // Tr2PrimitiveScene.h:32
  "trinity/eve/scene/EveSpaceScene.js", // EveSpaceScene.h:105
  "trinity/eve/scene/EveSpaceSceneRenderDriver.js", // EveSpaceSceneRenderDriver.h:29
  "trinity/eve/ui/EveSprite2dBracketRenderer.js", // EveSprite2dBracketRenderer.h:16
  "trinity/particle/Tr2GpuParticleSystem.js", // Tr2GpuParticleSystem.h:29
  "trinity/resources/geometry/TriGeometryRes.js", // TriGeometryRes.h:261; reads Tr2Renderer.IsGeometryLoadDisabled through TriDevice in DoPrepare (TriGeometryRes.cpp:622-625), which it cannot import
  "trinity/resources/texture/TriTextureRes.js", // TriTextureRes.h:32; reads Tr2Renderer.IsResourceCreationAllowed and the main-thread context through TriDevice in CreateFromHostBitmap (TriTextureRes.cpp:962-966), which it cannot import
  "trinity/shader/Tr2DataTextureManager.js", // Tr2DataTextureManager.h:12
  "trinity/shader/Tr2EffectRes.js", // Tr2EffectRes.h:30; reads Tr2Renderer.IsEffectLoadDisabled through TriDevice in OnPrepareResources (Tr2EffectRes.cpp:344-347), which it cannot import
  // Holders of a device resource that is not a graph root end it with TriDevice.UnregisterResource, where Carbon's
  // member or delete runs ~Tr2DeviceResource (Tr2DeviceResource.cpp:15-18), which unregisters it.
  "character/trinity/interior/Tr2InteriorScene.js", // m_pickBuffer
  "trinity/eve/scene/picking/EvePendingPickingReadback.js", // EvePicking.h pick buffers
  "trinity/sprite2d/Tr2Sprite2dScene.js", // m_vertexBuffer, m_indexBuffer (Tr2Sprite2dScene.h:334-335)
  "trinity/core/mesh/TriGeometryResAllocations.js" // the shared Tr2SuballocatedBuffer (TriGeometryRes.cpp:33-38)
]);

/**
 * Every .js file under a directory.
 *
 * @param {string} directory The directory.
 * @param {string[]} [found=[]] Receives the paths.
 * @returns {string[]} The paths.
 */
function files(directory, found = [])
{
  for (const entry of fs.readdirSync(directory, { withFileTypes: true }))
  {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && !UNSHIPPED_SOURCE_DIRS.has(entry.name)) files(file, found);
    else if (entry.name.endsWith(".js")) found.push(file);
  }
  return found;
}

/**
 * Whether a node is the expression `trinity.device`.
 *
 * @param {object} node An AST node.
 * @returns {boolean} Whether it is.
 */
function isTrinityDevice(node)
{
  return node?.type === "MemberExpression" && !node.computed
    && node.object.type === "Identifier" && node.object.name === "trinity"
    && node.property.type === "Identifier" && node.property.name === "device";
}

/**
 * Visits every node under one.
 *
 * @param {object} node The root.
 * @param {function(object): void} visit Called with each node.
 */
function walk(node, visit)
{
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node))
  {
    if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue;
    const value = node[key];
    if (Array.isArray(value)) for (const child of value) walk(child, visit);
    else if (value && typeof value.type === "string") walk(value, visit);
  }
}

const problems = [];
for (const file of files(sourceRoot))
{
  const relative = path.relative(sourceRoot, file).split(path.sep).join("/");
  const source = fs.readFileSync(file, "utf8");
  const checkImports = !IMPORT_ALLOWED.has(relative) && source.includes("TriDevice");
  const checkStores = relative !== "trinity/CjsTrinity.js" && source.includes("trinity.device");
  if (!checkImports && !checkStores) continue;
  let ast;
  try
  {
    ast = parse(source, { sourceType: "module", plugins: [ [ "decorators", { version: "2023-11" } ], "importAttributes" ] });
  }
  catch (error)
  {
    problems.push(`${relative}: does not parse (${error.message})`);
    continue;
  }
  if (checkImports)
  {
    for (const node of ast.program.body)
    {
      if (![ "ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration" ].includes(node.type) || !node.source) continue;
      const from = node.source.value;
      if (/(^|\/)TriDevice(\.js)?$/u.test(from))
      {
        problems.push(`${relative}:${node.loc.start.line}: imports ${from}; reach the device as trinity.device`);
        continue;
      }
      for (const specifier of node.specifiers ?? [])
      {
        const name = specifier.imported?.name ?? specifier.local?.name;
        if (name === "TriDevice") problems.push(`${relative}:${node.loc.start.line}: imports TriDevice from ${from}; reach the device as trinity.device`);
      }
    }
  }
  if (checkStores)
  {
    walk(ast.program, node =>
    {
      const stored = (node.type === "AssignmentExpression" && node.left.type === "MemberExpression" && isTrinityDevice(node.right))
        || ((node.type === "ClassProperty" || node.type === "ObjectProperty") && isTrinityDevice(node.value));
      if (stored) problems.push(`${relative}:${node.loc.start.line}: stores trinity.device; read it where it is used`);
    });
  }
}

if (problems.length)
{
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} device import(s) or store(s) outside CjsTrinity, CjsLibrary, the Trinity barrels and the device resources.`);
  process.exit(1);
}
console.log("Device imports OK: only CjsLibrary, the Trinity barrels and the device resources import TriDevice, and nothing stores trinity.device.");
