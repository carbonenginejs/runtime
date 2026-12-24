import { ICcpStatisticsAccumulator } from "../../../blue/interfaces/ICcpStatisticsAccumulator.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Tr2LineGraph.h
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { vec4 } from "#math/vec4";
import { color as colorMath } from "#math/color";
import { Failed, Tr2BufferAL } from "#trinityal";
import { Topology, Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Tr2DeviceResource } from "../device/Tr2DeviceResource.js";
import { Tr2DeviceResourceState } from "../device/deviceResourceState.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { Tr2VertexDefinition } from "../vertex/Tr2VertexDefinition/index.js";
import { Tr2VariableStore } from "../variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../generated/trinityCore/enums.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../context/Tr2RenderContext.js";
import { Tr2Renderer } from "../Tr2Renderer.js";
import { TriDebugFontStyle } from "../TriDebugTextRenderer.js";

/** LINEGRAPH_EFFECT_PATH (Tr2LineGraph.cpp:19). */
const LINEGRAPH_EFFECT_PATH = "res:/Graphics/Effect/Utility/LineGraph.fx";

/** sizeof( LineGraphVertex ): one Vector2 position (cpp:10-13). */
const VERTEX_STRIDE = 8;

/** s_lineGraphEffect (cpp:15): the effect every graph draws with, made by the first prepare. */
let lineGraphEffect = null;

/** s_lineGraphScale (cpp:16): the global lineGraphScale variable. */
let lineGraphScale = null;

/** s_lineGraphColor (cpp:17): the global lineGraphColor variable. */
let lineGraphColor = null;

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

  /** m_primitiveCount (unsigned int): the line list's lines, one fewer than the samples. @carbon */
  _primitiveCount = 0;

  /** m_isPrepared (bool) @carbon */
  _isPrepared = false;

  /** m_maxValue (float): the largest sample the last Render drew. @carbon */
  _maxValue = 0;

  /** m_vertexBuffer (Tr2BufferAL): the line list's two positions per line. @carbon */
  _vertexBuffer = new Tr2BufferAL();

  /** m_vertexDeclaration: UNINITIALIZED_DECLARATION until the first prepare. @carbon */
  _vertexDeclaration = Tr2EffectStateManager.Unknown;

  /** Ours: the positions Render writes before copying them into the mapping, which hands out bytes. */
  _vertices = new Float32Array(0); // alloc: empty until the first Render sizes it

  /** Ours: `_vertices` as bytes, for the copy. */
  _vertexBytes = new Uint8Array(0); // alloc: empty until the first Render sizes it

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
   * Carbon: Tr2LineGraph::OnPrepareResources (Tr2LineGraph.cpp:41-106), private, the Tr2DeviceResource hook: the
   * FLOAT32_2 POSITION vertex declaration, the WRITE_OFTEN line-list vertex buffer of (size - 1) * 2 positions, and the
   * shared line-graph effect with its lineGraphScale and lineGraphColor global variables; prepared once the effect has
   * a shader state interface.
   *
   * @implemented
   * @returns {boolean} False when the vertex declaration cannot be made, otherwise true, prepared or not.
   * @carbon
   */
  _OnPrepareResources()
  {
    this._isPrepared = false;

    if (this._data.length === 0)
    {
      this._primitiveCount = 0;
      return true;
    }

    if (this._vertexDeclaration === Tr2EffectStateManager.Unknown)
    {
      const vd = new Tr2VertexDefinition();
      vd.Add("FLOAT32_2", "POSITION");
      this._vertexDeclaration = Tr2EffectStateManager.getVertexDeclarationHandle(vd);
      if (this._vertexDeclaration === Tr2EffectStateManager.Unknown)
      {
        return false;
      }
    }

    if (!this._vertexBuffer.IsValid())
    {
      this._primitiveCount = this._data.length - 1;

      // Data sets are rendered as line lists, rather than strips, to allow one draw call for all data sets.
      const vbSize = this._primitiveCount * 2 * VERTEX_STRIDE;
      if (vbSize)
      {
        const renderContext = Tr2RenderContext_GetMainThreadRenderContext();
        const created = this._vertexBuffer.Create__Stride(1, vbSize, Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN, null,
          renderContext);
        if (Failed(created))
        {
          return true;
        }
      }
    }

    if (lineGraphEffect === null)
    {
      const store = Tr2VariableStore.globalStore();
      lineGraphScale = store.RegisterVariableInternal("lineGraphScale", TriVariableContentType.TRIVARIABLE_FLOAT, 1);
      const white = vec4.fromValues(1, 1, 1, 1); // alloc: once, with the shared effect
      lineGraphColor = store.RegisterVariableInternal("lineGraphColor", TriVariableContentType.TRIVARIABLE_COLOR, white);

      lineGraphEffect = new Tr2Effect();
      lineGraphEffect.SetEffectPathName(LINEGRAPH_EFFECT_PATH);
    }

    if (!this._vertexBuffer.IsValid() || this._vertexDeclaration === Tr2EffectStateManager.Unknown
      || lineGraphEffect === null)
    {
      return true;
    }

    const effectRes = lineGraphEffect.GetShaderStateInterface();
    if (!effectRes)
    {
      return true;
    }

    this._isPrepared = true;
    return true;
  }

  /**
   * Carbon: Tr2LineGraph::ReleaseResources (Tr2LineGraph.cpp:108-114), the ITriDeviceResource hook: drops the vertex
   * buffer and declaration and clears m_isPrepared.
   *
   * @adapted JavaScript has no destructors: the buffer is destroyed where Carbon assigns an empty one
   * @param {number} _storage A TriStorage value; unused, as in Carbon.
   * @returns {void}
   * @carbon
   */
  ReleaseResources(_storage)
  {
    this._vertexBuffer.Destroy();
    this._vertexDeclaration = Tr2EffectStateManager.Unknown;

    this._isPrepared = false;
  }

  /**
   * Carbon: Tr2LineGraph::Render (Tr2LineGraph.cpp:175-306): prepares when not prepared and returns if that fails,
   * writes the line list from the circular data while recording m_maxValue, prints the marker labels, sets the
   * lineGraphScale and lineGraphColor variables and draws the line list with the line-graph effect.
   *
   * @adapted the mapping hands out bytes, so the positions are written to a retained Float32Array and copied in
   * @param {number} scale The vertical scale.
   * @param {object} renderContext The Tr2RenderContext.
   * @returns {void}
   * @carbon
   */
  Render(scale, renderContext)
  {
    if (this._isPrepared && (lineGraphEffect === null || !lineGraphEffect.GetShaderStateInterface()))
    {
      this._isPrepared = false;
    }

    if (!this._isPrepared)
    {
      this.PrepareResources();

      if (!this._isPrepared)
      {
        return;
      }
    }

    const mapped = this._vertexBuffer.MapForWriting(renderContext);
    if (Failed(mapped.result))
    {
      return;
    }

    if (this._vertices.length !== this._primitiveCount * 4)
    {
      this._vertices = new Float32Array(this._primitiveCount * 4); // alloc: retained staging, resized only with the data
      this._vertexBytes = new Uint8Array(this._vertices.buffer); // alloc: the staging's bytes, made with it
    }
    const verts = this._vertices;
    let v = 0;

    const data = this._data;
    const count = data.length;

    const step = Math.fround(2 / (count - 1));

    let x = -1;

    this._maxValue = 0;

    // Data is stored in a circular buffer - start at the oldest one,
    // where the current index is and the next item would go.
    let p = this._currentIndex;
    for (let i = this._currentIndex; i < count - 1; ++i)
    {
      if (data[p] > this._maxValue)
      {
        this._maxValue = data[p];
      }

      verts[v++] = x;
      verts[v++] = data[p];

      verts[v++] = x + step;
      verts[v++] = data[p + 1];

      ++p;
      x = Math.fround(x + step);
    }

    // Then take the ones from the start of the buffer up the current index.
    if (this._currentIndex > 0)
    {
      verts[v++] = x;
      verts[v++] = data[p];

      p = 0;
      verts[v++] = x + step;
      verts[v++] = data[p];

      // Don't increment p - it was set to what would have been p+1 in the loop.
      x = Math.fround(x + step);

      for (let i = 0; i < this._currentIndex - 1; ++i)
      {
        if (data[p] > this._maxValue)
        {
          this._maxValue = data[p];
        }

        verts[v++] = x;
        verts[v++] = data[p];

        verts[v++] = x + step;
        verts[v++] = data[p + 1];

        ++p;
        x = Math.fround(x + step);
      }
    }

    mapped.data.set(this._vertexBytes);
    this._vertexBuffer.UnmapForWriting(renderContext);

    if (this._markers.length > 0)
    {
      const viewport = renderContext.GetViewport();

      const yiTop = Math.trunc(Math.fround(Math.fround(0.1) * viewport.height));
      const yiBottom = Math.trunc(Math.fround(Math.fround(0.95) * viewport.height));
      let yi = yiTop;

      const color = colorMath.toARGB(this.color);
      const markers = this._markers;
      for (let i = 0; i < markers.length; i++)
      {
        const marker = markers[i];
        const markerX = Math.fround(-1 + Math.fround(marker.ticksLeft * step));

        const xi = Math.trunc(Math.fround(Math.fround(Math.fround(markerX + 1) * 0.5) * viewport.width));
        const values = marker.values;
        for (let j = 0; j < values.length; j++)
        {
          const value = values[j];
          // Bug (Tr2LineGraph.cpp:285; Carbon known defect CE-452): the marker text is the printf format, as CE-431's is;
          // a conversion in it throws for want of an argument, where Carbon's reads past its va_list.
          Tr2Renderer.printfImmediate__XY(renderContext, xi, yi, color, TriDebugFontStyle.TRI_DFS_LEFT, value);
          yi += 10;

          if (yi > yiBottom)
          {
            yi = yiTop;
          }
        }
      }
    }

    const effectRes = lineGraphEffect.GetShaderStateInterface();
    lineGraphScale.SetValue(scale);
    lineGraphColor.SetValue(this.color);

    effectRes.ApplyAllStateForPass(0, 0, renderContext);
    lineGraphEffect.ApplyMaterialDataForPass(0, 0, renderContext);

    const esm = renderContext.GetEffectStateManager();
    esm.ApplyVertexDeclaration(this._vertexDeclaration);
    esm.ApplyStreamSource(0, this._vertexBuffer, 0, VERTEX_STRIDE);
    renderContext.SetTopology(Topology.TOP_LINES);
    renderContext.DrawPrimitive(0, this._primitiveCount);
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
   * @adapted coerces size to a non-negative integer where Carbon takes an unsigned int, and destroys the vertex buffer
   *   where Carbon assigns an empty one, as JavaScript has no destructors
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

    // Vertex buffer must reflect new data set size
    this._vertexBuffer.Destroy();
    this._isPrepared = false;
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
   * Carbon: Tr2LineGraph::GetMaxValue (Tr2LineGraph.cpp:328-331): the largest sample the last Render drew.
   *
   * @returns {number} m_maxValue.
   * @implemented
   * @carbon
   */
  GetMaxValue()
  {
    return this._maxValue;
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

