import { exposure as be } from "#be";
import { type, meta } from "#schema";
import { IRoot } from "#exposure/IRoot";
import { IBlueEvents } from "../blue/interfaces/IBlueEvents.js";
// Source: trinity/trinity/UI/Tr2MainWindow.h
// Source: trinity/trinity/UI/Tr2MainWindow.cpp
// Source: trinity/trinity/UI/Tr2MainWindow_Windows.cpp
// Source: trinity/trinity/UI/Tr2MainWindow_Blue.cpp
import { Tr2ImeState_MacOS, Tr2WindowMode, Tr2WindowShowState } from "#consts/renderContext/window";
import { BlueScriptCallback } from "#blue";
import { GetUIScancode, UIScancode } from "./UIScancode.js";
import { Tr2MainWindowState } from "./Tr2MainWindowState.js";
import { Tr2MouseCursor } from "./Tr2MouseCursor.js";
import { CcpStatistics } from "../global/statistics/CcpStatistics.js";
import { CcpMeanStatisticsEntry } from "../global/statistics/CcpMeanStatisticsEntry.js";
import { CcpStdDevStatisticsEntry } from "../global/statistics/CcpStdDevStatisticsEntry.js";

// Tr2MainWindow.cpp:12-13, :110-124: the mean and deviation of the frame time while the window is active,
// registered at start.
const g_activeFrametimeMean = new CcpMeanStatisticsEntry();
const g_activeFrametimeStdDev = new CcpStdDevStatisticsEntry();
g_activeFrametimeMean.SetName("Trinity/FrameTime/ActiveMean");
CcpStatistics.RegisterDerived(g_activeFrametimeMean);
g_activeFrametimeStdDev.SetName("Trinity/FrameTime/ActiveStdDev");
CcpStatistics.RegisterDerived(g_activeFrametimeStdDev);

/**
 * `g_ccpStatistics_frameTime`, which TriDevice declares (TriDevice.cpp:115) and Carbon's window reaches by `extern`
 * (Tr2MainWindow_Windows.cpp:15).
 *
 * @adapted found by its name in the registry, as the input layer does not import Trinity
 * @returns {import("../global/statistics/CcpStaticStatisticsEntry.js").CcpStaticStatisticsEntry|null} The entry, or
 *   null while no device is loaded.
 */
function FrameTimeEntry()
{
    return CcpStatistics.GetEntryArray().find(entry => entry.GetName() === "Trinity/FrameTime") ?? null;
}

const CALLBACK_FIELDS = Object.freeze([
    "onKeyDown", "onKeyUp", "onChar", "onMouseDown", "onMouseUp",
    "onMouseMove", "onMouseWheel", "onClose", "onFocusChange",
    "onWindowStateChange", "onPointerCancel", "onCompositionStart", "onBeforeSwapChainChange",
    "onSwapChainChange", "onWindowsMessage", "onInsertTextIME_MacOS", "onSetMarkedTextIME_MacOS",
    "onKeyboardLayoutChange_MacOS"
]);

// An unset callback field still holds a nominal target. Carbon spells that as a
// default-constructed BlueScriptCallback, which reports IsValid() false and
// returns CALL_ERROR rather than failing when invoked, so nothing here has to
// test for absence before calling.
const EMPTY_CALLBACK = new BlueScriptCallback();

/**
 * Browser adaptation of CarbonEngine's main-window state and input boundary.
 *
 * Callback fields accept a function, a BlueScriptCallback, or an object with
 * `Call` and `CallVoid`; each assignment is normalized once. Notifications
 * dispatch through `CallVoid`; the return-bearing close callback dispatches
 * through `Call`. A `beforeunload` whose close callback returns literal
 * `false` is cancelled (`preventDefault` plus `returnValue`).
 */
export class Tr2MainWindow extends IRoot
{
    /**
     * macOS IME state (Carbon m_imeState_MacOS, Tr2MainWindow.h:253, default
     * Tr2ImeState_MacOS::DISABLED).
     *
     * @notSupported `__APPLE__` build only (Tr2MainWindow_Blue.cpp:355); the browser handles IME, so the value is
     *   stored and never blocks key events.
     * @type {number}
     */
    imeState_MacOS = Tr2ImeState_MacOS.DISABLED;

    /** The browser window it listens to, from the `window` option or the global window; null when there is none. */
    _window = null;

    /** The window's document, which reports focus and visibility; null when there is none. */
    _document = null;

    /** Where pointer, wheel and composition events come from: `target`, else the document element, else the window. */
    _target = null;

    /** The screen the window's size is measured against; null when there is none. */
    _screen = null;

    /** @carbon */
    _state = new Tr2MainWindowState();
    /** @carbon */
    _storedStates = new Map();
    /** @carbon */
    _minimumSize = { width: 100, height: 100 };

    /** The browser key codes held down now; a key-down adds one, a key-up removes it. */
    _pressed = new Set();

    /** The lock keys (CapsLock, NumLock, ScrollLock) on at the last key-down. */
    _toggled = new Set();

    /** @carbon */
    _cursor = null;

    /** The pointer's last client position, x then y, in CSS pixels. */
    _cursorPosition = [ 0, 0 ];

    /** Each browser listener added, as `[ target, type, listener ]`, so all can be removed together. */
    _listeners = [];

    /** Whether the window has been closed; a closed window has no focus. */
    _closed = false;

    /** The `backBufferFormat` construction option, or null. */
    _backBufferFormat = null;

    /** Each callback field's normalized callback, the one dispatch calls; an empty callback where none is set. */
    _callbacks = new Map();

    /** Each callback field's value as assigned, which its getter returns. */
    _callbackValues = new Map();

    // The callback fields are prototype accessors so every assignment is
    // normalized once through _setCallback.

    /**
     * Key-down callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onKeyDown()
    {
        return this._callbackValues.get("onKeyDown");
    }

    /**
     * Assigns the onKeyDown callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onKeyDown(value)
    {
        this._setCallback("onKeyDown", value);
    }

    /**
     * Key-up callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onKeyUp()
    {
        return this._callbackValues.get("onKeyUp");
    }

    /**
     * Assigns the onKeyUp callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onKeyUp(value)
    {
        this._setCallback("onKeyUp", value);
    }

    /**
     * Character-input callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onChar()
    {
        return this._callbackValues.get("onChar");
    }

    /**
     * Assigns the onChar callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onChar(value)
    {
        this._setCallback("onChar", value);
    }

    /**
     * Mouse-button-down callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onMouseDown()
    {
        return this._callbackValues.get("onMouseDown");
    }

    /**
     * Assigns the onMouseDown callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onMouseDown(value)
    {
        this._setCallback("onMouseDown", value);
    }

    /**
     * Mouse-button-up callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onMouseUp()
    {
        return this._callbackValues.get("onMouseUp");
    }

    /**
     * Assigns the onMouseUp callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onMouseUp(value)
    {
        this._setCallback("onMouseUp", value);
    }

    /**
     * Mouse-move callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onMouseMove()
    {
        return this._callbackValues.get("onMouseMove");
    }

    /**
     * Assigns the onMouseMove callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onMouseMove(value)
    {
        this._setCallback("onMouseMove", value);
    }

    /**
     * Mouse-wheel callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onMouseWheel()
    {
        return this._callbackValues.get("onMouseWheel");
    }

    /**
     * Assigns the onMouseWheel callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onMouseWheel(value)
    {
        this._setCallback("onMouseWheel", value);
    }

    /**
     * Close callback; a literal false return cancels beforeunload. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onClose()
    {
        return this._callbackValues.get("onClose");
    }

    /**
     * Assigns the onClose callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onClose(value)
    {
        this._setCallback("onClose", value);
    }

    /**
     * Focus-change callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onFocusChange()
    {
        return this._callbackValues.get("onFocusChange");
    }

    /**
     * Assigns the onFocusChange callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onFocusChange(value)
    {
        this._setCallback("onFocusChange", value);
    }

    /**
     * Window-state-change callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onWindowStateChange()
    {
        return this._callbackValues.get("onWindowStateChange");
    }

    /**
     * Assigns the onWindowStateChange callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onWindowStateChange(value)
    {
        this._setCallback("onWindowStateChange", value);
    }

    /**
     * Pointer-cancel callback (browser capture ended without a mouse-up). Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onPointerCancel()
    {
        return this._callbackValues.get("onPointerCancel");
    }

    /**
     * Assigns the onPointerCancel callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onPointerCancel(value)
    {
        this._setCallback("onPointerCancel", value);
    }

    /**
     * IME composition-start callback. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onCompositionStart()
    {
        return this._callbackValues.get("onCompositionStart");
    }

    /**
     * Assigns the onCompositionStart callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onCompositionStart(value)
    {
        this._setCallback("onCompositionStart", value);
    }

    /**
     * Carbon's m_onBeforeSwapChainChange (Tr2MainWindow_Blue.cpp:232), called before the swap chain changes; a browser canvas has none, so nothing here calls it. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onBeforeSwapChainChange()
    {
        return this._callbackValues.get("onBeforeSwapChainChange");
    }

    /**
     * Assigns the onBeforeSwapChainChange callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onBeforeSwapChainChange(value)
    {
        this._setCallback("onBeforeSwapChainChange", value);
    }

    /**
     * Carbon's m_onSwapChainChange (Tr2MainWindow_Blue.cpp:239), called after the swap chain changes; a browser canvas has none, so nothing here calls it. Reads return the assigned value; writes normalize it once.
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onSwapChainChange()
    {
        return this._callbackValues.get("onSwapChainChange");
    }

    /**
     * Assigns the onSwapChainChange callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onSwapChainChange(value)
    {
        this._setCallback("onSwapChainChange", value);
    }

    /**
     * Carbon's m_onWindowsMessage (Tr2MainWindow_Blue.cpp:320), a raw message callback. Reads return the assigned value;
     * writes normalize it once.
     *
     * @notSupported `_WIN32` build only; browsers send no Windows messages, so nothing calls it
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onWindowsMessage()
    {
        return this._callbackValues.get("onWindowsMessage");
    }

    /**
     * Assigns the onWindowsMessage callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onWindowsMessage(value)
    {
        this._setCallback("onWindowsMessage", value);
    }

    /**
     * Carbon's m_onInsertTextIME_MacOS (Tr2MainWindow_Blue.cpp:343), an IME callback. Reads return the assigned value;
     * writes normalize it once.
     *
     * @notSupported `__APPLE__` build only; the browser handles IME, so nothing calls it
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onInsertTextIME_MacOS()
    {
        return this._callbackValues.get("onInsertTextIME_MacOS");
    }

    /**
     * Assigns the onInsertTextIME_MacOS callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onInsertTextIME_MacOS(value)
    {
        this._setCallback("onInsertTextIME_MacOS", value);
    }

    /**
     * Carbon's m_onSetMarkedTextIME_MacOS (Tr2MainWindow_Blue.cpp:349), an IME callback. Reads return the assigned value;
     * writes normalize it once.
     *
     * @notSupported `__APPLE__` build only; the browser handles IME, so nothing calls it
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onSetMarkedTextIME_MacOS()
    {
        return this._callbackValues.get("onSetMarkedTextIME_MacOS");
    }

    /**
     * Assigns the onSetMarkedTextIME_MacOS callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onSetMarkedTextIME_MacOS(value)
    {
        this._setCallback("onSetMarkedTextIME_MacOS", value);
    }

    /**
     * Carbon's m_onKeyboardLayoutChange_MacOS (Tr2MainWindow_Blue.cpp:361), a keyboard layout callback. Reads return the
     * assigned value; writes normalize it once.
     *
     * @notSupported `__APPLE__` build only; the browser reports no layout change, so nothing calls it
     * @type {*}
     * @returns {*} The assigned callback value, or null.
     */
    get onKeyboardLayoutChange_MacOS()
    {
        return this._callbackValues.get("onKeyboardLayoutChange_MacOS");
    }

    /**
     * Assigns the onKeyboardLayoutChange_MacOS callback through the host callback normalizer.
     *
     * @param {*} value Host callback or null.
     * @returns {void}
     */
    set onKeyboardLayoutChange_MacOS(value)
    {
        this._setCallback("onKeyboardLayoutChange_MacOS", value);
    }

    /**
     * Creates a browser main-window adapter and optionally attaches host listeners.
     *
     * Every callback field starts null; each callback field present in `options` (`onKeyDown` through
     * `onCompositionStart`) is then assigned. When `options` carries a window, document or target, the adapter
     * attaches through Attach(options).
     *
     * @param {object} [options={}] Construction options; also passed to Attach.
     * @param {Tr2MainWindowState} [options.state] Initial window state; the adapter keeps a clone.
     * @param {*} [options.backBufferFormat] Token GetBackBufferFormat returns; null when absent.
     * @param {Window} [options.window] Host window; its presence triggers Attach.
     * @param {Document} [options.document] Host document; its presence triggers Attach.
     * @param {EventTarget} [options.target] Pointer and focus event target; its presence triggers Attach.
     */
    constructor(options = {})
    {
        super();
        for (const field of CALLBACK_FIELDS) this[field] = null;
        if (options.state) this._state = options.state.Clone();
        this._backBufferFormat = options.backBufferFormat ?? null;
        for (const field of CALLBACK_FIELDS)
        {
            if (Object.prototype.hasOwnProperty.call(options, field)) this[field] = options[field];
        }
        if (options.window || options.document || options.target) this.Attach(options);
    }

    /**
     * Attaches keyboard, pointer, window, and visibility listeners to injected hosts.
     *
     * Detaches any earlier listeners first and clears the closed flag. A host that resolves to null gets no listeners.
     *
     * @param {object} [options={}] Hosts to listen on.
     * @param {Window} [options.window] Host window; defaults to `globalThis.window`, or null.
     * @param {Document} [options.document] Host document; defaults to the window's document, or null.
     * @param {EventTarget} [options.target] Pointer and focus event target; defaults to the document's root element,
     *   else the window.
     * @param {Screen} [options.screen] Screen whose size bounds the window state; defaults to the window's screen, or
     *   null.
     * @returns {Tr2MainWindow} This window.
     */
    Attach(options = {})
    {
        this.Detach();
        this._window = options.window ?? globalThis.window ?? null;
        this._document = options.document ?? (this._window ? this._window.document : null) ?? null;
        this._target = options.target ?? (this._document ? this._document.documentElement : null) ?? this._window;
        this._screen = options.screen ?? (this._window ? this._window.screen : null) ?? null;
        this._closed = false;

        this._listen(this._window, "keydown", event => this._onKeyDown(event));
        this._listen(this._window, "keyup", event => this._onKeyUp(event));
        this._listen(this._window, "keypress", event => this._invokeVoid("onChar", event.key, event));
        // Tr2MainWindow_Windows.cpp:605-633: on activation the frame time feeds the active mean and deviation.
        this._listen(this._window, "focus", event =>
        {
            const frameTime = FrameTimeEntry();
            g_activeFrametimeMean.SetSource(frameTime);
            g_activeFrametimeStdDev.SetSource(frameTime);
            this._invokeVoid("onFocusChange", true, event);
        });
        this._listen(this._window, "blur", event =>
        {
            g_activeFrametimeMean.SetSource(null);
            g_activeFrametimeStdDev.SetSource(null);
            this._invokeVoid("onFocusChange", false, event);
        });
        this._listen(this._target, "blur", event => this._invokeVoid("onFocusChange", false, event));
        this._listen(this._target, "compositionstart", event => this._invokeVoid("onCompositionStart", event));
        this._listen(this._window, "resize", event => this._onResize(event));
        this._listen(this._window, "beforeunload", event => this._onBeforeUnload(event));
        this._listen(this._target, "pointermove", event => this._onPointerMove(event));
        this._listen(this._target, "pointerdown", event => this._invokeVoid("onMouseDown", event.button, event.clientX, event.clientY, event));
        this._listen(this._target, "pointerup", event => this._invokeVoid("onMouseUp", event.button, event.clientX, event.clientY, event));
        // Browser capture can end without a mouse-up (touch cancellation, focus
        // changes or capture reassignment). The shared router must release drags.
        this._listen(this._target, "pointercancel", event => this._invokeVoid("onPointerCancel", event));
        this._listen(this._target, "lostpointercapture", event => this._invokeVoid("onPointerCancel", event));
        this._listen(this._target, "wheel", event => this._invokeVoid("onMouseWheel", event.deltaY, event));
        this._listen(this._document, "visibilitychange", event => this._invokeVoid("onFocusChange", !this.IsMinimized(), event));
        return this;
    }

    /**
     * Carbon: ~Tr2MainWindow (trinity/trinity/UI/Tr2MainWindow.cpp:207-212).
     * @adapted This adapter acquires browser event listeners, not a native window or Blue tick; Detach releases those listeners without invoking vetoable Close or closing the host browser.
     * @returns {void}
     */
    _Destructor()
    {
        this.Detach();
    }

    /**
     * Removes attached host listeners and clears pressed-key state.
     *
     * @returns {Tr2MainWindow} This window.
     */
    Detach()
    {
        for (const [ target, type, listener ] of this._listeners) target.removeEventListener(type, listener);
        this._listeners.length = 0;
        this._pressed.clear();
        return this;
    }

    /**
     * Reports whether the adapted document currently has focus.
     *
     * @adapted asks the document's hasFocus() and answers false after Close, where Carbon compares ::GetFocus() with
     *   its HWND
     * @returns {boolean} False after Close; otherwise the document's `hasFocus()`, or true when the document cannot
     *   report focus.
     */
    HasFocus()
    {
        if (this._closed) return false;
        return this._document && this._document.hasFocus ? this._document.hasFocus() : true;
    }

    /**
     * active (MAP_PROPERTY_READONLY): Carbon's property over HasFocus, which the macro calls.
     * Carbon: MAP_PROPERTY_READONLY (trinity/trinity/UI/Tr2MainWindow_Blue.cpp:166).
     *
     * @implemented
     * @returns {boolean} The result of HasFocus.
     */
    get active()
    {
        return this.HasFocus();
    }

    /**
     * width (MAP_PROPERTY_READONLY): Carbon's property over GetBackBufferWidth (Tr2MainWindow_Blue.cpp:163).
     *
     * @implemented
     * @returns {number} The result of GetBackBufferWidth.
     */
    get width()
    {
        return this.GetBackBufferWidth();
    }

    /**
     * height (MAP_PROPERTY_READONLY): Carbon's property over GetBackBufferHeight (Tr2MainWindow_Blue.cpp:164).
     *
     * @implemented
     * @returns {number} The result of GetBackBufferHeight.
     */
    get height()
    {
        return this.GetBackBufferHeight();
    }

    /**
     * title (MAP_PROPERTY): Carbon's property over GetWindowTitle (Tr2MainWindow_Blue.cpp:165).
     *
     * @implemented
     * @returns {string} The result of GetWindowTitle.
     */
    get title()
    {
        return this.GetWindowTitle();
    }

    /**
     * title (MAP_PROPERTY): Carbon's property over SetWindowTitle (Tr2MainWindow_Blue.cpp:165).
     *
     * @implemented
     * @param {string} value The title.
     */
    set title(value)
    {
        this.SetWindowTitle(value);
    }

    /**
     * mouseCursor (MAP_PROPERTY): Carbon's property over GetMouseCursor (Tr2MainWindow_Blue.cpp:173).
     *
     * @implemented
     * @returns {Tr2MouseCursor|null} The result of GetMouseCursor.
     */
    get mouseCursor()
    {
        return this.GetMouseCursor();
    }

    /**
     * mouseCursor (MAP_PROPERTY): Carbon's property over SetMouseCursor (Tr2MainWindow_Blue.cpp:173).
     *
     * @implemented
     * @param {Tr2MouseCursor|null} value The cursor, or null.
     */
    set mouseCursor(value)
    {
        this.SetMouseCursor(value);
    }

    /**
     * hwnd (MAP_PROPERTY_READONLY): Carbon's property over GetHwnd (Tr2MainWindow_Blue.cpp:313).
     *
     * @implemented
     * @returns {number} The result of GetHwnd.
     */
    get hwnd()
    {
        return this.GetHwnd();
    }

    /**
     * Reports whether the adapted document or window state is hidden.
     *
     * @adapted also true while the document is hidden, where Carbon reads only the MINIMIZED show state
     * @carbon
     * @returns {boolean} True when the document is hidden or the window state's show state is MINIMIZED.
     */
    IsMinimized()
    {
        return (this._document !== null && this._document.hidden === true)
            || this._state.showState === Tr2WindowShowState.MINIMIZED;
    }

    /**
     * Sets the minimum sanitized browser window dimensions.
     *
     * @adapted coerces each size to a non-negative integer in place of Carbon's uint32 parameters, and returns this
     * @param {number} width Minimum width; truncated to an integer and clamped at 0.
     * @param {number} height Minimum height; truncated to an integer and clamped at 0.
     * @returns {Tr2MainWindow} This window.
     */
    SetMinimumSize(width, height)
    {
        this._minimumSize.width = Math.max(0, Math.trunc(Number(width) || 0));
        this._minimumSize.height = Math.max(0, Math.trunc(Number(height) || 0));
        return this;
    }

    /**
     * Applies changed sanitized window state and emits input-layer state intent.
     * Re-applying a state equal to the current one emits nothing.
     *
     * @adapted stores the state and emits onWindowStateChange only; there is no OS window or device to reset, so it
     *   never fires onBeforeSwapChainChange or onSwapChainChange
     * @carbon
     * @param {Tr2MainWindowState} state The requested state; the window stores a sanitized clone.
     * @returns {boolean} Always true.
     */
    SetStateScript(state)
    {
        const next = state.Clone();
        this.SanitizeState(next);
        if (statesEqual(this._state, next)) return true;
        this._state = next;
        this._invokeVoid("onWindowStateChange", this._state.Clone());
        return true;
    }

    /**
     * Returns a detached snapshot of the current window state.
     *
     * @implemented
     * @carbon
     * @returns {Tr2MainWindowState} A clone of the current state.
     */
    GetStateScript()
    {
        return this._state.Clone();
    }

    /**
     * Clamps a window state to browser and configured size limits, and forces adapter index 0.
     *
     * @adapted clamps the size between the minimum and the screen size, where Carbon matches display modes, desktop
     *   rects, adapters and present intervals
     * @carbon
     * @param {Tr2MainWindowState} state The state to clamp in place.
     * @returns {Tr2MainWindowState} The same state, changed.
     */
    SanitizeState(state)
    {
        const screen = this._screen ?? {};
        const view = this._window ?? {};
        const maximumWidth = Number(screen.availWidth ?? screen.width ?? view.innerWidth) || 0;
        const maximumHeight = Number(screen.availHeight ?? screen.height ?? view.innerHeight) || 0;
        state.adapter = 0;
        state.width = sanitizeDimension(state.width, maximumWidth, this._minimumSize.width);
        state.height = sanitizeDimension(state.height, maximumHeight, this._minimumSize.height);
        state.left = Math.trunc(Number(state.left) || 0);
        state.top = Math.trunc(Number(state.top) || 0);
        return state;
    }

    /**
     * Carbon SanitizeStateScript (Tr2MainWindow.cpp:528-531), exposed as "SanitizeState": sanitizes a state object in place.
     *
     * @adapted the state object is its own state, where Carbon hands SanitizeState the object's m_state; returns it
     * @carbon
     * @param {Tr2MainWindowState} state The state to clamp in place.
     * @returns {Tr2MainWindowState} The same state, changed.
     */
    SanitizeStateScript(state)
    {
        return this.SanitizeState(state);
    }

    /**
     * Creates the default sanitized state for one window mode.
     *
     * @adapted sizes from the screen or the window and then sanitizes, where Carbon sizes from the adapter's display
     *   mode
     * @param {number} [windowMode=Tr2WindowMode.FULL_SCREEN] The Tr2WindowMode; full screen takes the screen size,
     *   other modes the window's inner size.
     * @returns {Tr2MainWindowState} A new sanitized state.
     */
    GetDefaultState(windowMode = Tr2WindowMode.FULL_SCREEN)
    {
        const state = new Tr2MainWindowState();
        state.windowMode = windowMode;
        const screen = this._screen ?? {};
        const view = this._window ?? {};
        state.width = Number(windowMode === Tr2WindowMode.FULL_SCREEN ? screen.width : view.innerWidth) || 0;
        state.height = Number(windowMode === Tr2WindowMode.FULL_SCREEN ? screen.height : view.innerHeight) || 0;
        return this.SanitizeState(state);
    }

    /**
     * Stores a detached state snapshot for its window mode.
     *
     * @adapted a Map keyed by window mode stands in for Carbon's per-mode array, and the call returns this
     * @param {Tr2MainWindowState} state The state to store; the window keeps a clone keyed by its window mode.
     * @returns {Tr2MainWindow} This window.
     */
    StoreStateSettings(state)
    {
        this._storedStates.set(state.windowMode, state.Clone());
        return this;
    }

    /**
     * Returns unique browser window and screen size options; native display modes are not enumerated.
     *
     * @adapted lists the window and screen sizes, as the browser exposes no display modes for Carbon's list
     * @returns {Array<Array<number>>} `[width, height]` pairs for the window's inner size, the screen's available
     *   size and the screen size, without zero sizes or repeats.
     */
    GetWindowSizeOptions()
    {
        const screen = this._screen ?? {};
        const view = this._window ?? {};
        const sizes = [
            [ Number(view.innerWidth) || 0, Number(view.innerHeight) || 0 ],
            [ Number(screen.availWidth) || 0, Number(screen.availHeight) || 0 ],
            [ Number(screen.width) || 0, Number(screen.height) || 0 ]
        ].filter(([ width, height ]) => width > 0 && height > 0);
        return sizes.filter(([ width, height ], index) => sizes.findIndex(item => item[0] === width && item[1] === height) === index);
    }

    /**
     * Sets the adapted document title when a document is available.
     *
     * @adapted writes the document title and reports whether it could, where Carbon keeps m_title and sets the HWND
     *   text
     * @param {*} title The title, converted to a string; null or undefined becomes an empty string.
     * @returns {boolean} True when a document took the title, false without a document.
     */
    SetWindowTitle(title)
    {
        if (!this._document) return false;
        this._document.title = String(title ?? "");
        return true;
    }

    /**
     * Returns the adapted document title.
     *
     * @adapted reads the document title, where Carbon returns its stored m_title
     * @returns {string} The document title, or an empty string without a document.
     */
    GetWindowTitle()
    {
        return this._document ? this._document.title : "";
    }

    /**
     * Applies or clears a Tr2MouseCursor on the event target.
     *
     * @adapted applies the cursor to the event target and returns Apply's result, where Carbon's Apply sets the OS
     *   cursor and returns nothing
     * @carbon
     * @param {Tr2MouseCursor|null} cursor The cursor to apply, or null to clear; anything else throws TypeError.
     * @returns {boolean} The cursor's Apply result, or true when clearing.
     */
    SetMouseCursor(cursor)
    {
        this._cursor = cursor;
        return cursor ? cursor.Apply(this._target) : true;
    }

    /**
     * Returns the currently configured mouse cursor.
     *
     * @implemented
     * @carbon
     * @returns {Tr2MouseCursor|null} The cursor, or null when none is set.
     */
    GetMouseCursor()
    {
        return this._cursor;
    }

    /**
     * Requests browser pointer lock when supported. Returns false when the
     * target has no `requestPointerLock`, otherwise true or a promise resolving
     * true; the browser may still require a user gesture or reject.
     *
     * @adapted requests pointer lock and takes no rectangle, as browsers cannot confine the cursor to a region the way
     *   Carbon's ::ClipCursor does
     * @returns {boolean|Promise<boolean>} False without pointer-lock support; otherwise true, or a promise that resolves
     *   true.
     */
    ClipCursor()
    {
        if (!this._target || !this._target.requestPointerLock) return false;
        const result = this._target.requestPointerLock();
        return result ? result.then(() => true) : true;
    }

    /**
     * Exits browser pointer lock when supported.
     *
     * @adapted exits pointer lock, where Carbon lifts its ::ClipCursor rectangle
     * @returns {boolean} True when the document exited pointer lock, false without support.
     */
    UnclipCursor()
    {
        if (!this._document || !this._document.exitPointerLock) return false;
        this._document.exitPointerLock();
        return true;
    }

    /**
     * Returns the last observed pointer position.
     *
     * @adapted the last pointermove position in client pixels, where Carbon queries the OS cursor and scales it to the
     *   back-buffer size
     * @returns {number[]} A new `[x, y]` array in client coordinates.
     */
    GetCursorPos()
    {
        return [ ...this._cursorPosition ];
    }

    /**
     * Returns false: browsers cannot warp the system cursor.
     *
     * @adapted moves nothing, where Carbon calls ::SetCursorPos
     * @returns {boolean} Always false.
     */
    SetCursorPos()
    {
        // Browsers deliberately do not allow scripts to warp the system cursor.
        return false;
    }

    /**
     * Reports whether one browser or Carbon key is currently pressed.
     *
     * @adapted reads the keys the keydown and keyup listeners recorded, where Carbon asks GetKeyState
     * @carbon
     * @param {UIScancode|number|string} value A scancode, Carbon key value, browser code or Carbon key name; an
     *   unknown value is compared as a string.
     * @returns {boolean} True when the key is down.
     */
    IsKeyPressed(value)
    {
        const scancode = GetUIScancode(value);
        return this._pressed.has(scancode ? scancode.browserCode : String(value));
    }

    /**
     * Reports whether one toggle key is currently active.
     *
     * @adapted knows only CapsLock, NumLock and ScrollLock as of the last key-down, where Carbon asks GetKeyState
     * @param {UIScancode|number|string} value A scancode, Carbon key value, browser code or Carbon key name; an
     *   unknown value is compared as a string.
     * @returns {boolean} True when the toggle key (CapsLock, NumLock or ScrollLock) was on at the last key-down.
     */
    IsKeyToggled(value)
    {
        const scancode = GetUIScancode(value);
        return this._toggled.has(scancode ? scancode.browserCode : String(value));
    }

    /**
     * Returns the maintained display text for one key.
     *
     * @adapted reads the scancode table's description, where Carbon asks the OS through GetKeyNameTextW
     * @carbon
     * @param {UIScancode|number|string} value A scancode, Carbon key value, browser code or Carbon key name.
     * @returns {string} The scancode's description, or the value as a string when it maps to no scancode.
     */
    GetKeyName(value)
    {
        const scancode = GetUIScancode(value);
        return scancode ? scancode.mDescription : String(value ?? "");
    }

    /**
     * Returns the caller-supplied back-buffer format token.
     *
     * @adapted returns what the caller passed in, where Carbon always returns PIXEL_FORMAT_B8G8R8A8_UNORM
     * @returns {*} The `backBufferFormat` construction option, or null.
     */
    GetBackBufferFormat()
    {
        return this._backBufferFormat;
    }

    /**
     * Carbon GetBackBufferWidth (Tr2MainWindow.cpp:337-340): the window state's width.
     *
     * @implemented
     * @carbon
     * @returns {number} The state's width.
     */
    GetBackBufferWidth()
    {
        return this._state.width;
    }

    /**
     * Carbon GetBackBufferHeight (Tr2MainWindow.cpp:342-345): the window state's height.
     *
     * @implemented
     * @carbon
     * @returns {number} The state's height.
     */
    GetBackBufferHeight()
    {
        return this._state.height;
    }

    /**
     * Returns 0: browser windows expose no native HWND.
     *
     * @adapted returns 0, where Carbon returns its HWND
     * @carbon
     * @returns {number} Always 0.
     */
    GetHwnd()
    {
        return 0;
    }

    /**
     * Returns false: browsers expose no Windows message filter.
     *
     * @notSupported `_WIN32` build only; there is no window handle to filter messages on.
     * @returns {boolean} Always false.
     */
    SetWindowsMessageFilter()
    {
        return false;
    }

    /**
     * Returns the explicit unsupported Windows message-filter result, `[false, []]`.
     *
     * @notSupported `_WIN32` build only; there is no window handle to filter messages on.
     * @returns {Array<*>} A new `[false, []]` array.
     */
    GetWindowsMessageFilter()
    {
        return [ false, [] ];
    }

    /**
     * Returns true until Close(); the browser owns and drains its event loop.
     *
     * @adapted drains nothing and returns false only after Close, where Carbon pumps the Windows message queue and
     *   returns false on WM_QUIT
     * @returns {boolean} True while the window is open, false after Close.
     */
    ProcessMessages()
    {
        // The browser owns and drains its event loop.
        return !this._closed;
    }

    /**
     * Requests browser fullscreen mode on the configured target. Returns false
     * when unsupported, otherwise the host's result (normally a promise the
     * browser may reject).
     *
     * @param {FullscreenOptions} [options] Options passed to the target's `requestFullscreen`.
     * @returns {boolean|Promise<void>} False without support, otherwise the target's `requestFullscreen` result.
     */
    RequestFullscreen(options)
    {
        if (!this._target || !this._target.requestFullscreen) return false;
        return this._target.requestFullscreen(options);
    }

    /**
     * Exits browser fullscreen mode when supported.
     *
     * @returns {boolean|Promise<void>} False without support, otherwise the document's `exitFullscreen` result.
     */
    ExitFullscreen()
    {
        if (!this._document || !this._document.exitFullscreen) return false;
        return this._document.exitFullscreen();
    }

    /**
     * Requests closure, then marks the adapter closed and detaches listeners
     * unless vetoed. Returns false when `onClose` returns literal false, and
     * true after closing or when already closed.
     *
     * @returns {boolean} False when `onClose` vetoed the close, true otherwise.
     */
    Close()
    {
        if (this._closed) return true;
        if (this._invokeCall("onClose") === false) return false;
        this._closed = true;
        this.Detach();
        return true;
    }

    /**
     * Registers one host listener for deterministic teardown.
     *
     * Does nothing when `target` is null. A wheel listener is registered as not passive, so it can cancel scrolling.
     *
     * @param {EventTarget|null} target The host to listen on.
     * @param {string} type The event type.
     * @param {Function} listener The event handler.
     */
    _listen(target, type, listener)
    {
        if (!target) return;
        // Browser wheel consumers must be able to cancel page scrolling.
        target.addEventListener(type, listener, type === "wheel" ? { passive: false } : undefined);
        this._listeners.push([ target, type, listener ]);
    }

    /**
     * Normalizes one external callback assignment at its boundary.
     *
     * Stores the raw value (null when absent) for the field's getter, and the normalized BlueScriptCallback, or an
     * empty one, for dispatch.
     *
     * @param {string} field The callback field name.
     * @param {*} value A function, a BlueScriptCallback, an object with `Call` and `CallVoid`, or null.
     */
    _setCallback(field, value)
    {
        const callback = BlueScriptCallback.from(value);
        this._callbackValues.set(field, value ?? null);
        this._callbacks.set(field, callback ?? EMPTY_CALLBACK);
    }

    /**
     * Directly invokes one notification callback through its nominal target.
     *
     * @param {string} field The callback field name.
     * @param {...*} args Arguments passed to the callback's `CallVoid`.
     */
    _invokeVoid(field, ...args)
    {
        this._callbacks.get(field).CallVoid(...args);
    }

    /**
     * Directly invokes one return-bearing callback through its nominal target.
     *
     * @param {string} field The callback field name.
     * @param {...*} args Arguments passed to the callback's `Call`.
     * @returns {*} What the callback's `Call` returns.
     */
    _invokeCall(field, ...args)
    {
        return this._callbacks.get(field).Call(...args);
    }

    /**
     * Applies browser close-cancellation semantics to a beforeunload event.
     *
     * @param {BeforeUnloadEvent} event The event; cancelled when `onClose` returns literal false.
     */
    _onBeforeUnload(event)
    {
        if (this._invokeCall("onClose", event) !== false) return;
        event.preventDefault();
        event.returnValue = "";
    }

    /**
     * Updates pressed and toggled keys before forwarding a key-down event.
     *
     * @param {KeyboardEvent} event The browser key-down event.
     */
    _onKeyDown(event)
    {
        const scancode = UIScancode.fromKeyboardEvent(event);
        this._pressed.add(scancode.browserCode);
        for (const key of [ "CapsLock", "NumLock", "ScrollLock" ])
        {
            // A browser's autofill sends a keydown that is not a KeyboardEvent.
            if (event.getModifierState && event.getModifierState(key)) this._toggled.add(key);
            else this._toggled.delete(key);
        }
        this._invokeVoid("onKeyDown", scancode.mDIK, event.repeat === true, event);
    }

    /**
     * Clears one pressed key before forwarding its key-up event.
     *
     * @param {KeyboardEvent} event The browser key-up event.
     */
    _onKeyUp(event)
    {
        const scancode = UIScancode.fromKeyboardEvent(event);
        this._pressed.delete(scancode.browserCode);
        this._invokeVoid("onKeyUp", scancode.mDIK, event);
    }

    /**
     * Records and forwards one browser pointer movement.
     *
     * @param {PointerEvent} event The browser pointer-move event.
     */
    _onPointerMove(event)
    {
        this._cursorPosition[0] = Number(event.clientX) || 0;
        this._cursorPosition[1] = Number(event.clientY) || 0;
        this._invokeVoid("onMouseMove", this._cursorPosition[0], this._cursorPosition[1], Number(event.movementX) || 0, Number(event.movementY) || 0, event);
    }

    /**
     * Synchronizes the window state with one browser resize.
     *
     * @param {Event} event The browser resize event, forwarded to `onWindowStateChange`.
     */
    _onResize(event)
    {
        this._state.width = Number(this._window.innerWidth) || this._state.width;
        this._state.height = Number(this._window.innerHeight) || this._state.height;
        this._invokeVoid("onWindowStateChange", this._state.Clone(), event);
    }

  /**
   * Retains the native window's empty tick callback.
   *
   * Carbon: Tr2MainWindow::OnTick (trinity/trinity/UI/Tr2MainWindow_Windows.cpp:688-690).
   *
   * @implemented
   * @param {number} _realTime Real time in Blue ticks; unused.
   * @param {number} _simTime Simulation time in Blue ticks; unused.
   * @param {*} _cookie Registration cookie; unused.
   * @returns {void}
   * @carbon
   */
  OnTick(_realTime, _simTime, _cookie)
  {

  }
}

function statesEqual(left, right)
{
    return left.adapter === right.adapter &&
        left.presentInterval === right.presentInterval &&
        left.height === right.height &&
        left.width === right.width &&
        left.left === right.left &&
        left.showState === right.showState &&
        left.windowMode === right.windowMode &&
        left.top === right.top;
}

function sanitizeDimension(value, maximum, minimum)
{
    const requested = Math.max(0, Math.trunc(Number(value) || 0));
    if (maximum <= 0) return requested;
    return Math.min(maximum, Math.max(minimum, requested || maximum));
}



meta.decorateField(Tr2MainWindow, "onKeyDown", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onKeyUp", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onChar", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onMouseDown", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onMouseUp", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onMouseMove", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onMouseWheel", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onClose", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onFocusChange", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onWindowStateChange", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "imeState_MacOS", type.int32);
meta.decorateField(Tr2MainWindow, "onBeforeSwapChainChange", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onSwapChainChange", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onWindowsMessage", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onInsertTextIME_MacOS", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onSetMarkedTextIME_MacOS", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "onKeyboardLayoutChange_MacOS", type.scriptCallback);
meta.decorateField(Tr2MainWindow, "active", type.boolean);
meta.decorateField(Tr2MainWindow, "width", type.uint32);
meta.decorateField(Tr2MainWindow, "height", type.uint32);
meta.decorateField(Tr2MainWindow, "title", type.wstring);
meta.decorateField(Tr2MainWindow, "mouseCursor", type.object.ref("Tr2MouseCursor"));
meta.decorateField(Tr2MainWindow, "hwnd", type.uint64);
be.define({
    name: "Tr2MainWindow",
    // Tr2MainWindow.h:93: the C++ base list, in Carbon's order.
    inherit: [ IRoot, IBlueEvents ],
    // Tr2MainWindow_Blue.cpp:84-365, in Carbon's order; the _WIN32 and __APPLE__ rows (:318-363) too.
    members: [
        [ be.METHOD, "SetWindowState", be.WRAP, "SetStateScript" ],
        [ be.METHOD, "GetWindowState", be.WRAP, "GetStateScript" ],
        [ be.METHOD, "SanitizeState", be.WRAP, "SanitizeStateScript" ],
        [ be.METHOD, "GetDefaultState", be.WRAP ],
        [ be.METHOD, "HasFocus", be.WRAP ],
        [ be.METHOD, "IsActive", be.WRAP, "HasFocus" ],
        [ be.METHOD, "SetMinimumSize", be.WRAP ],
        [ be.METHOD, "GetWindowTitle", be.WRAP ],
        [ be.METHOD, "SetWindowTitle", be.WRAP ],
        [ be.METHOD, "GetBackBufferFormat", be.WRAP ],
        [ be.METHOD, "GetWindowSizeOptions", be.WRAP ],
        [ be.METHOD, "StoreStateSettings", be.WRAP ],
        [ be.PROP_RO, "width" ],
        [ be.PROP_RO, "height" ],
        [ be.PROP, "title" ],
        [ be.PROP_RO, "active" ],
        [ be.METHOD, "IsHidden", be.WRAP, "IsMinimized" ],
        [ be.PROP, "mouseCursor" ],
        [ be.METHOD, "GetCursorPos", be.WRAP ],
        [ be.METHOD, "SetCursorPos", be.WRAP ],
        [ be.METHOD, "ClipCursor", be.WRAP ],
        [ be.METHOD, "UnclipCursor", be.WRAP ],
        [ be.METHOD, "Key", be.WRAP, "IsKeyPressed" ],
        [ be.METHOD, "IsKeyToggled", be.WRAP ],
        [ be.METHOD, "GetKeyNameText", be.WRAP, "GetKeyName" ],
        [ be.METHOD, "ProcessMessages", be.WRAP ],
        [ be.ATTR, "onWindowStateChange", be.READWRITE ],
        [ be.ATTR, "onBeforeSwapChainChange", be.READWRITE ],
        [ be.ATTR, "onSwapChainChange", be.READWRITE ],
        [ be.ATTR, "onMouseMove", be.READWRITE ],
        [ be.ATTR, "onMouseDown", be.READWRITE ],
        [ be.ATTR, "onMouseUp", be.READWRITE ],
        [ be.ATTR, "onMouseWheel", be.READWRITE ],
        [ be.ATTR, "onKeyDown", be.READWRITE ],
        [ be.ATTR, "onKeyUp", be.READWRITE ],
        [ be.ATTR, "onChar", be.READWRITE ],
        [ be.ATTR, "onFocusChange", be.READWRITE ],
        [ be.ATTR, "onClose", be.READWRITE ],
        [ be.PROP_RO, "hwnd" ],
        [ be.METHOD, "GetHwndAsLong", be.WRAP, "GetHwnd" ],
        [ be.ATTR, "onWindowsMessage", be.READWRITE ],
        [ be.METHOD, "GetWindowsMessageFilter", be.WRAP ],
        [ be.METHOD, "SetWindowsMessageFilter", be.WRAP ],
        [ be.ATTR, "onInsertTextIME_MacOS", be.READWRITE ],
        [ be.ATTR, "onSetMarkedTextIME_MacOS", be.READWRITE ],
        [ be.ATTR, "imeState_MacOS", be.READWRITE ],
        [ be.ATTR, "onKeyboardLayoutChange_MacOS", be.READWRITE ]
    ]
})(Tr2MainWindow);
