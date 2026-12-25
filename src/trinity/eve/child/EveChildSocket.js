import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2DebugRenderable } from "../../../blue/interfaces/ITr2DebugRenderable.js";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.h
import { IShaderConfigurer } from "../../shader/IShaderConfigurer.js";
import { EveEntity } from "../EveEntity.js";
import { ITr2SoundEmitterOwner } from "../ITr2SoundEmitterOwner.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { IsMatch, blue, BlueList } from "#blue";
import * as CcpLog from "#logging";
import { EveChildPlug } from "./EveChildPlug.js";
import { meta, type } from "#schema";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { VARTYPE } from "#consts/blue";
import { EveChildTransform } from "./EveChildTransform.js";
import { EveSocketParameterBool } from "../socket/EveSocketParameterBool.js";
import { EveSocketParameterInt } from "../socket/EveSocketParameterInt.js";
import { EveSocketParameterFloat } from "../socket/EveSocketParameterFloat.js";
import { EveSocketParameterVector2 } from "../socket/EveSocketParameterVector2.js";
import { EveSocketParameterVector3 } from "../socket/EveSocketParameterVector3.js";
import { EveSocketParameterVector4 } from "../socket/EveSocketParameterVector4.js";
import { EveSocketParameterColor } from "../socket/EveSocketParameterColor.js";
import { EveSocketParameterFilePath } from "../socket/EveSocketParameterFilePath.js";
import { EveSocketParameterString } from "../socket/EveSocketParameterString.js";
import { IEveEffectChildrenOwner } from "./IEveEffectChildrenOwner.js";
import { IEveSocketParameter } from "../socket/IEveSocketParameter.js";
import { EveChildUpdateParams } from "../EveChildUpdateParams.js";
import { BoundingSphereQuery } from "../../generated/eve/enums.js";

/** A named attachment point on a ship that resolves and hot-reloads a plugged-in child resource, forwarding controller and registration calls to it. */
@be.define({
  name: "EveChildSocket",
  // A fresh copy of resPath, loaded by this socket alone (EveChildSocket.cpp:486; BlueResMan.cpp:766-775).
  boundaries: [
    "plug"
  ],
  // EveChildSocket.h:21-31: the C++ base list, in Carbon's order.
  inherit: [ EveSpaceObjectChild, EveChildTransform, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, ITr2DebugRenderable, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  // EveChildSocket_Blue.cpp:11-76, in Carbon's order.
  interfaces: [ EveSpaceObjectChild, IEveSpaceObjectChild, ITr2CurveSetOwner, IInitialize, INotify, IEveEffectChildrenOwner, IShaderConfigurer, ITr2SoundEmitterOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "resPath", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "plug", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "SetControllerVariable", be.WRAP ],
    [ be.METHOD, "HandleControllerEvent", be.WRAP ],
    [ be.METHOD, "StartControllers", be.WRAP ],
    [ be.METHOD, "Reload", be.WRAP ],
    [ be.METHOD, "Rebind", be.WRAP, "BindParameters" ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
@meta.ui({
  icon: "blender-phone",
  iconColor: [ 123, 28, 212 ]
})
export class EveChildSocket extends EveSpaceObjectChild
{
  // Inherited from EveChildTransform (trinity/trinity/Eve/SpaceObject/Children/EveChildTransform.h:20-33)
  /** @carbon */
  translation = vec3.create();

  /** @carbon */
  scaling = vec3.fromValues(1, 1, 1);

  /** @carbon */
  rotation = quat.create();

  /** @carbon */
  localTransform = mat4.create();

  /** @carbon */
  worldTransform = mat4.create();

  /** @carbon */
  staticTransform = false;

  /** @carbon */
  useSRT = true;

  /** @carbon */
  useStaticRotation = false;

  /** @carbon */
  useStaticScale = false;

  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * Detaches the plug's parent and owner pointers.
   * Carbon: ~EveChildSocket (trinity/trinity/Eve/SpaceObject/Children/EveChildSocket.cpp:23-26).
   * @adapted also cancels a load still in flight; Carbon's synchronous LoadObject cannot outlive the socket.
   * @returns {void}
   */
  _Destructor()
  {
    this.CancelPendingLoad();
    this.UnregisterChild(this.plug);
  }

  /** The current load, as BlueAsyncRes's m_loadCbId; a completion holding an older number is stale. */
  _loadCbId = 0;

  /**
   * Ours: the calls made while the plug loads, in order, made once it has joined and is bound; null when none is loading.
   * Carbon's load returns before anyone can call the socket, ours does not.
   */
  _pendingPlugCalls = null;

  /** m_display (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  display = true;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /** m_parameters (PIEveSocketParameterVector) [READ, PERSIST, NOTIFY] */


  @type.list("IEveSocketParameter")
  parameters = new BlueList();

  /** m_plugResPath (std::string) [READWRITE, PERSIST, NOTIFY] */


  @type.path("object")
  resPath = "";

  /** m_plug (EveChildPlugPtr) [READ] */
  @type.object.ref("EveChildPlug")
  @meta.ui({
    hidden: true
  })
  plug = null;

  /**
   * Scratch for Carbon's local `newParams` (cpp:313, 328), the by-value copy of the caller's params handed to the
   * plug. Per instance, not class scratch: a plug can hold another socket, whose update runs inside this one's.
   */
  _newParams = new EveChildUpdateParams();

  /**
   * Carbon EveChildSocket.cpp:431-437 forwards an event.
   *
   * @param {string} name Controller event name, passed to the plug; queued while it loads.
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  HandleControllerEvent(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.HandleControllerEvent(name));
    else if (this.plug !== null) this.plug.HandleControllerEvent(name);
  }

  /**
   * Whether the string holds the term, compared in lower case. Only the string is lowered; Carbon's callers pass a
   * lower-case term.
   * Carbon: Contains (EveChildSocket.cpp:47-51). Carbon's is a file-scope free function (cpp:47), not a member and
   * declared in no header; it becomes a static here.
   *
   * @implemented
   * @param {string} str The text to search.
   * @param {string} term The term to find.
   * @returns {boolean} Whether the lowered text contains the term.
   * @carbon
   */
  static contains(str, term)
  {
    return str.toLowerCase().includes(term);
  }

  /**
   * Carbon EveChildSocket::AddParameterForExternal (cpp:53-140): makes a socket parameter whose type matches the
   * external parameter's destination member, names it after the external parameter, binds it, takes the destination's
   * current value as its own and appends it. A four-float member whose name contains "color" gets a colour parameter,
   * a string member whose name contains "path" a file path parameter. An unbound external parameter, or a member type
   * no socket parameter handles, logs a warning and adds nothing.
   *
   * @implemented
   * @param {Tr2ExternalParameter} externalParam The plug's external parameter.
   * @returns {boolean} Whether a parameter was added.
   * @carbon
   */
  AddParameterForExternal(externalParam)
  {
    const channel = CcpLog.GetModuleChannel("trinity");
    const destination = externalParam.GetDestinationEntry();
    if (!destination || !externalParam.IsValid())
    {
      CcpLog.CCP_LOGWARN_CH(channel, "EveChildSocket: destinationObject is not set for one of the plug's external parameters.");
      return false;
    }

    let ptr = null;
    switch (destination.type)
    {
      case VARTYPE.BYTE:
      case VARTYPE.BOOL:
        ptr = new EveSocketParameterBool();
        break;

      case VARTYPE.SHORT:
      case VARTYPE.LONG:
      case VARTYPE.INT64:
        ptr = new EveSocketParameterInt();
        break;

      case VARTYPE.FLOAT:
      case VARTYPE.DOUBLE:
        ptr = new EveSocketParameterFloat();
        break;

      case VARTYPE.FLOATARRAY:
        if (destination.GetFloatArraySize() === 2)
        {
          ptr = new EveSocketParameterVector2();
        }
        else if (destination.GetFloatArraySize() === 3)
        {
          ptr = new EveSocketParameterVector3();
        }
        else if (destination.GetFloatArraySize() === 4)
        {
          if (EveChildSocket.contains(destination.name, "color"))
          {
            ptr = new EveSocketParameterColor();
          }
          else
          {
            ptr = new EveSocketParameterVector4();
          }
        }
        else
        {
          CcpLog.CCP_LOGWARN_CH(channel, "EveChildSocket: Unsupported value type.");
        }
        break;

      case VARTYPE.STDSTRING:
      case VARTYPE.STDWSTRING:
      case VARTYPE.CHARARRAY:
      case VARTYPE.CSTRING:
      case VARTYPE.WCSTRING:
        if (EveChildSocket.contains(destination.name, "path"))
        {
          ptr = new EveSocketParameterFilePath();
        }
        else
        {
          ptr = new EveSocketParameterString();
        }
        break;

      default:
        CcpLog.CCP_LOGWARN_CH(channel, "EveChildSocket: Unsupported value type.");
        break;
    }

    if (ptr)
    {
      ptr.SetName(externalParam.GetName());
      ptr.BindToExternalParameter(externalParam);
      ptr.SetValueToDefault();
      this.parameters.Append(ptr);
      return true;
    }
    return false;
  }

  /**
   * Carbon EveChildSocket::BindParameters (cpp:142-172), exposed as Rebind (EveChildSocket_Blue.cpp:67-72): with a
   * plug, clears every parameter's bindings, then binds each of the plug's external parameters to the first socket
   * parameter that takes it, making a new one through AddParameterForExternal when none does.
   *
   * @implemented
   * @returns {void}
   * @carbon
   */
  @meta.ui({
    icon: "far-sync",
    placement: ""
  })
  BindParameters()
  {
    if (this.plug)
    {
      const parameters = this.parameters;
      for (let i = 0; i < parameters.length; i++)
      {
        parameters[i].ClearBindings();
      }

      const externalParams = this.plug.GetExternalParameters();
      for (let i = 0; i < externalParams.length; i++)
      {
        let paramBound = false;
        for (let j = 0; j < parameters.length; j++)
        {
          if (parameters[j].BindToExternalParameter(externalParams[i]))
          {
            paramBound = true;
            break;
          }
        }
        // No appropriate socket parameter found, so make a new one if possible.
        if (!paramBound)
        {
          this.AddParameterForExternal(externalParams[i]);
        }
      }
    }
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
    if (this.plug) {
      const parameters = this.parameters;
      for (let i = 0; i < parameters.length; i++)
      {
        const parameter = parameters[i];
        parameter.Propagate();
      }
    }
  }

  /**
   * Carbon Initialize (cpp:185-191) always succeeds.
   *
   * @returns {boolean} Always true; the plug loads afterwards.
   * @adapted binding, propagation and the kept calls follow once the plug has loaded; Carbon's load returns first.
   * @carbon
   */
  Initialize()
  {
    const operation = this.LoadChild();
    const loadCbId = this._loadCbId;
    operation.then(loaded =>
    {
      if (loadCbId !== this._loadCbId) return;
      this.BindParameters();
      this.Propogate();
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded)
      {
        for (let i = 0; i < pending.length; i++)
        {
          const call = pending[i];
          call(this.plug);
        }
      }
    });
    return true;
  }

  /**
   * Carbon EveChildSocket.cpp:28-31 returns the authored plug path.
   *
   * @returns {string} The plug's resource path.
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
   * @param {string} path The plug's resource path; the plug reloads only when it changes.
   * @adapted forward calls made during the asynchronous load after arrival;
   *   unlike Initialize, this setter does not bind or propagate parameters.
   * @carbon
   */
  SetPlugResPath(path)
  {
    if (this.resPath === path) return;
    this.resPath = path;
    const operation = this.LoadChild();
    const loadCbId = this._loadCbId;
    operation.then(loaded =>
    {
      if (loadCbId !== this._loadCbId) return;
      const pending = this._pendingPlugCalls;
      this._pendingPlugCalls = null;
      if (loaded)
      {
        for (let i = 0; i < pending.length; i++)
        {
          const call = pending[i];
          call(this.plug);
        }
      }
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
   * @param {*} [propertyName] The changed member, matched against "resPath" and "display" with IsMatch.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName = null)
  {
    if (IsMatch(propertyName, "resPath")) this.Initialize();
    if (IsMatch(propertyName, "display")) this.ReRegister();
    return true;
  }

  /**
   * Drops a load still in flight and the calls waiting for its plug; the plug is ended when it arrives.
   * Modelled on: BlueAsyncRes::CancelPendingLoad (blue/src/BlueAsyncRes.cpp:234-255)
   *
   * @adapted the number is this object's own counter and only goes up; Carbon's comes from its queue and returns to 0.
   * @returns {void}
   */
  CancelPendingLoad()
  {
    this._loadCbId++;
    this._pendingPlugCalls = null;
  }

  /**
   * Carbon EveChildSocket.cpp:479-497 replaces its plug through typed LoadObject.
   *
   * @returns {Promise<boolean>} Resolves true when a plug was loaded, false otherwise.
   * @adapted LoadObject is asynchronous in JS. End a plug whose load was cancelled,
   *   let the caller finish native binding and deferred forwarding. The promise
   *   resolves to the native success boolean; failure logs and leaves no plug.
   * @carbon
   */
  async LoadChild()
  {
    this.CancelPendingLoad();
    const loadCbId = this._loadCbId;
    const path = this.resPath;
    this.UnRegisterComponents();
    this.UnregisterChild(this.plug);
    this.plug = null;
    this._pendingPlugCalls = [];
    const channel = CcpLog.GetModuleChannel("trinity");
    CcpLog.CCP_LOG_CH(channel, "Loading child red file %s", path);
    const object = path ? await blue.resMan.LoadObject(path) : null;
    if (loadCbId !== this._loadCbId)
    {
      if (object) object.Destruct();
      return false;
    }
    const plug = BeClasses.DynamicCast(object, EveChildPlug);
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
   * @param {object|null} owner The owner space object.
   * @implemented
   * @carbon
   */
  SetOwner(owner)
  {
    if (this.GetOwner() === owner) return;
    EveSpaceObjectChild.prototype.SetOwner.call(this, owner);
    if (this.plug) this.plug.SetOwner(owner);
  }

  /**
   * Propagates a modular part tag to the loaded plug.
   *
   * @param {number} tag The part tag, stored as an unsigned 32-bit value.
   * @implemented
   * @carbon
   */
  SetPartTag(tag)
  {
    const next = Number(tag) >>> 0;
    if (this.GetPartTag() === next) return;
    EveSpaceObjectChild.prototype.SetPartTag.call(this, next);
    if (this.plug) this.plug.SetPartTag(next);
  }

  /**
   * Carbon cpp:423-429 forwards a variable.
   *
   * @param {string} name Controller variable name.
   * @param {number} value Controller variable value; queued while the plug loads.
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  SetControllerVariable(name, value)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.SetControllerVariable(name, value));
    else if (this.plug !== null) this.plug.SetControllerVariable(name, value);
  }

  /**
   * Carbon cpp:447-453 starts the plug controllers.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   */
  @meta.ui({
    hidden: true
  })
  StartControllers()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StartControllers());
    else if (this.plug !== null) this.plug.StartControllers();
  }

  /**
   * Carbon cpp:344-350 forwards to the plug.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  PlayAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayAllCurveSets());
    else if (this.plug) this.plug.PlayAllCurveSets();
  }

  /**
   * Carbon cpp:352-358 forwards to the plug.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  StopAllCurveSets()
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopAllCurveSets());
    else if (this.plug) this.plug.StopAllCurveSets();
  }

  /**
   * Carbon cpp:360-366 forwards to the plug.
   *
   * @param {string} name Name of the curve sets to play.
   * @param {string} [rangeName] Name of the range to play; empty plays the whole set.
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  PlayCurveSet(name, rangeName = "")
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.PlayCurveSet(name, rangeName));
    else if (this.plug) this.plug.PlayCurveSet(name, rangeName);
  }

  /**
   * Carbon cpp:368-374 forwards to the plug.
   *
   * @param {string} name Name of the curve sets to stop.
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  StopCurveSet(name)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.StopCurveSet(name));
    else if (this.plug) this.plug.StopCurveSet(name);
  }

  /**
   * Carbon cpp:376-382 forwards a sample to the plug.
   *
   * @param {string} name Name of the curve sets to sample.
   * @param {number} time The time to sample at.
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @carbon
   */
  UpdateCurveSet(name, time)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.UpdateCurveSet(name, time));
    else if (this.plug) this.plug.UpdateCurveSet(name, time);
  }

  /**
   * Carbon cpp:384-391: the plug's duration, 0 without one.
   *
   * @param {string} name Name of the curve sets to measure.
   * @returns {number} The plug's duration, or 0 without a plug.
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
   * @param {string} name Name of the curve sets to measure.
   * @param {string} rangeName Name of the range to measure.
   * @returns {number} The plug's range duration, or 0 without a plug.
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
   * @param {string} name The child name to find.
   * @returns {EveSpaceObjectChild|null} The plug's answer, or null without a plug.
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
   * @param {object} _child The child; unused.
   * @implemented
   * @carbon
   */
  AddToEffectChildrenList(_child)
  {
  }

  /**
   * Carbon RemoveFromEffectChildrenList (EveChildSocket.cpp:252-254): does nothing.
   *
   * @param {object} _child The child; unused.
   * @implemented
   * @carbon
   */
  RemoveFromEffectChildrenList(_child)
  {
  }

  /**
   * Carbon EveChildSocket::UpdateVisibility (cpp:256-266): a displayed socket passes the parent's transform and LOD
   * on to its plug unchanged.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {Float32Array} parentTransform The parent's world transform, read only.
   * @param {number} parentLod The parent's `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  UpdateVisibility(updateContext, parentTransform, parentLod)
  {
    if (!this.display)
    {
      return;
    }
    if (this.plug)
    {
      this.plug.UpdateVisibility(updateContext, parentTransform, parentLod);
    }
  }

  /**
   * Carbon EveChildSocket::GetRenderables (cpp:268-274): a displayed socket collects its plug's renderables; it
   * renders nothing itself.
   *
   * @implemented
   * @param {Array<ITr2Renderable>} renderables Receives the renderables.
   * @returns {void}
   * @carbon
   */
  GetRenderables(renderables)
  {
    if (this.display && this.plug)
    {
      this.plug.GetRenderables(renderables);
    }
  }

  /**
   * Carbon EveChildSocket::GetBoundingSphere (cpp:276-286): the plug's sphere. Carbon asks the plug with its default
   * query (EveChildPlug.h:65, EVE_BOUNDS_NORMAL), so the query passed here is unused, and does not consult display.
   * sphere is written only when the plug answers.
   *
   * @implemented
   * @param {vec4} sphere Receives the sphere (centre, radius).
   * @param {number} [_query] A `BoundingSphereQuery`; unused, as in Carbon.
   * @returns {boolean} Whether the plug answered.
   * @carbon
   */
  GetBoundingSphere(sphere, _query = BoundingSphereQuery.EVE_BOUNDS_NORMAL)
  {
    let success = false;
    const bSphere = vec4.set(vec4.alloc(), 0, 0, 0, -1);
    try
    {
      if (this.plug && this.plug.GetBoundingSphere(bSphere))
      {
        // BoundingSphereSetOrUpdate( bSphere, sphere, success ) (Utilities/BoundingSphere.h:30-40) with success still
        // false: a copy.
        vec4.copy(sphere, bSphere);
        success = true;
      }
    }
    finally
    {
      vec4.unalloc(bSphere);
    }
    return success;
  }

  /**
   * Carbon EveChildSocket::RegisterWithQuadRenderer (cpp:288-294): the plug registers; display is not consulted.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.RegisterWithQuadRenderer(quadRenderer));
    else if (this.plug) this.plug.RegisterWithQuadRenderer(quadRenderer);
  }

  /**
   * Carbon EveChildSocket::AddQuadsToQuadRenderer (cpp:296-302): a displayed socket lets its plug add its quads.
   *
   * @implemented
   * @param {TriFrustum} frustum The view frustum.
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   * @returns {void}
   * @carbon
   */
  AddQuadsToQuadRenderer(frustum, quadRenderer)
  {
    if (this.display && this.plug)
    {
      this.plug.AddQuadsToQuadRenderer(frustum, quadRenderer);
    }
  }

  /**
   * Carbon EveChildSocket::UpdateSyncronous (cpp:304-320): with a plug, propagates every socket parameter, then
   * updates the plug with a copy of the params, hidden when the socket is, with this socket as the child parent and
   * the socket's world transform as the transform. That world transform is the one the last UpdateAsyncronous built.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {EveChildUpdateParams} params The parent's params, read only.
   * @returns {void}
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (this.plug)
    {
      const parameters = this.parameters;
      for (let i = 0; i < parameters.length; i++)
      {
        parameters[i].Propagate();
      }

      const newParams = this._newParams.Copy(params);
      newParams.isVisible = params.isVisible && this.display;
      newParams.childParent = this;
      mat4.copy(newParams.localToWorldTransform, this.worldTransform);

      this.plug.UpdateSyncronous(updateContext, newParams);
    }
  }

  /**
   * Carbon EveChildSocket::UpdateAsyncronous (cpp:322-337): builds the socket's world transform from its SRT and the
   * params' transform through EveChildTransform::UpdateTransform, whether or not there is a plug, then updates the
   * plug with a copy of the params carrying that world transform, hidden when the socket is, and with this socket as
   * the child parent.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext The frame context.
   * @param {EveChildUpdateParams} params The parent's params, read only.
   * @returns {void}
   * @carbon
   */
  UpdateAsyncronous(updateContext, params)
  {
    // Carbon copies params.localToWorldTransform into a local first (cpp:324); UpdateTransform only reads it, so it is
    // passed as it is.
    this.UpdateTransform(params.localToWorldTransform);

    const newParams = this._newParams.Copy(params);
    newParams.isVisible = params.isVisible && this.display;
    newParams.childParent = this;
    mat4.copy(newParams.localToWorldTransform, this.worldTransform);

    if (this.plug)
    {
      this.plug.UpdateAsyncronous(updateContext, newParams);
    }
  }

  /**
   * Carbon EveChildSocket::GetLocalToWorldTransform (cpp:339-342): the world transform the last UpdateAsyncronous
   * built; identity before the first.
   *
   * @implemented
   * @param {Float32Array} transform Receives the transform.
   * @returns {Float32Array} transform.
   * @carbon
   */
  GetLocalToWorldTransform(transform)
  {
    return mat4.copy(transform, this.worldTransform);
  }

  /**
   * Carbon EveChildSocket::ChangeLOD (cpp:415-421): passes the LOD on to the plug.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @param {number} lod A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  ChangeLOD(lod)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.ChangeLOD(lod));
    else if (this.plug) this.plug.ChangeLOD(lod);
  }

  /**
   * Carbon EveChildSocket::SetInheritProperties (cpp:439-445): passes the colour set on to the plug. Not virtual in
   * Carbon (h:96), and EveChildSocket is not an IEveInheritPropertiesOwner (h:21-31), so Carbon's owners, which reach
   * children through that interface, never call it.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @param {Array<vec4>|null} colorSet The colours, in SOF property order.
   * @returns {void}
   * @carbon
   */
  SetInheritProperties(colorSet)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.SetInheritProperties(colorSet));
    else if (this.plug) this.plug.SetInheritProperties(colorSet);
  }

  /**
   * Carbon EveChildSocket::SetShaderOption (cpp:402-408): forwards to the plug.
   *
   * @adapted kept for the plug while it loads: Carbon's load returns before anyone can call, ours does not.
   * @param {string} name
   * @param {string} value
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this._pendingPlugCalls) this._pendingPlugCalls.push(plug => plug.SetShaderOption(name, value));
    else if (this.plug) this.plug.SetShaderOption(name, value);
  }

  /**
   * Carbon EveChildSocket::Setup (EveChildSocket.cpp:410-413): applies the SRT values through EveChildTransform's
   * Setup, qualified.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @carbon
   */
  Setup(scale, rotation, translation, lowestLodVisible)
  {
    EveChildTransform.prototype.Setup.call(this, scale, rotation, translation, lowestLodVisible);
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
    const renderable = BeClasses.DynamicCast(this.plug, ITr2DebugRenderable);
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
    const renderable = BeClasses.DynamicCast(this.plug, ITr2DebugRenderable);
    if (renderable)
    {
      renderable.RenderDebugInfo(renderer);
    }
  }

  /**
   * Carbon EveChildSocket::FindSoundEmitter (cpp:499-506): the plug's emitter.
   *
   * @param {string} name The emitter name to find.
   * @returns {object|null} The plug's emitter, or null without a plug.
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


  /**
   * Leaves observer attachment to owners that override this native default.
   *
   * @implemented
   * @param {object} _observer The TriObserverLocal supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2SoundEmitterOwner#AddObserver
   */
  AddObserver(_observer)
  {
    return ITr2SoundEmitterOwner.prototype.AddObserver.call(this, _observer);
  }

  /**
   * Carbon EveChildTransform::ComputeLocalTransform (EveChildTransform.cpp:101-104): a static or non-SRT child answers
   * its stored local transform; otherwise the SRT values compose without writing localTransform. EveChildSocket
   * inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} out Receives the local transform, which Carbon returns by value.
   * @returns {Float32Array} out.
   * @delegates EveChildTransform#ComputeLocalTransform
   * @carbon
   */
  ComputeLocalTransform(out)
  {
    return EveChildTransform.prototype.ComputeLocalTransform.call(this, out);
  }

  /**
   * Carbon EveChildTransform::RebuildLocalTransform (EveChildTransform.cpp:19-25): recomposes the local transform from
   * the SRT values when useSRT is set. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @returns {void}
   * @delegates EveChildTransform#RebuildLocalTransform
   * @carbon
   */
  @meta.ui({
    hidden: true
  })
  RebuildLocalTransform()
  {
    return EveChildTransform.prototype.RebuildLocalTransform.call(this);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticRotation (EveChildTransform.cpp:47-51): latches useStaticRotation, then
   * sets up. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticRotation
   * @carbon
   */
  SetupWithStaticRotation(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticRotation.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::SetupWithStaticTransform (EveChildTransform.cpp:53-57): latches staticTransform, then
   * sets up. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array|null} scale The scaling, or null to keep it.
   * @param {Float32Array|null} rotation The rotation, or null to keep it.
   * @param {Float32Array|null} translation The translation, or null to keep it.
   * @param {number} lowestLodVisible A `Tr2Lod`.
   * @returns {void}
   * @delegates EveChildTransform#SetupWithStaticTransform
   * @carbon
   */
  SetupWithStaticTransform(scale, rotation, translation, lowestLodVisible)
  {
    return EveChildTransform.prototype.SetupWithStaticTransform.call(this, scale, rotation, translation, lowestLodVisible);
  }

  /**
   * Carbon EveChildTransform::UpdateTransform (EveChildTransform.cpp:59-99): derives the world transform from the
   * parent's for this frame. EveChildSocket inherits it unchanged.
   *
   * @implemented
   * @param {Float32Array} parentTransform The parent's transform, read only.
   * @returns {void}
   * @delegates EveChildTransform#UpdateTransform
   * @carbon
   */
  UpdateTransform(parentTransform)
  {
    return EveChildTransform.prototype.UpdateTransform.call(this, parentTransform);
  }

  /**
   * Whether this entity currently belongs to a component registry.
   * Carbon: EveEntity::IsInRegistry (EveEntity.cpp:52-55), inherited unchanged.
   *
   * @implemented
   * @returns {boolean} True while registered.
   * @carbon
   * @delegates EveEntity#IsInRegistry
   */
  IsInRegistry()
  {
    return EveEntity.prototype.IsInRegistry.call(this);
  }

  /**
   * Joins a component registry, leaving the previous one first.
   * Carbon: EveEntity::Register (EveEntity.cpp:59-78), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to join.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#Register
   */
  Register(registry)
  {
    return EveEntity.prototype.Register.call(this, registry);
  }

  /**
   * Leaves the given registry when it is the one this entity is in.
   * Carbon: EveEntity::UnRegister (EveEntity.cpp:82-95), inherited unchanged.
   *
   * @implemented
   * @param {EveComponentRegistry|null} registry The registry to leave.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegister
   */
  UnRegister(registry)
  {
    return EveEntity.prototype.UnRegister.call(this, registry);
  }

  /**
   * Asks the current registry to re-evaluate this entity's components.
   * Carbon: EveEntity::ReRegister (EveEntity.cpp:97-103), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#ReRegister
   */
  ReRegister()
  {
    return EveEntity.prototype.ReRegister.call(this);
  }

  /**
   * The registry this entity belongs to, or null.
   * Carbon: EveEntity::GetComponentRegistry (EveEntity.cpp:105-108), inherited unchanged.
   *
   * @implemented
   * @returns {EveComponentRegistry|null} The registry.
   * @carbon
   * @delegates EveEntity#GetComponentRegistry
   */
  GetComponentRegistry()
  {
    return EveEntity.prototype.GetComponentRegistry.call(this);
  }

  /**
   * The registry slot index recorded for a component bit.
   * Carbon: EveEntity::GetComponentIndex (EveEntity.cpp:110-117), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {number|undefined} The slot index, or undefined.
   * @carbon
   * @delegates EveEntity#GetComponentIndex
   */
  GetComponentIndex(componentBit)
  {
    return EveEntity.prototype.GetComponentIndex.call(this, componentBit);
  }

  /**
   * Records the slot index a registry assigned for a component bit.
   * Carbon: EveEntity::SetComponentState (EveEntity.cpp:119-133), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @param {number} index The slot index.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#SetComponentState
   */
  SetComponentState(componentBit, index)
  {
    return EveEntity.prototype.SetComponentState.call(this, componentBit, index);
  }

  /**
   * Drops the recorded slot index for a component bit.
   * Carbon: EveEntity::RemoveComponentState (EveEntity.cpp:135-142), inherited unchanged.
   *
   * @implemented
   * @param {number} componentBit The component bit.
   * @returns {void}
   * @carbon
   * @delegates EveEntity#RemoveComponentState
   */
  RemoveComponentState(componentBit)
  {
    return EveEntity.prototype.RemoveComponentState.call(this, componentBit);
  }
}

// EveChildSocket_Blue.cpp: native exposure; unported contracts: IShaderConfigurer.
