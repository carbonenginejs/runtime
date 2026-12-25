// Source: trinity/trinity/TriDevice.cpp:143, 805
//
//     unsigned long long g_currentFrameCounter = 0;
//     ...
//     ++g_currentFrameCounter;
//
// A module beside the device, so whatever needs the frame - Tr2Renderer::GetCurrentFrameCounter and the resources
// that renew at most once a frame - reads it without importing the device, the Trinity root or the renderer.

/**
 * Carbon's g_currentFrameCounter (TriDevice.cpp:143): the frame the device is on, advanced by TriDevice.OnTick
 * (TriDevice.cpp:805) and read through Tr2Renderer.GetCurrentFrameCounter (Tr2Renderer.cpp:1091-1093).
 *
 * @adapted starts at -1, not Carbon's 0: until a device ticks there is no frame, and a resource asked then renews on
 *   every ask; Carbon always has a device.
 * @type {number}
 */
export let g_currentFrameCounter = -1;

/**
 * Sets `g_currentFrameCounter`.
 *
 * An ES module's own bindings can only be assigned inside that module, and Carbon writes the global directly in
 * TriDevice::OnTick (TriDevice.cpp:805), so TriDevice.OnTick assigns through this.
 *
 * @param {number} frame The frame the device is on.
 * @returns {void}
 */
export function setCurrentFrameCounter(frame)
{
  g_currentFrameCounter = frame;
}
