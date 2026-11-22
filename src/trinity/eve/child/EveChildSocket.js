import { CjsGraph } from "../../../global/graph/CjsGraph.js";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "#interfaces/ITr2DebugRenderable";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.h
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "../../../blue/exposure/INotify.js";
import { IInitialize } from "../../../blue/exposure/IInitialize.js";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IsMatch, blue, BlueList } from "#blue";
import * as CcpLog from "../../../global/logging/ccpLog.js";
import { EveChildPlug } from "./EveChildPlug.js";
import { type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { quat } from "#math/quat";
import { EveChildTransform } from "./EveChildTransform.js";
import { EveSocketParameterString } from "../socket/EveSocketParameterString.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { IEveSocketParameter } from "../socket/IEveSocketParameter.js";

/** A named attachment point on a ship that resolves and hot-reloads a plugged-in child resource, forwarding controller and registration calls to it. */
@be.define({
  name: "EveChildSocket",
  // EveChildSocket.h:21: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "resPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "plug", be.READ ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "Rebind", be.WRAP, "BindParameters" ],
    [ be.METHOD, "Reload", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ]
  ]
})
// EveChildSocket.h:21-31 after EveSpaceObjectChild and EveChildTransform (the extends chain), in Carbon's order.
export class EveChildSocket extends EveChildTransform
{
  /**
   * Detaches the plug's parent and owner pointers.
   * Carbon: ~EveChildSocket (trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.cpp:23-26).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.UnregisterChild(this.plug);
  }


  /** m_translation (Vector3) [READWRITE, PERSIST] - EveChildSocket_Blue.cpp:28 */

  @type.vec3
  translation = vec3.create();

  /** m_rotation (Quaternion) [READWRITE, PERSIST] - EveChildSocket_Blue.cpp:29 */

  @type.quat
  rotation = quat.create();

  /** m_scaling (Vector3) [READWRITE, PERSIST] - EveChildSocket_Blue.cpp:30 */

  @type.vec3
  scaling = vec3.fromValues(1, 1, 1);

  /** m_localTransform (Matrix) [READWRITE, PERSIST] (EveChildSocket_Blue.cpp:31) */

  @type.mat4
  localTransform = mat4.create();

  /** Identifies the current asynchronous native LoadObject translation. */
  _loadRequest = 0;

  /** Calls made during loading, replayed after binding in their original order. */
  _pendingPlugCalls = null;

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_parameters (PIEveSocketParameterVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSocketParameter")
  parameters = new BlueList(IEveSocketParameter);

  /** m_plugResPath (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.path("object")
  resPath = "";

  /** m_plug (EveChildPlugPtr) [READ] */
  @type.object.ref("EveChildPlug")
  plug = null;

  /**
   * Carbon EveChildSocket.cpp:431-437 forwards an event. Adapted: retain calls
   * made while the synchronous native load is pending in JavaScript.
   *
   * @adapted
   */
  HandleControllerEvent(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.HandleControllerEvent(name));
    else this.plug?.HandleControllerEvent(name);
  }

  /**
   * Carbon BindParameters (EveChildSocket.cpp:146-178), exposed as Rebind by
   * EveChildSocket_Blue.cpp:67-72. Adapted: the existing partial port creates
   * string bindings only; already-authored parameter classes bind directly.
   *
   * @adapted
   */
  BindParameters()
  {
    if (!this.plug) return false;
    for (const parameter of this.parameters) parameter.ClearBindings();
    for (const external of this.plug.externalParameters ?? [])
    {
      let bound = this.parameters.some(parameter => parameter.BindToExternalParameter(external));
      if (!bound && typeof external.GetValue() === "string")
      {
        const parameter = new EveSocketParameterString();
        parameter.SetName(external.GetName());
        bound = parameter.BindToExternalParameter(external);
        if (bound)
        {
          parameter.SetValueToDefault();
          this.parameters.push(parameter);
        }
      }
    }
    return true;
  }

  /**
   * Blue-exposed alias for Carbon BindParameters (EveChildSocket_Blue.cpp:67).
   *
   * @implemented
   */
  Rebind()
  {
    this.BindParameters();
  }

  /**
   * Carbon EveChildSocket.cpp:174-183 propagates each bound parameter.
   *
   * @implemented
   * @carbon
   */

  Propogate()
  {
    if (this.plug) for (const parameter of this.parameters) parameter.Propagate();
  }

  /**
   * Carbon Initialize (cpp:185-191) always succeeds. Adapted: binding,
   * propagation, and deferred forwarding follow asynchronous LoadChild.
   *
   * @adapted
   * @carbon
   */

  Initialize()
  {
    const operation = this.LoadChild();
    const request = this._loadRequest;
    operation.then(loaded =>
    {
      if (request !== this._loadRequest) return;
      this.BindParameters();
      this.Propogate();
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded) for (const call of pending) call(this.plug);
    });
    return true;
  }

  /**
   * Carbon EveChildSocket.cpp:28-31 returns the authored plug path.
   *
   * @implemented
   * @carbon
   */

  GetPlugResPath()
  {
    return this.resPath;
  }

  /**
   * Carbon cpp:33-40 reloads only a changed path, without binding parameters.
   *
   * @adapted forward calls made during the asynchronous load after arrival;
   *   unlike Initialize, this setter does not bind or propagate parameters.
   * @carbon
   */

  SetPlugResPath(path)
  {
    if (this.resPath === path) return;
    this.resPath = path;
    const operation = this.LoadChild();
    const request = this._loadRequest;
    operation.then(loaded =>
    {
      if (request !== this._loadRequest) return;
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded) for (const call of pending) call(this.plug);
    });
  }

  /**
   * Carbon EveChildSocket.cpp:42-45 reloads by initializing again.
   *
   * @implemented
   */
  Reload()
  {
    this.Initialize();
  }

  /**
   * Carbon EveChildSocket.cpp:194-206 reacts to path and display changes.
   *
   * @implemented
   * @carbon
   */

  OnModified(propertyName = null)
  {
    if (IsMatch(propertyName, "resPath")) this.Initialize();
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Carbon EveChildSocket.cpp:479-497 replaces its plug through typed LoadObject.
   *
   * @adapted LoadObject is asynchronous in JS. Discard superseded completions,
   *   let the caller finish native binding and deferred forwarding. The promise
   *   resolves to the native success boolean; failure logs and leaves no plug.
   * @carbon
   */

  async LoadChild()
  {
    const request = ++this._loadRequest;
    const path = this.resPath;
    this.UnRegisterComponents();
    this.UnregisterChild(this.plug);
    this.plug = null;
    this._pendingPlugCalls = [];
    const channel = CcpLog.GetModuleChannel("trinity");
    CcpLog.CCP_LOG_CH(channel, "Loading child red file %s", path);
    let object = null;
    try
    {
      if (path) object = await blue.resMan.LoadObject(path);
    }
    catch
    {
      // Native typed loading also returns null on resource failure.
    }
    if (request !== this._loadRequest) return false;
    const plug = CjsGraph.cast(object, EveChildPlug);
    if (!plug)
    {
      this._pendingPlugCalls = null;
      CcpLog.CCP_LOGERR_CH(channel, "Red file %s is invalid or not an Eve Child type.", path);
      return false;
    }
    this.plug = plug;
    this.RegisterChild(plug);
    this.RegisterComponents();
    return true;
  }

  /**
   * Propagates the owning space object to the loaded plug.
   *
   * @implemented
   * @carbon
   */

  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    super.SetOwner(owner);
    if (this.plug) this.plug.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag to the loaded plug.
   *
   * @implemented
   * @carbon
   */

  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    super.SetPartTag(next);
    if (this.plug) this.plug.SetPartTag(next);
  }

  /**
   * Carbon cpp:423-429 forwards a variable. Adapted: replay calls made during
   * asynchronous loading after the plug has been registered and bound.
   *
   * @adapted
   */
  SetControllerVariable(name, value)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.SetControllerVariable(name, value));
    else this.plug?.SetControllerVariable(name, value);
  }

  /**
   * Carbon cpp:447-453 starts the plug controllers. Adapted: defer starts made
   * during loading until the native registration/binding order is complete.
   *
   * @adapted
   */
  StartControllers()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StartControllers());
    else this.plug?.StartControllers();
  }

  /**
   * Carbon cpp:344-350 forwards to the plug. Adapted: queued while the plug is
   * still loading, as SetControllerVariable is.
   *
   * @adapted
   * @carbon
   */

  PlayAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayAllCurveSets());
    else if (this.plug) this.plug.PlayAllCurveSets();
  }

  /**
   * Carbon cpp:352-358 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  StopAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopAllCurveSets());
    else if (this.plug) this.plug.StopAllCurveSets();
  }

  /**
   * Carbon cpp:360-366 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  PlayCurveSet(name, rangeName = "")
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayCurveSet(name, rangeName));
    else if (this.plug) this.plug.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon cpp:368-374 forwards to the plug. Adapted: queued while loading.
   *
   * @adapted
   * @carbon
   */

  StopCurveSet(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopCurveSet(name));
    else if (this.plug) this.plug.StopCurveSet(name);
  }

  /**
   * Carbon cpp:376-382 forwards a sample to the plug; while it loads there is no plug and the sample is dropped.
   *
   * @implemented
   * @carbon
   */

  UpdateCurveSet(name, time)
  {
    if (this.plug) this.plug.UpdateCurveSet(name, time);
  }

  /**
   * Carbon cpp:384-391: the plug's duration, 0 without one.
   *
   * @implemented
   * @carbon
   */

  GetCurveSetDuration(name)
  {
    return this.plug ? this.plug.GetCurveSetDuration(name) : 0;
  }

  /**
   * Carbon cpp:393-400: the plug's range duration, 0 without one.
   *
   * @implemented
   * @carbon
   */

  GetRangeDuration(name, rangeName)
  {
    return this.plug ? this.plug.GetRangeDuration(name, rangeName) : 0;
  }

  /**
   * Carbon EveChildSocket::RegisterComponents (cpp:212-221): forward-only to
   * the plug. Gate IsInRegistry() && plug && m_display.
   *
   * @implemented
   * @carbon
   */

  RegisterComponents()
  {
    if (this.IsInRegistry() && this.plug !== null && this.display)
    {
      this.plug.Register(this.GetComponentRegistry());
    }
  }

  /**
   * Carbon EveChildSocket::UnRegisterComponents (cpp:227-236): forwards to
   * the plug; no display re-check.
   *
   * @implemented
   * @carbon
   */

  UnRegisterComponents()
  {
    if (this.IsInRegistry() && this.plug)
    {
      this.plug.UnRegister(this.GetComponentRegistry());
    }
  }


  /**
   * Carbon GetEffectChildByName (EveChildSocket.cpp:239-246): asks the plug.
   *
   * @implemented
   * @carbon
   */

  GetEffectChildByName(name)
  {
    if (this.plug) return this.plug.GetEffectChildByName(name);
    return null;
  }

  /**
   * Carbon AddToEffectChildrenList (EveChildSocket.cpp:248-250): does nothing.
   *
   * @implemented
   * @carbon
   */

  AddToEffectChildrenList(_child)
  {
  }

  /**
   * Carbon RemoveFromEffectChildrenList (EveChildSocket.cpp:252-254): does nothing.
   *
   * @implemented
   * @carbon
   */

  RemoveFromEffectChildrenList(_child)
  {
  }
  /**
   * Carbon EveChildSocket::SetShaderOption (cpp:402-408): forwards to the plug.
   *
   * @implemented
   * @param {string} name
   * @param {string} value
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.plug)
    {
      return this.plug.SetShaderOption(name, value);
    }
  }

  /**
   * Carbon EveChildSocket::GetDebugOptions (cpp:455-465): the plug's options.
   *
   * @implemented
   * @param {Set<string>} options
   * @carbon
   */
  GetDebugOptions(options)
  {
    if (!this.plug)
    {
      return;
    }
    const renderable = CjsGraph.cast(this.plug, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.GetDebugOptions(options);
    }
  }

  /**
   * Carbon EveChildSocket::RenderDebugInfo (cpp:467-477): the plug draws,
   * unless the socket is hidden or empty.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @carbon
   */
  RenderDebugInfo(renderer)
  {
    if (!this.display || !this.plug)
    {
      return;
    }
    const renderable = CjsGraph.cast(this.plug, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.RenderDebugInfo(renderer);
    }
  }

  /**
   * Carbon EveChildSocket::FindSoundEmitter (cpp:499-506): the plug's emitter.
   *
   * @implemented
   * @carbon
   */

  FindSoundEmitter(name)
  {
    if (this.plug)
    {
      return this.plug.FindSoundEmitter(name);
    }
    return null;
  }

}

// EveChildSocket_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
