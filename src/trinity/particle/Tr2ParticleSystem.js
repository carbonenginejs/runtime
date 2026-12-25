import * as CcpLog from "#logging";
import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
import { BlueList, IListNotify } from "#blue";
import { BLUELISTEVENT } from "#consts/blue";
import { ITr2GenericParticleConstraint } from "./constraint/ITr2GenericParticleConstraint.js";
// Source: trinity/trinity/Particle/Tr2ParticleSystem.h
import { blue, IInitialize, INotify, IsMatch, ISimTimeRebaseNotify, CcpTime } from "#blue";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type, SettingCategory } from "#schema";
import { Tr2CpuUsage, Tr2GpuUsage } from "#consts/render-context";
import { Failed } from "../../trinityal/ALResult.js";
import { Tr2BufferDescriptionAL } from "../../trinityal/Tr2BufferAL/Tr2BufferDescriptionAL.js";
import { Tr2RenderContext_GetMainThreadRenderContext } from "../core/context/Tr2RenderContext.js";
import { Tr2EffectStateManager } from "../shader/Tr2EffectStateManager.js";
import { Tr2VertexDefinition } from "../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { Tr2ParticleElementDeclarationName } from "./element/Tr2ParticleElementDeclarationName.js";
import { Tr2DeviceResource } from "../core/device/Tr2DeviceResource.js";
import { Tr2Renderer } from "../core/Tr2Renderer.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { Tr2ParticleElementDeclaration } from "./element/Tr2ParticleElementDeclaration.js";
import { ITr2ParticleForce } from "./force/ITr2ParticleForce.js";
import { ITr2InstanceDataInstanceData, ITr2InstanceData } from "../core/mesh/ITr2InstanceData/index.js";
import { ITr2GenericEmitterUpdateArguments } from "./ITr2GenericEmitter/index.js";
import { ITr2GpuBuffer } from "../core/ITr2GpuBuffer.js";
import { box3 } from "#math/box3";
import { Tr2DeviceResourceState } from "../core/device/deviceResourceState.js";
import { TelemetryZone } from "../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../global/statistics/trinityTelemetryCategory.js";
import { CjsCmfFormat } from "#resource/formats/cmf";

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_AABB = box3.create();

/** USAGE_INDEX_COUNT (Tr2ParticleSystem.cpp:1172). */
const USAGE_INDEX_COUNT = 8;

/** Owns a particle system's element declaration, CPU-side attribute buffers, and per-frame simulation of aging, forces, movement, constraints and bounds. */
@be.define({
  name: "Tr2ParticleSystem",
  // Tr2ParticleSystem.h:33-40: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify, IListNotify, Tr2DeviceResource, ITr2InstanceData, ITr2GpuBuffer, ISimTimeRebaseNotify ],
  interfaces: [ IInitialize, INotify, ITr2InstanceData, ITr2GpuBuffer ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "aliveCount", be.READ ],
    [ be.ATTR, "emitParticleOnDeathEmitter", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "emitParticleDuringLifeEmitter", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "elements", be.READ | be.PERSIST ],
    [ be.ATTR, "isValid", be.READ ],
    [ be.ATTR, "requiresSorting", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "updateSimulation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "applyForce", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "applyAging", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isGlobal", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "updateBoundingBox", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "forces", be.READ | be.PERSIST ],
    [ be.ATTR, "constraints", be.READ | be.PERSIST ],
    [ be.ATTR, "aabbMin", be.READ ],
    [ be.ATTR, "aabbMax", be.READ ],
    [ be.ATTR, "peakAliveCount", be.READ ],
    [ be.ATTR, "useSimTimeRebase", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "maxParticleCount", be.PERSISTONLY, "_maxParticleCount" ],
    [ be.ATTR, "originalMaxParticles", be.READ ],
    [ be.PROP, "maxParticleCount" ],
    [ be.PROP_RO, "gpuStride" ],
    [ be.METHOD, "UpdateElementDeclaration", be.WRAP ],
    [ be.METHOD, "ClearParticles", be.WRAP ],
    [ be.METHOD, "SaveToCMF", be.WRAP ],
    [ be.METHOD, "SaveToGranny", be.WRAP ],
    [ be.METHOD, "RebindConstraints", be.WRAP ],
    [ be.METHOD, "UpdateSimulation", be.WRAP, "_UpdateSimulationScript" ]
  ]
})
export class Tr2ParticleSystem extends IInitialize
{

  /**
   * Carbon Tr2ParticleSystem.cpp:220-239 binds an inserted constraint.
   * Carbon declaration: Tr2ParticleSystem::OnListModified (trinity/trinity/Particle/Tr2ParticleSystem.h:61).
   *
   * @implemented
   * @param {number} event A `BLUELISTEVENT` value.
   * @param {number} [_key=0] The index acted on; unused.
   * @param {number} [_key2=0] The second index; unused.
   * @param {*} [value=null] The item inserted, removed or moved; an inserted constraint is bound to this system.
   * @param {?BlueList} [list=null] The list that changed; only the constraints list is handled.
   * @carbon
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = null)
  {
    if (list === this.constraints && (event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_INSERTED && value)
    {
      const constraint = BeClasses.DynamicCast(value, ITr2GenericParticleConstraint);
      if (constraint) constraint.Bind(this);
    }
  }


  // Flattened Tr2DeviceResource secondary base (Carbon multiple inheritance; Tr2ParticleSystem.h:33-40).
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
   * Carbon's constructor: binds the constraint list.
   *
   * @adapted Carbon joins s_allSystems (cpp:80) and registers with the device
   *   here, as the Tr2DeviceResource base constructor does (Tr2DeviceResource.cpp:10-13).
   *   Both happen on use instead (KeepAlive, from IsGood at its use site), because
   *   JS has no destructor to take either out again: one built and never drawn is
   *   never listed and one left unused is released.
   */
  constructor()
  {
    super();
    this.constraints.SetNotify(this);
  }

  /**
   * Stamps use, registers with the device and joins s_allSystems, so the list
   * follows the device registration: in on use, out on idle expiry.
   *
   * Use-driven membership; Carbon lists a system from construction (cpp:80).
   */
  KeepAlive()
  {
    if (!this.IsDestructed()) Tr2ParticleSystem.getAllSystems().add(this);
    Tr2DeviceResource.prototype.KeepAlive.call(this);
  }

  /**
   * Ends the final owner's CPU-particle lifetime (Tr2ParticleSystem.cpp:89-101,
   * 350-378). Adapted: explicit JS teardown replaces native destructors and
   * clears views of the owned CPU buffers; device reset retains that data.
   *
   * Carbon: ~Tr2ParticleSystem (trinity/trinity/Particle/Tr2ParticleSystem.cpp:89-99).
   * @adapted Detaches the owned constraint-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204).
   * @adapted Retains existing JS teardown; the graph dispatches each base hook.
   * @adapted Sim-time rebase registration is unsupported by BlueOS, so there is no callback to unregister.
   * @adapted The sorting point is a GC-owned typed array; native aligned free and the unneeded thread mutex have no JS release.
   * @returns {void}
   */
  _Destructor()
  {
    Tr2ParticleSystem.getAllSystems().delete(this);
    this._DestroyBuffers();
    // if (this.useSimTimeRebase) blue.os.UnregisterForSimTimeRebase(this); // cpp:96; no TiDi sync reaches the browser.
    this.ReleaseResources();
    for (const element of this._elementMap.values()) element.buffer = null;
    this._buffers.fill(null);
    this._indexes.length = 0;
    this._elementMap.clear();
    this._semanticElements.fill(null);
    this._strides.fill(0);
    this.aliveCount = 0;
    this.isValid = false;
    this._instanceData.buffer = null;
    this._instanceData.count = 0;
    this.constraints.SetNotify(null);
  }

  /** @carbon */
  _buffers = [null, null];

  /** @carbon */
  _declarationHash = 0;

  /**
   * m_elementMap: the element records by name, each holding its view into its buffer.
   *
   * @carbon
   */
  _elementMap = new Map();

  /** @carbon */
  _semanticElements = [null, null, null, null, null];

  /** Each of _buffers' strides, in floats. */
  _strides = [0, 0];

  /** @carbon */
  _worldTransform = mat4.create();

  /** @carbon */
  _shouldSortVisible = true;

  /** @carbon */
  _updatePeriod = 1;

  /** @carbon */
  _updatePeriodClock = 0;

  /**
   * m_lastUpdate (Be::Time, Blue 100ns ticks): the update-arguments time of the last simulated frame.
   *
   * @carbon
   */
  _lastUpdate = 0;

  /** The update arguments handed to the emitters, reused where Carbon copies them on the stack. */
  _updateArguments = new ITr2GenericEmitterUpdateArguments();

  /** The instance-data record GetInstanceData refreshes and returns. */
  _instanceData = new ITr2InstanceDataInstanceData();

  /** @carbon */
  _declaration = Tr2EffectStateManager.Unknown;

  /** @carbon */
  _vertexBuffer = null;

  /** @carbon */
  _bufferDirty = true;

  /** @carbon */
  _previousDataOutdated = true;

  /** @carbon */
  _sortingAllowed = true;

  /** @carbon */
  _sortingReferencePoint = vec3.create();

  /** @carbon */
  _indexes = [];

  /** A Float32Array over the mapped vertex buffer, reused while the mapping's range is unchanged. */
  _mappedData = null;

  /** m_elements (PTr2ParticleElementDeclarationVector) [READ, PERSIST] */
  @type.list("Tr2ParticleElementDeclaration")
  elements = new BlueList();

  /** m_isValid (bool) [READ] */
  @type.boolean
  isValid = false;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_constraints (PITr2GenericParticleConstraintVector) [READ, PERSIST] */
  @type.list("ITr2GenericParticleConstraint")
  constraints = new BlueList();

  /** m_forces (PITr2ParticleForceVector) [READ, PERSIST] */
  @type.list("ITr2ParticleForce")
  forces = new BlueList();

  /** m_emissionOnDeathEmitter (ITr2GenericEmitterPtr) [READWRITE, NOTIFY, PERSIST] */


  @type.object.ref("ITr2GenericEmitter")
  emitParticleOnDeathEmitter = null;

  /** m_emissionWhileAliveEmitter (ITr2GenericEmitterPtr) [READWRITE, NOTIFY, PERSIST] */


  @type.object.ref("ITr2GenericEmitter")
  emitParticleDuringLifeEmitter = null;

  /** m_applyForce (bool) [READWRITE, PERSIST] */
  @type.boolean
  applyForce = true;

  /** m_applyAging (bool) [READWRITE, PERSIST] */
  @type.boolean
  applyAging = true;

  /** m_isGlobal (bool) [READWRITE, PERSIST] */
  @type.boolean
  isGlobal = false;

  /** m_updateSimulation (bool) [READWRITE, PERSIST] */
  @type.boolean
  updateSimulation = true;

  /** m_updateBoundingBox (bool), retired at trinity 01619dd0: old interior records write it; nothing uses it. */
  @type.boolean
  updateBoundingBox = false;

  /** m_requiresSorting (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  requiresSorting = false;

  /** m_AabbMax (Vector3) [READ] */
  @type.vec3
  aabbMax = vec3.create();

  /** m_AabbMin (Vector3) [READ] */
  @type.vec3
  aabbMin = vec3.create();

  /** m_peakAliveCount (unsigned) [READ] */
  @type.uint32
  peakAliveCount = 0;

  /** m_useSimTimeRebase (bool) [READWRITE, NOTIFY, PERSIST] */


  @type.boolean
  useSimTimeRebase = false;

  /**
   * m_maxParticleCount (unsigned, private, h:215), persisted under its exposed
   * name by MAP_ATTRIBUTE "maxParticleCount" PERSISTONLY
   * (Tr2ParticleSystem_Blue.cpp:97-101). Readers write it directly, bypassing
   * the setter; the declaration rebuild then sizes the buffers from it.
   * Carbon: Tr2ParticleSystem::m_maxParticleCount (trinity/trinity/Particle/Tr2ParticleSystem.h:215); MAP_ATTRIBUTE (trinity/trinity/Particle/Tr2ParticleSystem_Blue.cpp:97).
   */
  @type.uint32
  _maxParticleCount = 0;

  /**
   * Carbon MAP_PROPERTY "maxParticleCount" over the private GetMaxParticleCount
   * and the public SetMaxParticleCount (Tr2ParticleSystem_Blue.cpp:109-113): setting it
   * rebuilds the buffers, which clears the particle system.
   *
   * @implemented
   * @returns {number} The particle capacity.
   */
  @type.uint32
  get maxParticleCount()
  {
    return this._GetMaxParticleCount();
  }

  /**
   * Rebuilds the particle buffers at the capped replacement capacity.
   *
   * @implemented
   * @param {number} value The requested particle capacity.
   */
  set maxParticleCount(value)
  {
    this.SetMaxParticleCount(value);
  }

  /**
   * Carbon MAP_PROPERTY_READONLY "gpuStride" over GetGpuStride
   * (Tr2ParticleSystem_Blue.cpp:115-118): the size of one GPU buffer element
   * in bytes.
   *
   * @implemented
   * @returns {number} The GPU element size in bytes.
   */
  @type.uint32
  get gpuStride()
  {
    return this.GetGpuStride();
  }

  /** m_aliveCount (unsigned) [READ] */
  @type.uint32
  aliveCount = 0;

  /** m_originalMaxParticles (unsigned) [READ] */
  @type.uint32
  originalMaxParticles = 0;

  /**
   * Rebuilds particle storage at Carbon's capped particle count, clearing live
   * particles (cpp:187-193). Typed arrays replace aligned CPU allocations; this
   * retained JS setter returns the new capacity.
   *
   * @adapted
   * @param {number} value The requested particle capacity, capped at MAX_PARTICLE_COUNT.
   * @returns {number} The capacity set.
   * @carbon
   */
  SetMaxParticleCount(value)
  {
    const maxParticleCount = Math.min(Tr2ParticleSystem.MAX_PARTICLE_COUNT, Number(value) >>> 0);
    this._DestroyBuffers();
    this._maxParticleCount = maxParticleCount;
    this._BuildBuffers();
    return this._maxParticleCount;
  }

  /**
   * Carbon DestroyBuffers (cpp:350-379): frees the CPU buffers, the sort
   * indexes and the vertex buffer, empties the system, and returns its
   * capacity to the global count.
   *
   * @adapted Carbon tests `m_buffers[0]`, which it always allocates; here a
   *   buffer with no stride stays null, so either buffer marks a built set.
   *   The CCP_STATS counters have no JavaScript counterpart and are omitted.
   * @carbon
   */
  _DestroyBuffers()
  {
    if (this._buffers[0] === null && this._buffers[1] === null)
    {
      return;
    }

    this._indexes = [];
    this._buffers.fill(null);
    for (const element of this._elementMap.values())
    {
      element.buffer = null;
    }

    // m_vertexBuffer = Tr2BufferAL().
    if (this._vertexBuffer) this._vertexBuffer.Destroy();
    this._vertexBuffer = null;
    this._mappedData = null;

    this.aliveCount = 0;
    Tr2ParticleSystem._totalParticleCount -= this._maxParticleCount;
  }

  /**
   * Carbon BuildBuffers (cpp:385-427): allocates the CPU buffers for a valid
   * system with capacity and claims that capacity from the global count. A
   * dynamic system that would take the total to cpuMaxParticleCount or more
   * gets no buffers and a zero capacity instead.
   *
   * @adapted typed arrays replace aligned allocations, and a buffer with no
   *   stride stays null. The CCP_STATS counter is omitted.
   * @carbon
   */
  _BuildBuffers()
  {
    if (!this._maxParticleCount)
    {
      return;
    }

    if (!this.isValid)
    {
      return;
    }

    const totalParticleCount = Tr2ParticleSystem._totalParticleCount + this._maxParticleCount;

    // only dynamic system are being capped!
    if (this.IsDynamic())
    {
      if (totalParticleCount >= Tr2ParticleSystem.cpuMaxParticleCount)
      {
        this._maxParticleCount = 0;
        return;
      }
    }

    if (this.requiresSorting)
    {
      this._indexes = new Array(this._maxParticleCount);
    }

    for (let index = 0; index < this._buffers.length; index++)
    {
      const stride = this._strides[index];
      this._buffers[index] = stride ? new Float32Array(stride * this._maxParticleCount) : null;
    }
    for (const element of this._elementMap.values())
    {
      element.buffer = this._buffers[element.bufferIndex];
    }

    // Only a prepared system makes its device buffer here; preparing makes it otherwise
    // (_OnPrepareResources), so a build allocates nothing.
    if (this._strides[0] > 0 && this._state === Tr2DeviceResourceState.PREPARED && Tr2Renderer.IsResourceCreationAllowed())
    {
      this.CreateVertexBuffer();
    }
    Tr2ParticleSystem._totalParticleCount = totalParticleCount;
  }

  /**
   * Carbon GetMaxParticleCount (private, cpp:202-205): the currently active,
   * possibly LOD-clamped particle budget.
   *
   * @implemented
   * @returns {number} m_maxParticleCount.
   * @carbon
   */
  _GetMaxParticleCount()
  {
    return this._maxParticleCount;
  }

  /**
   * Returns the particle budget captured when the declaration was built.
   *
   * @implemented
   * @returns {number} The particle capacity recorded by Initialize.
   * @carbon
   */
  GetOriginalMaxParticles()
  {
    return this.originalMaxParticles;
  }

  /**
   * Carbon allocates an insertion mutex; JavaScript simulation is single
   * threaded, so the contract is an exact no-op at this layer.
   *
   * @adapted no threads: Carbon's insertion mutex is never created.
   * @carbon
   */
  SetThreadSafeFlag()
  {
  }

  /**
   * Carbon Tr2ParticleSystem::GetDebugOptions (Particle/Tr2ParticleSystem.cpp:1664-1667).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Particle Systems");
  }

  /**
   * Carbon Tr2ParticleSystem::RenderDebugInfo (Particle/Tr2ParticleSystem.cpp:1669-1684):
   * under "Particle Systems", every force and then every constraint draws
   * itself against the system's current bounds.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer The debug renderer.
   * @param {mat4} worldTransform The owner's world transform.
   * @carbon
   */
  RenderDebugInfo(renderer, worldTransform)
  {
    if (!renderer.HasOption(this, "Particle Systems"))
    {
      return;
    }

    const aabb = box3.fromBounds(DEBUG_AABB, this.aabbMin, this.aabbMax);
    for (const force of this.forces)
    {
      force.RenderDebugInfo(renderer, worldTransform, aabb);
    }
    for (const force of this.constraints)
    {
      force.RenderDebugInfo(renderer, worldTransform, aabb);
    }
  }

  /**
   * Carbon IsValid (Tr2ParticleSystem.cpp:1339-1342): whether the element layout was built.
   *
   * @implemented
   * @returns {boolean} True when the element declaration was built.
   * @carbon
   */
  IsValid()
  {
    return this.isValid;
  }

  /**
   * Carbon IsDynamic (cpp:1351-1354): a dynamic system runs its simulation, a static one does not.
   *
   * @implemented
   * @returns {boolean} The updateSimulation flag.
   * @carbon
   */
  IsDynamic()
  {
    return this.updateSimulation;
  }

  /**
   * Carbon GetGpuStride (cpp:1645-1648): the GPU buffer's per-particle size in
   * bytes, its float count times four. Carbon also exposes it to Blue as the
   * read-only property "gpuStride" (Tr2ParticleSystem_Blue.cpp:115-118).
   *
   * @implemented
   * @returns {number}
   * @carbon
   */
  GetGpuStride()
  {
    return this._strides[0] * 4;
  }

  /**
   * Carbon method ClearParticles (MAP_METHOD_AND_WRAP).
   *
   * @implemented
   */
  ClearParticles()
  {
    this.aliveCount = 0;
    vec3.set(this.aabbMin, 0, 0, 0);
    vec3.set(this.aabbMax, 0, 0, 0);
  }

  /**
   * Carbon Tr2ParticleSystem::ApplyConstraint (Tr2ParticleSystem.h:127-132): hands the element buffers, their strides
   * and the live count to a caller's constraint, then marks the buffers for upload.
   *
   * @implemented
   * @param {Function} constraint - (buffers, strides, count) => void
   * @carbon
   */
  ApplyConstraint(constraint)
  {
    constraint(this._buffers, this._strides, this.aliveCount);
    this._bufferDirty = true;
  }

  /**
   * Carbon method RebindConstraints (MAP_METHOD_AND_WRAP).
   *
   * @adapted JavaScript has no particle-system pointer binding; constraints receive the
   *   owning model directly.
   */
  RebindConstraints()
  {
    for (const constraint of this.constraints)
    {
      constraint.Bind(this);
    }
  }

  /**
   * Writes the live particles to a CMF file as one point-list mesh, with a FLOAT32 vertex element for each declared
   * element in Carbon's element order (Tr2ParticleSystem.cpp:1371-1471). A .gr2 path goes to SaveToGranny.
   *
   * Fix (Tr2ParticleSystem.cpp:1405, :1409; Carbon known defect CE-453): Carbon writes each element's offset as a
   * running float count where cmf::VertexElement::offset is in bytes (cmf/v1.h:85-86), so every element after the
   * first points short of its data; here the offset is in bytes.
   *
   * Fix (Tr2ParticleSystem.cpp:1442-1452, cmf/utils.cpp:675-677; Carbon known defect CE-455): Carbon leaves the mesh's
   * uvDensities empty while every CUSTOM element is a TEXCOORD, so its own ValidateFile rejects the file; here each
   * TexCoord channel gets 0, the density Carbon's CalculateUvDensities gives a mesh without triangles
   * (cmf/uvdensity.cpp:91, :110).
   *
   * @adapted browser I/O is asynchronous: the file goes to Blue's outputs and the write's promise is returned, where Carbon
   *   resolves a disk path and writes with fopen_s and fwrite, so the .gr2 test is on the res path; our CMF writer
   *   validates the mesh and throws on a declaration without POSITION or with a repeated usage index, where Carbon's
   *   BuildFile writes the file.
   * @param {string} resPath The res path to write to.
   * @returns {Promise<void>|void} The write's promise; nothing when the system is not valid or the declaration does
   *   not convert.
   * @carbon
   */
  SaveToCMF(resPath)
  {
    if (!this.isValid)
    {
      return;
    }

    if (resPath.length >= 4 && resPath.endsWith(".gr2"))
    {
      return this.SaveToGranny(resPath);
    }

    // m_elementMap is a std::map ordered by element name (Tr2ParticleElementDeclarationName::operator<).
    const elements = [ ...this._elementMap.values() ];
    const names = new Map(elements.map(element =>
    {
      const name = new Tr2ParticleElementDeclarationName();
      name.type = element.elementType;
      name.name = element.customName;
      return [ element, name ];
    }));
    elements.sort((a, b) => names.get(a).Compare(names.get(b)) ? -1 : names.get(b).Compare(names.get(a)) ? 1 : 0);

    const cmfVertexDecl = new Array(elements.length);

    let vertexSize = 0;
    const offsets = new Map();

    const vd = new Tr2VertexDefinition();
    for (const element of elements)
    {
      const item = vd.Add("FLOAT32_" + element.dimension, names.get(element).GetD3DUsage(), element.usageIndex, 0);
      item.offset = vertexSize * 4;

      offsets.set(element, vertexSize);

      vertexSize += element.dimension;
    }
    if (!Tr2VertexDefinition.convertVertexDeclToCMF(vd, cmfVertexDecl, cmfVertexDecl.length))
    {
      return;
    }

    let totalSize = 0;
    for (let i = 0; i < this._strides.length; ++i)
    {
      totalSize += this._strides[i];
    }
    const vertices = new Float32Array(totalSize * this.aliveCount); // alloc: Carbon's std::vector of the file's vertices, one per save
    let vertex = 0;
    for (let i = 0; i < this.aliveCount; ++i)
    {
      for (const element of elements)
      {
        const start = i * element.instanceStride + element.startOffset;
        vertices.set(element.buffer.subarray(start, start + element.dimension), vertex + offsets.get(element));
      }
      vertex += vertexSize;
    }

    const vertexBufferStride = vertexSize * 4;
    const vertexBufferSize = vertexBufferStride * this.aliveCount;

    let uvCount = 0;
    for (const element of cmfVertexDecl)
    {
      if (element.usage === "TexCoord") uvCount = Math.max(uvCount, element.usageIndex + 1);
    }

    const file = CjsCmfFormat.write({
      metadata: null,
      skeletons: [],
      animations: [],
      meshes: [ {
        name: this.name,
        decl: cmfVertexDecl,
        lods: [ {
          // Section 0 is the file's Data section; Carbon's BufferManager numbers its buffers from 1.
          vb: { index: 1, offset: 0, size: vertexBufferSize, stride: vertexBufferStride },
          ib: { index: 0, offset: 0, size: 0, stride: 0 },
          areas: [],
          morphTargets: [],
          threshold: 0xffffffff
        } ],
        areas: [],
        boneBindings: [],
        morphTargets: { targets: [], decl: [] },
        uvDensities: new Array(uvCount).fill(0),
        bounds: { min: [ 3.4028234663852886e38, 3.4028234663852886e38, 3.4028234663852886e38 ], max: [ -3.4028234663852886e38, -3.4028234663852886e38, -3.4028234663852886e38 ] },
        topology: "PointList",
        skeleton: null
      } ],
      buffers: [ { index: 1, data: new Uint8Array(vertices.buffer, 0, vertexBufferSize) } ] // alloc: the vertex bytes for the writer, one per save
    });

    return blue.outputs.Write(resPath, file);
  }

  /**
   * Carbon method SaveToGranny (MAP_METHOD_AND_WRAP).
   *
   * @notImplemented not yet ported: compiled only with Granny; does nothing when the system is not valid; resolves the
   *   path for writing and hands a .cmf path to SaveToCMF; otherwise writes the live particles as one Granny mesh, with
   *   a three-index placeholder topology, through the Granny SDK
   * @param {...*} args Not read; the method throws.
   */
  SaveToGranny(...args)
  {
    throw new Error("Tr2ParticleSystem.SaveToGranny is not implemented in CarbonEngineJS.");
  }

  /**
   * Rebuilds Carbon's aligned current/previous particle layout and AL resources.
   * JS retains typed-array element views and a boolean validation result;
   * global dynamic-particle budgeting is not ported. The AL owns the physical
   * allocation, including in headless runs.
   *
   * A custom element with the name of an earlier one replaces it; the earlier
   * one's floats stay in the buffer (Tr2ParticleSystem.cpp:1209-1226).
   *
   * @adapted typed arrays replace Carbon's aligned buffers; returns m_isValid's value, and prepares only a prepared
   *   system; calls ReleaseResources where Carbon only clears the declaration handle.
   * @returns {boolean} True when the declaration was built; false when there are no elements, a semantic repeats, or a
   *   GPU custom element's usage index is out of range or repeats.
   */
  UpdateElementDeclaration()
  {
    this.isValid = false;
    this._DestroyBuffers();
    this.ReleaseResources();
    this.aliveCount = 0;
    this._elementMap.clear();
    this._semanticElements.fill(null);
    this._strides.fill(0);
    this._buffers.fill(null);
    if (this.elements.length === 0)
    {
      return false;
    }

    const { CUSTOM } = Tr2ParticleElementDeclaration.Type;
    const semantics = new Set();
    const gpuUsages = new Set();
    for (const source of this.elements)
    {
      const { elementType, usageIndex } = source;
      // Bug (Tr2ParticleSystem.cpp:1172, 1181-1186, 1220-1223; Carbon known defect CE-435): a type above CUSTOM indexes
      // the semantics table and m_semanticElements past their ends; here it is one more set entry and a slot past the
      // table.
      if (elementType !== CUSTOM)
      {
        if (semantics.has(elementType))
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Duplicate semantics %s in a particle system", source.GetName());
          return false;
        }
        semantics.add(elementType);
      }
      else if (source.usedByGPU)
      {
        if (usageIndex >= USAGE_INDEX_COUNT)
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"),
            "Particle declaration element %s usage index %u is out of range (needs to be less than %u)",
            source.GetName(), usageIndex, USAGE_INDEX_COUNT);
          return false;
        }
        if (gpuUsages.has(usageIndex))
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"),
            "Duplicate usage index %u for particle declaration element %s", usageIndex, source.GetName());
          return false;
        }
        gpuUsages.add(usageIndex);
      }
    }

    for (const source of this.elements)
    {
      const { elementType, customName, usageIndex, usedByGPU } = source;
      const key = elementType === CUSTOM ? `custom:${customName}` : `semantic:${elementType}`;
      const bufferIndex = usedByGPU ? 0 : 1;
      const dimension = source.GetSize();
      const element = {
        key,
        elementType,
        customName,
        name: source.GetName(),
        dimension,
        usageIndex,
        usedByGPU,
        bufferIndex,
        startOffset: this._strides[bufferIndex],
        instanceStride: 0,
        buffer: null
      };
      this._strides[bufferIndex] += dimension;
      this._elementMap.set(key, element);
      if (elementType !== CUSTOM)
      {
        this._semanticElements[elementType] = element;
      }
    }

    this.EnsureAligned();
    for (let index = 0; index < this._strides.length; index++)
    {
      const remainder = this._strides[index] % 4;
      if (remainder)
      {
        this._strides[index] += 4 - remainder;
      }
      if (index === 0) this._strides[index] *= 2;
    }
    for (const element of this._elementMap.values())
    {
      element.instanceStride = this._strides[element.bufferIndex];
    }
    this._declarationHash++;
    this.isValid = true;
    this._BuildBuffers();
    // Carbon prepares here (cpp:111); only a prepared system does, so a build allocates
    // nothing.
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    this.RebindConstraints();
    return true;
  }

  /**
   * Carbon's private UpdateSimulation (Tr2ParticleSystem.h:177, cpp:555): advances aging, forces, movement, emitters,
   * constraints and bounds. Dirty and previous-data flags follow Tr2ParticleSystem.cpp:615,713-726. Retained scratch
   * replaces native stack copies of pre-integration position/velocity for segment emission.
   *
   * @adapted buffer offsets and scratch copies stand for the particle pointers, it runs on one thread where Carbon's forces loop runs under Tr2ParallelFor (cpp:651), and it returns the alive count, where Carbon returns void.
   * @param {ITr2GenericEmitterUpdateArguments} updateArguments The arguments passed to emitters and constraints.
   * @param {number} dt Seconds to advance.
   * @returns {number} The alive particle count, or 0 when the system is not valid.
   */
  _UpdateSimulation(updateArguments, dt)
  {
    if (!this.isValid)
    {
      return 0;
    }
    const deltaTime = dt;
    const lifetime = this._semanticElements[Tr2ParticleElementDeclaration.Type.LIFETIME];
    const position = this._semanticElements[Tr2ParticleElementDeclaration.Type.POSITION];
    const velocity = this._semanticElements[Tr2ParticleElementDeclaration.Type.VELOCITY];
    const mass = this._semanticElements[Tr2ParticleElementDeclaration.Type.MASS];

    if (this.applyAging && lifetime)
    {
      for (let index = 0; index < this.aliveCount; index++)
      {
        const offset = lifetime.startOffset + index * lifetime.instanceStride;
        lifetime.buffer[offset] += deltaTime / lifetime.buffer[offset + 1];
        if (lifetime.buffer[offset] >= 1)
        {
          this._SpawnEmitter(updateArguments, this.emitParticleOnDeathEmitter, position, velocity, index, 1);
          this._RemoveParticle(index--);
        }
      }
      this._bufferDirty = true;
      // Carbon Tr2ParticleSystem.cpp:623: aging changes the previous-data source
      // even when there is no position/velocity integration or constraint.
      this._previousDataOutdated = true;
    }

    if (this.updateSimulation && position && velocity)
    {
      const forces = this.forces;
      for (let i = 0; i < forces.length; i++)
      {
        forces[i].Update(deltaTime);
      }
      const scratch = Tr2ParticleSystem.scratch;
      // vec3_3 sums the forces and vec3_4 takes each one's result. vec3_5 and vec3_6 hold copies of a particle's
      // position and velocity for the forces and the during-life emitter, so no typed-array view is made per
      // particle; the integration writes the buffers.
      const vec3_3 = scratch.vec3_3;
      const vec3_4 = scratch.vec3_4;
      const vec3_5 = scratch.vec3_5;
      const vec3_6 = scratch.vec3_6;
      // Carbon cpp:663-664 keeps both pre-integration values for the
      // six-argument during-life SpawnParticles overload (cpp:699-706).
      const vec3_1 = scratch.vec3_1;
      const vec3_2 = scratch.vec3_2;
      const positionBuffer = position.buffer, velocityBuffer = velocity.buffer;
      const applyForces = this.applyForce && forces.length !== 0;
      const duringLife = this.emitParticleDuringLifeEmitter;
      const activeCount = this.aliveCount;
      for (let index = 0; index < activeCount; index++)
      {
        const p = position.startOffset + index * position.instanceStride;
        const v = velocity.startOffset + index * velocity.instanceStride;
        if (duringLife)
        {
          vec3.set(vec3_1, positionBuffer[p], positionBuffer[p + 1], positionBuffer[p + 2]);
          vec3.set(vec3_2, velocityBuffer[v], velocityBuffer[v + 1], velocityBuffer[v + 2]);
        }
        const massValue = mass ? mass.buffer[mass.startOffset + index * mass.instanceStride] : 1;
        if (applyForces)
        {
          vec3.set(vec3_5, positionBuffer[p], positionBuffer[p + 1], positionBuffer[p + 2]);
          vec3.set(vec3_6, velocityBuffer[v], velocityBuffer[v + 1], velocityBuffer[v + 2]);
          vec3.set(vec3_3, 0, 0, 0);
          for (let i = 0; i < forces.length; i++)
          {
            vec3.set(vec3_4, 0, 0, 0);
            const result = forces[i].GetForce(
              vec3_5,
              vec3_6,
              deltaTime,
              massValue,
              vec3_4
            );
            vec3.add(vec3_3, vec3_3, result);
          }
          const inverseMass = massValue ? 1 / massValue : 0;
          velocityBuffer[v] += vec3_3[0] * deltaTime * inverseMass;
          velocityBuffer[v + 1] += vec3_3[1] * deltaTime * inverseMass;
          velocityBuffer[v + 2] += vec3_3[2] * deltaTime * inverseMass;
        }
        positionBuffer[p] += velocityBuffer[v] * deltaTime;
        positionBuffer[p + 1] += velocityBuffer[v + 1] * deltaTime;
        positionBuffer[p + 2] += velocityBuffer[v + 2] * deltaTime;
        if (duringLife)
        {
          vec3.set(vec3_5, positionBuffer[p], positionBuffer[p + 1], positionBuffer[p + 2]);
          vec3.set(vec3_6, velocityBuffer[v], velocityBuffer[v + 1], velocityBuffer[v + 2]);
          duringLife.SpawnParticles__StartEnd(updateArguments, vec3_1, vec3_5, vec3_2, vec3_6, deltaTime);
        }
      }
      this._bufferDirty = true;
      this._previousDataOutdated = true;
    }
    else if (this.emitParticleDuringLifeEmitter)
    {
      const activeCount = this.aliveCount;
      for (let index = 0; index < activeCount; index++)
      {
        this._SpawnEmitter(updateArguments, this.emitParticleDuringLifeEmitter, position, velocity, index, deltaTime);
      }
    }

    if (this.updateSimulation)
    {
      const constraints = this.constraints;
      for (let i = 0; i < constraints.length; i++)
      {
        constraints[i].ApplyConstraint(updateArguments, this._buffers, this._strides, this.aliveCount, deltaTime);
      }
    }
    if (this.updateSimulation && this.constraints.length)
    {
      this._bufferDirty = true;
      this._previousDataOutdated = true;
    }
    this._UpdateBounds(position);
    return this.aliveCount;
  }

  /**
   * Carbon's UpdateSimulationScript (Tr2ParticleSystem.h:178-181), exposed as "UpdateSimulation": advances the
   * simulation by dt with default update arguments.
   *
   * @adapted the default arguments are one shared instance, where Carbon builds them per call.
   * @param {number} dt Seconds to advance.
   */
  _UpdateSimulationScript(dt)
  {
    this._UpdateSimulation(Tr2ParticleSystem._defaultUpdateArguments, dt);
  }

  /**
   * Carbon's per-frame system update: stamps the system world transform into a
   * nominal emitter argument record, applies the visibility-driven update
   * cadence, preserves previous-frame data, and advances CPU particles by
   * TimeAsFloat of the tick delta, capped at a third of a second
   * (Tr2ParticleSystem.cpp:485-545).
   *
   * @adapted the per-system argument record is a reused member rather than
   *   Carbon's stack copy.
   * @param {ITr2GenericEmitterUpdateArguments} globalArguments The frame's arguments; time, system, origin shift and
   *   emit count factor are copied into the system's own record.
   * @returns {number} The alive particle count.
   * @carbon
   */
  Update(globalArguments)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2ParticleSystem::Update");
    try
    {
      const argumentsValue = this._updateArguments;
      argumentsValue.time = globalArguments.time;
      argumentsValue.system = globalArguments.system;
      mat4.copy(argumentsValue.parentTransform, this._worldTransform);
      vec3.copy(argumentsValue.originShift, globalArguments.originShift);
      argumentsValue.emitCountFactor = globalArguments.emitCountFactor;

      if (this._previousDataOutdated)
      {
        const buffer = this._buffers[0];
        const stride = this._strides[0];
        const half = stride >> 1;
        if (buffer)
        {
          for (let index = 0; index < this.aliveCount; index++)
          {
            const offset = index * stride;
            buffer.copyWithin(offset + half, offset, offset + half);
          }
        }
        this._previousDataOutdated = false;
      }

      if (this._updatePeriod > 1)
      {
        this._updatePeriodClock = (this._updatePeriodClock + 1) % this._updatePeriod;
        if (this._updatePeriodClock !== 0)
        {
          return this.aliveCount;
        }
      }

      if (this._lastUpdate === 0)
      {
        this._lastUpdate = argumentsValue.time;
      }
      const dt = Math.min(CcpTime.timeAsFloat(argumentsValue.time - this._lastUpdate), Math.fround(1 / 3));
      this._lastUpdate = argumentsValue.time;
      // Carbon compares the float dt with float literals (Tr2ParticleSystem.cpp:534-541).
      if (dt > Math.fround(0.035) && this._sortingAllowed) this._sortingAllowed = false;
      else if (!this._sortingAllowed && dt < Math.fround(0.02)) this._sortingAllowed = true;
      return this._UpdateSimulation(argumentsValue, dt);
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Whether the vertex declaration is initialized (independent of buffer validity).
   *
   * @implemented
   * @returns {boolean} True when the vertex declaration handle is set.
   * @carbon
   */
  IsInstanceDataReady()
  {
    return this._declaration !== Tr2EffectStateManager.Unknown;
  }

  /**
   * Returns the borrowed AL buffer and byte-stride/live-count record.
   *
   * @adapted JS reuses a mutable record; Carbon returns InstanceData by value
   *   (Tr2ParticleSystem.cpp:306-309). Copy fields before retaining a snapshot.
   * @param {number} [_bufferIndex=0] The instance buffer index; unused.
   * @param {number} [_screenSize=0] The screen size; unused.
   * @returns {ITr2InstanceDataInstanceData} The reused record: the vertex buffer, offset 0, the stride in bytes and
   *   the alive count.
   * @carbon
   */
  GetInstanceData(_bufferIndex = 0, _screenSize = 0)
  {
    this._instanceData.buffer = this._vertexBuffer;
    this._instanceData.offset = 0;
    this._instanceData.stride = this._strides[0] * 4;
    this._instanceData.count = this.aliveCount;
    return this._instanceData;
  }

  /**
   * Returns Carbon's interned vertex declaration handle.
   *
   * @implemented
   * @param {number} [_bufferIndex=0] The instance buffer index; unused.
   * @returns {number} The vertex declaration handle.
   * @carbon
   */
  GetInstanceBufferVertexDeclaration(_bufferIndex = 0)
  {
    return this._declaration;
  }

  /**
   * Returns the borrowed physical particle buffer (the index is unused).
   *
   * @implemented
   * @param {number} [_bufferIndex=0] The buffer index; unused.
   * @returns {?object} The AL vertex buffer, or null when none is allocated.
   * @carbon
   */
  GetGpuBuffer(_bufferIndex = 0)
  {
    return this._vertexBuffer;
  }

  /**
   * Releases the AL allocation and declaration while retaining CPU particles.
   * JS explicitly destroys the handle instead of replacing a C++ RAII value.
   *
   * @adapted Idle expiry also leaves s_allSystems, standing in for the erase in
   *   Carbon's destructor (cpp:91), which JS does not have. TriDevice.resources.PurgeInactive
   *   unregisters before it releases, so a stale generation means expiry; a device
   *   reset or a declaration rebuild leaves the registration, and the listing, alone.
   * @carbon
   */
  ReleaseResources()
  {
    if (this._generation !== this._registeredGeneration) Tr2ParticleSystem.getAllSystems().delete(this);

    this._declaration = Tr2EffectStateManager.Unknown;
    if (this._vertexBuffer) this._vertexBuffer.Destroy();
    this._vertexBuffer = null;
    this._mappedData = null;
    this._bufferDirty = true;
  }

  /**
   * Recreates the declaration and buffer; Carbon reports true even if allocation fails.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  _OnPrepareResources()
  {
    this.RebuildDeclaration();
    this.CreateVertexBuffer();
    return true;
  }

  /**
   * Allocates Carbon's WRITE_OFTEN vertex buffer through the ambient AL.
   * JS uses the context factory and explicitly releases the prior handle;
   * null represents the AL's failed/default buffer value.
   *
   * @adapted no value-type AL buffer: the context creates the buffer object, null on failure, and the previous one is
   *   destroyed explicitly; the cached view of the mapped bytes is dropped.
   * @returns {boolean} False when the AL could not create the buffer; otherwise true, also when there is nothing to
   *   allocate.
   * @carbon
   */
  CreateVertexBuffer()
  {
    if (this._maxParticleCount > 0 && this._strides[0] > 0)
    {
      const context = Tr2RenderContext_GetMainThreadRenderContext();
      if (this._vertexBuffer) this._vertexBuffer.Destroy();
      this._mappedData = null;
      this._vertexBuffer = context.CreateBuffer(Tr2BufferDescriptionAL.create__Stride(
        this._strides[0] * 4, this._maxParticleCount,
        Tr2GpuUsage.VERTEX_BUFFER, Tr2CpuUsage.WRITE_OFTEN
      ));
      if (!this._vertexBuffer) return false;
      this._bufferDirty = true;
    }
    return true;
  }

  /**
   * Interns current and previous semantic attributes, with one copy of CUSTOM.
   * JS sorts the element values because Map preserves insertion order rather
   * than Carbon's type/name key order, and uses the AL's named data types.
   *
   * @adapted a Map iterates in insertion order: sorts the elements into the type and name order of Carbon's std::map;
   *   the item's data type is the AL's FLOAT32_n name where Carbon computes the enum value.
   * @carbon
   */
  RebuildDeclaration()
  {
    const definition = new Tr2VertexDefinition();
    const elements = Array.from(this._elementMap.values());
    elements.sort((a, b) => a.elementType - b.elementType ||
      (a.customName < b.customName ? -1 : a.customName > b.customName ? 1 : 0));
    const name = new Tr2ParticleElementDeclarationName();
    for (const element of elements)
    {
      if (!element.usedByGPU) continue;
      name.type = element.elementType;
      const custom = name.type === Tr2ParticleElementDeclaration.Type.CUSTOM;
      const item = new Tr2VertexDefinition.Item();
      item.stream = 0;
      item.offset = element.startOffset * 4;
      item.type = "FLOAT32_" + element.dimension;
      item.usage = name.GetD3DUsage();
      item.usageIndex = custom ? element.usageIndex : 0;
      definition.items.push(item);
      definition.nextOffset[0] = Math.max(definition.nextOffset[0], item.offset + element.dimension * 4);
      if (!custom)
      {
        const previous = Object.assign(new Tr2VertexDefinition.Item(), item);
        previous.usageIndex = 1;
        previous.offset += this._strides[0] * 4 / 2;
        definition.items.push(previous);
        definition.nextOffset[0] = Math.max(definition.nextOffset[0], previous.offset + element.dimension * 4);
      }
    }
    this._declaration = Tr2EffectStateManager.getVertexDeclarationHandle(definition);
  }

  /**
   * Moves POSITION and VELOCITY to four-float slots at the front of their streams.
   *
   * @implemented
   * @carbon
   */
  EnsureAligned()
  {
    const position = this._semanticElements[Tr2ParticleElementDeclaration.Type.POSITION];
    const velocity = this._semanticElements[Tr2ParticleElementDeclaration.Type.VELOCITY];
    if (position)
    {
      this.ShiftOffsets(position.bufferIndex, position.startOffset, -position.dimension);
      this.ShiftOffsets(position.bufferIndex, 0, 4);
      position.startOffset = 0;
      this._strides[position.bufferIndex]++;
    }
    if (velocity)
    {
      this.ShiftOffsets(velocity.bufferIndex, velocity.startOffset, -velocity.dimension);
      const offset = position && position.bufferIndex === velocity.bufferIndex ? 4 : 0;
      this.ShiftOffsets(velocity.bufferIndex, offset, 4);
      velocity.startOffset = offset;
      this._strides[velocity.bufferIndex]++;
    }
  }

  /**
   * Shifts offsets at or after start; semantic and map entries share the same JS record.
   *
   * @adapted object references: the map and the semantic table share one record, so Carbon's second write has no
   *   counterpart; Carbon's m_offset != -1 test is not made, no map entry holding -1.
   * @param {number} bufferType The buffer index whose elements move.
   * @param {number} start The first float offset that moves.
   * @param {number} shift Floats added to each moved offset; negative moves back.
   * @carbon
   */
  ShiftOffsets(bufferType, start, shift)
  {
    for (const element of this._elementMap.values())
    {
      if (element.bufferIndex === bufferType && element.startOffset >= start)
      {
        element.startOffset += shift;
      }
    }
  }

  /**
   * Returns the current particle bounds, or the default empty box (min FLT_MAX, max -FLT_MAX) when no particle is alive.
   *
   * @adapted Carbon returns the box by value; it is copied into the caller's out.
   * @param {number} _bufferIndex The instance buffer index; unused.
   * @param {{ min: vec3, max: vec3 }} out Receives the box.
   * @returns {{ min: vec3, max: vec3 }} `out`.
   * @carbon
   */
  GetInstanceBufferBoundingBox(_bufferIndex, out)
  {
    if (this.aliveCount > 0)
    {
      vec3.copy(out.min, this.aabbMin);
      vec3.copy(out.max, this.aabbMax);
    }
    else
    {
      // CcpMath::AxisAlignedBox() (math/include/AxisAlignedBox_inline.h:12-16): min FLT_MAX, max -FLT_MAX.
      vec3.set(out.min, 3.4028234663852886e38, 3.4028234663852886e38, 3.4028234663852886e38);
      vec3.set(out.max, -3.4028234663852886e38, -3.4028234663852886e38, -3.4028234663852886e38);
    }
    return out;
  }

  /**
   * Builds particle storage. Carbon always returns true; validity is queried
   * separately. Tells child emitters to use their thread-safe insertion contract.
   *
   * @adapted Carbon also prepares the AL resources here (cpp:1250); here only a
   *   prepared system prepares again, and one not yet used is prepared by its
   *   first use.
   *   It does not register for sim-time rebases: no TiDi sync reaches the browser
   *   (BlueOS.RegisterForSimTimeRebase).
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    this.UpdateElementDeclaration();
    if (this._state === Tr2DeviceResourceState.PREPARED) this.PrepareResources();
    // if (this.useSimTimeRebase) blue.os.RegisterForSimTimeRebase(this); // cpp:114; no TiDi sync reaches the browser.
    if (this.emitParticleOnDeathEmitter) this.emitParticleOnDeathEmitter.SetThreadSafeFlag();
    if (this.emitParticleDuringLifeEmitter) this.emitParticleDuringLifeEmitter.SetThreadSafeFlag();
    this.originalMaxParticles = this._maxParticleCount;
    return true;
  }

  /**
   * Carbon Tr2ParticleSystem.cpp:141; batched edits apply each independent branch.
   *
   * @adapted the useSimTimeRebase branch does not register: no TiDi sync reaches
   *   the browser (BlueOS.RegisterForSimTimeRebase).
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} names The changed member names, matched with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(names)
  {
    if (IsMatch(names, "requiresSorting"))
      this._indexes = this.requiresSorting && this._maxParticleCount ? new Array(this._maxParticleCount) : [];
    // if (IsMatch(names, "useSimTimeRebase")) register or unregister with blue.os; // cpp:155-166; no TiDi sync reaches the browser.
    if (IsMatch(names, "emitParticleOnDeathEmitter") && this.emitParticleOnDeathEmitter)
      this.emitParticleOnDeathEmitter.SetThreadSafeFlag();
    if (IsMatch(names, "emitParticleDuringLifeEmitter") && this.emitParticleDuringLifeEmitter)
      this.emitParticleDuringLifeEmitter.SetThreadSafeFlag();
    return true;
  }

  /**
   * Carbon OnSimClockRebase (Tr2ParticleSystem.cpp:474-477): moves the last-update tick time by the rebase.
   *
   * @implemented
   * @param {number} oldTime The sim time before the rebase, in Blue ticks.
   * @param {number} newTime The sim time after the rebase, in Blue ticks.
   * @carbon
   */
  OnSimClockRebase(oldTime, newTime)
  {
    this._lastUpdate += newTime - oldTime;
  }

  /**
   * The map of resolved runtime elements, keyed by semantic or custom name.
   *
   * @implemented
   * @returns {Map<string, object>} The element records, keyed `semantic:<type>` or `custom:<name>`.
   * @carbon
   */
  GetElementDeclaration()
  {
    return this._elementMap;
  }

  /**
   * A counter that increments each time the element declaration is rebuilt, so a consumer can detect a stale binding.
   *
   * @implemented
   * @returns {number} The counter.
   * @carbon
   */
  GetElementDeclarationHash()
  {
    return this._declarationHash;
  }

  /**
   * Whether an element of the given semantic type or name is present in the current declaration.
   *
   * @implemented
   * @param {number|string} type A Tr2ParticleElementDeclaration.Type index, or an element name.
   * @returns {boolean} True when the element resolves.
   * @carbon
   */
  HasElement(type)
  {
    return !!this._ResolveElement(type);
  }

  /**
   * Resolves the runtime element matching a semantic type index or element name.
   *
   * @adapted
   * @param {number|string} type A Tr2ParticleElementDeclaration.Type index, or an element name.
   * @returns {?object} The element record, or null.
   */
  GetElement(type)
  {
    return this._ResolveElement(type);
  }

  /**
   * Carbon GetElementStream (Tr2ParticleSystem.cpp:440-451): the semantic element's stream - the first particle's
   * value in its buffer - and that buffer's per-particle stride, or null and 0 with false when the declaration has
   * no such element.
   *
   * @adapted Carbon's `float*& element, unsigned& stride` outputs become `out.element`, a typed-array view starting
   *   at the element's offset (the same view idiom UpdateSimulation uses for native particle pointers), and
   *   `out.stride`, counted in floats as Carbon's m_vertexSizes are.
   * @param {number} type Tr2ParticleElementDeclaration.Type semantic index.
   * @param {{ element: Float32Array|null, stride: number }} out
   * @returns {boolean} Whether the element exists.
   * @carbon
   */
  GetElementStream(type, out)
  {
    const element = this._semanticElements[type];
    if (!element)
    {
      out.element = null;
      out.stride = 0;
      return false;
    }
    out.element = this._buffers[element.bufferIndex].subarray(element.startOffset);
    out.stride = this._strides[element.bufferIndex];
    return true;
  }

  /**
   * Carbon InsertParticle (Tr2ParticleSystem.cpp:1293-1316): when the system is not full, points `particle[i]` at
   * the new particle's slot in each buffer, counts it alive, raises the peak and marks the buffers dirty.
   *
   * @adapted each `particle[i]` is a typed-array view starting at the slot in place of Carbon's float pointer, and
   *   null for a buffer the declaration does not use (Carbon's null buffer plus offset). Carbon acquires the
   *   insertion mutex here and holds it until DoneInsertingParticle; SetThreadSafeFlag never creates one in JS.
   *   Unlike BeginSpawnParticle, this does not reject an invalid system - Carbon does not check.
   * @param {Array<Float32Array|null>} particle Filled with one view per Tr2ParticleElementData buffer.
   * @returns {boolean} true if inserted; false if the system is full.
   * @carbon
   */
  InsertParticle(particle)
  {
    if (this.aliveCount < this._maxParticleCount)
    {
      for (let index = 0; index < this._buffers.length; index++)
      {
        const buffer = this._buffers[index];
        particle[index] = buffer ? buffer.subarray(this.aliveCount * this._strides[index]) : null;
      }
      this.aliveCount++;
      this.peakAliveCount = Math.max(this.peakAliveCount, this.aliveCount);
      this._bufferDirty = true;
      return true;
    }
    return false;
  }

  /**
   * Carbon DoneInsertingParticle (Tr2ParticleSystem.cpp:1323-1329) releases the insertion mutex taken by
   * InsertParticle. JS never creates that mutex (see SetThreadSafeFlag), so there is nothing to release.
   *
   * @adapted no threads: there is no insertion mutex to release.
   * @carbon
   */
  DoneInsertingParticle()
  {
  }

  /**
   * Reserves a slot for a new particle, returning null when the system is invalid or already full.
   * Adapted from InsertParticle (Tr2ParticleSystem.cpp:1293): JS splits slot
   * reservation and element writes, retaining the existing BeginSpawnParticle
   * name and index/null return; typed-array element access replaces native
   * output pointers. The retained name and return convention are API adaptations.
   * Unlike the donor, this JS entry also rejects an invalid system and defers
   * the peak-count update until EndSpawnParticle; these existing API behaviors
   * are preserved rather than claimed as native insertion parity.
   *
   * @adapted
   * @returns {?number} The reserved particle index, or null.
   */
  BeginSpawnParticle()
  {
    if (!this.isValid || this.aliveCount >= this._maxParticleCount)
    {
      return null;
    }
    this._bufferDirty = true;
    return this.aliveCount++;
  }

  /**
   * Updates the peak alive-particle count once a spawned particle has been fully written.
   * This existing JS counterpart of DoneInsertingParticle retains its
   * EndSpawnParticle name and the peak update deferred from InsertParticle.
   * Carbon updates the peak in InsertParticle (cpp:1293-1316); its
   * DoneInsertingParticle (cpp:1323) releases the insertion mutex instead.
   * JS performs these writes synchronously without that native mutex.
   *
   * @adapted
   */
  EndSpawnParticle()
  {
    this.peakAliveCount = Math.max(this.peakAliveCount, this.aliveCount);
  }

  /**
   * Reserves a new particle slot and writes each supplied attribute into its matching element buffer.
   *
   * @adapted
   * @param {Object<string, number|ArrayLike<number>>} [values={}] Values by element key, custom name or lower-case
   *   semantic name.
   * @returns {?number} The new particle's index, or null when no slot was reserved.
   */
  SpawnParticle(values = {})
  {
    const index = this.BeginSpawnParticle();
    if (index === null)
    {
      return null;
    }
    for (const element of this._elementMap.values())
    {
      const name = element.elementType === Tr2ParticleElementDeclaration.Type.CUSTOM
        ? element.customName
        : Object.keys(Tr2ParticleElementDeclaration.Type).find(key => Tr2ParticleElementDeclaration.Type[key] === element.elementType).toLowerCase();
      const value = values[element.key] ?? values[name];
      if (value !== undefined)
      {
        this.SetParticleElement(index, element.key, value);
      }
    }
    this.EndSpawnParticle();
    return index;
  }

  /**
   * Writes a scalar or vector into a resolved element. This existing JS
   * script setter marks data dirty like Carbon's constraint-write path.
   *
   * @adapted
   * @param {number} index The particle index.
   * @param {number|string} type A Tr2ParticleElementDeclaration.Type index, or an element name.
   * @param {number|ArrayLike<number>} value A scalar for the first component, or one value per component.
   * @returns {boolean} False when the element does not resolve or the index is out of range; otherwise true.
   */
  SetParticleElement(index, type, value)
  {
    const element = this._ResolveElement(type);
    if (!element || index < 0 || index >= this._maxParticleCount)
    {
      return false;
    }
    const offset = element.startOffset + index * element.instanceStride;
    if (typeof value === "number")
    {
      element.buffer[offset] = value;
    }
    else
    {
      for (let component = 0; component < element.dimension; component++)
      {
        element.buffer[offset + component] = Number(value[component]) || 0;
      }
    }
    this._bufferDirty = true;
    this._previousDataOutdated = true;
    return true;
  }

  /**
   * A view onto one particle's stored values for the resolved element, or null when unresolved or out of range.
   *
   * @adapted
   * @param {number} index The particle index.
   * @param {number|string} type A Tr2ParticleElementDeclaration.Type index, or an element name.
   * @returns {?Float32Array} The view, or null.
   */
  GetParticleElement(index, type)
  {
    const element = this._ResolveElement(type);
    return element && index >= 0 && index < this.aliveCount ? this._GetElementView(element, index) : null;
  }

  /**
   * Copies the tracked axis-aligned bounds into the caller's vectors, reporting false when no particles are alive.
   *
   * @implemented
   * @param {vec3} outMin Receives the bounds minimum.
   * @param {vec3} outMax Receives the bounds maximum.
   * @returns {boolean} False when no particles are alive, and the vectors are not written.
   * @carbon
   */
  GetBoundingBox(outMin, outMax)
  {
    if (this.aliveCount === 0)
    {
      return false;
    }
    vec3.copy(outMin, this.aabbMin);
    vec3.copy(outMax, this.aabbMax);
    return true;
  }

  /**
   * Copies the owning transform and derives Carbon's conservative particle
   * sorting visibility state from the current CPU bounds. JS uses gl-matrix
   * vectors with Carbon-identical single-transform layout.
   *
   * @adapted Ours: also calls IsGood, which registers and renews the device resource; a null vertex buffer counts as
   *   not valid.
   * @param {?object} frustum The view frustum; without one the visibility test is skipped.
   * @param {mat4} worldTransform The owner's world transform, copied.
   * @carbon
   */
  UpdateViewDependentData(frustum, worldTransform)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2ParticleSystem::UpdateViewDependentData");
    try
    {
      this._shouldSortVisible = false;
      mat4.copy(this._worldTransform, worldTransform);
      // Registers with trinity on first use and renews it (Tr2DeviceResource.IsGood). Before the dirty gate, so a system in view that is not changing
      // stays registered, and before the buffer check: preparing builds it.
      this.IsGood();
      if (!this._bufferDirty && !this.requiresSorting) return;
      if (!this._vertexBuffer || !this._vertexBuffer.IsValid()) return;
      this._shouldSortVisible = true;
      this._updatePeriod = 1;

      if (!frustum || !this.GetBoundingBox(Tr2ParticleSystem._boundsMin, Tr2ParticleSystem._boundsMax))
      {
        return;
      }

      vec3.add(Tr2ParticleSystem._center, Tr2ParticleSystem._boundsMax, Tr2ParticleSystem._boundsMin);
      vec3.scale(Tr2ParticleSystem._center, Tr2ParticleSystem._center, 0.5);
      vec3.subtract(Tr2ParticleSystem._extent, Tr2ParticleSystem._boundsMax, Tr2ParticleSystem._boundsMin);
      vec3.scale(Tr2ParticleSystem._extent, Tr2ParticleSystem._extent, 0.5);

      const radius = Math.max(
        Math.abs(Tr2ParticleSystem._extent[0]),
        Math.abs(Tr2ParticleSystem._extent[1]),
        Math.abs(Tr2ParticleSystem._extent[2])
      ) * Math.sqrt(worldTransform[0] * worldTransform[0] + worldTransform[1] * worldTransform[1] + worldTransform[2] * worldTransform[2]);
      vec3.transformMat4(Tr2ParticleSystem._center, Tr2ParticleSystem._center, worldTransform);
      vec4.set(
        Tr2ParticleSystem._boundingSphere,
        Tr2ParticleSystem._center[0],
        Tr2ParticleSystem._center[1],
        Tr2ParticleSystem._center[2],
        radius
      );

      if (!frustum.IsSphereVisible(Tr2ParticleSystem._boundingSphere))
      {
        this._shouldSortVisible = false;
        this._updatePeriod = 4;
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Sorts live indices far-to-near and uploads full current/previous records.
   * Carbon's parallel sort becomes synchronous JS Array.sort over a reused
   * index array (resized to the live prefix, instead of native capacity).
   * Mapped bytes
   * receive a Float32Array view; finally replaces native ON_BLOCK_EXIT.
   * gl-matrix returns null for a singular inverse, so NaNs explicitly retain
   * invalid coordinates instead of reusing a stale inverse.
   *
   * @adapted no threads: Tr2ParallelSort is a synchronous Array.sort, its comparator calling CompareParticles both ways
   *   for a three-way result; finally unmaps where Carbon uses ON_BLOCK_EXIT, reporting only the live particles' bytes
   *   as written; gl-matrix returns null for a singular world transform, so the inverse is filled with NaN; a null
   *   vertex buffer counts as not valid.
   * @carbon
   */
  SortParticles()
  {
    if (!this._bufferDirty && !this.requiresSorting) return;
    if (!this._vertexBuffer || !this._vertexBuffer.IsValid()) return;
    const context = Tr2RenderContext_GetMainThreadRenderContext();
    const mat4_0 = Tr2ParticleSystem.scratch.mat4_0;
    const vec3_0 = Tr2ParticleSystem.scratch.vec3_0;
    if (!mat4.invert(mat4_0, this._worldTransform)) mat4_0.fill(NaN);
    vec3.transformMat4(vec3_0, Tr2Renderer.GetViewPosition(), mat4_0);
    if (!this._bufferDirty && vec3.squaredDistance(vec3_0, this._sortingReferencePoint) < 0.001) return;
    vec3.copy(this._sortingReferencePoint, vec3_0);

    if (this.aliveCount > 0)
    {
      const sorted = this._shouldSortVisible && this._sortingAllowed && this.requiresSorting &&
        this.HasElement(Tr2ParticleElementDeclaration.Type.POSITION);
      if (sorted)
      {
        this._indexes.length = this.aliveCount;
        for (let index = 0; index < this.aliveCount; index++) this._indexes[index] = index;
        this._indexes.sort((a, b) => this.CompareParticles(a, b) ? -1 : this.CompareParticles(b, a) ? 1 : 0);
      }
      const mapping = this._vertexBuffer.MapForWriting(context);
      if (Failed(mapping.result)) return;
      try
      {
        if (!this._mappedData || this._mappedData.buffer !== mapping.data.buffer ||
          this._mappedData.byteOffset !== mapping.data.byteOffset || this._mappedData.byteLength !== mapping.data.byteLength)
        {
          this._mappedData = new Float32Array(mapping.data.buffer, mapping.data.byteOffset, mapping.data.byteLength / 4); // alloc: retained variable-length view of the AL mapping, reused until its backing range changes
        }
        const data = this._mappedData;
        const source = this._buffers[0];
        const stride = this._strides[0];
        if (sorted)
        {
          for (let index = 0; index < this.aliveCount; index++)
          {
            const offset = this._indexes[index] * stride;
            const target = index * stride;
            for (let k = 0; k < stride; k++) data[target + k] = source[offset + k];
          }
        }
        else
        {
          data.set(source.subarray(0, this.aliveCount * stride));
        }
      }
      finally
      {
        // Only the live particles were written (Tr2ParticleSystem.cpp:1109-1131).
        this._vertexBuffer.UnmapForWriting__WrittenRange(0, this.aliveCount * this._strides[0] * 4, context);
      }
    }
    this._bufferDirty = false;
    this._shouldSortVisible = false;
  }

  /**
   * Compares squared local-space xyz distances, with Carbon's farther-first boolean result.
   *
   * @implemented
   * @param {number} particle1 The first particle index.
   * @param {number} particle2 The second particle index.
   * @returns {boolean} True when the first particle is farther from the sorting reference point than the second.
   * @carbon
   */
  CompareParticles(particle1, particle2)
  {
    const position = this._semanticElements[Tr2ParticleElementDeclaration.Type.POSITION];
    const buffer = position.buffer;
    const offset1 = position.startOffset + position.instanceStride * particle1;
    const offset2 = position.startOffset + position.instanceStride * particle2;
    const point = this._sortingReferencePoint;
    const x1 = buffer[offset1] - point[0], y1 = buffer[offset1 + 1] - point[1], z1 = buffer[offset1 + 2] - point[2];
    const x2 = buffer[offset2] - point[0], y2 = buffer[offset2 + 1] - point[1], z2 = buffer[offset2 + 2] - point[2];
    return x2 * x2 + y2 * y2 + z2 * z2 < x1 * x1 + y1 * y1 + z1 * z1;
  }

  /**
   * Copies the owning world transform without evaluating view state.
   *
   * @implemented
   * @param {mat4} worldTransform The owner's world transform.
   * @carbon
   */
  UpdateTransform(worldTransform)
  {
    mat4.copy(this._worldTransform, worldTransform);
  }

  /**
   * A typed-array view onto one particle's slot within an element's buffer.
   *
   * @param {object} element The element record.
   * @param {number} index The particle index.
   * @returns {Float32Array} The view, the element's dimension long.
   */
  _GetElementView(element, index)
  {
    const offset = element.startOffset + index * element.instanceStride;
    return element.buffer.subarray(offset, offset + element.dimension);
  }

  /**
   * Removes a dead particle by swapping the last alive particle into its slot across every element.
   *
   * @param {number} index The particle index to remove.
   */
  _RemoveParticle(index)
  {
    const last = --this.aliveCount;
    if (index === last)
    {
      return;
    }
    for (let bufferIndex = 0; bufferIndex < this._buffers.length; bufferIndex++)
    {
      const buffer = this._buffers[bufferIndex];
      const stride = this._strides[bufferIndex];
      if (buffer && stride)
      {
        buffer.copyWithin(index * stride, last * stride, (last + 1) * stride);
      }
    }
  }

  /**
   * Resolves an element from a semantic type index or an element name.
   *
   * @param {number|string} type A Tr2ParticleElementDeclaration.Type index; or a map key, a custom name or a semantic
   *   name in any case.
   * @returns {?object} The element record, or null.
   */
  _ResolveElement(type)
  {
    if (typeof type === "number")
    {
      return this._semanticElements[type] ?? null;
    }
    const name = String(type ?? "");
    const semanticName = Object.keys(Tr2ParticleElementDeclaration.Type)
      .find(key => key.toLowerCase() === name.toLowerCase());
    return this._elementMap.get(name)
      ?? this._elementMap.get(`custom:${name}`)
      ?? (semanticName ? this._semanticElements[Tr2ParticleElementDeclaration.Type[semanticName]] : null)
      ?? null;
  }

  /**
   * Runs one emitter's spawn pass for the frame.
   *
   * @param {ITr2GenericEmitterUpdateArguments} updateArguments Passed to the emitter.
   * @param {?object} emitter The emitter; nothing happens without one.
   * @param {?object} position The POSITION element record, or null.
   * @param {?object} velocity The VELOCITY element record, or null.
   * @param {number} index The particle whose position and velocity are passed, as copies an emitter only reads.
   * @param {number} rate Passed to the emitter's SpawnParticles.
   */
  _SpawnEmitter(updateArguments, emitter, position, velocity, index, rate)
  {
    if (!emitter)
    {
      return;
    }
    // vec3_5 and vec3_6 take copies of the particle's position and velocity.
    const vec3_5 = Tr2ParticleSystem.scratch.vec3_5;
    const vec3_6 = Tr2ParticleSystem.scratch.vec3_6;
    if (position)
    {
      const p = position.startOffset + index * position.instanceStride;
      vec3.set(vec3_5, position.buffer[p], position.buffer[p + 1], position.buffer[p + 2]);
    }
    if (velocity)
    {
      const v = velocity.startOffset + index * velocity.instanceStride;
      vec3.set(vec3_6, velocity.buffer[v], velocity.buffer[v + 1], velocity.buffer[v + 2]);
    }
    emitter.SpawnParticles(updateArguments, position ? vec3_5 : null, velocity ? vec3_6 : null, rate);
  }

  /**
   * Grows the tracked axis-aligned bounds to include one particle's position.
   *
   * @param {?object} position The POSITION element record. The body rebuilds the bounds from every alive particle's
   *   position, and sets them to zero without the element or without alive particles.
   */
  _UpdateBounds(position)
  {
    if (!position || this.aliveCount === 0)
    {
      vec3.set(this.aabbMin, 0, 0, 0);
      vec3.set(this.aabbMax, 0, 0, 0);
      return;
    }
    // Read from the buffer directly, as Math.min and Math.max over each axis (vec3.min, vec3.max), so no
    // typed-array view is made per particle.
    const buffer = position.buffer, stride = position.instanceStride;
    let offset = position.startOffset;
    let minX = buffer[offset], minY = buffer[offset + 1], minZ = buffer[offset + 2];
    let maxX = minX, maxY = minY, maxZ = minZ;
    for (let index = 1; index < this.aliveCount; index++)
    {
      offset += stride;
      const x = buffer[offset], y = buffer[offset + 1], z = buffer[offset + 2];
      minX = Math.min(minX, x); minY = Math.min(minY, y); minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); maxZ = Math.max(maxZ, z);
    }
    vec3.set(this.aabbMin, minX, minY, minZ);
    vec3.set(this.aabbMax, maxX, maxY, maxZ);
  }

  /**
   * Carbon GetAllSystems (cpp:874-878): every live particle system.
   *
   * Carbon's std::set<Tr2ParticleSystem*> is ordered by address, so its
   * order means nothing; this Set's insertion order serves.
   *
   * @adapted Holds systems in use, not every live one: a strong Set entry would
   *   own the system and JS has no destructor to erase it (cpp:91). A system
   *   joins in KeepAlive and leaves on idle expiry (ReleaseResources) or Destruct.
   * @returns {Set<Tr2ParticleSystem>}
   * @carbon
   */
  static getAllSystems()
  {
    return Tr2ParticleSystem._allSystems;
  }

  /**
   * Carbon UpdateAllSystems (cpp:844-866): updates every live system with
   * the same arguments.
   *
   * Carbon quirk, kept: `previousUpdateTime` starts at -1 and is never
   * assigned, so the same-time early return never fires (cpp:848-856).
   *
   * @adapted Tr2ParallelDo becomes a loop, and the CCP_STATS counters it
   *   resets and publishes are omitted. Reaches only the systems in use
   *   (getAllSystems), where Carbon reaches every live one, because JS has no
   *   destructor to end a listing. Nothing in Carbon calls it, and nothing here
   *   does either: owners update their own systems, which idle expiry leaves alone.
   * @param {ITr2GenericEmitterUpdateArguments} updateArguments
   * @carbon
   */
  static updateAllSystems(updateArguments)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2ParticleSystem::UpdateAllSystems");
    try
    {
      if (Tr2ParticleSystem._previousUpdateTime !== -1 && Tr2ParticleSystem._previousUpdateTime === updateArguments.time)
      {
        return;
      }

      for (const system of Tr2ParticleSystem.getAllSystems())
      {
        system.Update(updateArguments);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /** Carbon s_allSystems, the function-local set of GetAllSystems (cpp:876). */
  static _allSystems = new Set();

  /** Carbon UpdateAllSystems' function-local previousUpdateTime (cpp:848); never assigned. */
  static _previousUpdateTime = -1;

  /**
   * Carbon s_totalParticleCount (h:221, cpp:16): capacity held by every system's buffers.
   *
   * @carbon
   */
  static _totalParticleCount = 0;

  /**
   * Carbon s_maxParticleCount (cpp:20-21), the "cpuMaxParticleCount"
   * setting: the global capacity above which dynamic systems get no buffers.
   */
  @be.setting({
    name: "cpuMaxParticleCount",
    category: SettingCategory.PARTICLES
  })
  static cpuMaxParticleCount = 1024 * 512;

  /**
   * Carbon Tr2ParticleSystem::RandCheap (Tr2ParticleSystem.h:145).
   *
   * @returns {number} A pseudo-random integer between 0 and 2^31.
   * @carbon
   */
  static randCheap()
  {
    return carbonRandom.particleRandCheap();
  }

  /**
   * Carbon Tr2ParticleSystem::RandFloat (Tr2ParticleSystem.h:170).
   *
   * @returns {number} A pseudo-random float from 0 to 1.
   * @carbon
   */
  static randFloat()
  {
    return carbonRandom.particleRandFloat();
  }

  static scratch = { mat4_0: mat4.create(), vec3_0: vec3.create(), vec3_1: vec3.create(), vec3_2: vec3.create(),
    vec3_3: vec3.create(), vec3_4: vec3.create(), vec3_5: vec3.create(), vec3_6: vec3.create() };

  static _boundsMin = vec3.create();

  static _boundsMax = vec3.create();

  static _center = vec3.create();

  static _extent = vec3.create();

  static _boundingSphere = vec4.create();

  static _defaultUpdateArguments = new ITr2GenericEmitterUpdateArguments();

  static MAX_PARTICLE_COUNT = 10000;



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
}
