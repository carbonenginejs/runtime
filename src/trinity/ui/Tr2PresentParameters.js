import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/UI/Tr2PresentParameters.h
// Source: trinity/trinity/UI/Tr2PresentParameters.cpp
// Source: trinity/trinity/UI/Tr2PresentParameters_Blue.cpp
import { type } from "#schema";
import { PresentInterval, SwapEffect } from "#consts/render-context";
import { Tr2PresentParametersAL } from "../../trinityal/Tr2PresentParametersAL.js";
import { Tr2DisplayModeInfo } from "../../trinityal/Tr2DisplayModeInfo.js";

/**
 * Native IRoot presentation record over AL storage. Width and height accessors
 * adapt Blue's nested member offsets to the existing JavaScript property path.
 * Its exposure table advertises no concrete or secondary query interfaces.
 */
@be.define({
  name: "Tr2PresentParameters",
  // Tr2PresentParameters.h:7-9: the C++ base list, in Carbon's order.
  inherit: [ IRoot, Tr2PresentParametersAL ],
  // Tr2PresentParameters_Blue.cpp:11-27, in Carbon's order.
  members: [
    [ be.ATTR, "backBufferWidth", be.READWRITE ],
    [ be.ATTR, "backBufferHeight", be.READWRITE ],
    [ be.ATTR, "windowed", be.READWRITE ],
    [ be.ATTR_CHOOSER, "software", be.READWRITE | be.ENUM, "trinity.TriDevice.DeviceType" ]
  ]
})

export class Tr2PresentParameters extends IRoot
{
  // Inherited from Tr2PresentParametersAL (Tr2AdapterStructures.h:54-63); Tr2PresentParameters_Blue.cpp:22-32 maps
  // windowed and software, so their types are on these copies.

  /**
   * Owned display-mode record supplying resolution, refresh rate and pixel format.
   * @type {Tr2DisplayModeInfo}
   */
  mode = new Tr2DisplayModeInfo();

  /**
   * Requested swap-chain back-buffer count (native uint32_t).
   * @type {number}
   */
  backBufferCount = 0;

  /**
   * Requested multisample type (native uint32_t).
   * @type {number}
   */
  msaaType = 0;

  /**
   * Multisample quality level (native uint32_t).
   * @type {number}
   */
  msaaQuality = 0;

  /**
   * Back-buffer presentation policy (native Tr2RenderContextEnum::SwapEffect).
   * @type {number}
   */
  swapEffect = 0;

  /**
   * Opaque native Tr2WindowHandle identifying the output window, an HWND pointer on Windows.
   * @type {unknown}
   */
  outputWindow = null;

  /** Whether presentation uses a window instead of fullscreen (native bool). */
  @type.boolean
  windowed = false;

  /**
   * Native bool with the existing hardware/software chooser identity.
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/UI/Tr2PresentParameters_Blue.cpp:27); chooser TriDeviceTypeChooser (trinity/trinity/TriDevice_Blue.cpp:151).
   */
  @type.boolean
  @type.enum("trinity.TriDevice.DeviceType")
  software = false;

  /**
   * Presentation synchronization interval (native Tr2RenderContextEnum::PresentInterval).
   * @type {number}
   */
  presentInterval = 0;

  /**
   * Whether variable-refresh-rate presentation is supported (native bool).
   * @type {boolean}
   */
  variableRefreshRateSupported = false;

  /**
   * Carbon's constructor (Tr2PresentParameters.cpp:7-17). Carbon's Tr2WindowHandle is an HWND pointer and the
   * constructor assigns it 0, the null pointer, so `outputWindow` is null.
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.backBufferCount = 0;
    this.msaaType = 0;
    this.msaaQuality = 0;
    this.swapEffect = SwapEffect.SWAP_EFFECT_DISCARD;
    this.outputWindow = null;
    this.windowed = false;
    this.software = false;
    this.presentInterval = PresentInterval.PRESENT_INTERVAL_ONE;
  }

  /**
   * Reads mode.width: Carbon's MAP_ATTRIBUTE("backBufferWidth", mode.width,
   * Be::READWRITE) (Tr2PresentParameters_Blue.cpp:13): an attribute over this
   * accessor onto the nested AL record.
   *
   * @adapted a class field cannot alias a nested member: an accessor reads mode.width.
   * @returns {number} Back-buffer pixel width.
   */
  @type.uint32
  get backBufferWidth()
  {
    return this.mode.width;
  }

  /**
   * Writes mode.width. @param {number} value Back-buffer pixel width.
   *
   * @adapted a class field cannot alias a nested member: an accessor writes mode.width.
   */
  set backBufferWidth(value)
  {
    this.mode.width = value;
  }

  /**
   * Reads mode.height: Carbon's MAP_ATTRIBUTE("backBufferHeight", mode.height,
   * Be::READWRITE) (Tr2PresentParameters_Blue.cpp:18): an attribute over this
   * accessor onto the nested AL record.
   *
   * @adapted a class field cannot alias a nested member: an accessor reads mode.height.
   * @returns {number} Back-buffer pixel height.
   */
  @type.uint32
  get backBufferHeight()
  {
    return this.mode.height;
  }

  /**
   * Writes mode.height. @param {number} value Back-buffer pixel height.
   *
   * @adapted a class field cannot alias a nested member: an accessor writes mode.height.
   */
  set backBufferHeight(value)
  {
    this.mode.height = value;
  }
}
