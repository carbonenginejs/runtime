import { meta } from "#schema";
// Source: trinity/trinity/Shader/Tr2Material.h
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { ccpHashFnv1 } from "../../../global/utils/hash.js";
import { Failed } from "../../../trinityal/ALResult.js";
import { Tr2ConstantBufferAL, Tr2ConstantUsageAL } from "../../../trinityal/Tr2ConstantBufferAL/index.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../../core/context/Tr2RenderContext.js";

/**
 * Carbon Tr2SharedConstantBuffers::Key (Shader/Tr2Material.h:42-54): the contents' size, hash and bytes.
 *
 * @typedef {object} Tr2SharedConstantBuffersKey
 * @property {number} size The contents' size in bytes.
 * @property {number} hash CcpHashFNV1 of the contents.
 * @property {Uint8Array} contents The table's copy of the contents.
 */

/**
 * Carbon Tr2SharedConstantBuffers::Value (Shader/Tr2Material.h:60-64): the buffer and the stages holding it.
 *
 * @typedef {object} Tr2SharedConstantBuffersValue
 * @property {Tr2ConstantBufferAL} buffer The shared buffer.
 * @property {number} refCount The stages holding it.
 */

/**
 * GetBuffer's answer, Carbon's std::pair<Key, Tr2ConstantBufferAL>.
 *
 * @typedef {object} Tr2SharedConstantBuffersEntry
 * @property {?Tr2SharedConstantBuffersKey} key The table's key, or null when no buffer was made.
 * @property {Tr2ConstantBufferAL} buffer The shared buffer, invalid when none was made.
 */

/** GetBuffer's answer when it makes no buffer, Carbon's make_pair( Key(), Tr2ConstantBufferAL() ). */
const NO_BUFFER = { key: null, buffer: new Tr2ConstantBufferAL() };

/**
 * One constant buffer for each distinct block of static constants, shared by every effect stage whose constants are
 * those bytes, and held while any stage holds it.
 *
 * @carbon
 */
@meta.define("Tr2SharedConstantBuffers")
export class Tr2SharedConstantBuffers
{

  /**
   * m_buffers (std::unordered_map<Key, Value, KeyHash, KeyEquals>, Tr2Material.h:82): the entries by contents hash,
   * each bucket holding the entries whose hashes collide.
   *
   * @type {Map<number, Array<{key: Tr2SharedConstantBuffersKey, value: Tr2SharedConstantBuffersValue}>>}
   */
  _buffers = new Map();

  /**
   * Carbon Tr2SharedConstantBuffers::GetBuffer (Shader/Tr2Material.cpp:16-64): the buffer holding these contents,
   * made on the main-thread context the first time they are asked for, with one more holder counted.
   *
   * @param {Uint8Array} contents The `size` bytes of constants.
   * @param {number} size The contents' size in bytes.
   * @returns {Tr2SharedConstantBuffersEntry} The key to release it by, and the buffer.
   * @carbon
   */
  GetBuffer(contents, size)
  {
    if (!size) return NO_BUFFER;

    const hash = ccpHashFnv1(contents);
    let bucket = this._buffers.get(hash);
    if (bucket !== undefined)
    {
      for (let i = 0; i < bucket.length; i++)
      {
        const found = bucket[i];
        if (!Tr2SharedConstantBuffers.KeyEquals(found.key, size, hash, contents)) continue;

        const value = found.value;
        if (!value.buffer.IsValid())
        {
          if (Failed(value.buffer.Create(size, Tr2ConstantUsageAL.ONE_SHOT, contents, Tr2RenderContext_GetMainThreadRenderContext())))
          {
            return NO_BUFFER;
          }
        }
        value.refCount++;
        return { key: found.key, buffer: value.buffer };
      }
    }

    const alignedSize = size % 16 ? size + 16 - size % 16 : size;

    const value = { buffer: new Tr2ConstantBufferAL(), refCount: 1 };
    if (Failed(value.buffer.Create(alignedSize, Tr2ConstantUsageAL.ONE_SHOT, contents, Tr2RenderContext_GetMainThreadRenderContext())))
    {
      return NO_BUFFER;
    }

    const copy = new Uint8Array(alignedSize); // alloc: kept, the table's copy of the contents.
    copy.set(contents);
    const key = { size, hash, contents: copy };

    if (bucket === undefined)
    {
      bucket = [];
      this._buffers.set(hash, bucket);
    }
    bucket.push({ key, value });
    return { key, buffer: value.buffer };
  }

  /**
   * Carbon Tr2SharedConstantBuffers::ReleaseBuffer (Shader/Tr2Material.cpp:66-86): one holder fewer; the last one
   * lets go of the buffer and drops the entry.
   *
   * @param {?Tr2SharedConstantBuffersKey} key A key GetBuffer returned, or null for none.
   * @returns {void}
   * @carbon
   */
  ReleaseBuffer(key)
  {
    if (key === null) return;

    // Carbon asserts on a key it does not hold (CCP_ASSERT, compiled out of the release build) and returns.
    const bucket = this._buffers.get(key.hash);
    if (bucket === undefined) return;

    for (let i = 0; i < bucket.length; i++)
    {
      const found = bucket[i];
      if (!Tr2SharedConstantBuffers.KeyEquals(found.key, key.size, key.hash, key.contents)) continue;

      if (--found.value.refCount === 0)
      {
        found.value.buffer.Destroy();
        bucket.splice(i, 1);
        if (bucket.length === 0) this._buffers.delete(key.hash);
      }
      return;
    }
  }

  /**
   * Carbon Tr2SharedConstantBuffers::KeyEquals (Shader/Tr2Material.h:74-80): same size, same hash and the same bytes.
   *
   * @param {Tr2SharedConstantBuffersKey} key The table's key.
   * @param {number} size The other contents' size.
   * @param {number} hash The other contents' hash.
   * @param {Uint8Array} contents The other contents.
   * @returns {boolean} Whether they are the same contents.
   * @carbon
   */
  static KeyEquals(key, size, hash, contents)
  {
    if (key.size !== size || key.hash !== hash) return false;

    const bytes = key.contents;
    for (let i = 0; i < size; i++)
    {
      if (bytes[i] !== contents[i]) return false;
    }
    return true;
  }

}

/** Carbon g_sharedConstantBuffers (Shader/Tr2Material.cpp:13): the one table every effect stage shares. */
export const g_sharedConstantBuffers = new Tr2SharedConstantBuffers();
