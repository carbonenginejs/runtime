import { TriDevice } from "../core/device/TriDevice.js";
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Source: trinity/trinity/Shader/Utils/Tr2DataTextureManager.h
// Source: trinity/trinity/Shader/Utils/Tr2DataTextureManager.cpp
// Source: trinity/trinity/Shader/Utils/Tr2DataTextureManager_Blue.cpp
// Hand-maintained from Carbon source.
//
// Packs per-object impact blocks into one 256x4 RGBA32F texture, published as
// the global "ImpactShieldDataMap". Each block is a header column followed by
// blockLength data columns; an owner reads its block through the pixel offset
// GetTextureOffset returns after the scene's Update.
//
// Carbon derives this from Tr2DeviceResource, whose constructor registers it
// with TriDevice and whose PrepareResources gates OnPrepareResources. There is
// explicit JS teardown; Release() retains the existing owner-facing entry.
import { type } from "#schema";
import { PixelFormat, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { BitmapDimensions as Tr2BitmapDimensions } from "#imageio";
import { Succeeded } from "../../trinityal/ALResult.js";
import { Tr2TextureSubresource } from "../../trinityal/Tr2HalHelperStructures/Tr2TextureSubresource.js";
import { Tr2SubresourceData } from "../../trinityal/Tr2HalHelperStructures/Tr2SubresourceData.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2TextureReference } from "../core/Tr2TextureReference.js";
import { Tr2VariableStore } from "../core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../generated/trinityCore/enums.js";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";

const IMPACT_SHIELD_DATA_MAP = "ImpactShieldDataMap";
const VEC4_BYTES = 16;

/** Packs shader-readable data blocks into the shared impact data texture. */
@be.define({
  name: "Tr2DataTextureManager",
  // Tr2DataTextureManager.h:10-12: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, Tr2DeviceResource ],
  // Tr2DataTextureManager_Blue.cpp:10-18, in Carbon's order.
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "textureWidth", be.READ ],
    [ be.ATTR, "textureHeight", be.READ ],
    [ be.ATTR, "blockDataNextIdx", be.READ ],
    [ be.ATTR, "maxBlockCount", be.READ ],
    [ be.ATTR, "maxPixelCount", be.READ ]
  ]
})

export class Tr2DataTextureManager extends IInitialize
{
  /** m_textureWidth (uint32_t) [READ] */
  @type.uint32
  textureWidth = 256;

  /** m_textureHeight (uint32_t) [READ] */
  @type.uint32
  textureHeight = 4;

  /** m_blockDataNextIdx (int32_t) [READ] */
  @type.int32
  blockDataNextIdx = 1;

  /** m_maxBlockCount (uint32_t) [READ] */
  @type.uint32
  maxBlockCount = 0;

  /** m_maxPixelCount (uint32_t) [READ] */
  @type.uint32
  maxPixelCount = 0;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * m_blockData: id -> flat Float32Array, header vec4s then data[x*H + y] vec4s.
   *
   * @carbon
   */
  _blockData = new Map();

  /**
   * m_blockPriority, a std::multimap: [priority, id] pairs in insertion order.
   *
   * @carbon
   */
  _blockPriority = [];

  /**
   * m_dataTexture
   *
   * @carbon
   */
  _dataTexture = new Tr2TextureReference();

  /**
   * m_dataTextureOffsets: id -> pixel offset.
   *
   * @carbon
   */
  _dataTextureOffsets = new Map();

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2DataTextureManager.h:10-12).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Infrastructure lives until explicit teardown, never idle purge. */
  _neverPurge = true;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Registers the data texture as ImpactShieldDataMap and prepares it, as
   * Carbon's constructor does (Tr2DataTextureManager.cpp:8-20); the
   * Tr2DeviceResource base registers with the device first
   * (Tr2DeviceResource.cpp:10-13), so a scene built before the device gets
   * its texture when the device prepares its resources.
   */
  constructor()
  {
    super();
    TriDevice.RegisterResource(this);
    Tr2VariableStore.globalStore().RegisterVariableInternal(IMPACT_SHIELD_DATA_MAP, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._dataTexture);
    this.PrepareResources();
  }

  /**
   * Unregisters the variable and the device resource and drops the texture:
   * the destructor (cpp:22-25) plus the base's unregistration
   * (Tr2DeviceResource.cpp:15-18).
   *
   * Carbon: ~Tr2DataTextureManager (trinity/trinity/Shader/Utils/Tr2DataTextureManager.cpp:22-25).
   * @adapted Preserves explicit texture release; the graph dispatches base cleanup.
   */
  _Destructor()
  {
    Tr2VariableStore.globalStore().UnregisterVariable(IMPACT_SHIELD_DATA_MAP);
    this.ReleaseResources();
  }

  /**
   * Ends the manager through Destruct.
   *
   * @adapted Existing owner-facing release forwards to graph teardown.
   */
  Release()
  {
    this.Destruct();
  }

  /**
   * Nothing to do after loading (Carbon cpp:31-34).
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    return true;
  }

  /**
   * Creates the zero-filled RGBA32F data texture and announces it, whether or
   * not creation succeeded (Carbon cpp:62-77).
   *
   * Carbon creates in place on the by-value Tr2TextureAL; JS textures come from the
   * render-context factory and are installed on the reference, which broadcasts.
   *
   * @adapted JavaScript has no by-value Tr2TextureAL to create in place: the context's factory makes the texture,
   *   answering null where Carbon's Create returns a failed result; the reference installs a copy of it, broadcasting,
   *   and finally destroys the factory's handle.
   * @returns {boolean} Whether the texture was created.
   * @carbon
   */
  _OnPrepareResources()
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
    const width = this.textureWidth;
    const height = this.textureHeight;
    const zeros = new Float32Array(width * height * 4);
    const texture = renderContext.CreateTexture(
      Tr2BitmapDimensions.create__WidthHeightMipCountFormat(width, height, 1, PixelFormat.PIXEL_FORMAT_R32G32B32A32_FLOAT),
      {
        gpuUsage: Tr2GpuUsage.SHADER_RESOURCE,
        cpuUsage: Tr2CpuUsage.READ | Tr2CpuUsage.WRITE,
        initialData: [ new Tr2SubresourceData(new Uint8Array(zeros.buffer), width * VEC4_BYTES, width * height * VEC4_BYTES) ]
      }
    );
    try
    {
      this._dataTexture.SetTexture(texture);
    }
    finally
    {
      if (texture) texture.Destroy();
    }
    return texture !== null;
  }

  /**
   * Drops the data texture and announces it (Carbon cpp:40-45).
   *
   * Carbon resets the by-value texture to an empty Tr2TextureAL; JS destroys the
   * texture and installs null.
   *
   * @adapted JavaScript has no by-value Tr2TextureAL to reset: null is installed on the reference, which broadcasts.
   * @param {number} [_storage] The storage being released; unused.
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._dataTexture.SetTexture(null);
  }

  /**
   * Republishes the data texture as ImpactShieldDataMap (Carbon cpp:84-87).
   *
   * @implemented
   * @carbon
   */
  SetVariables()
  {
    Tr2VariableStore.globalStore().RegisterVariableInternal(IMPACT_SHIELD_DATA_MAP, TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this._dataTexture);
  }

  /**
   * Writes every queued block into the texture by descending priority and
   * records each block's pixel offset (Carbon cpp:93-164). With nothing
   * queued the previous offsets survive, as in Carbon; offsets are recorded
   * only when the texture maps.
   *
   * @implemented
   * @param {object} [_updateContext] The update context; unused.
   * @carbon
   */
  Update(_updateContext)
  {
    const renderContext = Tr2RenderContext_GetMainThreadRenderContext();

    this.maxPixelCount = 0;
    this.maxBlockCount = 0;
    if (this._blockData.size === 0) return;

    let pixelOffset = 0;
    this._dataTextureOffsets.clear();
    const texture = this._dataTexture.GetTexture();
    const mapped = texture ? texture.MapForWriting(Tr2TextureSubresource.create__MipLevel(0), renderContext) : null;
    if (mapped && Succeeded(mapped.result))
    {
      const floats = new Float32Array(mapped.data.buffer, mapped.data.byteOffset, mapped.data.byteLength >> 2);
      const rowFloats = mapped.pitch >> 2;
      const height = this.textureHeight;

      // multimap rbegin->rend: highest priority first, equal priorities in
      // reverse insertion order.
      const ordered = this._blockPriority.slice().sort((left, right) => left[0] - right[0]).reverse();
      for (let i = 0; i < ordered.length; i++)
      {
        const blockID = ordered[i][1];
        const block = this._blockData.get(blockID);
        if (!block) continue;
        if (pixelOffset + block.blockLength + 1 >= this.textureWidth) break;

        this._dataTextureOffsets.set(blockID, pixelOffset);
        for (let y = 0; y < height; y++)
        {
          floats.set(block.values.subarray(y * 4, y * 4 + 4), y * rowFloats + pixelOffset * 4);
        }
        const dataStart = height * 4;
        for (let y = 0; y < height; y++)
        {
          for (let x = 0; x < block.blockLength; x++)
          {
            const source = dataStart + (x * height + y) * 4;
            floats.set(block.values.subarray(source, source + 4), y * rowFloats + (pixelOffset + 1 + x) * 4);
          }
        }
        pixelOffset += block.blockLength + 1;
      }
      texture.UnmapForWriting(renderContext);
    }

    this.maxPixelCount = pixelOffset;
    this.maxBlockCount = this._blockData.size;
    this._blockData.clear();
    this._blockPriority.length = 0;
  }

  /**
   * Queues a copy of one block for the next Update and returns its id, or -1
   * for a non-positive priority (Carbon cpp:175-203).
   *
   * Carbon reads flat Vector4 arrays; the JS owners keep columns of vec4s, which
   * are copied here into Carbon's flat header-then-data[x*H + y] order.
   *
   * @adapted no raw Vector4 pointers: the header and the columns of vec4s are copied into one flat Float32Array in
   *   Carbon's order, where Carbon keeps a header vector and a data vector; the priority entry is appended unsorted,
   *   where Carbon's multimap inserts in order, and Update sorts; blockLength is coerced to a uint32 and priority to a
   *   number.
   * @param {Float32Array[]} header - textureHeight vec4s, one per texture row
   * @param {number} blockLength - data columns, not counting the header
   * @param {Float32Array[][]} data - blockLength columns of textureHeight vec4s
   * @param {number} priority - higher packs first
   * @returns {number} The block's id, or -1 for a non-positive priority.
   * @carbon
   */
  RequestBlockData(header, blockLength, data, priority)
  {
    if (priority <= 0) return -1;

    const height = this.textureHeight;
    const length = Number(blockLength) >>> 0;
    const values = new Float32Array((1 + length) * height * 4);
    for (let y = 0; y < height; y++) values.set(header[y], y * 4);
    for (let x = 0; x < length; x++)
    {
      for (let y = 0; y < height; y++) values.set(data[x][y], (height + x * height + y) * 4);
    }

    const blockID = this.blockDataNextIdx++;
    this._blockData.set(blockID, { blockLength: length, values });
    this._blockPriority.push([ Number(priority), blockID ]);
    return blockID;
  }

  /**
   * Returns a block's pixel offset from the last packing Update, or -1 (Carbon cpp:211-220).
   *
   * @implemented
   * @param {number} blockID The block's id.
   * @returns {number} The block's pixel offset, or -1.
   * @carbon
   */
  GetTextureOffset(blockID)
  {
    return this._dataTextureOffsets.get(Number(blockID) | 0) ?? -1;
  }


  /**
   * The development description (Shader/Utils/Tr2DataTextureManager.cpp:52-55).
   *
   * @adapted a C++ output reference becomes the return value
   * @returns {string} The description.
   * @carbon
   */
  GetDescription()
  {
    return "Tr2DataTextureManager";
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}
