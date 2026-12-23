import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/TriVariable.h
// Source: trinity/trinity/TriVariable.cpp
import { meta, type } from "#schema";
import { IBlueResource } from "#blue";
import { Tr2ColorSpace } from "#consts/render-context";
import { ITr2EffectValue, ResourceFlags } from "../../shader/parameter/ITr2EffectValue.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { RealizeTexture } from "../Tr2ImageIOHelpers.js";
import { float32FromBits } from "#utils/bytes";
/** @import { Tr2TextureReference } from "../Tr2TextureReference.js" */


/**
 * One named shader-binding variable: the content type fixed when it was
 * registered, plus the value payload standing in for Carbon's typed union.
 * Carbon uses BLUE_DEFINE_NONEXPOSED; the existing JavaScript catalog keeps
 * construction available to the variable store and direct consumers.
 */
@be.define({
  name: "TriVariable",
  // TriVariable.h:73-74: the C++ base list, in Carbon's order.
  inherit: [ ITr2EffectValue ],
  members: [
    [ meta.ATTR, "name", meta.READ ],
    [ meta.ATTR, "contentType", meta.READ ]
  ]
})
export class TriVariable extends ITr2EffectValue
{
  /**
   * Existing JavaScript name inspection declaration; not a native Blue member.
   *
   * @carbon
   */
  @type.string
  name = "";

  /** Existing JavaScript type inspection declaration; native TriVariable exposes no members. */
  @type.int32
  contentType = TriVariableContentType.TRIVARIABLE_INVALID;

  /**
   * Runtime value payload; the typed C++ union collapses to one slot.
   * Held gap: a texture/buffer provider in this mixed scalar/array/reference
   * slot is not discovered by declared resource traversal. The existing
   * single-slot adapter is retained without adding duplicate resource storage.
   *
   * @carbon
   */
  value = null;

  /**
   * The Tr2TextureReference the store created for this variable (Tr2VariableStore.cpp:234-236), which only this
   * variable holds. Carbon's ITr2TextureProviderPtr m_texture (TriVariable.h:171) frees it when the value is replaced
   * or cleared; JavaScript has no reference count, so the variable ends it then (_ReleaseOwnedTexture).
   *
   * @type {Tr2TextureReference|null}
   */
  _ownedTexture = null;

  /**
   * The registered variable name, which the store also uses as its key.
   *
   * @implemented
   * @returns {string} Variable result.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * The TriVariableContentType fixed at registration; SetValue never changes it.
   *
   * @implemented
   * @returns {number} Variable result.
   * Carbon declaration: TriVariable::GetType (trinity/trinity/TriVariable.h:188).
   * @carbon
   */
  GetType()
  {
    return this.contentType;
  }

  /**
   * Stores the value. The content type stays as registered; Carbon fixes it at
   * registration time and SetValue only stores.
   *
   * A vector or matrix is COPIED into this variable's own storage, as Carbon's
   * `*(T*)m_value = value` copies into `m_value` (TriVariable.h:148, :176): a
   * caller that later reuses its array does not change the variable. Scalars
   * are stored as they are; texture and buffer providers are held by
   * reference, as Carbon holds their smart pointers.
   *
   * @adapted Preserves the single JavaScript payload slot instead of the native typed union and returns success to existing callers.
   * @param {*} value Portable value payload.
   * @returns {boolean} Variable result.
   * @carbon
   */
  SetValue(value)
  {
    this._ReleaseOwnedTexture(value);
    const length = TriVariable._componentCounts[this.contentType];
    if (!length || !value || typeof value.length !== "number")
    {
      this.value = value;
      return true;
    }

    let storage = this.value;
    if (!(storage instanceof Float32Array) || storage.length !== length)
    {
      storage = this.value = new Float32Array(length); // alloc: the variable's own storage, Carbon's m_value
    }
    const count = Math.min(length, value.length);
    for (let index = 0; index < count; index++) storage[index] = value[index];
    return true;
  }

  /**
   * Reads the value. A vector or matrix is COPIED into `out`, as Carbon's
   * `value = *(T*)m_value` copies into the caller's variable (TriVariable.h:129);
   * without an `out` a new array of the type's size is returned, as the
   * Tr2Vector*Parameter GetValue(out = vecN.create()) methods do. The stored
   * array itself is never handed out. Scalars and providers return as stored.
   *
   * @adapted Adapts native typed output arguments to an optional array output or a direct JavaScript value return.
   * @param {ArrayLike|undefined} [out] Optional destination for array components.
   * @returns {*} Variable result.
   * @carbon
   */
  GetValue(out = undefined)
  {
    const value = this.value;
    if (!value || typeof value.length !== "number") return value;
    if (!out)
    {
      const length = TriVariable._componentCounts[this.contentType];
      if (!length) return value;
      out = new Float32Array(length); // alloc: returned copy when the caller supplies no out
    }
    const count = Math.min(out.length, value.length);
    for (let index = 0; index < count; index++) out[index] = value[index];
    return out;
  }

  /**
   * Clears the payload and returns the variable to the reserved INVALID
   * type, releasing texture/buffer references as Carbon's Clear does.
   *
   * @adapted Releases the single JavaScript payload and invalidates its type; native Clear separately releases resource fields and clears union storage.
   * @returns {void} No return value.
   * @carbon
   */
  Invalidate()
  {
    this._ReleaseOwnedTexture(null);
    this.value = null;
    this.contentType = TriVariableContentType.TRIVARIABLE_INVALID;
  }

  /**
   * Clears the value but leaves the type alone, so a new SetValue will
   * still work. Carbon zeroes the union slot and drops texture/buffer
   * references; the JS payload slot zero-fills arrays and nulls references.
   *
   * @adapted Preserves the portable array/scalar/reference clearing rules instead of zeroing the native union and separate resource pointers.
   * @returns {void} No return value.
   * @carbon
   */
  Clear()
  {
    this._ReleaseOwnedTexture(null);
    const value = this.value;
    if (value && typeof value.length === "number" && typeof value.fill === "function")
    {
      value.fill(0);
    }
    else if (typeof value === "number")
    {
      this.value = 0;
    }
    else
    {
      this.value = null;
    }
  }

  /**
   * Ends the store-created reference when `next` replaces it, as Carbon's m_texture smart pointer releases its last
   * hold (TriVariable.h:152-157; Clear, TriVariable.cpp:153). Ours: JavaScript has no reference count.
   *
   * @param {*} next The value about to be stored.
   * @returns {void}
   */
  _ReleaseOwnedTexture(next)
  {
    const owned = this._ownedTexture;
    if (owned === null || owned === next) return;
    this._ownedTexture = null;
    owned.Destruct();
  }

  /**
   * Binds this variable's texture or GPU buffer as a shader resource.
   * Carbon: SetSrv (trinity/TriVariable.cpp:25-69, 1bcd480b).
   * @adapted A prepared texture resource the device could not make in its prepare is made on first bind. Null represents the empty native handle when a resource provider is unavailable.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {number} flags ResourceFlags word.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetSrv(stage, registerIndex, flags, renderContext)
  {
    if (this.contentType === TriVariableContentType.TRIVARIABLE_TEXTURE_RES)
    {
      const colorSpace = (flags & ResourceFlags.RESOURCE_FLAG_SRGB)
        ? Tr2ColorSpace.COLOR_SPACE_SRGB
        : Tr2ColorSpace.COLOR_SPACE_LINEAR;
      renderContext.SetSrv__TextureAL(stage, registerIndex, this._Texture(renderContext), colorSpace);
    }
    else if (this.contentType === TriVariableContentType.TRIVARIABLE_GPUBUFFER)
    {
      renderContext.SetSrv__BufferAL(stage, registerIndex, this._GpuBuffer());
    }
  }

  /**
   * Binds this variable's resource as a UAV, or an empty buffer for a non-resource type.
   * Carbon: SetUav (trinity/TriVariable.cpp:71-114, 1bcd480b).
   * @adapted Null represents the empty native handle of the selected resource type.
   * @param {number} stage Shader stage.
   * @param {number} registerIndex Destination register.
   * @param {Tr2RenderContext} renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetUav(stage, registerIndex, renderContext)
  {
    if (this.contentType === TriVariableContentType.TRIVARIABLE_TEXTURE_RES)
    {
      renderContext.SetUav__TextureAL(stage, registerIndex, this._Texture());
    }
    else
    {
      const buffer = this.contentType === TriVariableContentType.TRIVARIABLE_GPUBUFFER ? this._GpuBuffer() : null;
      renderContext.SetUav__BufferAL(stage, registerIndex, buffer);
    }
  }

  /**
   * The TEXTURE_RES variable's provider texture (Carbon m_texture), realized
   * through the context when the provider is a resource that has resolved but
   * not yet been created; null with no provider.
   * Custom: Carbon's resource creates its texture in DoPrepare, and so does
   * ours unless the device could not then; such a texture is made here
   * (Tr2ImageIOHelpers.RealizeTexture), so only a resource realizes.
   *
   * @implemented
   * @param {object|null} [renderContext] Optional texture realization context.
   * @returns {object|null} The provider's texture.
   */
  _Texture(renderContext = null)
  {
    const provider = this.value;

    if (!provider) return null;

    const texture = provider.GetTexture();

    if (texture || !renderContext || !BeClasses.DynamicCast(provider, IBlueResource)) return texture;

    return RealizeTexture(provider, renderContext);
  }

  /**
   * The GPUBUFFER variable's first buffer (Carbon m_gpuBuffer), which is the
   * index Carbon passes; null with no provider.
   * Custom: names the read SetSrv and SetUav share.
   * @returns {object|null} The provider's buffer.
   */
  _GpuBuffer()
  {
    const provider = this.value;

    return provider ? provider.GetGpuBuffer(0) : null;
  }

  /**
   * Carbon's GetTypeName() const (TriVariable.h:193): this variable's type
   * name. The static ( t ) form is TriVariable.getTypeName.
   *
   * @implemented
   * @returns {string}
   * @carbon
   */
  GetTypeName()
  {
    return TriVariable.getTypeName(this.contentType);
  }

  /**
   * Carbon's GetTypeSize() const (TriVariable.h:198): this variable's
   * constant-buffer byte size. The static ( t ) form is TriVariable.getTypeSize.
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetTypeSize()
  {
    return TriVariable.getTypeSize(this.contentType);
  }

  /**
   * Native constant-buffer value size.
   *
   * @implemented
   * @returns {number} Byte size for this variable's registered type.
   * @carbon
   */
  GetValueSize()
  {
    return this.GetTypeSize();
  }

  // Carbon's GetVariableType overloads (TriVariable.h:28-71), free functions
  // the C++ compiler picks by the argument's static type. JavaScript cannot
  // see that type, so each overload is its own static and the caller,
  // which knows what it holds, names the one it means.

  /**
   * GetVariableType( const ITr2TextureProvider* ) (TriVariable.h:28-31).
   *
   * @returns {number} `TRIVARIABLE_TEXTURE_RES`.
   */
  static getVariableType__ITr2TextureProvider()
  {
    return TriVariableContentType.TRIVARIABLE_TEXTURE_RES;
  }

  /**
   * GetVariableType( const ITr2GpuBuffer* ) (TriVariable.h:33-36).
   *
   * @returns {number} `TRIVARIABLE_GPUBUFFER`.
   */
  static getVariableType__ITr2GpuBuffer()
  {
    return TriVariableContentType.TRIVARIABLE_GPUBUFFER;
  }

  /**
   * GetVariableType( const int& ) (TriVariable.h:38-41).
   *
   * @returns {number} `TRIVARIABLE_INT`.
   */
  static getVariableType__int()
  {
    return TriVariableContentType.TRIVARIABLE_INT;
  }

  /**
   * GetVariableType( const float& ) (TriVariable.h:43-46).
   *
   * @returns {number} `TRIVARIABLE_FLOAT`.
   */
  static getVariableType__float()
  {
    return TriVariableContentType.TRIVARIABLE_FLOAT;
  }

  /**
   * GetVariableType( const Matrix& ) (TriVariable.h:48-51).
   *
   * @returns {number} `TRIVARIABLE_FLOAT4X4`.
   */
  static getVariableType__Matrix()
  {
    return TriVariableContentType.TRIVARIABLE_FLOAT4X4;
  }

  /**
   * GetVariableType( const Vector2& ) (TriVariable.h:53-56).
   *
   * @returns {number} `TRIVARIABLE_FLOAT2`.
   */
  static getVariableType__Vector2()
  {
    return TriVariableContentType.TRIVARIABLE_FLOAT2;
  }

  /**
   * GetVariableType( const Vector3& ) (TriVariable.h:58-61).
   *
   * @returns {number} `TRIVARIABLE_FLOAT3`.
   */
  static getVariableType__Vector3()
  {
    return TriVariableContentType.TRIVARIABLE_FLOAT3;
  }

  /**
   * GetVariableType( const Vector4& ) (TriVariable.h:63-66).
   *
   * @returns {number} `TRIVARIABLE_FLOAT4`.
   */
  static getVariableType__Vector4()
  {
    return TriVariableContentType.TRIVARIABLE_FLOAT4;
  }

  /**
   * GetVariableType( const Color& ) (TriVariable.h:68-71).
   *
   * @returns {number} `TRIVARIABLE_COLOR`.
   */
  static getVariableType__Color()
  {
    return TriVariableContentType.TRIVARIABLE_COLOR;
  }

  /**
   * Copies the value into an effect constant destination.
   *
   * Clamped to the destination length, the source length, and `size` BYTES at
   * four bytes per float - `size` is a byte budget, not a component count. A
   * scalar writes one component.
   *
   * Lives here because an effect binds a VARIABLE and then copies from it, so
   * the variable has to be able to answer. It used to live only on a parallel
   * store's own variable class, which is why binding could not use Carbon's.
   *
   * @adapted Copies JavaScript scalar/array storage into a bounded constant destination, transposing matrices for shaders and returning whether data was written.
   *   Carbon declaration: TriVariable::CopyValueToEffect (trinity/trinity/TriVariable.h:257).
   * @param {*} _inputType Accepted and ignored, matching the parameter shape.
   * @param {ArrayLike} destination Constant destination.
   * @param {number} [size] Byte budget in the destination.
   * @returns {boolean} Whether anything was written.
   * @carbon
   */
  CopyValueToEffect(_inputType, destination, size = Number.POSITIVE_INFINITY)
  {
    if (!destination || typeof destination.length !== "number") return false;

    // Reads the storage directly, as Carbon's CopyValueToEffect reads m_value.
    const source = this.value;

    if (typeof source === "number")
    {
      // An INT is memcpy'd (TriVariable.cpp:136-139): the shader reads its BITS
      // (asuint), so the float mirror takes the integer's bit pattern, not its value.
      // The picking pointer's low/high words (Tr2RenderContext.cpp:921-933) travel this way.
      destination[0] = this.contentType === TriVariableContentType.TRIVARIABLE_INT ? float32FromBits(source) : source;
      return true;
    }

    if (!source || typeof source.length !== "number") return false;

    const byteLimit = Number.isFinite(size) ? Math.max(0, size) : Infinity;
    const count = Math.min(destination.length, source.length, Math.floor(byteLimit / 4));

    // A MATRIX IS TRANSPOSED on the way in: "column_major for shaders"
    // (TriVariable.cpp:127-133, TriMatrixTranspose clamped to the register
    // size). Copied straight, every matrix a shader bound through the global
    // store - ViewMat, ProjectionMat, ViewProjectionMat - arrived flipped.
    if (this.contentType === TriVariableContentType.TRIVARIABLE_FLOAT4X4)
    {
      for (let i = 0; i < count; i++) destination[i] = source[(i % 4) * 4 + Math.floor(i / 4)];
      return count > 0;
    }

    for (let i = 0; i < count; i++) destination[i] = source[i];

    return count > 0;
  }

  /**
   * Carbon's display name for a content type; an unrecognised type falls back to
   * the INVALID label.
   *
   * @adapted Uses the existing JavaScript lookup table and preserves its INVALID fallback for an unknown index.
   * @param {number} contentType Native content-type value.
   * @returns {string} Variable result.
   * @carbon
   */


  static getTypeName(contentType)
  {
    return TriVariable._typeNames[contentType] ?? TriVariable._typeNames[0];
  }

  /**
   * Byte size a variable of the given content type occupies in a constant
   * buffer. INVALID and UNKNOWN_FLOAT may be converted to another type, so
   * they must register as the largest type. Texture and GPU-buffer slots are
   * pointer-sized in Carbon; the JS reference slot keeps the same 8 bytes so
   * shared-buffer offset math stays aligned with Carbon's.
   *
   * @adapted Uses the existing JavaScript size table, including eight-byte reference slots and the zero fallback for an unknown index.
   * @param {number} contentType Native content-type value.
   * @returns {number} Variable result.
   * @carbon
   */


  static getTypeSize(contentType)
  {
    return TriVariable._typeSizes[contentType] ?? 0;
  }

  /** Native content-type table exposed through the existing JavaScript adapter. */
  static _typeNames = [
    "INVALID TYPE!",
    "TRIVARIABLE_UNKNOWN_FLOAT",
    "TRIVARIABLE_TEXTURE_RES",
    "TRIVARIABLE_INT",
    "TRIVARIABLE_FLOAT",
    "TRIVARIABLE_FLOAT2",
    "TRIVARIABLE_FLOAT3",
    "TRIVARIABLE_FLOAT4",
    "TRIVARIABLE_FLOAT4X4",
    "TRIVARIABLE_COLOR",
    "TRIVARIABLE_GPUBUFFER"
  ];

  /** Native content-type table exposed through the existing JavaScript adapter. */
  static _typeSizes = [
    4 * 16,
    4 * 16,
    8,
    4,
    4,
    4 * 2,
    4 * 3,
    4 * 4,
    4 * 16,
    4 * 4,
    8
  ];

  /** Float components of the vector and matrix content types, which are stored by copy. */
  static _componentCounts = {
    [TriVariableContentType.TRIVARIABLE_FLOAT2]: 2,
    [TriVariableContentType.TRIVARIABLE_FLOAT3]: 3,
    [TriVariableContentType.TRIVARIABLE_FLOAT4]: 4,
    [TriVariableContentType.TRIVARIABLE_COLOR]: 4,
    [TriVariableContentType.TRIVARIABLE_FLOAT4X4]: 16
  };

  /** Native content-type table exposed through the existing JavaScript adapter. */
  static ContentType = TriVariableContentType;
}

// Native nonexposed table has only concrete/IRoot identity; ITr2EffectValue is nominal only.

