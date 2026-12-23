import { BeClasses } from "#exposure/registry";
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
  notOwned: [
    "gpuBuffer"
  ],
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


  @type.object.ref("ITr2GpuBuffer")
  gpuBuffer = null;

  /** m_isUsedByEffect (bool) [READ] */
  @type.boolean
  usedByCurrentEffect = false;

  /** m_meshIndex (int32_t) [READWRITE, NOTIFY, PERSIST] */


  @type.int32
  meshIndex = 0;

  /** m_name (BlueSharedString) [READWRITE, NOTIFY, PERSIST] */


  @type.sharedString
  name = "";

  /** @carbon */
  cachedEffect = null;

  /**
   * The shader resource name this buffer binds to.
   *
   * @implemented
   * @returns {string} The parameter's name.
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Content hash: resource path (when set) then name.
   *
   * @adapted JavaScript has no interned name pointer to hash, so the name's characters are hashed; startingHash
   *   defaults to the FNV-1 initial value, where Carbon's parameter has no default.
   * @param {number} [startingHash] The hash to continue from; the FNV-1 initial value by default.
   * @returns {number} The hash.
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
      this.gpuBuffer = BeClasses.DynamicCast(blue.resMan.GetResource(this.resourcePath), ITr2GpuBuffer);
    }
    return true;
  }

  /**
   * Consumes the `resource` dirty flag by re-initializing and re-resolving
   * handles against the cached shader.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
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
   * @implemented
   * @param {object|null} effectRes The shader to resolve against; null when there is none.
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this.cachedEffect = effectRes;
    // Tr2GeometryBufferParameter.cpp:94
    this.usedByCurrentEffect = !!this.name && !!effectRes && !!effectRes.GetResource(this.name);
  }

  /**
   * Binds the selected mesh buffer as a shader resource when available.
   * Carbon: SetSrv (trinity/Shader/Parameter/Tr2GeometryBufferParameter.cpp:104-120, 1bcd480b).
   * @implemented
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {number} _flags ResourceFlags word, unused for a buffer.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetSrv(stage, registerIndex, _flags, renderContext)
  {
    const buffer = this.gpuBuffer ? this.gpuBuffer.GetGpuBuffer(this.meshIndex) : null;
    if (buffer) renderContext.SetSrv__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Binds the selected mesh buffer as a UAV, or clears the binding when absent.
   * Carbon: SetUav (trinity/Shader/Parameter/Tr2GeometryBufferParameter.cpp:123-140, 1bcd480b).
   * @adapted Null represents the native empty Tr2BufferAL handle.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(stage, registerIndex, renderContext)
  {
    const buffer = this.gpuBuffer ? this.gpuBuffer.GetGpuBuffer(this.meshIndex) : null;
    renderContext.SetUav__BufferAL(stage, registerIndex, buffer);
  }

  /**
   * Whether a buffer object has actually been attached; an authored resourcePath
   * alone does not make the parameter valid.
   *
   * @implemented
   * @returns {boolean} Whether a buffer object is attached.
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
   * @returns {boolean} The IsValid result.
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
   * @param {ITr2GpuBuffer|null} buffer The buffer object.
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
   * @returns {ITr2GpuBuffer|null} The buffer object, or null.
   * @carbon
   */
  GetGpuBuffer()
  {
    return this.gpuBuffer;
  }

}

// Exact identities from Tr2GeometryBufferParameter_Blue.cpp; no exposure chain.
