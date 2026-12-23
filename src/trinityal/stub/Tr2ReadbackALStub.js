// Source: trinity/trinityal/stub/Tr2TextureALStub.h
// Source: trinity/trinityal/stub/Tr2TextureALStub.cpp
import { meta } from "#schema";
import { Tr2DeviceResourceAL } from "../Tr2DeviceResourceAL/index.js";
import { Tr2ALMemoryType } from "#consts/graphics";
import { ALResult } from "../ALResult.js";

/** Carbon's immediately ready, independently copied CPU texture snapshot.
 *
 * Carbon: Tr2ReadbackAL (trinity/trinityal/stub/Tr2TextureALStub.h:14)
 */
export class Tr2ReadbackALStub extends Tr2DeviceResourceAL
{
  /** Ours: a copy of the bytes read back, null once released. */
  _data = null;
  /** Ours: the bytes per row of _data. */
  _rowPitch = 0;

  /**
   * Copies bytes instead of retaining a mutable texture mapping.
   *
   * @param {Uint8Array} data The bytes read back; copied.
   * @param {number} rowPitch Bytes per row of `data`.
   */
  constructor(data, rowPitch)
  {
    super();
    this._data = data.slice();
    this._rowPitch = rowPitch;
  }

  /**
   * Native stub copies complete during construction.
   *
   * @implemented
   * @param {object} _renderContext The primary context; unused.
   * @returns {boolean} True.
   */
  IsReady(_renderContext)
  {
    return true;
  }

  /**
   * Native out-parameters become a borrowed mapping record.
   *
   * @adapted JavaScript has no out-parameters, so the bytes and row pitch come back with the result as { result, data, pitch }
   * @param {object} _renderContext The primary context; unused.
   * @returns {{result: number, data: Uint8Array|null, pitch: number}} `S_OK` with the copied bytes and their row pitch.
   */
  Map(_renderContext)
  {
    return { result: ALResult.S_OK, data: this._data, pitch: this._rowPitch };
  }

  /**
   * Releases copied bytes and the explicit device-resource registration.
   *
   * @adapted JavaScript has no deterministic destructor, so Destroy also leaves the device-resource registry
   */
  Destroy()
  {
    this._data = null;
    super.Destroy();
  }

  /**
   * Native stub readbacks contribute no description fields.
   *
   * @implemented
   * @param {object} _description The description to fill in; left unchanged.
   */
  Describe(_description)
  {
  }

  /**
   * Native readbacks are managed device resources.
   *
   * @implemented
   * @returns {number} `Tr2ALMemoryType.AL_MEMORY_MANAGED`.
   */
  GetMemoryClass()
  {
    return Tr2ALMemoryType.AL_MEMORY_MANAGED;
  }

  /**
   * Mirrors the native nonempty CPU buffer check.
   *
   * @implemented
   * @returns {boolean} True while the copied bytes are held and not empty.
   */
  IsValid()
  {
    return this._data !== null && this._data.length !== 0;
  }
}

meta.define({
  name: "Tr2ReadbackALStub",
  chainTo: Tr2DeviceResourceAL
})(Tr2ReadbackALStub);
