// Source: blueexposure/include/IBlueStructureList.h:116-122

/**
 * One member of a structure list's record: its name, its `Be::BlueStructureDataType` code, its byte offset in the
 * native record, and an optional chooser table.
 *
 * Carbon's table is a static C array ended by a record whose name is null. Here it is a JavaScript array, which
 * carries its length, so no terminating record is written.
 *
 * Carbon: BlueStructureDefinition (blueexposure/include/IBlueStructureList.h:116-122)
 */
export class BlueStructureDefinition
{
  /** The registered name; never Function.name. */
  static className = "BlueStructureDefinition";

  /**
   * `m_name`: the member's name, which is also its key in each record.
   *
   * @type {string}
   */
  name = "";

  /**
   * `m_dataType`: a `BlueStructureDataType` code from `#consts/blue`.
   *
   * @type {number}
   */
  dataType = 0;

  /**
   * `m_offset`: the member's byte offset in the native record. A JavaScript record is keyed by `name`; the offset
   * still says where the member sits in the bytes a file holds.
   *
   * @type {number}
   */
  offset = 0;

  /**
   * `m_chooser`: Carbon's `Be::VarChooser` table as `[key, value, description]` rows, or null.
   *
   * @type {Array<Array<*>>|null}
   */
  chooser = null;

  /**
   * Builds one record as Carbon's aggregate initializer `{ name, dataType, offset, chooser }` does, as the static
   * tables in the owning classes write it (trinity/trinity/Eve/SpaceObject/Utils/EveLocatorSets.cpp:32-39).
   *
   * @param {string} name `m_name`.
   * @param {number} dataType `m_dataType`.
   * @param {number} offset `m_offset`.
   * @param {Array<Array<*>>|null} [chooser=null] `m_chooser`.
   * @returns {BlueStructureDefinition} The record.
   */
  static create__AllFields(name, dataType, offset, chooser = null)
  {
    const record = new BlueStructureDefinition();
    record.name = name;
    record.dataType = dataType;
    record.offset = offset;
    record.chooser = chooser;
    return record;
  }
}
