import { CjsBlackRecordReader } from "../../blue/formats/black/CjsBlackRecordReader.js";
import { IRootReaderException } from "../../blue/format/IRootReaderException.js";

/**
 * Reads an Incarna static's Black file into plain records: a `Tr2InteriorStatic` and the `Tr2ShaderMaterial`s on its
 * mesh areas, which current Carbon no longer declares, as data; every other record (meshes, areas, parameters) and
 * every reference through the ordinary Black record reader. `CjsSpaceInteriorStatics` builds a space cell's meshes
 * from what it reads.
 *
 * Ours: the two classes were removed from Carbon (Tr2InteriorStatic with Tr2InteriorCell in trinity 24d033fa,
 * Tr2ShaderMaterial in a198e5da); their members are the ones the records write.
 *
 * Modelled on: BlackReader::ReadIRootClass (blue/src/BlackReader.cpp:308-440)
 */
export class CjsInteriorStaticReader extends CjsBlackRecordReader
{
  /** The class's registered name; never `Function.name`. */
  static className = "CjsInteriorStaticReader";

  /**
   * Reads one record: a `Tr2InteriorStatic` (its name, geometry path and detail meshes) or a `Tr2ShaderMaterial` (its
   * name, high-level shader name, default situation and parameters) as data, any other through the ordinary reader.
   *
   * @adapted the two classes are read as data, with no registration of their members.
   * @returns {object} The record.
   * @throws {IRootReaderException} For a member the two classes' records do not write, or a record whose length does
   *   not match its members.
   */
  _ReadRecord()
  {
    const start = this._curData;
    const length = this._ReadValue__UInt32();
    const end = this._curData + length;
    const name = this._ReadString();
    const isStatic = name === "Tr2InteriorStatic";
    if (!isStatic && name !== "Tr2ShaderMaterial")
    {
      this._curData = start;
      return super._ReadRecord();
    }

    const record = { _type: name };
    while (this._curData < end)
    {
      const key = this._ReadString();
      if (key === "name" || (isStatic ? key === "geometryResPath" : key === "highLevelShaderName" || key === "defaultSituation"))
      {
        record[key] = this._ReadString();
      }
      else if (isStatic && key === "detailMeshes") this._ReadRecordArray(record, key, null);
      else if (!isStatic && key === "parameters") this._ReadRecordDict(record, key, null);
      else throw new IRootReaderException(`Unknown ${name} member ${key}`);
    }
    if (this._curData !== end) throw new IRootReaderException(`Invalid ${name} size`);
    return record;
  }
}
