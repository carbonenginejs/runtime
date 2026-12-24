import { BeClasses } from "#exposure/registry";
import { meta } from "#schema";
import { Tr2MainWindow } from "#input/Tr2MainWindow";

// What Update returns when nothing is queued: awaiting it resumes after the consumer update it queued first.
const SETTLED = Promise.resolve();

/**
 * Lets camera controls and tools share a single browser input route over `Tr2MainWindow` callbacks.
 * Queues normalized events for serial delivery by priority, with exclusive routing for captured pointers.
 */
export class TnyInputMan
{

  /**
   * Input consumers ordered by descending priority. Register and Unregister replace the list rather than change it,
   * so a list in hand is a snapshot a callback cannot change.
   * @type {object[]}
   */
  _consumers = [];

  /**
   * Pending normalized events in delivery order.
   * @type {object[]}
   */
  _queue = [];

  /**
   * Consumer holding exclusive pointer capture.
   * @type {object|null}
   */
  _owner = null;

  /**
   * Captured browser pointer identifier, or null.
   * @type {number|null}
   */
  _pointer = null;

  /**
   * Previous client-space pointer sample for movement deltas.
   * @type {object|null}
   */
  _lastPointer = null;

  /**
   * Cancellation generation used to reject stale asynchronous input.
   * @type {number}
   */
  _generation = 0;

  /**
   * Outstanding serialized event drain, or null.
   * @type {Promise<void>|null}
   */
  _pumping = null;

  /**
   * The bounded frame delta the pending consumer update hands on, in seconds.
   * @type {number}
   */
  _updateDt = 0;

  /**
   * Updates the consumers and ends the pump; made once, so a frame makes no closure.
   * @type {() => void}
   */
  _runUpdate = () =>
  {
    try
    {
      this._UpdateConsumers();
    }
    finally
    {
      this._pumping = null;
    }
  };

  /**
   * Ends the pump after a failed drain and passes its error on.
   * @type {(error: *) => never}
   */
  _failUpdate = error =>
  {
    this._pumping = null;
    throw error;
  };

  /**
   * Borrowed host and owned callback installation.
   * @type {object|null}
   */
  _attachment = null;

  /**
   * Queue length at which additional non-coalesced pointer moves are dropped.
   * @type {number}
   */
  maxQueuedMoves = 256;

  /**
   * Installs exactly one raw input path. Borrowed adapters must have empty routing callbacks.
   * @param {object} [options] Options for this operation.
   * @param {HTMLElement} options.target Explicit host input target.
   * @param {Window} [options.window] Host window; defaults to the browser window.
   * @param {Document} [options.document] Host document; defaults to the host window's document.
   * @param {Tr2MainWindow|null} [options.mainWindow=null] Borrowed adapter, or null to create one.
   * @param {Function} [options.getSize] Returns the target's backing width and height.
   * @param {boolean} [options.preventDefault=true] Whether accepted pointer input suppresses browser defaults.
   * @returns {this}
   */
  Attach({ target, window: hostWindow = globalThis.window, document: hostDocument = hostWindow.document,
    mainWindow = null, getSize = () => ({ width: target.width, height: target.height }), preventDefault = true } = {})
  {
    this.Detach();
    if (!target) throw new TypeError("Input requires an explicit host target.");
    const adapter = mainWindow || new Tr2MainWindow();
    const callbacks = {
      onMouseDown: (_button, _x, _y, event) => this._Pointer("pointerdown", event),
      onMouseUp: (_button, _x, _y, event) => this._Pointer("pointerup", event),
      onMouseMove: (_x, _y, _dx, _dy, event) => this._Pointer("pointermove", event),
      onMouseWheel: (_delta, event) => this._Pointer("wheel", event),
      onKeyDown: (_key, _repeat, event) => this._Key("keydown", event),
      onKeyUp: (_key, event) => this._Key("keyup", event),
      onFocusChange: focused =>
      {
        if (!focused) this.Cancel("focus-lost");
      },
      onCompositionStart: () => this.Cancel("text-composition"),
      onPointerCancel: event =>
      {
        if (this._pointer === event.pointerId) this.Cancel("pointer-cancelled");
      }
    };
    for (const name of Object.keys(callbacks))
      if (adapter[name] !== null && adapter[name] !== undefined) throw new Error(`Input callback ${name} is already owned.`);
    this._attachment = { adapter, target, hostDocument, getSize, preventDefault, callbacks, owned: !mainWindow };
    for (const [name, callback] of Object.entries(callbacks)) adapter[name] = callback;
    if (!mainWindow) adapter.Attach({ target, window: hostWindow, document: hostDocument });
    return this;
  }

  /**
   * Unregisters only callbacks owned by this manager; borrowed hosts remain attached.
   */
  Detach()
  {
    this.Cancel("detached");
    const attachment = this._attachment;
    this._attachment = null;
    if (!attachment) return;
    for (const [name, callback] of Object.entries(attachment.callbacks))
      if (attachment.adapter[name] === callback) attachment.adapter[name] = null;
    if (attachment.owned) attachment.adapter.Detach();
  }

  /**
   * Adds an explicitly described consumer; higher priority receives unowned input first.
   * @param {object} options Options for this operation.
   * @param {Function} options.handle Receives each event and returns an input Result, possibly asynchronously.
   * @param {Function} options.cancel Cancels captured or pending interactions synchronously.
   * @param {Function|null} [options.preview=null] Synchronous keyboard-default policy.
   * @param {Function|null} [options.update=null] Receives bounded frame deltas in seconds.
   * @param {number} [options.priority=0] Higher priority receives unowned input first.
   * @returns {object}
   */
  Register({ handle, cancel, preview = null, update = null, priority = 0 })
  {
    if (typeof handle !== "function" || typeof cancel !== "function") throw new TypeError("Input consumers require handle and cancel callbacks.");
    if (preview !== null && typeof preview !== "function" || update !== null && typeof update !== "function")
      throw new TypeError("Input preview and frame update callbacks must be functions or null.");
    const consumer = { handle, cancel, preview, update, priority };
    this._consumers = [ ...this._consumers, consumer ].sort((a, b) => b.priority - a.priority);
    return consumer;
  }

  /**
   * Cancels capture before removing its consumer.
   * @param {object} consumer Registration handle returned by Register.
   */
  Unregister(consumer)
  {
    if (this._owner === consumer) this.Cancel("consumer-removed");
    else consumer.cancel("consumer-removed");
    const index = this._consumers.indexOf(consumer);
    if (index >= 0)
    {
      const consumers = this._consumers.slice();
      consumers.splice(index, 1);
      this._consumers = consumers;
    }
  }

  /**
   * Queues normalized host input; only adjacent pointer moves may be coalesced.
   * @param {object} event Normalized input event.
   */
  Enqueue(event)
  {
    const last = this._queue.at(-1);
    if (event.type === "pointermove" && last && last.type === "pointermove" && last.pointerId === event.pointerId)
    {
      this._queue[this._queue.length - 1] = { ...event, dx: last.dx + event.dx, dy: last.dy + event.dy };
      return;
    }
    if (event.type === "pointermove" && this._queue.length >= this.maxQueuedMoves) return;
    this._queue.push(event);
  }

  /**
   * Drains at the host's chosen frame boundary; asynchronous handle picks serialize input.
   * @param {number} [dt] Elapsed time in seconds.
   * @returns {Promise<void>} Completion of the operation.
   */
  Update(dt = 0)
  {
    if (this._pumping) return this._pumping;
    this._updateDt = Math.max(0, Math.min(dt, 0.05));
    if (this._queue.length === 0)
    {
      // Nothing to drain: the consumers update in a microtask, as they do after a drain.
      this._pumping = SETTLED;
      queueMicrotask(this._runUpdate);
      return SETTLED;
    }
    this._pumping = this._Drain().then(this._runUpdate, this._failUpdate);
    return this._pumping;
  }

  /**
   * Hands the frame delta to each consumer's update, the capture owner's alone while a pointer is captured.
   */
  _UpdateConsumers()
  {
    const consumers = this._consumers;
    for (let i = 0; i < consumers.length; i++)
    {
      const consumer = consumers[i];
      if (consumer.update && (!this._owner || this._owner === consumer)) consumer.update(this._updateDt);
    }
  }

  /**
   * Cancels pending and captured interactions synchronously, including an outstanding pick.
   * @param {string} [reason] Cancellation reason passed to consumers.
   */
  Cancel(reason = "cancelled")
  {
    this._generation++;
    this._queue.length = 0;
    this._owner = null;
    const pointer = this._pointer;
    this._pointer = null;
    this._lastPointer = null;
    const consumers = this._consumers;
    for (let i = 0; i < consumers.length; i++) consumers[i].cancel(reason);
    if (pointer === null || this._attachment === null) return;
    const { target } = this._attachment;
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
  }

  /**
   * Ends this object, once: its OnDestruct, then its destructors.
   *
   * Thin public entry; this class does not extend the graph root.
   *
   * @param {*} [options] Handed to OnDestruct unchanged.
   * @returns {boolean} True if it ran; false on a second call.
   */
  Destruct(options)
  {
    return BeClasses.graph.desMan._End(this, options);
  }

  /**
   * Releases host listeners and all registered consumers.
   *
   * Preserves this browser/wrapper owner's existing cleanup through graph lifetime dispatch.
   */
  OnDestruct()
  {
    this.Detach();
    this._consumers = [];
  }

  /**
   * The browser default/capture policy is synchronous; scene mutation stays queued.
   * @param {string} type Normalized input event kind.
   * @param {object} event Normalized input event.
   */
  _Pointer(type, event)
  {
    const { target, hostDocument, getSize, preventDefault } = this._attachment;
    if (hostDocument.hidden || event.defaultPrevented) return;
    if ((type === "pointerdown" || type === "wheel") && (event.ctrlKey || event.altKey || event.metaKey)) return;
    if (type === "wheel" && !target.contains(hostDocument.activeElement)) return;
    if (type !== "wheel" && this._pointer !== null && event.pointerId !== this._pointer) return;
    const bounds = target.getBoundingClientRect(), size = getSize();
    if (!bounds.width || !bounds.height || !size.width || !size.height) return;
    if (preventDefault) event.preventDefault();
    if (type === "pointerdown")
    {
      this._pointer = event.pointerId;
      target.setPointerCapture(event.pointerId);
      target.focus({ preventScroll: true });
    }
    const sx = size.width / bounds.width, sy = size.height / bounds.height;
    const previous = this._lastPointer;
    // A wheel event has no pointerId, so with no previous pointer `undefined === undefined` must not count as a match.
    const continuing = type !== "pointerdown" && previous !== null && previous.id === event.pointerId;
    const dx = continuing ? event.clientX - previous.x : 0;
    const dy = continuing ? event.clientY - previous.y : 0;
    if (type !== "wheel") this._lastPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    const wheel = (event.deltaY || 0) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
    this.Enqueue({ type, pointerId: event.pointerId, button: event.button, buttons: event.buttons,
      x: (event.clientX - bounds.left) * sx, y: (event.clientY - bounds.top) * sy,
      dx: dx * sx, dy: dy * sy, wheel, code: event.code,
      shift: !!event.shiftKey, ctrl: !!event.ctrlKey, alt: !!event.altKey, meta: !!event.metaKey });
    // A normal pointer-up is queued, not cancelled by the browser's automatic
    // lostpointercapture. Its consumer still receives every preceding move.
    if (type === "pointerup")
    {
      this._pointer = null;
      this._lastPointer = null;
      if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
    }
  }

  /**
   * Shortcuts only apply to the focused host and never intercept editable controls.
   * @param {string} type Normalized input event kind.
   * @param {object} event Normalized input event.
   */
  _Key(type, event)
  {
    const { target, hostDocument } = this._attachment;
    if (event.defaultPrevented || event.isComposing) return;
    if (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName || "")) return;
    if (!target.contains(hostDocument.activeElement)) return;
    if (type === "keydown" && event.code === "Escape")
    {
      event.preventDefault();
      this.Cancel("escape");
      return;
    }
    const normalized = { type, code: event.code, repeat: !!event.repeat, shift: !!event.shiftKey,
      ctrl: !!event.ctrlKey, alt: !!event.altKey, meta: !!event.metaKey };
    for (let i = 0; i < this._consumers.length; i++)
    {
      const consumer = this._consumers[i];
      if (consumer.preview && consumer.preview(normalized))
      {
        event.preventDefault();
        break;
      }
    }
    this.Enqueue(normalized);
  }

  /**
   * Capture is exclusive; stale asynchronous answers cannot reclaim it after cancellation.
   * @returns {Promise<void>} Completion of the operation.
   */
  async _Drain()
  {
    while (this._queue.length)
    {
      const event = this._queue.shift(), generation = this._generation;
      const pointerEvent = event.type.startsWith("pointer") || event.type === "wheel";
      const consumers = this._owner && pointerEvent ? [this._owner] : this._consumers;
      for (let i = 0; i < consumers.length; i++)
      {
        const consumer = consumers[i];
        if (!this._consumers.includes(consumer)) continue;
        let result;
        try
        {
          result = await consumer.handle(event);
        }
        catch (error)
        {
          this.Cancel("input-error");
          throw error;
        }
        if (generation !== this._generation || !this._consumers.includes(consumer)) break;
        if (result === TnyInputMan.Result.CAPTURE) this._owner = consumer;
        if (result === TnyInputMan.Result.RELEASE || event.type === "pointerup") this._owner = null;
        if (result >= TnyInputMan.Result.CONSUME || pointerEvent && this._owner) break;
      }
    }
  }

  /**
   * Stable identity for diagnostics and registration.
   * @type {string}
   */
  static className = "TnyInputMan";

  /**
   * Input dispatch results; values at CONSUME or above stop propagation.
   * @enum {number}
   */
  static Result = { PASS: 0, HANDLED: 1, CONSUME: 2, CAPTURE: 3, RELEASE: 4 };

}

meta.define(TnyInputMan, {
  name: "TnyInputMan",
});
