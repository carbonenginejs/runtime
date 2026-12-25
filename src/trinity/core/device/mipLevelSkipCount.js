// Source: trinity/trinity/TriDevice.h:185-191, :296, TriDevice.cpp:167
//
//     unsigned int m_mipLevelSkipCount;   // TriDevice member, 0 at construction
//
// A module beside the device that holds the value, so TriTextureRes reads it when it loads without importing the
// device, the Trinity root or the renderer.

/**
 * Carbon's TriDevice::m_mipLevelSkipCount (TriDevice.h:296, 0 at TriDevice.cpp:167): how many high-detail mip levels
 * a resizable texture skips at load; 0 skips none. TriDevice's `mipLevelSkipCount` attribute and
 * GetMipLevelSkipCount read it, and TriTextureRes.ComputeMipSkipCount reads it when it loads
 * (TriTextureRes.cpp:170-178).
 *
 * @adapted a module binding, not a device member: TriTextureRes reads it at load, and an ES module import of the Trinity root there closes an import cycle back to TriTextureRes.
 * @type {number}
 */
export let mipLevelSkipCount = 0;

/**
 * Sets `mipLevelSkipCount`. An ES module's own bindings can only be assigned inside that module, so TriDevice's
 * attribute assigns through this.
 *
 * @param {number} value High-detail mip levels a resizable texture skips.
 * @returns {void}
 */
export function setMipLevelSkipCount(value)
{
  mipLevelSkipCount = value;
}
