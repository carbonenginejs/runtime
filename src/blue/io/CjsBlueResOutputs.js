// Ours: the outputs service - the output side of the paths service's res file
// systems (BluePaths.js).
//
// A writer gives it a path and the file's bytes; it hands them to the first
// registered output whose class declares the path's protocol
// (`ICjsBlueResOutput.protocols`), as `BluePaths.GetStreamFromPath` routes a
// read. Carbon writes through the local file system's disk path
// (`BluePaths::ResolvePathForWritingW`, BluePaths.cpp:96-99); see
// ICjsBlueResOutput.js.
//
// The orchestrator registers outputs (CjsLibrary's `outputs` configuration);
// with none registered, every write throws.
import { BlueFileUtil } from "../services/BlueFileUtil.js";

/**
 * `CjsBlueResOutputs` - registered outputs, chosen by a path's protocol.
 *
 * Modelled on: BluePaths (blue/src/BluePaths.h:13-95)
 */
export class CjsBlueResOutputs
{
  /** @type {import("../interfaces/ICjsBlueResOutput.js").ICjsBlueResOutput[]} */
  _outputs = [];

  /**
   * Appends each new output in configuration order.
   * @adapted Hosts supply output instances for the protocols they write.
   * @param {Object<string, import("../interfaces/ICjsBlueResOutput.js").ICjsBlueResOutput|null>} [outputs={}] Named outputs.
   */
  RegisterOutputs(outputs = {})
  {
    for (const output of Object.values(outputs))
    {
      if (output !== null && !this.IsOutputRegistered(output)) this.RegisterOutput(output);
    }
  }

  /**
   * `RegisterOutput` - adds an output after the others, as
   * `BluePaths.RegisterFileSystem`.
   *
   * @param {import("../interfaces/ICjsBlueResOutput.js").ICjsBlueResOutput} output Output.
   * @returns {CjsBlueResOutputs} This service.
   */
  RegisterOutput(output)
  {
    this._outputs.push(output);
    return this;
  }

  /**
   * `UnregisterOutput` - removes a registered output, as `BluePaths.UnregisterFileSystem`.
   *
   * @param {import("../interfaces/ICjsBlueResOutput.js").ICjsBlueResOutput} output Output.
   * @throws {Error} "Output not found".
   */
  UnregisterOutput(output)
  {
    const index = this._outputs.indexOf(output);
    if (index === -1) throw new Error("Output not found");
    this._outputs.splice(index, 1);
  }

  /**
   * `IsOutputRegistered` - whether an output is in the list, as `BluePaths.IsFileSystemRegistered`.
   *
   * @param {import("../interfaces/ICjsBlueResOutput.js").ICjsBlueResOutput} output Output.
   * @returns {boolean} Whether it is registered.
   */
  IsOutputRegistered(output)
  {
    return this._outputs.includes(output);
  }

  /**
   * `Write` - the file's bytes to the first output that takes the path's protocol.
   *
   * @param {string} path Res path.
   * @param {Uint8Array} bytes The file.
   * @returns {Promise<void>} Settles when the output has stored the bytes.
   * @throws {Error} `CJS_BLUE_NO_OUTPUT` when no output takes the path.
   */
  async Write(path, bytes)
  {
    const protocol = BlueFileUtil.getResProtocol(path);
    const output = protocol === null ? undefined
      : this._outputs.find(candidate => candidate.constructor.protocols.includes(protocol.toLowerCase()));
    if (output === undefined)
    {
      const error = new Error(`CjsBlueResOutputs: no output takes "${path}".`);
      error.code = "CJS_BLUE_NO_OUTPUT";
      error.path = path;
      throw error;
    }
    return output.Write(path, bytes);
  }
}
