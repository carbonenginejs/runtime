import { BlueList, IListNotify } from "#blue";

import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/SplineTunnelGroup.h
import { INotify } from "#exposure/interfaces/INotify";
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/SplineTunnelGroup.cpp
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { ITr2DebugRenderer2 } from "../../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { BLUELISTEVENT } from "#consts/blue";
import { TunnelGroupType } from "../enums.js";
import { SplineTunnel } from "./SplineTunnel.js";
import { SplineTunnelPoint } from "./SplineTunnelPoint.js";
import { Tr2CurveVector3 } from "../../../../curves/curve/Tr2CurveVector3.js";

const DEBUG_TRANSFORM = mat4.create();
const DEBUG_START = vec3.create();
const DEBUG_END = vec3.create();

/** SplineTunnelGroup (eve/child/behaviors) - generated from schema shapeHash da595535.... */
@be.define({
  name: "SplineTunnelGroup",
  // SplineTunnelGroup.h:61-63: the C++ base list, in Carbon's order.
  inherit: [ IListNotify, INotify ],
  interfaces: [ INotify ],
  members: [
    [ be.ATTR, "curveSets", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR_CHOOSER, "tunnelGroupType", be.READWRITE | be.PERSIST | be.NOTIFY | be.ENUM, "trinity.SplineTunnelGroup.TunnelGroupType" ],
    [ be.ATTR, "breakPoints", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "tunnelWidth", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "entrancePullSize", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "entrySize", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "createSplineTunnels", be.WRAP, "CreateSplineTunnels" ]
  ]
})
export class SplineTunnelGroup extends IListNotify
{
  /** @carbon */
  static TunnelGroupType = TunnelGroupType;

  /**
   * CPU spline tunnel records rebuilt from the authored curve sets.
   *
   * @carbon
   */
  tunnels = [];

  /**
   * m_tunnelGroupType (TunnelGroupType - enum TunnelGroupType) [READWRITE, PERSIST, NOTIFY, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Eve/SpaceObject/Children/Behaviors/SplineTunnelGroup_Blue.cpp:28); chooser SplineTunnelGroupTypeChooser (trinity/trinity/Eve/SpaceObject/Children/Behaviors/SplineTunnelGroup_Blue.cpp:8).
   */
  @type.int32
  @type.enum("trinity.SplineTunnelGroup.TunnelGroupType")
  tunnelGroupType = 2;

  /** m_curveSets (PTr2CurveVector3Vector) [READ, PERSIST, NOTIFY] */


  @type.list("Tr2CurveVector3")
  curveSets = new BlueList();

  /** m_numBreakPoints (int32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.int32
  breakPoints = 2;

  /** m_tunnelWidth (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  tunnelWidth = 15;

  /** m_entrancePullSize (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  entrancePullSize = 50;

  /** m_entrySize (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  entrySize = 20;

  // Owner callback into the system/behavior tunnel registry (Carbon
  // m_changeSystemTunnelRegistry) and its debug color.
  /** @carbon */
  _changeSystemTunnelRegistry = null;

  /** @carbon */
  _debugColor = 0xffffff00;

  /**
   * Carbon SplineTunnelGroup constructor (cpp:17).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.curveSets.SetNotify(this);
  }

  /**
   * Carbon SplineTunnelGroup::GetTunnelGroupType (cpp:24-27).
   *
   * @returns {number} The TunnelGroupType of the group.
   * @implemented
   * @carbon
   */
  GetTunnelGroupType()
  {
    return this.tunnelGroupType;
  }

  /**
   * Stores the owner's tunnel-registry callback and debug color, then
   * rebuilds the tunnels (Carbon SetSystemTunnelFunctionReferenceAndColor,
   * cpp:30-35).
   *
   * @implemented
   * @param {Function} callback
   * @param {number} color - debug color (retained for parity; debug rendering is omitted)
   * @carbon
   */
  SetSystemTunnelFunctionReferenceAndColor(callback, color = 0xffffff00)
  {
    this._changeSystemTunnelRegistry = callback;
    this._debugColor = color >>> 0;
    this.CreateSplineTunnels();
  }

  /**
   * Carbon's CreateSplineTunnels, exposed as "createSplineTunnels" (cpp:37-79): one tunnel per curve, sampled at
   * breakPoints + 2 evenly spaced times, each point facing the next; then the registry callback, when one is set.
   *
   * @returns {Array} The rebuilt tunnel records.
   * @adapted the tunnels are returned.
   */
  @meta.ui({
    icon: "far-bomb",
    placement: "TOOLBAR"
  })
  CreateSplineTunnels()
  {
    this.tunnels.length = 0;
    const breakPoints = this.GetNumBreakPoints();
    const curveSets = this.curveSets;
    for (let i = 0; i < curveSets.length; i++)
    {
      const curve = curveSets[i];
      const duration = curve.Length();
      const step = duration / (breakPoints + 1);
      const positions = [];
      for (let index = 0; index < breakPoints + 2; index++)
      {
        positions.push(curve.GetValue(index * step, vec3.create()));
      }

      const tunnel = new SplineTunnel();
      for (let index = 0; index < positions.length; index++)
      {
        const point = new SplineTunnelPoint();
        vec3.copy(point.pos, positions[index]);
        const previous = index === positions.length - 1 ? positions[index - 1] : positions[index];
        const next = index === positions.length - 1 ? positions[index] : positions[index + 1];
        vec3.subtract(point.rot, next, previous);
        tunnel.splinePoints.push(point);
      }
      tunnel.cylWidth = this.tunnelWidth;
      tunnel.pullSize = this.entrancePullSize;
      tunnel.pointOfNoReturnSize = this.entrySize;
      tunnel.tunnelGroupType = this.tunnelGroupType;
      this.tunnels.push(tunnel);
    }

    if (this._changeSystemTunnelRegistry)
    {
      this._changeSystemTunnelRegistry();
    }
    return this.tunnels;
  }

  /**
   * Carbon SplineTunnelGroup::OnListModified.
   *
   * @param {number} event BLUELISTEVENT bits describing the change.
   * @param {number} [_key] List key of the change; unused.
   * @param {number} [_key2] Second list key of the change; unused.
   * @param {*} [_value] The inserted or removed curve set; unused.
   * @param {BlueList|null} [list] The list that changed; only curveSets is handled.
   * @implemented
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, _value = null, list = null)
  {
    if (list !== this.curveSets) return;
    const maskedEvent = Number(event) & BLUELISTEVENT.BELIST_EVENTMASK;
    if ([BLUELISTEVENT.BELIST_INSERTED, BLUELISTEVENT.BELIST_REMOVED, BLUELISTEVENT.BELIST_LOADFINISHED].includes(maskedEvent))
    {
      this.CreateSplineTunnels();
    }
  }

  /**
   * Returns the tunnel records (Carbon GetTunnels, cpp:81-84).
   *
   * @returns {Array} The tunnel records.
   * @implemented
   * @carbon
   */
  GetTunnels()
  {
    return this.tunnels;
  }

  /**
   * Carbon SplineTunnelGroup::GetCurveSets (cpp:86-89).
   *
   * @returns {BlueList} The curve sets the tunnels are sampled from.
   * @implemented
   * @carbon
   */
  GetCurveSets()
  {
    return this.curveSets;
  }

  /**
   * Carbon SplineTunnelGroup::SetNumBreakPoints (cpp:91-94).
   *
   * @param {number} value The number of break points, stored as an integer.
   * @implemented
   * @carbon
   */
  SetNumBreakPoints(value)
  {
    this.breakPoints = Number(value) | 0;
  }

  /**
   * Carbon SplineTunnelGroup::GetNumBreakPoints (cpp:96-99).
   *
   * @returns {number} The number of break points, at least 0.
   * @implemented
   * @carbon
   */
  GetNumBreakPoints()
  {
    return Math.max(this.breakPoints, 0);
  }

  /**
   * Carbon SplineTunnelGroup::Initialize (cpp:104-107).
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    this.CreateSplineTunnels();
    return true;
  }

  /**
   * Carbon SplineTunnelGroup::OnModified (cpp:112-117): any property change
   * rebuilds the tunnels.
   *
   * @param {*} [_value] The changed member; unused, any change rebuilds the tunnels.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(_value = null)
  {
    this.CreateSplineTunnels();
    return true;
  }

  /**
   * Carbon SplineTunnelGroup::GetDebugOptions (cpp:143-146).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("SplineTunnels");
  }

  /**
   * Carbon SplineTunnelGroup::RenderDebugInfo (cpp:148-168): every tunnel's
   * shape - pull and point-of-no-return spheres at its first spline point, a
   * marker sphere at point GetNumBreakPoints() + 1, and a cylWidth sphere and
   * cylinder along each point's direction vector.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} parentWorldLocation Places the tunnel geometry in world space.
   * @carbon
   */
  RenderDebugInfo(renderer, parentWorldLocation)
  {
    const { Wireframe } = ITr2DebugRenderer2.Effect;
    const tunnels = this.tunnels;
    for (let i = 0; i < tunnels.length; i++)
    {
      const tunnel = tunnels[i];
      // Carbon (row-vector): TranslationMatrix(pos) * parentWorldLocation.
      mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, tunnel.splinePoints[0].pos);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, tunnel.pullSize, 6, Wireframe, Tr2DebugColor.create__Uint32(0xff551111));
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, tunnel.pointOfNoReturnSize, 6, Wireframe, Tr2DebugColor.create__Uint32(0xff551111));

      mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, tunnel.splinePoints[this.GetNumBreakPoints() + 1].pos);
      renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, 5, 6, Wireframe, Tr2DebugColor.create__Uint32(0xff335555));

      const splinePoints = tunnel.splinePoints;
      for (let j = 0; j < splinePoints.length; j++)
      {
        const point = splinePoints[j];
        mat4.translate(DEBUG_TRANSFORM, parentWorldLocation, point.pos);
        renderer.DrawSphere__TransformRadius(Tr2DebugObjectReference.create__Object(this), DEBUG_TRANSFORM, tunnel.cylWidth, 6, Wireframe, Tr2DebugColor.create__Uint32(0xff555555));

        vec3.add(DEBUG_END, point.pos, point.rot);
        vec3.transformMat4(DEBUG_START, point.pos, parentWorldLocation);
        vec3.transformMat4(DEBUG_END, DEBUG_END, parentWorldLocation);
        renderer.DrawCylinder__Caps(Tr2DebugObjectReference.create__Object(this), DEBUG_START, DEBUG_END, tunnel.cylWidth, 8, Wireframe, Tr2DebugColor.create__Uint32(this._debugColor));
      }
    }
  }

}

// Exact native Blue exposure: only these identities participate in loading.
