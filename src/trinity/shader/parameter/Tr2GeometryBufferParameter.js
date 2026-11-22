import { CjsGraph } from "../../../global/graph/CjsGraph.js";
// Source: trinity/trinity/Shader/Parameter/Tr2GeometryBufferParameter.h
import { exposure as be } from "#be";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { IsMatch, INotify } from "#blue";
import { IInitialize } from "#blue";
import { type } from "#schema";
import { blue } from "#blue";
import { ITr2GpuBuffer } from "../../core/ITr2GpuBuffer.js";
import { FNV1_INITIAL, hashFnv1String } from "#utils/hash";
import { ITriEffectParameter } from "./ITriEffectParameter.js";
import { ITriEffectResourceParameter } from "./ITriEffectResourceParameter.js";

/** Carries a named shader-buffer path for host resolution or a caller-owned GPU buffer reference. */
@be.define({
  name: "Tr2GeometryBufferParameter",
  // Tr2GeometryBufferParameter.h:17-20: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectResourceParameter, IInitialize, INotify ],
  // Tr2GeometryBufferParameter_Blue.cpp:10-41, in Carbon's order.
  interfaces: [ ITriEffectParameter, ITriEffectResourceParameter, IInitialize, INotify ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR_CHOOSER, "resourcePath", be.READWRITE | be.NOTIFY | be.PERSIST, null ],
    [ be.ATTR, "meshIndex", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.PROP_RO, "isValid" ],
    [ be.ATTR, "gpuBuffer", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "usedByCurrentEffect", be.READ ]
  ]
})
export class Tr2GeometryBufferParameter extends ITriEffectResourceParameter
{

  /** m_resourcePath (std::wstring) [READWRITE, NOTIFY, PERSIST] */

  @type.wpath
  resourcePath = "";

  /** m_gpuBuffer (ITr2GpuBufferPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref.weak("ITr2GpuBuffer")
  gpuBuffer = null;

  /** m_isUsedByEffect (bool) [READ] */
  @type.boolean
  usedByCurrentEffect = false;

  /** m_meshIndex (int32_t) [READWRITE, NOTIFY, PERSIST] */


  @type.int32
  meshIndex = 0;

  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.string
  name = "";

  /** @carbon */
  cachedEffect = null;

  /**
   * The shader resource name this buffer binds to.
   *
   * @implemented
   * @carbon
   */

  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: resource path (when set) then name.
   *
   * @adapted
   * @carbon
   */

  GetHashValue(startingHash = FNV1_INITIAL)
  {
    if (this.resourcePath)
    {
      startingHash = hashFnv1String(this.resourcePath, startingHash);
    }
    return hashFnv1String(this.name, startingHash);
  }

  /**
   * Carbon Initialize (Tr2GeometryBufferParameter.cpp:32-40): with a resource
   * path, drop the buffer and ask the resource manager for that path as an
   * ITr2GpuBuffer. No Carbon resource class implements the interface
   * (TriGeometryRes declares GetGpuBuffer but neither derives nor maps it,
   * TriGeometryRes.h:261-265), so for the resources that exist the answer is
   * null, as in Carbon.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */

  Initialize()
  {
    if (this.resourcePath)
    {
      this.gpuBuffer = null;
      this.gpuBuffer = CjsGraph.cast(blue.resMan.GetResource(this.resourcePath), ITr2GpuBuffer);
    }
    return true;
  }

  /**
   * Consumes the `resource` dirty flag by re-initializing and re-resolving
   * handles against the cached shader.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName)
  {
    if (IsMatch(propertyName, "resourcePath"))
    {
      this.gpuBuffer = null;
      this.Initialize();
      this.RebuildEffectHandles(this.cachedEffect);
    }
    return true;
  }

  /**
   * Caches the shader and records whether it reflects a resource of this name;
   * no GPU buffer is bound.
   *
   * @adapted
   * @carbon
   */

  RebuildEffectHandles(effectRes)
  {
    this.cachedEffect = effectRes;
    // Tr2GeometryBufferParameter.cpp:94
    this.usedByCurrentEffect = !!this.name && !!effectRes && !!effectRes.GetResource(this.name);
  }

  /**
   * Binds this parameter's geometry buffer as a shader resource.
   *
   * Carbon `Tr2GeometryBufferParameter::CopyToResourceSet`. No colour space —
   * a buffer has no transfer function — so `flags` is accepted for the shared
   * signature and unread, exactly as Carbon's is.
   *
   * A MISSING BUFFER BINDS NOTHING HERE and binds an EMPTY UAV below. That
   * asymmetry is Carbon's: an unbound srv register keeps whatever the previous
   * draw left, which a shader may legitimately still be reading, while an
   * unbound uav must be cleared or the next dispatch writes into a stale one.
   *
   * @implemented
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @param {number} [_flags] A `ResourceFlags` word; unread for a buffer.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: Tr2GeometryBufferParameter::CopyToResourceSet (trinity/trinity/Shader/Parameter/Tr2GeometryBufferParameter.h:34).
   */
  CopyToResourceSet(resourceDesc, stage, registerIndex, _flags = 0)
  {
    const buffer = this.gpuBuffer?.GetGpuBuffer(this.meshIndex);

    if (!buffer) return false;

    return resourceDesc.SetSrv__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Binds this parameter's geometry buffer as an unordered-access view, or an
   * empty one when nothing is attached — see the note above on why.
   *
   * Carbon `Tr2GeometryBufferParameter::ApplyUav`.
   *
   * @implemented
   * @param {object} resourceDesc A `Tr2ResourceSetDescriptionAL`.
   * @param {number} stage A `ShaderType`.
   * @param {number} registerIndex The register.
   * @returns {boolean} Whether the slot took the binding.
   * Carbon declaration: Tr2GeometryBufferParameter::ApplyUav (trinity/trinity/Shader/Parameter/Tr2GeometryBufferParameter.h:39).
   */
  ApplyUav(resourceDesc, stage, registerIndex)
  {
    return resourceDesc.SetUav__BufferAL(stage, registerIndex, this.gpuBuffer?.GetGpuBuffer(this.meshIndex) ?? null);
  }

  /**
   * Whether a buffer object has actually been attached; an authored resourcePath
   * alone does not make the parameter valid.
   *
   * @implemented
   * @carbon
   */

  IsValid()
  {
    return !!this.gpuBuffer;
  }

  /**
   * isValid (MAP_PROPERTY_READONLY): Carbon's property over IsValid, which the macro calls.
   * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/Shader/Parameter/Tr2GeometryBufferParameter_Blue.cpp:32).
   *
   * @implemented
   */
  @type.boolean
  get isValid()
  {
    return this.IsValid();
  }

  /**
   * Attaches a buffer object directly and clears the authored resource path, so
   * the path can no longer override it.
   *
   * @implemented
   * @carbon
   */

  SetGpuBuffer(buffer)
  {
    this.resourcePath = "";
    this.gpuBuffer = buffer;
  }

  /**
   * The attached buffer object, or null; held by reference and never created
   * here.
   *
   * @implemented
   * @carbon
   */

  GetGpuBuffer()
  {
    return this.gpuBuffer;
  }

}

// Exact identities from Tr2GeometryBufferParameter_Blue.cpp; no exposure chain.
