// Source: trinity/trinity/Utilities/StringUtils.h

/**
 * Carbon's string helpers (trinity/trinity/Utilities/StringUtils.h), free inline functions there, as statics
 * on a class named after their header here. Carbon inserts through them in EveSOFDNA::ModifyTextureResPath
 * (EveSOFDNA.cpp:989), EveSOF's texture detail paths (EveSOF.cpp:922, 925) and Tr2ActionOverlay
 * (Tr2ActionOverlay.cpp:139).
 */
export class StringUtils
{
  static className = "StringUtils";

  /**
   * Carbon's StringInsertStubBefore (StringUtils.h:11-21): inserts insertStr before the last instance of
   * beforeSubstr in baseString.
   *
   * @adapted a JavaScript string cannot change in place, so this returns the new string where Carbon edits
   *   baseString and returns true, and null where Carbon returns false.
   * @param {string} baseString The string to insert into.
   * @param {string} beforeSubstr The substring whose last instance the insert goes before.
   * @param {string} insertStr The text inserted.
   * @returns {string|null} The string with the insert, or null when beforeSubstr does not occur.
   */
  static stringInsertStubBefore(baseString, beforeSubstr, insertStr)
  {
    const index = baseString.lastIndexOf(beforeSubstr);
    if (index === -1) return null;
    return baseString.slice(0, index) + insertStr + baseString.slice(index);
  }
}
