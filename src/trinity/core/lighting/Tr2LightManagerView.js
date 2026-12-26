// Source: trinity/trinity/Tr2LightManager.h:126-153 + Tr2LightManager.cpp:150-159, 789-802
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { Tr2GpuBuffer } from "../device/Tr2GpuBuffer.js";
import { Tr2GpuStructuredBuffer } from "../device/Tr2GpuStructuredBuffer.js";

/** Carbon's LIGHT_BUFFER_SIZE (Tr2LightManager.cpp:29): the most lights a view packs. */
export const LIGHT_BUFFER_SIZE = 1024;

/** PerLightData is 48 bytes, three RGBA32 texels a light. */
export const FLOATS_PER_LIGHT = 12;

/**
 * A stored light record: the PerLightData fields (Tr2LightManager.h:55-112) and the light it came from.
 *
 * @returns {object} A record with every field zeroed.
 */
function CreateStoredRecord()
{
  return {
    owner: null,
    lightData: null,
    lightProfile: null,
    lightType: 0,
    position: vec3.create(), // alloc: kept by the pooled record, made once per pool slot
    direction: vec3.create(), // alloc: kept by the pooled record, made once per pool slot
    color: vec3.create(), // alloc: kept by the pooled record, made once per pool slot
    radius: 0,
    innerRadius: 0,
    flags: 0,
    outerAngle: 0,
    innerAngle: 0,
    projectionPlaneDistance: 0,
    shadowMapScale: 0,
    shadowMapOffsetX: 0,
    shadowMapOffsetY: 0,
    raytracingShadowMask: 0
  };
}

/**
 * One view the lights are gathered for, the main view or a reflection probe face, with its lights and GPU buffers.
 * Only the light manager changes it; the others read its lights and pass it back to the manager's functions.
 *
 * Carbon: Tr2LightManager::View (trinity/trinity/Tr2LightManager.h:126-153)
 */
@meta.define({ name: "Tr2LightManager::View", carbon: "Tr2LightManager::View" })
export class Tr2LightManagerView
{

  /** reflection (bool) (h:141): a face view, which takes only the lights tagged for reflections. @carbon */
  @type.boolean
  _reflection = false;

  /**
   * frustum (TriFrustum) (h:142): what the view's lights are culled against.
   *
   * @adapted held by reference where Carbon holds a copy: SetViews sets it each frame, and a frame's frustums do not
   *   change while its lights are gathered and resolved; null until the first SetViews
   * @carbon
   */
  _frustum = null;

  /** maxVolumetricLights (uint32_t) (h:143). @carbon */
  @type.uint32
  _maxVolumetricLights = 0;

  /** maxShadowCastingLights (uint32_t) (h:144). @carbon */
  @type.uint32
  _maxShadowCastingLights = 0;

  /** indexBufferSize (uint32_t) (h:145): the light index buffer's entries. @carbon */
  @type.uint32
  _indexBufferSize = 0;

  /**
   * lightData (std::vector<PerLightData>) (h:148): the view's accepted records, copied by value.
   *
   * @adapted the records are reused frame to frame from a pool and drop the objects they name when cleared, where Carbon's vector
   *   keeps its capacity; Carbon's thread-local gather vectors (h:147) collapse into it, as the gather is sequential
   * @carbon
   */
  @type.array({ kind: "rawStruct", className: "Tr2LightManager::PerLightData" })
  _lightData = [];

  /** shadowCastingLights (std::vector<uint32_t>) (h:149): indices into the view's records. @carbon */
  @type.uint32.array()
  _shadowCastingLights = [];

  /** volumetricLights (std::vector<uint32_t>) (h:150): indices into the view's records. @carbon */
  @type.uint32.array()
  _volumetricLights = [];

  /** lightBuffer (Tr2GpuStructuredBufferPtr) (h:151): one PerLightData per light. @carbon */
  @type.object.ref("Tr2GpuStructuredBuffer")
  _lightBuffer = new Tr2GpuStructuredBuffer();

  /** indexBuffer (Tr2GpuStructuredBufferPtr) (h:152): tile headers, then list nodes. @carbon */
  @type.object.ref("Tr2GpuStructuredBuffer")
  _indexBuffer = new Tr2GpuStructuredBuffer();

  /** indexBufferCounter (Tr2GpuBufferPtr) (h:153): LightIndexCount, the light-list kernel's node allocator. @carbon */
  @type.object.ref("Tr2GpuBuffer")
  _indexBufferCounter = new Tr2GpuBuffer();

  /** The records _lightData takes from, reused frame to frame. */
  _recordPool = [];

  /** The packed PerLightData buffer, built by the manager's ResolveView and uploaded by UpdateLightBuffer. */
  @type.float32Array
  _packed = new Float32Array(LIGHT_BUFFER_SIZE * FLOATS_PER_LIGHT);

  /** A Uint32Array view over _packed. */
  @type.uint32Array
  _packedBits = new Uint32Array(this._packed.buffer);

  /** The number of lights packed into _packed. */
  _packedCount = 0;

  /** Bumped by the manager's ResolveView. */
  _revision = 0;

  /** The flags the CPU light lists were built with, one per light. */
  _cpuListFlags = new Uint16Array(0); // alloc: empty until the first build

  /** The CPU light-list grid width, in tiles. */
  _cpuListWidth = 0;

  /** The CPU light-list grid height, in tiles. */
  _cpuListHeight = 0;

  /** Whether the CPU light lists must be rebuilt. */
  _cpuListDirty = true;

  /** The view the CPU lists were built with; a change rebuilds them. */
  _cpuListView = new Float32Array(16); // alloc: the view's own state

  /** The projection the CPU lists were built with; a change rebuilds them. */
  _cpuListProjection = new Float32Array(16); // alloc: the view's own state

  /** Each light's position and radius the CPU lists were built with, four floats a light. */
  _cpuListSpheres = new Float32Array(0); // alloc: empty until the first build

  /**
   * Carbon's constructor (Tr2LightManager.cpp:150-159): the view's limits and whether it is a face view; its buffers
   * are made empty, and the manager creates them.
   *
   * @param {number} maxVolumetricLights The most volumetric lights the view keeps.
   * @param {number} maxShadowCastingLights The most shadow-casting lights the view keeps.
   * @param {number} indexBufferSize The light index buffer's entries.
   * @param {boolean} reflection Whether the view is a reflection probe face.
   * @returns {Tr2LightManagerView} The view.
   * @implemented
   */
  static create__Limits(maxVolumetricLights, maxShadowCastingLights, indexBufferSize, reflection)
  {
    const view = new Tr2LightManagerView();
    view._reflection = reflection;
    view._maxVolumetricLights = maxVolumetricLights;
    view._maxShadowCastingLights = maxShadowCastingLights;
    view._indexBufferSize = indexBufferSize;
    return view;
  }

  /**
   * Carbon View::GetShadowCastingLights (Tr2LightManager.cpp:789-792): indices into the view's records, borrowed.
   *
   * @returns {number[]} The shadow-casting light indices.
   * @implemented
   */
  GetShadowCastingLights()
  {
    return this._shadowCastingLights;
  }

  /**
   * Carbon View::GetVolumetricLights (Tr2LightManager.cpp:794-797): indices into the view's records, borrowed.
   *
   * @returns {number[]} The volumetric light indices.
   * @implemented
   */
  GetVolumetricLights()
  {
    return this._volumetricLights;
  }

  /**
   * Carbon View::GetLightData (Tr2LightManager.cpp:799-802): one of the view's records.
   *
   * @param {number} index The record's index.
   * @returns {object} The record, borrowed.
   * @implemented
   */
  GetLightData(index)
  {
    return this._lightData[index];
  }

  /**
   * The packed PerLightData floats of the view's packed lights, borrowed: three RGBA32 texels a light. The volumetrics
   * renderer copies its lights from them. Ours: Carbon's records are already the packed form.
   *
   * @returns {Float32Array} A view of the packed floats.
   */
  GetLightBufferData()
  {
    return this._packed.subarray(0, this._packedCount * FLOATS_PER_LIGHT);
  }

  /**
   * The number of lights the view packed. Ours, the companion of GetLightBufferData.
   *
   * @returns {number} The packed light count.
   */
  GetLightCount()
  {
    return this._packedCount;
  }

  /**
   * A revision the manager bumps each time it resolves the view. Ours.
   *
   * @returns {number} The revision.
   */
  GetDataRevision()
  {
    return this._revision;
  }

  /**
   * The next record for the manager to fill, taken from the pool and appended to the view's records. The caller writes
   * every field.
   *
   * @returns {object} The record.
   */
  _TakeRecord()
  {
    const index = this._lightData.length;
    if (index === this._recordPool.length) this._recordPool.push(CreateStoredRecord());
    const record = this._recordPool[index];
    this._lightData.push(record);
    return record;
  }

  /**
   * Empties the view's records and indices; each record drops the light, light data and profile it named, so the pool
   * keeps nothing alive.
   *
   * @returns {void}
   */
  _ClearRecords()
  {
    for (let i = 0; i < this._lightData.length; i++)
    {
      const record = this._lightData[i];
      record.owner = null;
      record.lightData = null;
      record.lightProfile = null;
    }
    this._lightData.length = 0;
    this._shadowCastingLights.length = 0;
    this._volumetricLights.length = 0;
  }

}
