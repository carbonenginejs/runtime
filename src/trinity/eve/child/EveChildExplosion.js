import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { random as carbonRandom } from "#math/random";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveChildExplosion.h
//   trinity/trinity/Eve/SpaceObject/Children/EveChildExplosion.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { ClassInfo } from "#exposure/ClassInfo";
import { EDITFLAGS, VARTYPE } from "#consts/blue";
import { blue, ICopier } from "#blue";
import { EveChildContainer } from "./EveChildContainer.js";
import { EveEntity } from "../EveEntity.js";
import { EveSpaceObjectChild } from "./EveSpaceObjectChild.js";
import { IEveSpaceObjectChild } from "./IEveSpaceObjectChild.js";
import { Tr2Lod } from "../EveLODHelper.js";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { Tr2SphereShapeAttributeGenerator } from "../../particle/attribute/Tr2SphereShapeAttributeGenerator.js";
import { BlueList } from "#blue";

/** A container child that sequences and spawns local and global explosion instances over time from authored transforms and delays. */
@be.define({
  name: "EveChildExplosion",
  // EveChildExplosion.h:18-19: the C++ base list, in Carbon's order.
  inherit: [ EveChildContainer ],
  // EveChildExplosion_Blue.cpp:11-147, in Carbon's order.
  interfaces: [ EveChildContainer, EveEntity, EveSpaceObjectChild, IEveSpaceObjectChild ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localExplosion", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localExplosions", be.READ | be.PERSIST ],
    [ be.ATTR, "localExplosionShared", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "globalExplosion", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "globalExplosions", be.READ | be.PERSIST ],
    [ be.ATTR, "localExplosionDelay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localExplosionInterval", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localExplosionIntervalFactor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "globalExplosionDelay", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "wreckSwitchTime", be.READ ],
    [ be.ATTR, "wreckSwitchOffsetFromGlobalStart", be.READWRITE ],
    [ be.ATTR, "localDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "globalDuration", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "totalDuration", be.READ ],
    [ be.ATTR, "globalExplosionTime", be.READ ],
    [ be.ATTR, "isPlaying", be.READ ],
    [ be.ATTR, "playTime", be.READ ],
    [ be.ATTR, "generatedLocalExplosions", be.READ ],
    [ be.ATTR, "generatedGlobalExplosions", be.READ ],
    [ be.ATTR, "translation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "rotation", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "scaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localScaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "globalScaling", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "localTransform", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "worldTransform", be.READ ],
    [ be.ATTR, "useSRT", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "staticTransform", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "RebuildLocalTransform", be.WRAP ],
    [ be.METHOD, "Play", be.WRAP ],
    [ be.METHOD, "Stop", be.WRAP ],
    [ be.METHOD, "SetLocalExplosionTransforms", be.WRAP ],
    [ be.METHOD, "SetGlobalExplosionOffset", be.WRAP ],
    [ be.PROP_RO, "partTag" ],
    [ be.METHOD, "GetParent", be.WRAP ],
    [ be.METHOD, "GetOwner", be.WRAP ]
  ]
})
export class EveChildExplosion extends EveChildContainer
{

  /**
   * m_countdownToGlobalExplosionStart: seconds until the global explosion spawns.
   *
   * @carbon
   */
  _countdownToGlobalExplosionStart = 0;

  /**
   * m_sharedObjects: every object reachable from localExplosionShared, aliased through copies (cpp:319-388).
   *
   * @carbon
   */
  _sharedObjects = new Set();

  /**
   * m_localExplosionTimes: per-explosion delays in seconds (cpp:113-141).
   *
   * @carbon
   */
  _localExplosionTimes = [];

  /**
   * m_nextLocalExplosion: index into the local explosion transforms.
   *
   * @carbon
   */
  _nextLocalExplosion = 0;

  /**
   * m_nextLocalExplosionTime: seconds until the next local explosion.
   *
   * @carbon
   */
  _nextLocalExplosionTime = 0;

  /**
   * m_localExplosionTransforms: caller-supplied local explosion transforms (not Blue-exposed).
   *
   * @carbon
   */
  _localExplosionTransforms = [];

  /**
   * m_globalExplosionOffset: global explosion offset divided by the explosion's scaling (cpp:167-173).
   *
   * @carbon
   */
  _globalExplosionOffset = vec3.create();

  /**
   * m_globalExplosionInstances: the spawned global explosion copies (not Blue-exposed).
   *
   * @carbon
   */
  _globalExplosionInstances = [];

  /** m_globalExplosionContainer (EveChildContainerPtr) [READ] */
  @type.object.ref("EveChildContainer")
  generatedGlobalExplosions = null;

  /** m_localExplosionScaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  localScaling = vec3.fromValues(1, 1, 1);

  /** m_globalExplosionScaling (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  globalScaling = vec3.fromValues(1, 1, 1);

  /** m_globalExplosion (IEveSpaceObjectChildPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveSpaceObjectChild")
  globalExplosion = null;

  /** m_localExplosion (IEveSpaceObjectChildPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveSpaceObjectChild")
  localExplosion = null;

  /** m_localExplosionShared (IEveSpaceObjectChildPtr) [READWRITE, PERSIST] */
  @type.object.ref("IEveSpaceObjectChild")
  localExplosionShared = null;

  /** m_globalExplosions (PEveSpaceObjectChildVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectChild")
  globalExplosions = new BlueList();

  /** m_localExplosionIntervalFactor (float) [READWRITE, PERSIST] */
  @type.float32
  localExplosionIntervalFactor = 1;

  /** m_localExplosionDelay (float) [READWRITE, PERSIST] */
  @type.float32
  localExplosionDelay = 0;

  /** m_globalExplosionDelay (float) [READWRITE, PERSIST] */
  @type.float32
  globalExplosionDelay = 0;

  /** m_totalDuration (float) [READ] */
  @type.float32
  totalDuration = 0;

  /** m_globalDuration (float) [READWRITE, PERSIST] */
  @type.float32
  globalDuration = 0;

  /** m_isPlaying (bool) [READ] */
  @type.boolean
  isPlaying = false;

  /** m_localExplosions (PEveSpaceObjectChildVector) [READ, PERSIST] */
  @type.list("EveSpaceObjectChild")
  localExplosions = new BlueList();

  /** m_localExplosionInterval (float) [READWRITE, PERSIST] */
  @type.float32
  localExplosionInterval = 1;

  /** m_globalExplosionTime (float) [READ] */
  @type.float32
  globalExplosionTime = 0;

  /** m_wreckSwitchTime (float) [READ] */
  @type.float32
  wreckSwitchTime = 0;

  /** m_wreckSwitchOffsetFromGlobalStart (float) [READWRITE] */
  @type.float32
  wreckSwitchOffsetFromGlobalStart = 0;

  /** m_playTime (float) [READ] */
  @type.float32
  playTime = 0;

  /** m_localDuration (float) [READWRITE, PERSIST] */
  @type.float32
  localDuration = 0;

  /**
   * Blue read-only alias for m_objects (EveChildExplosion_Blue.cpp:108): the spawned explosions.
   *
   * @returns {BlueList} The objects list holding the spawned explosions.
   */
  @type.list("EveSpaceObjectChild")
  get generatedLocalExplosions()
  {
    return this.objects;
  }

  /**
   * Carbon SetLocalExplosionTransforms (cpp:149-157): replaces the local explosion transforms.
   *
   * @implemented
   * @param {Iterable<mat4>} transforms Local explosion transforms.
   */
  SetLocalExplosionTransforms(transforms)
  {
    this._localExplosionTransforms = Array.from(transforms, transform => mat4.clone(transform));
  }

  /**
   * Carbon SetGlobalExplosionOffset (cpp:167-173): stores the offset divided by the explosion's own scaling.
   *
   * @implemented
   * @param {vec3} offset Offset in local coordinates.
   */
  SetGlobalExplosionOffset(offset)
  {
    vec3.copy(this._globalExplosionOffset, offset);
    this._globalExplosionOffset[0] /= this.scaling[0];
    this._globalExplosionOffset[1] /= this.scaling[1];
    this._globalExplosionOffset[2] /= this.scaling[2];
  }

  /**
   * Carbon RegisterComponents (cpp:45-48): base container registration only.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    super.RegisterComponents();
  }

  /**
   * Carbon UnRegisterComponents (cpp:54-65): unregisters the generated global explosion container, then the
   * base container's children. The container is always an EveChildContainer, so Carbon's EveEntity cast holds.
   *
   * @implemented
   * @carbon
   */
  UnRegisterComponents()
  {
    if (this.generatedGlobalExplosions)
    {
      this.generatedGlobalExplosions.UnRegister(this.GetComponentRegistry());
    }
    super.UnRegisterComponents();
  }

  /**
   * Carbon Play (cpp:71-89): stops, then, when any explosion source exists, appends the shared child, collects
   * the shared subgraph, schedules the explosions and starts playback. A null shared child is not appended:
   * Carbon's BlueList Append rejects null (BlueListUtil.h:594-599).
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/play.png",
    favorite: true
  })
  Play()
  {
    this.Stop();
    if (!this.localExplosion && !this.globalExplosion && !this.localExplosions.length && !this.globalExplosions.length)
    {
      return;
    }

    this._nextLocalExplosionTime = this.localExplosionDelay;
    this._nextLocalExplosion = 0;
    if (this.localExplosionShared) this.objects.Append(this.localExplosionShared);
    this.FindSharedObjects();
    this.CalculateExplosionTimes(this._localExplosionTransforms.length);
    this.playTime = 0;
    this._countdownToGlobalExplosionStart = this.globalExplosionTime;

    this.RebuildLocalTransform();
    this.isPlaying = true;
  }

  /**
   * Carbon Stop (cpp:95-107): while registered, unregisters the spawned children and the global container
   * (the explosion itself stays registered), clears the spawned children, and drops the shared set, the
   * global instances and the global container.
   *
   * @implemented
   */
  @meta.ui({
    icon: "timeline/stop.png",
    favorite: true
  })
  Stop()
  {
    if (this.IsInRegistry())
    {
      this.UnRegisterComponents();
    }
    // Carbon's Clear drops each spawned copy's last holder (cpp:102); an object a member still holds stays.
    this.objects.DestructAllItems();
    this.isPlaying = false;
    this._sharedObjects.clear();
    this._globalExplosionInstances.length = 0;
    this.generatedGlobalExplosions = null;
  }

  /**
   * Carbon UpdateSyncronous (cpp:180-292). While playing: advances play time; past the wreck-switch time
   * removes every spawned local explosion; spawns due local explosions, each translation moved into this
   * child's local frame (cpp:207-209); spawns the global explosion(s) when the countdown elapses and registers
   * the new container when this child is registered; stops after the total duration. Then, playing or not, the
   * base container update runs.
   *
   * Quirk, reproduced (cpp:220-284): the singular globalExplosion and the globalExplosions list are
   * independent branches that each decrement the countdown, so with both authored the countdown runs at twice
   * the rate and the singular branch, which spawns first, suppresses the list.
   *
   * @implemented
   * @param {EveUpdateContext} updateContext Frame context; GetDeltaT is in seconds.
   * @param {object} params Child update params from the owner.
   * @carbon
   */
  UpdateSyncronous(updateContext, params)
  {
    if (this.isPlaying)
    {
      const dt = updateContext.GetDeltaT();
      this.playTime += dt;
      if (this.localExplosion || this.localExplosions.length)
      {
        // Small explosions are removed only when a big one follows.
        if (this.wreckSwitchTime > 0 && this.playTime > this.wreckSwitchTime && this.globalDuration > 0)
        {
          this._nextLocalExplosion = this._localExplosionTransforms.length;
          for (let i = 0; i < this.objects.length;)
          {
            const object = this.objects[i];
            if (object !== this.generatedGlobalExplosions && object !== this.localExplosionShared)
            {
              this.objects.DestructItem(object);
            }
            else
            {
              ++i;
            }
          }
        }

        while (this._nextLocalExplosionTime < dt && this._nextLocalExplosion < this._localExplosionTransforms.length)
        {
          const transform = mat4.copy(EveChildExplosion._spawnTransform, this._localExplosionTransforms[this._nextLocalExplosion]);
          // Carbon: translation = TransformCoord(translation, Inverse(m_localTransform)); one matrix, no composition.
          mat4.invert(EveChildExplosion._inverseLocal, this.localTransform);
          vec3.transformMat4(EveChildExplosion._translation, mat4.getTranslation(EveChildExplosion._translation, transform), EveChildExplosion._inverseLocal);
          transform[12] = EveChildExplosion._translation[0];
          transform[13] = EveChildExplosion._translation[1];
          transform[14] = EveChildExplosion._translation[2];
          this.SpawnLocalExplosion(transform);
          this._nextLocalExplosion++;
          if (this._nextLocalExplosion < this._localExplosionTransforms.length)
          {
            this._nextLocalExplosionTime = this._localExplosionTimes[this._nextLocalExplosion];
          }
        }

        this._nextLocalExplosionTime -= dt;
      }
      if (this.globalExplosion)
      {
        this._countdownToGlobalExplosionStart -= dt;
        if (this._countdownToGlobalExplosionStart < 0 && !this._globalExplosionInstances.length)
        {
          const instance = blue.classes.CopyTo(this.globalExplosion, null);
          if (instance)
          {
            const container = new EveChildContainer();
            this.generatedGlobalExplosions = container;
            container.SetupWithStaticRotation(this.globalScaling, quat.create(), this._globalExplosionOffset, Tr2Lod.TR2_LOD_LOW);
            container.objects.Append(instance);
            this.objects.Append(container);
            this._globalExplosionInstances.push(instance);
          }
          // Bug, reproduced (cpp:242): a failed copy leaves the container null, and a registered explosion
          // dereferences it anyway.
          if (this.IsInRegistry() && !this.generatedGlobalExplosions.IsInRegistry())
          {
            this.generatedGlobalExplosions.Register(this.GetComponentRegistry());
          }
        }
      }
      if (this.globalExplosions.length)
      {
        this._countdownToGlobalExplosionStart -= dt;
        if (this._countdownToGlobalExplosionStart < 0 && !this._globalExplosionInstances.length)
        {
          const container = new EveChildContainer();
          this.generatedGlobalExplosions = container;
          const globalExplosions = this.globalExplosions;
          for (let i = 0; i < globalExplosions.length; i++)
          {
            const globalExplosion = globalExplosions[i];
            const instance = blue.classes.CopyTo(globalExplosion, null);
            if (instance)
            {
              container.objects.Append(instance);
              this._globalExplosionInstances.push(instance);
            }
          }
          if (this.IsInRegistry() && !container.IsInRegistry())
          {
            container.Register(this.GetComponentRegistry());
          }
          this.objects.Append(container);
        }
      }

      if (this.playTime > this.totalDuration)
      {
        this.Stop();
      }
    }
    super.UpdateSyncronous(updateContext, params);
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:294-312): registers the explosion sources, not the spawned copies and
   * not the base container's children. Quirk, reproduced: the singular localExplosion is not registered.
   *
   * @implemented
   * @param {Tr2QuadRenderer} quadRenderer Quad renderer.
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    const localExplosions = this.localExplosions;
    for (let i = 0; i < localExplosions.length; i++)
    {
      const localExplosion = localExplosions[i];
      localExplosion.RegisterWithQuadRenderer(quadRenderer);
    }
    if (this.localExplosionShared) this.localExplosionShared.RegisterWithQuadRenderer(quadRenderer);
    if (this.globalExplosion) this.globalExplosion.RegisterWithQuadRenderer(quadRenderer);
    const globalExplosions = this.globalExplosions;
    for (let i = 0; i < globalExplosions.length; i++)
    {
      const globalExplosion = globalExplosions[i];
      globalExplosion.RegisterWithQuadRenderer(quadRenderer);
    }
  }

  /**
   * Carbon CalculateExplosionTimes (cpp:113-141): a random delay per local explosion, scaled by the interval
   * factor raised to its index; the global start, total duration and wreck-switch time follow from them.
   *
   * Uses the shared CRT quotient, including the native inclusive upper endpoint.
   *
   * @implemented
   * @param {number} localExplosionCount Number of local explosions.
   * @carbon
   */
  CalculateExplosionTimes(localExplosionCount)
  {
    this._localExplosionTimes.length = 0;
    let timeUntilLastLocalExplosion = 0;
    this.globalExplosionTime = 0;
    this.totalDuration = 0;

    if (localExplosionCount !== 0)
    {
      timeUntilLastLocalExplosion += this.localExplosionDelay;
      this.globalExplosionTime += this.globalExplosionDelay;
    }

    for (let i = 0; i < localExplosionCount; i++)
    {
      const explosionTime = this.localExplosionIntervalFactor ** i * this.localExplosionInterval * carbonRandom.triFloatRandom01();
      this._localExplosionTimes.push(explosionTime);
      timeUntilLastLocalExplosion += explosionTime;
    }
    const totalLocalDuration = this.localDuration + timeUntilLastLocalExplosion;
    this.globalExplosionTime += timeUntilLastLocalExplosion;

    // Max because an explosion may have no global part.
    this.totalDuration = Math.max(totalLocalDuration, this.globalExplosionTime + this.globalDuration);

    this.wreckSwitchTime = this.globalExplosionTime + this.wreckSwitchOffsetFromGlobalStart;
  }

  /**
   * Carbon FindSharedObjects (cpp:319-388): collects every object reachable from localExplosionShared through
   * persisted IROOT/IROOTPTR rows of each class's table and its exposure parents' (cpp:341-363), and the items of a
   * list or dictionary member (cpp:364-386). Carbon's extra push of the current object (cpp:360) is a no-op on the
   * visited set.
   *
   * @adapted Carbon pushes an embedded list or dictionary and walks its items when it pops it; a JavaScript list is
   *   no Blue object, so its row's items are pushed in its place. A Blue math wrapper, an untyped embed and a
   *   structure list hold no Blue object here and are not pushed.
   * @carbon
   */
  FindSharedObjects()
  {
    this._sharedObjects.clear();
    if (!this.localExplosionShared) return;

    const stack = [ this.localExplosionShared ];
    while (stack.length)
    {
      const node = stack.pop();
      if (this._sharedObjects.has(node)) continue;
      this._sharedObjects.add(node);

      for (let type = ClassInfo.exposeToBlue(node.constructor); type !== null; type = type.parentClassInfo)
      {
        const memberTable = type.memberTable;
        for (let i = 0; i < memberTable.length; i++)
        {
          const row = memberTable[i];
          if (row.origin !== ClassInfo.Origin.BLUE || (row.editFlags & EDITFLAGS.PERSIST) === 0) continue;
          if (row.type !== VARTYPE.IROOT && row.type !== VARTYPE.IROOTPTR) continue;
          if (row.edgeKind === null || row.iid === "IBlueStructureList" || (row.edgeKind === "embed" && row.edgeType.length === 0)) continue;
          // BLUEMAPMEMBEROFFSET (cpp:348): an element row (be.ATTR_INDEX) is that element of its array member.
          const value = row.index >= 0 ? node[row.key][row.index] : node[row.key];
          if (!value) continue;
          if (row.collection === "list")
          {
            for (let j = 0; j < value.length; j++)
            {
              const item = value[j];
              if (item) stack.push(item);
            }
          }
          else stack.push(value);
        }
      }
    }
  }

  /**
   * Carbon CopyElement (cpp:401-422), the copier override: a shared object is aliased into the copy instead of
   * duplicated; anything else falls back to the ordinary copier.
   *
   * @adapted Carbon's static callback receives the explosion as void* context and writes an out-pointer; this is
   *   bound to the explosion and returns the copier override's `{ result, dest }` record.
   * @param {object} source Object being copied.
   * @returns {{result: number, dest?: object}} Copier override result.
   * @carbon
   */
  CopyElement(source)
  {
    return this._sharedObjects.has(source)
      ? { result: ICopier.OverrideResult.SUCCESS, dest: source }
      : { result: ICopier.OverrideResult.FALLBACK };
  }

  /**
   * Carbon UpdateEmitter (cpp:435-449), the post-copy callback: a copied Tr2SphereShapeAttributeGenerator is
   * moved into the explosion's frame so shared particle systems keep working. Transcribed oddity: the donor's
   * sandwich composes to conj(rot) * position * rot, the inverse of TriVectorRotateQuaternion, carried as written.
   * Static in Carbon (a C callback), camelCase here by the statics rule.
   * @param {object} dest Copied object.
   * @param {{position: vec3, rotation: quat}} transform Local explosion transform.
   * @carbon
   */
  static updateEmitter(dest, transform)
  {
    // Carbon BlueCastPtr to Tr2SphereShapeAttributeGeneratorPtr (cpp:438): the copier visits every copied object.
    const generator = BeClasses.DynamicCast(dest, Tr2SphereShapeAttributeGenerator);
    if (!generator) return;

    const position = vec3.create();
    const rotation = quat.create();
    generator.GetTransform(position, rotation);

    const conjugate = quat.conjugate(quat.create(), transform.rotation);
    const pure = quat.set(quat.create(), position[0], position[1], position[2], 0);
    // XMQuaternionMultiply(a, b) is b*a, so the donor's nesting is conj * position * rot in Hamilton order.
    const sandwich = quat.multiply(quat.create(), quat.multiply(quat.create(), conjugate, pure), transform.rotation);
    vec3.set(position, sandwich[0], sandwich[1], sandwich[2]);

    // rotation' = XMQuaternionMultiply(transform.rotation, rotation) = rotation * transform.rotation (Hamilton).
    quat.multiply(rotation, rotation, transform.rotation);

    generator.SetTransform(vec3.add(position, position, transform.position), rotation);
  }

  /**
   * Carbon SpawnLocalExplosion (cpp:457-480): decomposes the transform, copies a source (the local explosion,
   * or a random entry of localExplosions) through the shared-preserving copier, sets the copy up at LOW lod
   * and appends it.
   *
   * Uses the native CRT rand() % n selection.
   *
   * @implemented
   * @param {mat4} transform Local explosion transform in this child's local frame.
   * @carbon
   */
  SpawnLocalExplosion(transform)
  {
    if (!this.localExplosion && !this.localExplosions.length)
    {
      return;
    }

    const t = { rotation: quat.create(), position: vec3.create() };
    const scale = vec3.create();
    mat4.decomposeCarbon(transform, t.rotation, t.position, scale);

    let localExplosion = this.localExplosion;
    if (this.localExplosions.length)
    {
      localExplosion = this.localExplosions[(carbonRandom.crtRand() % (this.localExplosions.length))];
    }
    const instance = blue.classes.CopyTo__Callbacks(
      localExplosion,
      null,
      source => this.CopyElement(source),
      null,
      (_source, dest) => EveChildExplosion.updateEmitter(dest, t),
      null
    );
    if (!instance)
    {
      return;
    }
    instance.Setup(scale, t.rotation, t.position, Tr2Lod.TR2_LOD_LOW);
    this.objects.Append(instance);
  }

  static _spawnTransform = mat4.create();
  static _inverseLocal = mat4.create();
  static _translation = vec3.create();
}

// EveChildExplosion_Blue.cpp ends this concrete interface table without chaining its base.
