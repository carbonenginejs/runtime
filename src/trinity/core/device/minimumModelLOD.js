// Source: trinity/trinity/TriDevice.h:287, TriDevice.cpp:176, 1501-1528
//
//     int m_minimumModelLOD;      // TriDevice member, 0 at construction
//
// A module beside the device that holds the value, so TriGeometryRes reads it when it sets up its meshes without
// importing the device, the Trinity root or the renderer.

/**
 * Carbon's TriDevice::m_minimumModelLOD (TriDevice.h:287, 0 at TriDevice.cpp:176): the first model LODs a geometry
 * load skips; 0 skips none. TriDevice.GetMinimumModelLOD and SetMinimumModelLOD read and write it, and TriGeometryRes
 * reads it when it sets up its meshes (TriGeometryRes.cpp:863, :1157).
 *
 * @adapted a module binding, not a device member: TriGeometryRes reads it at load, and an ES module import of the device or the Trinity root there closes an import cycle back to TriGeometryRes.
 * @type {number}
 */
export let minimumModelLOD = 0;

/**
 * Sets `minimumModelLOD`. An ES module's own bindings can only be assigned inside that module, so
 * TriDevice.SetMinimumModelLOD assigns through this.
 *
 * @param {number} value The first model LODs a geometry load skips.
 * @returns {void}
 */
export function setMinimumModelLOD(value)
{
  minimumModelLOD = value;
}
