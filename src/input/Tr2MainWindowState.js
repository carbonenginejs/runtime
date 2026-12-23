import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/UI/Tr2MainWindow.h
// Source: trinity/trinity/UI/Tr2MainWindow.cpp
// Source: trinity/trinity/UI/Tr2MainWindow_Blue.cpp
import { Tr2WindowMode, Tr2WindowShowState } from "#consts/renderContext/window";
import { PresentInterval } from "#consts/renderContext/presentation";
import { type, meta } from "#schema";
import "#consts/renderContext/presentation";
import "#consts/renderContext/window";

/**
 * Carbon main-window state record for mode, size, position, and presentation settings.
 */
export class Tr2MainWindowState extends IRoot
{
    // Defaults are Carbon's State() init list (Tr2MainWindow.cpp:128-136), in
    // Carbon's member order (Tr2MainWindow.h:67-82).

    /**
     * Window mode.
     * @type {number}
     */
    windowMode = Tr2WindowMode.FULL_SCREEN;

    /**
     * Video adapter index (see Tr2VideoAdapterInfo).
     * @type {number}
     */
    adapter = 0;

    /**
     * Window back buffer width.
     * @type {number}
     */
    width = 0;

    /**
     * Window back buffer height.
     * @type {number}
     */
    height = 0;

    /**
     * Present interval.
     * @type {number}
     */
    presentInterval = PresentInterval.PRESENT_INTERVAL_ONE;

    /**
     * Window left coordinate (not the client area), used for windowed mode.
     * @type {number}
     */
    left = 0;

    /**
     * Window top coordinate (not the client area), used for windowed mode.
     * @type {number}
     */
    top = 0;

    /**
     * Window show state.
     * @type {number}
     */
    showState = Tr2WindowShowState.NORMAL;

    /** Carbon's `PresentInterval` enum, the values `presentInterval` takes. */
    static PresentInterval = PresentInterval;

    /** Carbon's `Tr2WindowMode` enum, the values `windowMode` takes. */
    static Tr2WindowMode = Tr2WindowMode;

    /** Carbon's `Tr2WindowShowState` enum, the values `showState` takes. */
    static Tr2WindowShowState = Tr2WindowShowState;

    /**
     * Reports whether applying another state requires device reconfiguration:
     * window mode, adapter, width, height or present interval differ. Throws
     * TypeError unless `other` is a Tr2MainWindowState.
     *
     * @param {Tr2MainWindowState} other The state to compare with.
     * @returns {boolean} True when any of those fields differ.
     */
    RequiresDeviceReset(other)
    {
        return this.windowMode !== other.windowMode || this.adapter !== other.adapter ||
            this.width !== other.width || this.height !== other.height ||
            this.presentInterval !== other.presentInterval;
    }

    /**
     * Carbon ToString (Tr2MainWindow.cpp:191-194, State::ToString :161-171), exposed as "__str__": the human-readable
     * state description.
     *
     * @implemented
     * @carbon
     * @returns {string} Window mode, adapter, size and present interval, plus position and show state outside full
     *   screen.
     */
    ToString()
    {
        let result = `${windowModeName(this.windowMode)} on adapter ${this.adapter} ${this.width}x${this.height}, present interval ${presentIntervalName(this.presentInterval)}`;
        if (this.windowMode !== Tr2WindowMode.FULL_SCREEN)
        {
            result += `, position (${this.left}, ${this.top}), ${showStateName(this.showState)}`;
        }
        return result;
    }

    /**
     * JavaScript's string conversion: the description ToString gives.
     *
     * @returns {string} The result of ToString.
     */
    toString()
    {
        return this.ToString();
    }
}

function windowModeName(value)
{
    switch (value)
    {
        case Tr2WindowMode.FULL_SCREEN: return "full screen";
        case Tr2WindowMode.WINDOWED: return "windowed";
        case Tr2WindowMode.FIXED_WINDOW: return "fixed window";
        default: return "INVALID WINDOW MODE";
    }
}

function showStateName(value)
{
    switch (value)
    {
        case Tr2WindowShowState.NORMAL: return "normal";
        case Tr2WindowShowState.MAXIMIZED: return "maximized";
        case Tr2WindowShowState.MINIMIZED: return "minimized";
        default: return "INVALID WINDOW SHOW STATE";
    }
}

function presentIntervalName(value)
{
    switch (value)
    {
        case PresentInterval.PRESENT_INTERVAL_IMMEDIATE: return "immediate";
        case PresentInterval.PRESENT_INTERVAL_ONE: return "one";
        default: return "INVALID PRESENT INTERVAL";
    }
}

// Tr2MainWindow_Blue.cpp:59-76, in Carbon's order. `input` ships as raw
// source (package.json "./input"), so the schema is defined here rather than
// with decorator syntax.

meta.decorateField(Tr2MainWindowState, "windowMode", type.int32, type.enum("trinity.Tr2WindowMode"));
meta.decorateField(Tr2MainWindowState, "adapter", type.uint32);
meta.decorateField(Tr2MainWindowState, "width", type.uint32);
meta.decorateField(Tr2MainWindowState, "height", type.uint32);
meta.decorateField(Tr2MainWindowState, "presentInterval", type.int32, type.enum("trinity.Tr2RenderContextEnum.PresentInterval"));
meta.decorateField(Tr2MainWindowState, "left", type.int32);
meta.decorateField(Tr2MainWindowState, "top", type.int32);
meta.decorateField(Tr2MainWindowState, "showState", type.int32, type.enum("trinity.Tr2WindowShowState"));
be.define({
  name: "Tr2MainWindowState",
  // Tr2MainWindow.h:50: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  members: [
    [ be.ATTR, "windowMode", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "adapter", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "width", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "height", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "presentInterval", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "left", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "top", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "showState", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__str__", be.WRAP, "ToString" ]
  ]
})(Tr2MainWindowState);

