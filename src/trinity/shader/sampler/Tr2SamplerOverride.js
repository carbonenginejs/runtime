// Source: trinity/trinity/Shader/Tr2Effect.h
// Source: trinity/trinity/Shader/Tr2Effect.cpp:84-107
import { meta, type } from "#schema";
import { TextureAddressMode, TextureFilter } from "#consts/render-context";

/**
 * Plain native structure overriding one named sampler's addressing, filtering
 * and LOD settings. Per-field persistence is the existing JavaScript record
 * adapter for the owner's persisted structure list, not a Blue class exposure.
 * The owner retains its separate legacy signed scalar-input coercion.
 * Native 64-bit size 56; offsets and storage types: trinity/trinity/
 * Shader/Tr2Effect.h:23-37; Shader/Tr2Effect.cpp:84-95 (including sampler storage at 40..55).
 *
 * @carbon
 */
@meta.define({
  name: "Tr2SamplerOverride",
  members: [
    [ meta.ATTR, "name", meta.PERSIST ],
    [ meta.ATTR, "addressU", meta.PERSIST ],
    [ meta.ATTR, "addressV", meta.PERSIST ],
    [ meta.ATTR, "addressW", meta.PERSIST ],
    [ meta.ATTR, "filter", meta.PERSIST ],
    [ meta.ATTR, "mipFilter", meta.PERSIST ],
    [ meta.ATTR, "lodBias", meta.PERSIST ],
    [ meta.ATTR, "maxMipLevel", meta.PERSIST ],
    [ meta.ATTR, "maxAnisotropy", meta.PERSIST ]
  ]
})
@meta.struct.define({ size: 56 })
export class Tr2SamplerOverride
{

  /**
   * name (BlueSharedString)
   *
   * @carbon
   */
  @meta.struct.SHAREDSTRING_1(0)
  name = "";

  /**
   * addressU (Tr2RenderContextEnum::TextureAddressMode - enum Tr2RenderContextEnum)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(8)
  @type.enum("trinity.Tr2RenderContextEnum.TextureAddressMode")
  addressU = 1;

  /**
   * addressV (Tr2RenderContextEnum::TextureAddressMode - enum Tr2RenderContextEnum)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(12)
  @type.enum("trinity.Tr2RenderContextEnum.TextureAddressMode")
  addressV = 1;

  /**
   * addressW (Tr2RenderContextEnum::TextureAddressMode - enum Tr2RenderContextEnum)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(16)
  @type.enum("trinity.Tr2RenderContextEnum.TextureAddressMode")
  addressW = 1;

  /**
   * filter (Tr2RenderContextEnum::TextureFilter)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(20)
  @type.enum("trinity.Tr2RenderContextEnum.TextureFilter")
  filter = 2;

  /**
   * mipFilter (Tr2RenderContextEnum::TextureFilter)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(24)
  @type.enum("trinity.Tr2RenderContextEnum.TextureFilter")
  mipFilter = 2;

  /**
   * lodBias (float)
   *
   * @carbon
   */
  @meta.struct.FLOAT32_1(28)
  lodBias = 0;

  /**
   * maxMipLevel (uint32_t)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(32)
  maxMipLevel = 0;

  /**
   * maxAnisotropy (uint32_t)
   *
   * @carbon
   */
  @meta.struct.UINT32_1(36)
  maxAnisotropy = 4;

  /** Existing JavaScript alias for the native address-mode vocabulary. */
  static TextureAddressMode = TextureAddressMode;

  /** Existing JavaScript alias for the native filter vocabulary. */
  static TextureFilter = TextureFilter;

}
