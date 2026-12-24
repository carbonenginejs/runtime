import { RawData } from "../../core/rawData/RawData.js";


const VS_FIELDS = new Set([
  "worldTransform",
  "worldTransformLast",
  "invWorldTransform",
  "shipData",
  "clipData",
  "ellpsoidRadii",
  "ellpsoidCenter",
  "customMaskMatrix",
  "customMaskData",
  "boneOffsets",
  "morphTargetVertexDataOffset",
  "morphTargetAnimationDataOffset",
  "activeMorphTargetsCount",
  "bakedMorphTargetVertexDataOffset",
  "customData"
]);

const PS_FIELDS = new Set([
  "worldTransform",
  "worldTransformLast",
  "invWorldTransform",
  "shipData",
  "clipSphereCenter",
  "clipRadiusSq",
  "clipRadius2Sq",
  "impactDataOffset",
  "clipSphereFactor2",
  "clipSphereFactor",
  "shLightingCoefficients",
  "customMaskMaterialIDs",
  "customMaskTargets",
  "customMaskClamps",
  "screenSize",
  "customData"
]);

const SHARED_VS_FIELDS = Object.freeze([
  "clipData",
  "ellpsoidRadii",
  "ellpsoidCenter",
  "customMaskMatrix",
  "customMaskData",
  "boneOffsets",
  "morphTargetVertexDataOffset",
  "morphTargetAnimationDataOffset",
  "activeMorphTargetsCount",
  "bakedMorphTargetVertexDataOffset",
  "customData"
]);

const SHARED_PS_FIELDS = Object.freeze([
  "clipSphereCenter",
  "clipRadiusSq",
  "clipRadius2Sq",
  "impactDataOffset",
  "clipSphereFactor2",
  "clipSphereFactor",
  "customMaskMaterialIDs",
  "customMaskTargets",
  "customMaskClamps",
  "screenSize",
  "customData"
]);

function fail(message)
{
  const error = new Error(`Eve space-object Main value extraction: ${message}`);
  error.code = "CJS_TRINITY_SPACE_OBJECT_MAIN_VALUES_INVALID";
  throw error;
}

function isObject(value)
{
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function cloneNumericValue(value, label)
{
  if (typeof value === "number")
  {
    if (!Number.isFinite(value)) fail(`${label} must be finite`);
    return value;
  }
  if (Array.isArray(value) || ArrayBuffer.isView(value))
  {
    if (typeof value.length !== "number") fail(`${label} must be a numeric array`);
    return Array.from(value, (entry, index) => cloneNumericValue(entry, `${label}[${index}]`));
  }
  fail(`${label} must be numeric data`);
}

function requiredVector(value, count, label)
{
  if ((!Array.isArray(value) && !ArrayBuffer.isView(value)) || value.length !== count)
  {
    fail(`${label} must contain exactly ${count} values`);
  }
  return cloneNumericValue(value, label);
}

function copyFields(source, names, target, owner)
{
  if (source == null) return;
  if (!isObject(source)) fail(`${owner} must be an object`);
  for (let i = 0; i < names.length; i++)
  {
    const name = names[i];
    if (Object.prototype.hasOwnProperty.call(source, name) && source[name] != null)
    {
      target[name] = cloneNumericValue(source[name], `${owner}.${name}`);
    }
  }
}

function applyOverrides(source, allowed, target, owner)
{
  if (source == null) return;
  if (!isObject(source)) fail(`${owner} must be an object`);
  const entries = Object.entries(source);
  for (let i = 0; i < entries.length; i++)
  {
    const name = entries[i][0], value = entries[i][1];
    if (!allowed.has(name)) fail(`${owner}.${name} is not a supported Main semantic`);
    if (value != null) target[name] = cloneNumericValue(value, `${owner}.${name}`);
  }
}

function extractCustomMasks(object)
{
  const masks = object.customMasks;
  if (masks == null) return null;
  if (!Array.isArray(masks)) fail("object.customMasks must be an array");
  if (masks.length === 0) return null;
  if (masks.length > 2) fail("object.customMasks cannot contain more than two Main mask slots");

  // EveCustomMask writes GPU-form records, so the masks fill a scratch pair and
  // the plain Main values are read back out of them. The matrix slots come back
  // as stored, in the shader layout EveCustomMask wrote.
  const vsRecord = RawData.create("EveSpaceObjectVSData");
  const psRecord = RawData.create("EveSpaceObjectPSData");

  for (let index = 0; index < masks.length; index++)
  {
    const mask = masks[index];
    if (!mask || mask.FillPerObjectData(index, vsRecord, psRecord) !== true)
    {
      fail(`object.customMasks[${index}] could not fill Main per-object data`);
    }
  }

  const slots = [0, 1];
  const vs = {
    customMaskMatrix: slots.map((slot) => Array.from(vsRecord.GetIndex("customMaskMatrix", slot))),
    customMaskData: slots.map((slot) => Array.from(vsRecord.GetIndex("customMaskData", slot)))
  };
  const ps = {
    customMaskMaterialIDs: slots.map((slot) => Array.from(psRecord.GetIndex("customMaskMaterialIDs", slot))),
    customMaskTargets: slots.map((slot) => Array.from(psRecord.GetIndex("customMaskTargets", slot))),
    customMaskClamps: Array.from(psRecord.Get("customMaskClamps"))
  };

  return { vs, ps };
}

/**
 * Extracts only the proven object-side Main semantics. Per-frame state stays
 * renderer-owned, while shipData remains an explicit caller requirement.
 *
 * Requires `object` with 16-value `worldTransform`, `lastWorldTransform` and
 * `inverseWorldTransform`, and a four-value `shipData`, which is never guessed.
 * Values are applied in this order, later ones winning:
 * 1. object-derived values (transforms, clip values, up to two custom masks);
 * 2. fields of the optional `shared` record, where `shLighting` is accepted as
 *    an alias of `shLightingCoefficients` (supplying both throws);
 * 3. `vsOverrides` / `psOverrides`.
 * Optional fields appear only when one of those supplies them. Inputs are
 * cloned, so later mutation of them does not reach the result. Any invalid
 * input, including an unknown override name or non-finite numeric data,
 * throws an Error with code
 * `CJS_TRINITY_SPACE_OBJECT_MAIN_VALUES_INVALID`.
 *
 * @param {object} options Extraction inputs.
 * @returns {{perObjectVS: object, perObjectPS: object}} Plain mutable values,
 *   not frozen. The two records share their transform and `shipData` arrays.
 */
export function createEveSpaceObjectMainPerObjectValues(options = {})
{
  if (!isObject(options)) fail("options must be an object");
  const {
    object,
    shared = null,
    shipData,
    vsOverrides = null,
    psOverrides = null
  } = options;
  if (!isObject(object)) fail("object is required");

  const worldTransform = requiredVector(object.worldTransform, 16, "object.worldTransform");
  const worldTransformLast = requiredVector(object.lastWorldTransform, 16, "object.lastWorldTransform");
  const invWorldTransform = requiredVector(object.inverseWorldTransform, 16, "object.inverseWorldTransform");
  const requiredShipData = requiredVector(shipData, 4, "shipData");
  const perObjectVS = { worldTransform, worldTransformLast, invWorldTransform, shipData: requiredShipData };
  const perObjectPS = { worldTransform, worldTransformLast, invWorldTransform, shipData: requiredShipData };

  if (Object.prototype.hasOwnProperty.call(object, "clipSphereCenter"))
  {
    perObjectPS.clipSphereCenter = cloneNumericValue(object.clipSphereCenter, "object.clipSphereCenter");
  }
  if (Object.prototype.hasOwnProperty.call(object, "clipSphereFactor2"))
  {
    perObjectPS.clipSphereFactor2 = cloneNumericValue(object.clipSphereFactor2, "object.clipSphereFactor2");
  }
  if (Object.prototype.hasOwnProperty.call(object, "clipSphereFactor"))
  {
    perObjectPS.clipSphereFactor = cloneNumericValue(object.clipSphereFactor, "object.clipSphereFactor");
  }

  const masks = extractCustomMasks(object);
  if (masks)
  {
    copyFields(masks.vs, ["customMaskMatrix", "customMaskData"], perObjectVS, "customMasks.vs");
    copyFields(masks.ps, ["customMaskMaterialIDs", "customMaskTargets", "customMaskClamps"], perObjectPS, "customMasks.ps");
  }

  copyFields(shared, SHARED_VS_FIELDS, perObjectVS, "shared");
  copyFields(shared, SHARED_PS_FIELDS, perObjectPS, "shared");
  if (shared && Object.prototype.hasOwnProperty.call(shared, "shLighting") && shared.shLighting != null)
  {
    perObjectPS.shLightingCoefficients = cloneNumericValue(shared.shLighting, "shared.shLighting");
  }
  if (shared && Object.prototype.hasOwnProperty.call(shared, "shLightingCoefficients")
    && shared.shLightingCoefficients != null)
  {
    if (Object.prototype.hasOwnProperty.call(shared, "shLighting") && shared.shLighting != null)
    {
      fail("shared cannot provide both shLighting and shLightingCoefficients");
    }
    perObjectPS.shLightingCoefficients = cloneNumericValue(
      shared.shLightingCoefficients,
      "shared.shLightingCoefficients"
    );
  }

  applyOverrides(vsOverrides, VS_FIELDS, perObjectVS, "vsOverrides");
  applyOverrides(psOverrides, PS_FIELDS, perObjectPS, "psOverrides");
  return {
    perObjectVS: perObjectVS,
    perObjectPS: perObjectPS
  };
}
