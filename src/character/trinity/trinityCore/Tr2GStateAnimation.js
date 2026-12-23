import { IRoot } from "#exposure/IRoot";
import { exposure as be } from "#be";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2AnimationUpdater } from "../../../trinity/core/animation/ITr2AnimationUpdater.js";
// Source: trinity/trinity/Tr2GStateAnimation.h
import { type } from "#schema";
import { BlueList } from "#blue";
import { Tr2GStateParameter } from "./Tr2GStateParameter.js";
import { Tr2Renderer } from "../../../trinity/core/Tr2Renderer.js";

/**
 * One output of a graph's root-level parameters node, as the catalogue decodes it from the `.gsf`.
 *
 * @typedef {object} CjsGStateParameterData
 * @property {string} name The output's edge name.
 * @property {number} value Its `DefaultValue`.
 * @property {number} min Its `MinValue`.
 * @property {number} max Its `MaxValue`.
 * @property {number} maxSpeed Its `MaxSpeed`; nothing here reads it.
 * @property {number} accel Its `Accel`; nothing here reads it.
 * @property {number} type Its `Type`; nothing here reads it.
 */

/**
 * One root-level parameters node of a graph, its outputs in output order.
 *
 * @typedef {object} CjsGStateParameterNodeData
 * @property {string} name The node's name.
 * @property {CjsGStateParameterData[]} parameters Its outputs.
 */

/**
 * The index of the first parameters node of a name, or -1: what Carbon's `m_state_machine->FindChildByName` then
 * `GSTATE_DYNCAST( ..., parameters )` find (Tr2GStateAnimation.cpp:648-649), over the handed nodes.
 *
 * @param {CjsGStateParameterNodeData[]} nodes The parameters nodes.
 * @param {string} name The node's name.
 * @returns {number}
 */
function FindChildByName(nodes, name)
{
  for (let i = 0; i < nodes.length; i++)
  {
    if (nodes[i].name === name) return i;
  }
  return -1;
}

/**
 * Character GState animation: a Granny state graph's parameters, which a curve set can drive.
 *
 * Built here is the parameter path: InstantiateCharacter makes one Tr2GStateParameter per output of the graph's
 * root-level parameters nodes, the parameter doors read and write the graph's values, and PrePhysicsAnimation pushes
 * every parameter object's value into the graph each frame, in Carbon's order. The graph's own evaluation (its state
 * machines, transitions, events, sampling and pose) is not built: Carbon's is Granny's closed GState runtime
 * (Tr2GStateAnimation.h:7-16). Ours keeps the graph's parameter values in this class instead.
 *
 * Carbon: Tr2GStateAnimation (trinity/trinity/Tr2GStateAnimation.h:32-194)
 *
 * @adapted Not the avatar's pose source: Carbon's instance samples its own graph; ours is handed the decoded parameter nodes, and its owner applies the values to the layer updater (Tr2GrannyAnimation), which samples.
 * @adapted No own teardown hook: native destructor/Cleanup (Tr2GStateAnimation.cpp:66-79,1168-1219) release Granny/GState instances, poses, bindings and bone storage and detach resource notifications. This class acquires none of them: path setters only store strings, the graph's parameters are plain values and no resource is loaded.
 */
@be.define({
  name: "Tr2GStateAnimation",
  // Tr2GStateAnimation.h:32-35: the C++ base list, in Carbon's order, less IBlueAsyncResNotifyTarget (h:35).
  // IBlueAsyncResNotifyTarget is ported (blue/interfaces), but this class does not implement its ReleaseCachedData,
  // RebuildCachedData and RemoveCachedData (ours): listing it would install the interface's abstract throwers and make a cast
  // to it succeed.
  inherit: [ IInitialize, ITr2AnimationUpdater ],
  // Tr2GStateAnimation_Blue.cpp:16-255, in Carbon's order.
  interfaces: [ IInitialize, ITr2AnimationUpdater ],
  // A counted pointer to the listener its events go to (IBlueEventListenerPtr m_eventListener, Tr2GStateAnimation.h:184),
  // set by the application and not persisted: ending the animation leaves it alive.
  notOwned: [
    "eventListener"
  ],
  members: [
    [ be.PROP, "resPath" ],
    [ be.ATTR, "resPath_", be.PERSISTONLY ],
    [ be.PROP, "gStateResPath" ],
    [ be.ATTR, "gStateResPath_", be.PERSISTONLY ],
    [ be.ATTR, "grannyRes", be.READ ],
    [ be.PROP, "model" ],
    [ be.ATTR, "model_", be.PERSISTONLY ],
    [ be.ATTR, "parameters", be.READ | be.PERSIST ],
    [ be.ATTR, "debugRenderSkeleton", be.READWRITE ],
    [ be.ATTR, "debugRenderJointNames", be.READWRITE ],
    [ be.ATTR, "animationEnabled", be.READWRITE ],
    [ be.ATTR, "eventListener", be.READWRITE ],
    [ be.METHOD, "TogglePauseAnimations", be.WRAP ],
    [ be.METHOD, "LoadModelFromGstate", be.WRAP ],
    [ be.METHOD, "GetGStateAnimFileRefPaths", be.WRAP ],
    [ be.METHOD, "GetTopLevelNodeNames", be.WRAP ],
    [ be.METHOD, "GetTopLevelParameterNodeNames", be.WRAP ],
    [ be.METHOD, "GetTopLevelStateNodeNames", be.WRAP ],
    [ be.METHOD, "GetParameters", be.WRAP ],
    [ be.METHOD, "GetParameterRange", be.WRAP ],
    [ be.METHOD, "GetActiveMachineElementName", be.WRAP ],
    [ be.METHOD, "GetStartStateIdx", be.WRAP ],
    [ be.METHOD, "SetStartStateIdx", be.WRAP ],
    [ be.METHOD, "SetStartStateByName", be.WRAP ],
    [ be.METHOD, "RequestChangeToState", be.WRAP ],
    [ be.METHOD, "ForceChangeToState", be.WRAP ],
    [ be.METHOD, "StartTransitionByName", be.WRAP ],
    [ be.METHOD, "GetParameter", be.WRAP ],
    [ be.METHOD, "SetParameter", be.WRAP ],
    [ be.METHOD, "RequestParameter", be.WRAP ],
    [ be.METHOD, "RequestParameterByName", be.WRAP ],
    [ be.METHOD, "GetParameterByName", be.WRAP ],
    [ be.METHOD, "GetParameterIndexByName", be.WRAP ],
    [ be.METHOD, "IsFullyLoaded", be.WRAP ],
    [ be.METHOD, "InstantiateCharacter", be.WRAP ],
    [ be.METHOD, "ResetParamsToDefault", be.WRAP ],
    [ be.METHOD, "GetAnimationTime", be.WRAP ],
    [ be.METHOD, "StartScrub", be.WRAP ],
    [ be.METHOD, "ClearScrub", be.WRAP ],
    [ be.METHOD, "PlayFromScrub", be.WRAP ],
    [ be.METHOD, "StopPlayFromScrub", be.WRAP ],
    [ be.METHOD, "GetScrubOffset", be.WRAP ],
    [ be.METHOD, "SetScrubOffset", be.WRAP ]
  ]
})
export class Tr2GStateAnimation extends IRoot
{

  /** m_resPath (std::string) [PERSISTONLY] */
  @type.string
  resPath_ = "";

  /** m_gStateResPath (std::string) [PERSISTONLY] */
  @type.string
  gStateResPath_ = "";

  /** m_model (std::string) [PERSISTONLY] */
  @type.string
  model_ = "";

  /** m_gStateParameterList (PTr2GStateParameterVector) [READ, PERSIST] */
  @type.list("Tr2GStateParameter")
  parameters = new BlueList();

  /** m_grannyRes (TriGrannyResPtr) [READ] */
  @type.object.ref("TriGrannyRes")
  grannyRes = null;

  /** m_eventListener (IBlueEventListenerPtr) [READWRITE] */
  @type.object.ref("IBlueEventListener")
  eventListener = null;

  /** m_animationEnabled (bool) [READWRITE] */
  @type.boolean
  animationEnabled = true;

  /** m_debugRenderJointNames (bool) [READWRITE] */
  @type.boolean
  debugRenderJointNames = false;

  /** m_debugRenderSkeleton (bool) [READWRITE] */
  @type.boolean
  debugRenderSkeleton = false;

  /**
   * m_gStateParameterDefaultList (PTr2GStateParameterVector): each parameter object's value when it was made.
   *
   * @carbon
   */
  @type.list("Tr2GStateParameter")
  _gStateParameterDefaultList = new BlueList();

  /**
   * m_gStateParameterCachedList (std::map<std::tuple<std::string, std::string>, int>): each parameter's output index,
   * by node name, then parameter name.
   *
   * @adapted A JS Map compares an array key by identity, so the tuple key becomes two levels.
   * @carbon
   * @type {Map<string, Map<string, number>>}
   */
  _gStateParameterCachedList = new Map();

  /**
   * m_animationBound (bool): set by InstantiateCharacter.
   *
   * @carbon
   */
  _animationBound = false;

  /**
   * m_last_gstate_time (granny_real32): the animation time of the last PrePhysicsAnimation, in seconds.
   *
   * @carbon
   */
  _last_gstate_time = 0;

  /**
   * The graph's root-level parameters nodes, as InstantiateCharacter was handed them. They stand for the children
   * of Carbon's m_state_machine that are parameters nodes; nothing here changes them.
   *
   * @type {CjsGStateParameterNodeData[]}
   */
  _parameterNodes = [];

  /**
   * Each of `_parameterNodes`' outputs' requested value, one array per node in node order: the values Carbon's
   * graph instance holds (`GetRequestedParam`, cpp:640), which the parameter doors read and write.
   *
   * @type {Float32Array[]}
   */
  _requestedParams = [];

  /**
   * Returns the authored Granny animation resource path stored by this graph
   * shell.
   *
   * @returns {string} The stored path.
   */
  @type.string
  get resPath()
  {
    return this.GetResPath();
  }

  /**
   * Stores an authored Granny animation resource path without acquiring its
   * resource.
   *
   * @param {string} value The path.
   */
  set resPath(value)
  {
    this.SetResPath(value);
  }

  /**
   * Returns the authored state-graph resource path stored by this graph shell.
   *
   * @returns {string} The stored path.
   */
  @type.string
  get gStateResPath()
  {
    return this.GetGStateResPath();
  }

  /**
   * Stores an authored state-graph resource path without loading or evaluating
   * it.
   *
   * @param {string} value The path.
   */
  set gStateResPath(value)
  {
    this.SetGStateResPath(value);
  }

  /**
   * Returns the authored Granny model name stored by this graph shell.
   *
   * @returns {string} The stored model name.
   */
  @type.string
  get model()
  {
    return this.GetModel();
  }

  /**
   * Stores an authored Granny model name without instantiating native model
   * state.
   *
   * @param {string} value The model name.
   */
  set model(value)
  {
    this.SetModel(value);
  }

  /**
   * Returns the persisted Granny animation path without resolving a resource.
   *
   * @implemented
   * @returns {string} The stored path.
   * @carbon
   */
  GetResPath()
  {
    return this.resPath_;
  }

  /**
   * Persists the authored Granny animation path for an external resource
   * adapter.
   *
   * @adapted Stores the authored path; Granny resource loading belongs to the
   *   resource/state-machine adapter.
   * @param {string} value The path; null or undefined stores an empty string.
   * @carbon
   */
  SetResPath(value)
  {
    this.resPath_ = String(value ?? "");
  }

  /**
   * Returns the persisted state-graph path without resolving a resource.
   *
   * @implemented
   * @returns {string} The stored path.
   * @carbon
   */
  GetGStateResPath()
  {
    return this.gStateResPath_;
  }

  /**
   * Persists the authored state-graph path for an external state-machine
   * adapter.
   *
   * @adapted Stores the authored path; state-graph loading belongs to the
   *   resource/state-machine adapter.
   * @param {string} value The path; null or undefined stores an empty string.
   * @carbon
   */
  SetGStateResPath(value)
  {
    this.gStateResPath_ = String(value ?? "");
  }

  /**
   * Returns the persisted authored model name without instantiating it.
   *
   * @implemented
   * @returns {string} The stored model name.
   * @carbon
   */
  GetModel()
  {
    return this.model_;
  }

  /**
   * Persists the authored model name for an external Granny runtime adapter.
   *
   * @adapted Stores the authored model name; native model instantiation belongs to the
   *   Granny runtime adapter.
   * @param {string} value The model name; null or undefined stores an empty string.
   * @carbon
   */
  SetModel(value)
  {
    this.model_ = String(value ?? "");
  }

  /**
   * Carbon ForceChangeToState (Tr2GStateAnimation.cpp:616-619).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  ForceChangeToState(...args)
  {
    throw new Error("Tr2GStateAnimation.ForceChangeToState is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon RequestChangeToState (Tr2GStateAnimation.cpp:621-626).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  RequestChangeToState(...args)
  {
    throw new Error("Tr2GStateAnimation.RequestChangeToState is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon StartTransitionByName (Tr2GStateAnimation.cpp:628-631).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  StartTransitionByName(...args)
  {
    throw new Error("Tr2GStateAnimation.StartTransitionByName is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetActiveMachineElementName (Tr2GStateAnimation.cpp:571-594).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  GetActiveMachineElementName(...args)
  {
    throw new Error("Tr2GStateAnimation.GetActiveMachineElementName is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon InstantiateCharacter (Tr2GStateAnimation.cpp:401-412): makes the graph's instance, its parameters at the
   * graph's defaults, then the parameter objects (_InitializeParametersFromGState), and marks the animation bound.
   *
   * A second call makes a new instance at the defaults and keeps the parameter objects that already exist, as
   * Carbon's does; the next PrePhysicsAnimation pushes their values into it.
   *
   * @adapted Takes the graph's root-level parameters nodes, decoded by the catalogue: Carbon's reads its own loaded resource, and the instance it makes is the closed GState runtime's (GStateInstantiateCharacter). No instance time, state machine or pose cache: nothing here advances or samples the graph.
   * @param {CjsGStateParameterNodeData[]} parameterNodes The graph's root-level parameters nodes, in node order.
   * @returns {void}
   */
  InstantiateCharacter(parameterNodes)
  {
    this._parameterNodes = parameterNodes;
    this._requestedParams = [];
    for (let i = 0; i < parameterNodes.length; i++)
    {
      const parameters = parameterNodes[i].parameters, values = new Float32Array(parameters.length); // alloc: kept, one per parameters node, sized by its parameters
      for (let j = 0; j < parameters.length; j++) values[j] = parameters[j].value;
      this._requestedParams.push(values);
    }

    this._InitializeParametersFromGState();
    this._animationBound = true;
  }

  /**
   * Carbon InitializeParametersFromGState (Tr2GStateAnimation.cpp:151-193): for every output of every root-level
   * parameters node, makes a parameter object and a default at the graph's value, unless an object with that node
   * name and name exists (one a loaded `.red` carried), and caches the output's index.
   *
   * Quirk, reproduced (cpp:165-183): an object that already exists keeps its own value and gets no default, so the
   * default list then pairs with the parameter list by position only while every object was made here (see
   * ResetParamsToDefault).
   *
   * @implemented
   * @carbon
   * @returns {void}
   */
  _InitializeParametersFromGState()
  {
    const topNodeNames = this.GetTopLevelParameterNodeNames();
    for (let i = 0; i < topNodeNames.length; i++)
    {
      const nodeName = topNodeNames[i], params = this.GetParameters(nodeName);
      for (let j = 0; j < params.length; j++)
      {
        const paramName = params[j];
        const param = this._GetParameterObjectByName(nodeName, paramName);
        const value = this.GetParameterByName(nodeName, paramName);
        if (!param)
        {
          const created = new Tr2GStateParameter();
          created.SetValue(value);
          created.SetName(paramName);
          created.SetNodeName(nodeName);
          this.parameters.Append(created);

          const defaultParam = new Tr2GStateParameter();
          defaultParam.SetValue(value);
          defaultParam.SetName(paramName);
          defaultParam.SetNodeName(nodeName);
          this._gStateParameterDefaultList.Append(defaultParam);
        }

        const index = this.GetParameterIndexByName(nodeName, paramName);
        if (index > -1)
        {
          let byName = this._gStateParameterCachedList.get(nodeName);
          if (byName === undefined) this._gStateParameterCachedList.set(nodeName, byName = new Map());
          byName.set(paramName, index);
        }
      }
    }
  }

  /**
   * Carbon GetParameterObjectByName (Tr2GStateAnimation.cpp:118-128): the first parameter object with that node name
   * and name.
   *
   * @implemented
   * @carbon
   * @param {string} nodeName The parameters node's name.
   * @param {string} name The parameter's name.
   * @returns {Tr2GStateParameter|null}
   */
  _GetParameterObjectByName(nodeName, name)
  {
    for (let i = 0; i < this.parameters.length; i++)
    {
      const param = this.parameters[i];
      if (nodeName === param.GetNodeName() && name === param.GetName()) return param;
    }
    return null;
  }

  /**
   * Carbon IsInitialized (Tr2GStateAnimation.cpp:1355-1358): whether the animation is bound to a graph instance.
   *
   * @adapted True once InstantiateCharacter has run: Carbon also tests its model instance, its loaded graph resource, the closed runtime's character instance and its pose cache, none of which exist here.
   * @carbon
   * @returns {boolean}
   */
  IsInitialized()
  {
    return this._animationBound;
  }

  /**
   * Carbon LoadModelFromGstate (Tr2GStateAnimation.cpp:384-399).
   *
   * @notImplemented portable: our .gsf reader (CjsGr2Format.readGsf) decodes the graph, which Graphene's authoredAnimation.js walks for node names, sources and masks; this class does not read it yet.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  LoadModelFromGstate(...args)
  {
    throw new Error("Tr2GStateAnimation.LoadModelFromGstate is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetGStateAnimFileRefPaths (Tr2GStateAnimation.cpp:414-418).
   *
   * @notImplemented portable: our .gsf reader (CjsGr2Format.readGsf) decodes the graph, which Graphene's authoredAnimation.js walks for node names, sources and masks; this class does not read it yet.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  GetGStateAnimFileRefPaths(...args)
  {
    throw new Error("Tr2GStateAnimation.GetGStateAnimFileRefPaths is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetTopLevelNodeNames (Tr2GStateAnimation.cpp:468-479).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  GetTopLevelNodeNames(...args)
  {
    throw new Error("Tr2GStateAnimation.GetTopLevelNodeNames is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetTopLevelParameterNodeNames (Tr2GStateAnimation.cpp:482-498): the names of the root state machine's
   * children that are parameters nodes, in child order.
   *
   * @adapted Reads the parameters nodes InstantiateCharacter was handed, which are those children in that order; Carbon walks the closed runtime's state machine.
   * @returns {string[]}
   */
  GetTopLevelParameterNodeNames()
  {
    const nameList = [];
    for (let i = 0; i < this._parameterNodes.length; i++) nameList.push(this._parameterNodes[i].name);
    return nameList;
  }

  /**
   * Carbon GetTopLevelStateNodeNames (Tr2GStateAnimation.cpp:501-517).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  GetTopLevelStateNodeNames(...args)
  {
    throw new Error("Tr2GStateAnimation.GetTopLevelStateNodeNames is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetParameters (Tr2GStateAnimation.cpp:520-533): the output names of a parameters node, in output order.
   * A name that is no parameters node fails, as Carbon's null node does (it asserts nothing here and dereferences).
   *
   * @adapted Reads the handed parameters node; Carbon's is the closed runtime's.
   * @param {string} paramNode The parameters node's name.
   * @returns {string[]}
   */
  GetParameters(paramNode)
  {
    const nameList = [], params = this._parameterNodes[FindChildByName(this._parameterNodes, paramNode)].parameters;
    for (let i = 0; i < params.length; i++) nameList.push(params[i].name);
    return nameList;
  }

  /**
   * Carbon GetStartStateIdx (Tr2GStateAnimation.cpp:596-599).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  GetStartStateIdx(...args)
  {
    throw new Error("Tr2GStateAnimation.GetStartStateIdx is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon SetStartStateIdx (Tr2GStateAnimation.cpp:601-604).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  SetStartStateIdx(...args)
  {
    throw new Error("Tr2GStateAnimation.SetStartStateIdx is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon SetStartStateByName (Tr2GStateAnimation.cpp:607-614).
   *
   * @notImplemented not built: these graphs' root state machine has one state child and no transition has a name (the four shipped .gsf), so the parameters are the only steering, and InstantiateCharacter is handed the parameters nodes only.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  SetStartStateByName(...args)
  {
    throw new Error("Tr2GStateAnimation.SetStartStateByName is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon GetParameter (Tr2GStateAnimation.cpp:633-645): a parameter's requested value, by index on a named
   * parameters node. That is the value the last SetParameter, RequestParameter or PrePhysicsAnimation's push wrote,
   * not a parameter object's value.
   *
   * @adapted Reads this class's requested values; Carbon's GetRequestedParam is the closed runtime's.
   * @param {string} paramNodeName The parameters node's name.
   * @param {number} paramIdx The parameter's output index.
   * @returns {number}
   */
  GetParameter(paramNodeName, paramIdx)
  {
    return this._requestedParams[FindChildByName(this._parameterNodes, paramNodeName)][paramIdx];
  }

  /**
   * Carbon SetParameter (Tr2GStateAnimation.cpp:647-654): sets a parameter instantly, by index on a named parameters
   * node. The parameter object keeps its own value.
   *
   * @adapted Writes this class's requested value, a float as Carbon's argument is; Carbon's is the closed runtime's.
   * @param {string} paramNodeName The parameters node's name.
   * @param {number} paramIdx The parameter's output index.
   * @param {number} value The value.
   * @returns {void}
   */
  SetParameter(paramNodeName, paramIdx, value)
  {
    this._requestedParams[FindChildByName(this._parameterNodes, paramNodeName)][paramIdx] = value;
  }

  /**
   * Carbon RequestParameter (Tr2GStateAnimation.cpp:656-667): sets a parameter by index on a named parameters node,
   * "allowing a smooth transition" (Tr2GStateAnimation_Blue.cpp:171).
   *
   * Quirk, reproduced (Tr2GStateAnimation.cpp:663, 1052-1065): the request writes the graph, not the parameter
   * object, so the next PrePhysicsAnimation pushes the object's value back over it. GetParameter shows the request
   * until then.
   *
   * @adapted Writes the requested value as SetParameter does, with no smoothing: the parameters' MaxSpeed and Accel are not read (none of the four shipped graphs' parameters has them but CloseupToggle and IdleSwitch).
   * @param {string} paramNodeName The parameters node's name.
   * @param {number} paramIdx The parameter's output index.
   * @param {number} value The value.
   * @returns {void}
   */
  RequestParameter(paramNodeName, paramIdx, value)
  {
    this._requestedParams[FindChildByName(this._parameterNodes, paramNodeName)][paramIdx] = value;
  }

  /**
   * Carbon RequestParameterByName (Tr2GStateAnimation.cpp:670-693): RequestParameter with the index found by name;
   * nothing for a name the node lacks.
   *
   * Quirk, reproduced (cpp:680-686): the search does not stop at a match, so the LAST output of that name is taken,
   * where GetParameterIndexByName takes the first (cpp:729-735).
   * Quirk, reproduced (cpp:689, 1052-1065): as RequestParameter's, the next PrePhysicsAnimation pushes the parameter
   * object's value back over the request.
   *
   * @adapted Writes the requested value with no smoothing, as RequestParameter does.
   * @param {string} paramNodeName The parameters node's name.
   * @param {string} paramName The parameter's name.
   * @param {number} value The value.
   * @returns {void}
   */
  RequestParameterByName(paramNodeName, paramName, value)
  {
    const node = FindChildByName(this._parameterNodes, paramNodeName), params = this._parameterNodes[node].parameters;

    let paramIdx = -1;
    for (let count = 0; count < params.length; count++)
    {
      if (paramName === params[count].name) paramIdx = count;
    }

    if (paramIdx !== -1) this._requestedParams[node][paramIdx] = value;
  }

  /**
   * Carbon GetParameterByName (Tr2GStateAnimation.cpp:696-719): GetParameter with the index found by name.
   *
   * Quirk, reproduced (cpp:706-712): the LAST output of that name, as RequestParameterByName's.
   *
   * @adapted Reads this class's requested values. For a name the node lacks Carbon passes index -1 to the closed runtime (cpp:714), whose answer is not in Carbon's source; ours reads its own store at -1, which is undefined.
   * @param {string} paramNodeName The parameters node's name.
   * @param {string} paramName The parameter's name.
   * @returns {number}
   */
  GetParameterByName(paramNodeName, paramName)
  {
    const node = FindChildByName(this._parameterNodes, paramNodeName), params = this._parameterNodes[node].parameters;

    let paramIdx = -1;
    for (let count = 0; count < params.length; count++)
    {
      if (paramName === params[count].name) paramIdx = count;
    }

    return this._requestedParams[node][paramIdx];
  }

  /**
   * Carbon GetParameterIndexByName (Tr2GStateAnimation.cpp:722-737): the index of the first output of that name on a
   * named parameters node, or -1.
   *
   * @adapted Reads the handed parameters node; Carbon's is the closed runtime's.
   * @param {string} paramNodeName The parameters node's name.
   * @param {string} paramName The parameter's name.
   * @returns {number}
   */
  GetParameterIndexByName(paramNodeName, paramName)
  {
    const params = this._parameterNodes[FindChildByName(this._parameterNodes, paramNodeName)].parameters;
    for (let count = 0; count < params.length; count++)
    {
      if (paramName === params[count].name) return count;
    }
    return -1;
  }

  /**
   * Carbon IsFullyLoaded (Tr2GStateAnimation.cpp:112-115).
   *
   * @notImplemented portable: our .gsf reader (CjsGr2Format.readGsf) decodes the graph, which Graphene's authoredAnimation.js walks for node names, sources and masks; this class does not read it yet.
   * @param {...*} args Carbon's arguments; unused, the method throws.
   */
  IsFullyLoaded(...args)
  {
    throw new Error("Tr2GStateAnimation.IsFullyLoaded is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon ResetParamsToDefault (Tr2GStateAnimation.cpp:130-149): copies each default into the parameter object at
   * the same position, and sets it instantly in the graph where the object's index is cached.
   *
   * Quirk, reproduced (cpp:132-147): objects and defaults pair by position. That holds while every object was made
   * by _InitializeParametersFromGState; with objects a loaded `.red` carried, defaults go to the wrong objects, and
   * past the last default Carbon reads beyond its list (here a TypeError).
   *
   * @implemented
   * @returns {void}
   */
  ResetParamsToDefault()
  {
    for (let i = 0; i < this.parameters.length; i++)
    {
      const parameterInstance = this.parameters[i];
      const parameterNodeName = parameterInstance.GetNodeName(), name = parameterInstance.GetName();
      const value = this._gStateParameterDefaultList[i].GetValue();
      parameterInstance.SetValue(value);

      if (parameterNodeName.length !== 0 && name.length !== 0)
      {
        const byName = this._gStateParameterCachedList.get(parameterNodeName);
        const index = byName === undefined ? undefined : byName.get(name);
        if (index !== undefined) this.SetParameter(parameterNodeName, index, value);
      }
    }
  }

  /**
   * Carbon PrePhysicsAnimation (Tr2GStateAnimation.cpp:1045-1140), once bound and while `animationEnabled`:
   * 1. pushes every parameter object's value into the graph, instantly, where its index is cached (cpp:1050-1065);
   * 2. reads the animation time (GetAnimationTime) and keeps it for the next frame's change (cpp:1067-1074).
   * The `time` argument is not read, as in Carbon.
   *
   * Quirk, reproduced (cpp:1052-1065, 663, 689): step 1 overwrites any RequestParameter or RequestParameterByName
   * made since the last frame with the parameter object's value; a request survives only until this runs.
   *
   * @adapted Step 1 is gated by IsInitialized alone: Carbon also tests IsFullyLoaded, whose resources are not loaded here. Carbon then advances the graph by the time's change and samples, poses and skins it (cpp:1075-1138); none of that is built, since the closed runtime does it, and the avatar's Tr2GrannyAnimation samples its layers instead.
   * @param {number} _time Blue time in ticks; not read.
   * @param {mat4} _modelTransform The owner's world transform; not read.
   * @returns {void}
   * @carbon
   */
  PrePhysicsAnimation(_time, _modelTransform)
  {
    if (!this.IsInitialized() || !this.animationEnabled) return;

    // 1. The parameter objects' values into the graph.
    for (let i = 0; i < this.parameters.length; i++)
    {
      const parameterInstance = this.parameters[i];
      const parameterNodeName = parameterInstance.GetNodeName(), name = parameterInstance.GetName();
      if (parameterNodeName.length !== 0 && name.length !== 0)
      {
        const byName = this._gStateParameterCachedList.get(parameterNodeName);
        const index = byName === undefined ? undefined : byName.get(name);
        if (index !== undefined) this.SetParameter(parameterNodeName, index, parameterInstance.GetValue());
      }
    }

    // 2. The animation time; GStateAdvanceTime would take its change since the last frame.
    this._last_gstate_time = this.GetAnimationTime();
  }

  /**
   * Carbon PostPhysicsAnimation (Tr2GStateAnimation.cpp:1142-1145): empty.
   *
   * @implemented
   * @param {number} _time Blue time in ticks.
   * @param {mat4} _modelTransform The owner's world transform.
   * @returns {void}
   * @carbon
   */
  PostPhysicsAnimation(_time, _modelTransform) {}

  /**
   * Carbon GetParameterRange (Tr2GStateAnimation.cpp:537-561): `[min, max]` of a parameter on a named parameters
   * node; empty when the node has no output of that name. The search does not stop at a match, so an output name
   * held twice adds a pair for each (cpp:543-558).
   *
   * @adapted Reads the handed outputs' `min` and `max` (their MinValue and MaxValue); Carbon asks the closed runtime's GetScalarOutputRange, whose every parameters output is scalar.
   * @param {string} paramNode The parameters node's name.
   * @param {string} paramName The parameter's name.
   * @returns {number[]}
   */
  GetParameterRange(paramNode, paramName)
  {
    const returnList = [], params = this._parameterNodes[FindChildByName(this._parameterNodes, paramNode)].parameters;
    for (let currIdx = 0; currIdx < params.length; currIdx++)
    {
      if (params[currIdx].name === paramName) returnList.push(params[currIdx].min, params[currIdx].max);
    }
    return returnList;
  }

  /**
   * m_paused (bool).
   *
   * @carbon
   */
  _paused = false;
  /**
   * m_pauseTime (float): the animation time pausing held, in seconds.
   *
   * @carbon
   */
  _pauseTime = 0;
  /**
   * m_totalPauseOffset (float): the seconds of renderer animation time spent paused.
   *
   * @carbon
   */
  _totalPauseOffset = 0;
  /**
   * m_scrubbing (bool).
   *
   * @carbon
   */
  _scrubbing = false;
  /**
   * m_scrub_time (float): the animation time scrubbing started at.
   *
   * @carbon
   */
  _scrub_time = 0;
  /**
   * m_scrub_offset (float): the scrub position past _scrub_time.
   *
   * @carbon
   */
  _scrub_offset = 0;
  /**
   * m_scrub_playing (bool).
   *
   * @carbon
   */
  _scrub_playing = false;
  /**
   * m_scrub_play_offset (float).
   *
   * @carbon
   */
  _scrub_play_offset = 0;

  /**
   * Carbon GetAnimationTime (Tr2GStateAnimation.cpp:1255-1273): the held time while paused; while scrubbing, the
   * scrub position, moving with the clock while it plays; else the renderer's animation clock less the time spent
   * paused.
   *
   * @implemented
   * @returns {number} Seconds.
   */
  GetAnimationTime()
  {
    if (this._paused) return this._pauseTime;
    if (this._scrubbing)
    {
      if (this._scrub_playing) return Tr2Renderer.GetAnimationTime() - this._totalPauseOffset + this._scrub_play_offset;
      return this._scrub_time + this._scrub_offset;
    }
    return Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
  }

  /**
   * Carbon StartScrub (Tr2GStateAnimation.cpp:1276-1285).
   *
   * @implemented
   * @returns {void}
   */
  StartScrub()
  {
    if (this._scrubbing) return;
    this._scrub_time = this.GetAnimationTime();
    this._scrub_offset = 0;
    this._scrubbing = true;
  }

  /**
   * Carbon ClearScrub (Tr2GStateAnimation.cpp:1288-1295).
   *
   * @implemented
   * @returns {void}
   */
  ClearScrub()
  {
    this._scrubbing = false;
    this._scrub_time = 0;
    this._scrub_offset = 0;
    this._scrub_playing = false;
    this._scrub_play_offset = 0;
  }

  /**
   * Carbon PlayFromScrub (Tr2GStateAnimation.cpp:1298-1307). Quirk, reproduced: the offset ADDS the pause offset
   * (cpp:1305) that GetAnimationTime then subtracts, so after a pause the playing scrub starts twice the paused time
   * early.
   *
   * @implemented
   * @returns {void}
   */
  PlayFromScrub()
  {
    if (!this._scrubbing) return;
    this._scrub_play_offset = this._scrub_time + this._scrub_offset - (Tr2Renderer.GetAnimationTime() + this._totalPauseOffset);
    this._scrub_playing = true;
  }

  /**
   * Carbon StopPlayFromScrub (Tr2GStateAnimation.cpp:1310-1325).
   *
   * @implemented
   * @returns {void}
   */
  StopPlayFromScrub()
  {
    if (!this._scrubbing || !this._scrub_playing) return;
    this._scrub_offset = this.GetAnimationTime() - this._scrub_time;
    this._scrub_playing = false;
    this._scrub_play_offset = 0;
  }

  /**
   * Carbon SetScrubOffset (Tr2GStateAnimation.cpp:1328-1341).
   *
   * @implemented
   * @param {number} scrubOffset Seconds past the scrub start.
   * @returns {void}
   */
  SetScrubOffset(scrubOffset)
  {
    if (!this._scrubbing || this._scrub_playing) return;
    this._scrub_offset = scrubOffset;
  }

  /**
   * Carbon GetScrubOffset (Tr2GStateAnimation.cpp:1344-1352).
   *
   * @implemented
   * @returns {number} Seconds past the scrub start; 0 when not scrubbing.
   */
  GetScrubOffset()
  {
    if (!this._scrubbing) return 0;
    return this._scrub_offset;
  }

  /**
   * Carbon TogglePauseAnimations (Tr2GStateAnimation.cpp:1362-1375): pausing holds the animation time; resuming
   * adds the time spent paused to the offset GetAnimationTime subtracts.
   *
   * @implemented
   * @param {boolean} pause Whether to pause.
   * @returns {void}
   */
  TogglePauseAnimations(pause)
  {
    if (this._paused && !pause)
    {
      this._paused = false;
      this._totalPauseOffset = Tr2Renderer.GetAnimationTime() - this._pauseTime;
      this._pauseTime = 0;
    }
    else if (!this._paused && pause)
    {
      this._paused = true;
      this._pauseTime = Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
    }
  }

  /**
   * Carbon: Tr2GStateAnimation::Initialize (trinity/trinity/Tr2GStateAnimation.h:110), `bool Initialize()`.
   * Compiled only when GSTATE_ENABLED (Tr2GStateAnimation.h:7).
   *
   * @notImplemented not built: Carbon loads the state-graph resource here (Tr2GStateAnimation.cpp:196-214); this class loads none and InstantiateCharacter is handed the decoded parameters nodes.
   * @returns {boolean} Whether initialization succeeded.
   * @throws {Error} Always.
   * @carbon
   */
  Initialize()
  {
    throw new Error("Tr2GStateAnimation.Initialize is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon: Tr2GStateAnimation::GetAnimationTransforms (trinity/trinity/Tr2GStateAnimation.h:116), `const Matrix* GetAnimationTransforms()`.
   * Compiled only when GSTATE_ENABLED (Tr2GStateAnimation.h:7).
   *
   * @notImplemented not built: Carbon returns its Granny world pose (Tr2GStateAnimation.cpp:1158-1166); this class samples nothing, and the layer updater (Tr2GrannyAnimation) holds the pose.
   * @returns {Float32Array[]} The animation's bone transforms (const Matrix*).
   * @throws {Error} Always.
   * @carbon
   */
  GetAnimationTransforms()
  {
    throw new Error("Tr2GStateAnimation.GetAnimationTransforms is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon: Tr2GStateAnimation::GetAnimationBoneList (trinity/trinity/Tr2GStateAnimation.h:117), `const std::string* GetAnimationBoneList( unsigned int& numBones ) const`.
   * Compiled only when GSTATE_ENABLED (Tr2GStateAnimation.h:7).
   *
   * @notImplemented not built: Carbon returns its model instance's skeleton bone names (Tr2GStateAnimation.cpp:340-343, :1147-1156); this class instantiates no model, and the layer updater (Tr2GrannyAnimation) holds the bones.
   * @returns {string[]} The bone names; Carbon's numBones output is the array length.
   * @throws {Error} Always.
   * @carbon
   */
  GetAnimationBoneList()
  {
    throw new Error("Tr2GStateAnimation.GetAnimationBoneList is not implemented in CarbonEngineJS.");
  }
}
