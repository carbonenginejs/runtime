// Source: trinity/trinity/EnumFilter.h

/**
 * Carbon EnumFilter: a set of enum values stored as bits, bit `value` standing
 * for the enum value `value`. The lights use it to say under which quality
 * settings they are active, cast shadows or reflect (Tr2Light.h:42,50;
 * Tr2LightManager.h:51-54). LightData's castsShadows is still held as the
 * shipped PerLightShadowSetting (LightData.js), so only the other two use it.
 *
 * Carbon: EnumFilter (trinity/trinity/EnumFilter.h:13-60)
 *
 * @adapted A filter is held as its m_filter integer, the form every Carbon owner exposes
 *   (MAP_ATTRIBUTE of `lightingQuality.m_filter`, e.g. Tr2PointLight_Blue.cpp:33-35), so the
 *   operators are statics over that integer. Carbon's template takes the enum and a storage
 *   type; every instantiation keeps the default uint8_t (Tr2Light.h:42,50; Tr2LightManager.h:53),
 *   so the bits are masked to eight.
 *
 * Carbon's `operator|( const EnumFilter& other )` (EnumFilter.h:32-35) is not
 * ported: its body builds the result through the `Enum` constructor, which an
 * `enum class` cannot convert to from the storage type, so no instantiation in
 * Carbon compiles it, and nothing calls it. The defaulted copy (EnumFilter.h:18)
 * is integer assignment.
 *
 * @carbon
 */
export class EnumFilter
{

  /**
   * Carbon's `EnumFilter( Enum value )` (EnumFilter.h:19-23): a filter with
   * only `value`'s bit set. Carbon's range assert is debug-only and not ported.
   *
   * @adapted The filter is its uint8_t m_filter integer (the class's adaptation).
   * @param {number} value The enum value.
   * @returns {number} The new filter.
   * @carbon
   */
  static create__Value(value)
  {
    return (1 << value) & 0xff;
  }

  /**
   * Carbon's `operator|=( Enum value )` and `operator|( Enum value )`
   * (EnumFilter.h:25-42): the filter with `value`'s bit set. On the integer
   * the two are one operation; the caller assigns the result for `|=`.
   *
   * @renamed operator|= and operator|, one operation on the integer; JavaScript has no operator overloading.
   * @adapted The filter is its uint8_t m_filter integer (the class's adaptation).
   * @param {number} filter The filter.
   * @param {number} value The enum value.
   * @returns {number} The new filter.
   * @carbon
   */
  static or__Value(filter, value)
  {
    return (filter | (1 << value)) & 0xff;
  }

  /**
   * Carbon HasBit (EnumFilter.h:44-48): whether `value`'s bit is set.
   *
   * @adapted The filter is its uint8_t m_filter integer (the class's adaptation).
   * @param {number} filter The filter.
   * @param {number} value The enum value.
   * @returns {boolean} True when the filter holds the value.
   * @carbon
   */
  static hasBit(filter, value)
  {
    return (filter & (1 << value) & 0xff) !== 0;
  }

  /**
   * Carbon AllBits (EnumFilter.h:51-56): a filter with every bit set.
   *
   * @adapted The filter is its uint8_t m_filter integer (the class's adaptation), so every bit is 0xff, Carbon's ~uint8_t( 0 ).
   * @returns {number} The new filter.
   * @carbon
   */
  static allBits()
  {
    return 0xff;
  }

}
