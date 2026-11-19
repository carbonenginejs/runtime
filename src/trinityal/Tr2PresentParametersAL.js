// Source: trinity/trinityal/Tr2AdapterStructures.h
import { meta } from "#schema";
import { Tr2DisplayModeInfo } from "./Tr2DisplayModeInfo.js";

/**
 * Native presentation value shape. Carbon declares no initializers
 * (`Tr2AdapterStructures.h:52-64`), so every scalar field takes its type's
 * neutral value; concrete owners apply their own defaults.
 * The mode is owned per instance. No backend or window is created here.
 *
 * @carbon
 */
export class Tr2PresentParametersAL
{
  /**
   * Owned display-mode record supplying resolution, refresh rate and pixel format.
   * @type {Tr2DisplayModeInfo}
   * @carbon
   */
  mode = new Tr2DisplayModeInfo();
  /**
   * Requested number of swap-chain back buffers (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  backBufferCount = 0;
  /**
   * Requested multisample type for the back buffer (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  msaaType = 0;
  /**
   * Quality level for the requested multisample type (native uint32_t). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  msaaQuality = 0;
  /**
   * Back-buffer presentation policy (native Tr2RenderContextEnum::SwapEffect). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  swapEffect = 0;
  /**
   * Opaque target-window handle (native Tr2WindowHandle, an HWND pointer on Windows,
   * `Tr2WindowHandle.h:9`). Carbon leaves it unset.
   * @type {unknown}
   * @carbon
   */
  outputWindow = null;
  /**
   * Whether presentation uses a window instead of fullscreen (native bool). Carbon leaves it unset.
   * @type {boolean}
   * @carbon
   */
  windowed = false;
  /**
   * Whether device creation requests software rendering (native bool). Carbon leaves it unset.
   * @type {boolean}
   * @carbon
   */
  software = false;
  /**
   * Presentation synchronization interval (native Tr2RenderContextEnum::PresentInterval). Carbon leaves it unset.
   * @type {number}
   * @carbon
   */
  presentInterval = 0;
  /**
   * Whether variable-refresh-rate presentation is supported (native bool). Carbon leaves it unset.
   * @type {boolean}
   * @carbon
   */
  variableRefreshRateSupported = false;
}

meta.define("Tr2PresentParametersAL")(Tr2PresentParametersAL);
