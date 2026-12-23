// Source: blue/src/IRootReader.h
//
// The reader as a stream's CALLER sees it: read an object tree from a stream.
// YamlReader and BlackReader implement it, as Carbon's do; DictReader does not
// (it reads a dictionary, through IRootReaderBase).
import { meta } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";

/** `IRootReader` - reads an object tree from a stream, per blue/src/IRootReader.h:15-25. */
export class IRootReader extends IRoot
{
  /**
   * `ReadFromStream` - reads the stream's root object, or null on failure.
   *
   * @abstract
   * @param {Uint8Array} _stream The file's bytes.
   * @carbon
   */
  ReadFromStream(_stream) {}

  /**
   * `ReadForCachingFromStream` - reads the stream for caching; returns whether it succeeded.
   *
   * @abstract
   * @param {Uint8Array} _stream The file's bytes.
   * @carbon
   */
  ReadForCachingFromStream(_stream) {}

  /**
   * `SetFileName` - the file name reported in errors.
   *
   * @abstract
   * @param {string} _name The file name.
   * @carbon
   */
  SetFileName(_name) {}

  /**
   * `SetDoInitialize` - whether read objects are initialized.
   *
   * @abstract
   * @param {boolean} _doInitialize Whether read objects are initialized.
   * @carbon
   */
  SetDoInitialize(_doInitialize) {}

  /**
   * `SetTimeSlice` - the time a read may take per step.
   *
   * @abstract
   * @param {number} _seconds Seconds.
   * @carbon
   */
  SetTimeSlice(_seconds) {}

  /**
   * `GetErrorMessage` - why the last `ReadFromStream` returned null.
   *
   * @abstract
   * @carbon
   */
  GetErrorMessage() {}
}

for (const method of [ "ReadFromStream", "ReadForCachingFromStream", "SetFileName", "SetDoInitialize", "SetTimeSlice", "GetErrorMessage" ])
{
  meta.decorateMethod(IRootReader, method, meta.abstract);
}

be.interface({
  name: "IRootReader",
  inherit: [ IRoot ]
})(IRootReader);
