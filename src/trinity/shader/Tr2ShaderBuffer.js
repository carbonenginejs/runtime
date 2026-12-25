import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Shader/Tr2ShaderBuffer.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { type } from "#schema";
import { ShaderType } from "#consts/render-context";
import { PER_OBJECT_PS, PER_OBJECT_VS } from "../core/Tr2Renderer.js";
import { Tr2RenderUtils } from "../core/Tr2RenderUtils.js";

const EMPTY_DATA = new Uint8Array(0); // alloc: shared empty byte payload, never allocated per upload.


/** Owns a detached byte payload and binds it at the selected stage's per-object register. */
@be.define({
  name: "Tr2ShaderBuffer",
  // Tr2ShaderBuffer.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "size", be.READ ],
    [ be.METHOD, "SetData", be.WRAP, "SetDataFromScript" ]
  ]
})

export class Tr2ShaderBuffer extends IRoot
{
  /**
   * Carbon: ~Tr2ShaderBuffer (trinity/trinity/Shader/Tr2ShaderBuffer.cpp:15-23).
   * @adapted Dropping the owned byte view replaces CCP_FREE; context-owned GPU buffers are not released here.
   * @returns {void}
   */
  _Destructor()
  {
    if (this.data)
    {
      this.data = null;
      this.size = 0;
    }
  }



  /** m_size (int) [READ] */
  @type.int32
  size = 0;

  /** @carbon */
  data = null;

  /** @carbon */
  shaderType = ShaderType.PIXEL_SHADER;

  /**
   * `SetData( void* data, int size )` (Tr2ShaderBuffer.cpp:30-48): copies `size` bytes in; zero clears the buffer.
   *
   * @implemented
   * @param {ArrayBuffer|ArrayBufferView|string|ArrayLike<number>|null} data The bytes to copy.
   * @param {number} [size] The byte count; the data's byteLength or length by default. Zero clears the buffer.
   */
  SetData(data, size = data ? data.byteLength ?? data.length : 0)
  {
    const byteSize = Math.max(0, Number(size) || 0);
    if (!byteSize)
    {
      this.data = null;
      this.size = 0;
      return;
    }
    this.data = Tr2ShaderBuffer.copyBytes(data, byteSize);
    this.size = byteSize;
  }

  /**
   * `SetDataFromScript` (Tr2ShaderBuffer.cpp:50-53), which Blue's `SetData` calls (Tr2ShaderBuffer_Blue.cpp:19-23): the
   * script's data and size, handed to SetData.
   *
   * @implemented
   * @param {ArrayBuffer|ArrayBufferView|string|ArrayLike<number>|null} data The bytes to copy.
   * @param {number} size The byte count.
   * @returns {void}
   * @carbon
   */
  SetDataFromScript(data, size)
  {
    this.SetData(data, size);
  }

  /**
   * Sets which shader stage this buffer belongs to; a non-numeric value becomes
   * 0.
   *
   * @param {number} shaderType The ShaderType.
   * @carbon
   */
  SetShaderType(shaderType)
  {
    this.shaderType = Number(shaderType) || 0;
  }

  /**
   * Carbon ApplyBuffer (Tr2ShaderBuffer.cpp:25-28): fill the context-owned
   * stage buffer and bind it at that stage's per-object register.
   *
   * @implemented
   * @param {Tr2RenderContext} renderContext The context receiving the data.
   * @returns {boolean} Whether the upload and binding succeeded.
   * @carbon
   */
  ApplyBuffer(renderContext)
  {
    return Tr2RenderUtils.fillAndSetConstants(
      renderContext.GetConstantBuffer(this.shaderType),
      this.data ?? EMPTY_DATA,
      this.size,
      1 << this.shaderType,
      this.shaderType === ShaderType.PIXEL_SHADER ? PER_OBJECT_PS : PER_OBJECT_VS,
      renderContext
    );
  }

  /**
   * Copies up to `size` bytes out of an ArrayBuffer, typed-array view, latin-1
   * string or array-like into a new zero-padded Uint8Array the caller owns.
   *
   * @param {ArrayBuffer|ArrayBufferView|string|ArrayLike<number>} data The bytes to copy.
   * @param {number} size The size of the new array in bytes.
   * @returns {Uint8Array} The new array.
   */
  static copyBytes(data, size)
  {
    const out = new Uint8Array(size);
    if (data instanceof ArrayBuffer)
    {
      out.set(new Uint8Array(data, 0, Math.min(size, data.byteLength)));
    }
    else if (ArrayBuffer.isView(data))
    {
      out.set(new Uint8Array(data.buffer, data.byteOffset, Math.min(size, data.byteLength)));
    }
    else if (typeof data === "string")
    {
      for (let i = 0; i < Math.min(size, data.length); i++)
      {
        out[i] = data.charCodeAt(i) & 0xff;
      }
    }
    else if (data && typeof data.length === "number")
    {
      out.set(Array.from(data).slice(0, size));
    }
    return out;
  }

}
