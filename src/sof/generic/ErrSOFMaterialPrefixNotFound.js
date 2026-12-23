/**
 * Reports that a requested material prefix is absent from the generic SOF
 * catalog.
 */
export class ErrSOFMaterialPrefixNotFound extends Error
{
  static className = "ErrSOFMaterialPrefixNotFound";

  /**
   * The error's class name, shadowing Error.prototype.name.
   * @type {string}
   */
  name = "ErrSOFMaterialPrefixNotFound";

  /**
   * The stable error code.
   * @type {string}
   */
  code = "EVE_SOF_MATERIAL_PREFIX_NOT_FOUND";

  /**
   * The requested one-based material prefix index, or -1.
   * @type {number}
   */
  index = -1;

  /**
   * Creates a material-prefix lookup error carrying the requested one-based
   * index and stable error code.
   *
   * @param {object} [details] The failed lookup.
   * @param {number} [details.index=-1] The one-based material prefix index that was asked for.
   */
  constructor({ index = -1 } = {})
  {
    super("SOF material prefix not found: " + index);
    this.index = index;
  }
}

