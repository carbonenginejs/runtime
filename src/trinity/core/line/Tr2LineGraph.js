import { ICcpStatisticsAccumulator } from "../../../blue/interfaces/ICcpStatisticsAccumulator.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2LineGraph.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { vec4 } from "#math/vec4";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";

/** A rolling sample history with named markers and running statistics, drawn as a line graph. */
@be.define({
  name: "Tr2LineGraph",
  // Tr2LineGraph.h:13-14: the C++ base list, in Carbon's order.
  inherit: [ ICcpStatisticsAccumulator, Tr2DeviceResource ],
  interfaces: [ ICcpStatisticsAccumulator ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "color", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "AddMarker", be.WRAP ],
    [ be.METHOD, "SetSize", be.WRAP ],
    [ be.METHOD, "GetStatsHistory", be.WRAP ]
  ]
})

export class Tr2LineGraph extends ICcpStatisticsAccumulator
{

  /** m_currentIx (unsigned int) @carbon */
  _currentIndex = 0;

  /** @carbon */
  _data = new Array(200).fill(0);

  /** @carbon */
  _markers = [];

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_color (Color) [READWRITE, PERSIST] */
  @type.color
  color = vec4.fromValues(1, 1, 1, 1);

  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2LineGraph.h:13-14).
  // Secondary-base methods are declared explicitly. Ours: Carbon's Tr2DeviceResource has no data
  // members (Tr2DeviceResource.h:27-63).

  /** Tr2DeviceResource: when set, the idle sweep skips this resource; only shared Trinity infrastructure sets it. */
  _neverPurge = false;

  /** Tr2DeviceResource: `NONE` or `PREPARED` (`Tr2DeviceResourceState`). */
  _state = Tr2DeviceResourceState.NONE;

  /** Tr2DeviceResource: the whole second of Blue frame time of the last use; an integer, so reads never box. */
  _stamp = 0;

  /** Tr2DeviceResource: moves on whenever this resource's registration stops being valid, so the old entry is dropped. */
  _generation = 0;

  /** Tr2DeviceResource: the generation of its entry in the registry, so it is registered once per generation. */
  _registeredGeneration = -1;

  /** Tr2DeviceResource: accumulated active-frame time (Blue ticks) before which a failed prepare is not tried again. */
  _retryAt = 0;

  /**
   * Carbon: Tr2LineGraph::GetName (Tr2LineGraph.cpp:323-326).
   *
   * @implemented
   * @returns {string} The graph's name.
   * @carbon
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Carbon: Tr2LineGraph::GetColor (Tr2LineGraph.cpp:313-316). Carbon returns a const
   * reference to m_color; JavaScript has no const reference, so the colour is copied into
   * the caller's vector.
   *
   * @adapted JavaScript has no const references: the colour is copied into the caller's vector
   * @param {vec4} out Receives the colour.
   * @returns {vec4} out
   * @carbon
   */
  GetColor(out)
  {
    return vec4.copy(out, this.color);
  }

  /**
   * Carbon: Tr2LineGraph::SetColor (Tr2LineGraph.cpp:318-321).
   *
   * @implemented
   * @param {vec4} val The colour to copy in.
   * @returns {void}
   * @carbon
   */
  SetColor(val)
  {
    vec4.copy(this.color, val);
  }

  /**
   * Carbon: Tr2LineGraph::OnPrepareResources (Tr2LineGraph.cpp:41-106), private, the
   * Tr2DeviceResource hook.
   *
   * Not implemented. It builds the line-list vertex buffer (Tr2BufferAL, WRITE_OFTEN), the
   * FLOAT32_2 POSITION vertex declaration handle (Tr2EffectStateManager), and the shared
   * line-graph effect with the lineGraphScale / lineGraphColor global variables
   * (LINEGRAPH_EFFECT_PATH); none of that device path is ported for this class, and
   * Tr2LineGraph is not registered as a Tr2DeviceResource.
   *
   * @notImplemented not yet ported: clears m_isPrepared; with no data sets m_primitiveCount to 0 and answers true;
   *   otherwise builds the FLOAT32_2 POSITION vertex declaration, the WRITE_OFTEN line-list vertex buffer of (size - 1)
   *   * 2 vertices and the shared line-graph effect with its lineGraphScale and lineGraphColor global variables, and
   *   sets m_isPrepared once the effect has a shader state interface
   * @returns {boolean} Never returns.
   * @carbon
   */
  _OnPrepareResources()
  {
    throw new Error("Tr2LineGraph._OnPrepareResources requires the unported line-graph vertex buffer, vertex declaration and effect path.");
  }

  /**
   * Carbon: Tr2LineGraph::ReleaseResources (Tr2LineGraph.cpp:108-114), the ITriDeviceResource hook.
   *
   * Not implemented: it drops the vertex buffer and declaration that OnPrepareResources
   * would have made (see _OnPrepareResources).
   *
   * @notImplemented not yet ported: drops the vertex buffer and declaration and clears m_isPrepared
   * @param {number} _storage A TriStorage value.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(_storage)
  {
    throw new Error("Tr2LineGraph.ReleaseResources requires the unported line-graph vertex buffer and declaration.");
  }

  /**
   * Carbon: Tr2LineGraph::Render (Tr2LineGraph.cpp:175-306).
   *
   * Not implemented. It needs _OnPrepareResources (see there), the buffer map/write of the
   * line vertices, Tr2Renderer::PrintfImmediate for the marker labels (unported), and the
   * effect's ApplyAllStateForPass / ApplyMaterialDataForPass with a line-list draw.
   *
   * @notImplemented not yet ported: prepares when not prepared and returns if that fails, writes the line vertices from
   *   the circular data while recording m_maxValue, prints the marker labels, sets the lineGraphScale and
   *   lineGraphColor variables and draws the line list with the line-graph effect
   * @param {number} _scale The vertical scale.
   * @param {object} _renderContext The Tr2RenderContext.
   * @returns {void}
   * @carbon
   */
  Render(_scale, _renderContext)
  {
    throw new Error("Tr2LineGraph.Render requires the unported line-graph device path and Tr2Renderer.PrintfImmediate.");
  }

  /**
   * Carbon method AddMarker (MAP_METHOD_AND_WRAP).
   *
   * @param {string} name The marker text, added at the current sample.
   * @implemented
   */
  AddMarker(name)
  {
    const last = this._markers.at(-1);
    if (last && last.index === this._currentIndex)
    {
      last.values.push(String(name));
      return;
    }
    this._markers.push({
      index: this._currentIndex,
      ticksLeft: this._data.length,
      values: [String(name)]
    });
  }

  /**
   * Carbon method GetStatsHistory (MAP_METHOD_AND_WRAP).
   *
   * @returns {Array<number>} The samples, oldest first.
   * @implemented
   */
  GetStatsHistory()
  {
    return this._data.slice(this._currentIndex).concat(this._data.slice(0, this._currentIndex));
  }

  /**
   * Carbon method SetSize (MAP_METHOD_AND_WRAP).
   *
   * @param {number} size How many samples to retain; truncated and at least 0. New samples are 0.
   * @notImplemented not yet ported: resets the vertex buffer to an empty one and clears m_isPrepared, neither of which
   *   this class holds. The body resizes the data with zeros and resets the current index as Carbon does, and coerces
   *   size to a non-negative integer where Carbon takes an unsigned int
   */
  SetSize(size)
  {
    const length = Math.max(0, Math.trunc(Number(size)) || 0);
    if (length < this._data.length)
    {
      this._data.length = length;
    }
    else
    {
      while (this._data.length < length) this._data.push(0);
    }
    this._currentIndex = 0;
  }

  /**
   * Adds a sample through Carbon's ICcpStatisticsAccumulator interface.
   *
   * @param {number} value The sample.
   * @returns {boolean} False when the history has no size.
   * @adapted
   * @carbon
   */
  Add(value)
  {
    if (!this._data.length) return false;
    for (let i = this._markers.length - 1; i >= 0; i--)
    {
      this._markers[i].ticksLeft--;
      if (!this._markers[i].ticksLeft) this._markers.splice(i, 1);
    }
    this._data[this._currentIndex] = Number(value);
    this._currentIndex = (this._currentIndex + 1) % this._data.length;
    return true;
  }

  /**
   * The number of samples the history retains.
   *
   * @returns {number} The history size.
   * @implemented
   * @carbon
   */
  GetSize()
  {
    return this._data.length;
  }

  /**
   * The largest sample currently in the history.
   *
   * @returns {number} The largest sample, or 0 when none is above 0.
   * @implemented
   * @carbon
   */
  GetMaxValue()
  {
    let maximum = 0;
    for (const value of this._data)
    {
      if (value > maximum) maximum = value;
    }
    return maximum;
  }


  /**
   * Carbon GetDescription (Tr2DeviceResource.h:33-38, TRINITYDEV): the resource's description
   * for device diagnostics.
   *
   * @adapted returned rather than written to an output string, as the other
   *   resource descriptions are (TriDebugResourceHelper.GetDescription).
   * @returns {string} "<Unknown>" unless a resource says otherwise.
   * @delegates Tr2DeviceResource#GetDescription
   */
  GetDescription()
  {
    return Tr2DeviceResource.prototype.GetDescription.call(this);
  }

  /**
   * Carbon PrepareResources (Tr2DeviceResource.cpp:21-33): creates the resource's device
   * objects through OnPrepareResources, but only while resource creation is
   * allowed - nothing is created in the middle of an attempted reset, and
   * that counts as success.
   *
   * @implemented
   * @returns {boolean} False when OnPrepareResources fails.
   * @delegates Tr2DeviceResource#PrepareResources
   */
  PrepareResources()
  {
    return Tr2DeviceResource.prototype.PrepareResources.call(this);
  }

  /**
   * Renews use and answers readiness, without preparing device objects.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {boolean} Whether device resources are prepared.
   * @delegates Tr2DeviceResource#IsGood
   */
  IsGood()
  {
    return Tr2DeviceResource.prototype.IsGood.call(this);
  }

  /**
   * Stamps use and registers for device-tick preparation; destroyed resources stay dead.
   *
   * Use-driven device residency; Carbon retains resources until destruction.
   * @returns {void}
   * @delegates Tr2DeviceResource#KeepAlive
   */
  KeepAlive()
  {
    return Tr2DeviceResource.prototype.KeepAlive.call(this);
  }
}

