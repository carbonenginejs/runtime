import { BlueList } from "#blue";

import { exposure as be } from "#be";
import { IListNotify } from "#exposure/interfaces/IListNotify";
import { ITr2CurveSetOwner } from "../../curves/ITr2CurveSetOwner.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveMeshOverlayEffect.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveMeshOverlayEffect.cpp
// Source: trinity/trinity/Eve/SpaceObject/Attachments/EveMeshOverlayEffect_Blue.cpp
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { ITr2ControllerOwner } from "../../controllers/ITr2ControllerOwner.js";
import { TriBatchType } from "#consts/graphics";
import { type } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { Tr2RenderBatch, TriRenderBatchAreaBlock } from "../../core/batch/TriRenderBatch/index.js";
import { Tr2EffectStateManager } from "../../shader/Tr2EffectStateManager.js";
import { CarbonVertexElements } from "../../core/vertex/vertexUsage.js";
import { ITr2Controller } from "../../controllers/ITr2Controller/ITr2Controller.js";
import { UnlinkReason } from "../../controllers/enums.js";
import { Tr2Effect } from "../../shader/Tr2Effect.js";


/**
 * Named overlay pass attached to a mesh, holding one effect list per batch type
 * together with the curve set and controllers that animate them.
 */
@be.define({
  name: "EveMeshOverlayEffect",
  boundaries: [
    "controllers"
  ],
  // EveMeshOverlayEffect.h:32-36: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, IListNotify, ITr2ControllerOwner, ITr2CurveSetOwner ],
  // EveMeshOverlayEffect_Blue.cpp:13-29, in Carbon's order.
  interfaces: [ IInitialize, IListNotify, ITr2ControllerOwner, ITr2CurveSetOwner ],
  members: [
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "update", be.READWRITE ],
    [ be.ATTR, "curveSet", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "opaqueEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "decalEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "transparentEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "additiveEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "distortionEffects", be.READ | be.PERSIST ],
    [ be.ATTR, "controllers", be.READ | be.PERSIST ]
  ]
})
export class EveMeshOverlayEffect extends IInitialize
{
  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_controllers (PITr2ControllerVector) [READ, PERSIST] */
  @type.list("ITr2Controller")
  controllers = new BlueList();

  /**
   * Unlinks controllers for deletion and detaches this owner's native back pointers.
   * Carbon: ~EveMeshOverlayEffect (trinity/trinity/Eve/SpaceObject/Attachments/EveMeshOverlayEffect.cpp:16-22).
   * @adapted Detaches the owned controller-list observer as BlueList member destruction does (blueexposure/include/BlueListUtil.h:198-204).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Unlink(UnlinkReason.DELETING);
    }
    this.controllers.SetNotify(null);
  }

  /** m_curveSet (TriCurveSetPtr) [READWRITE, PERSIST] */
  @type.object.ref("TriCurveSet")
  curveSet = null;

  /** m_additiveEffects (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  additiveEffects = new BlueList();

  /** m_decalEffects (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  decalEffects = new BlueList();

  /** m_distortionEffects (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  distortionEffects = new BlueList();

  /** m_opaqueEffects (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  opaqueEffects = new BlueList();

  /** m_transparentEffects (PTr2EffectVector) [READ, PERSIST] */
  @type.list("Tr2Effect")
  transparentEffects = new BlueList();

  /** m_update (bool) [READWRITE] */
  @type.boolean
  update = true;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * Carbon EveMeshOverlayEffect constructor (cpp:38).
   *
   * @implemented
   */
  constructor()
  {
    super();
    this.controllers.SetNotify(this);
  }

  /**
   * Returns the effect list for a batch type, or null when the overlay is hidden
   * or the batch type has no list of its own.
   *
   * @adapted Carbon reports success through a bool out-parameter; JavaScript returns null
   *   for unsupported or hidden batches.
   * @carbon
   * @param {number} batchType The TriBatchType being drawn.
   * @returns {BlueList|null} The effect list for that batch type, or null.
   */
  GetEffects(batchType)
  {
    if (!this.display) return null;

    switch (batchType)
    {
      case TriBatchType.TRIBATCHTYPE_OPAQUE: return this.opaqueEffects;
      case TriBatchType.TRIBATCHTYPE_DECAL: return this.decalEffects;
      case TriBatchType.TRIBATCHTYPE_TRANSPARENT: return this.transparentEffects;
      case TriBatchType.TRIBATCHTYPE_ADDITIVE: return this.additiveEffects;
      case TriBatchType.TRIBATCHTYPE_DISTORTION: return this.distortionEffects;
      default: return null;
    }
  }

  /**
   * Reports whether the overlay applies to the opaque batch alone or to all
   * batches, given the batch type being queried.
   *
   * @implemented
   * @carbon
   * @param {number} batchType The TriBatchType being drawn.
   * @returns {number} TYPE_OPAQUEONLY for the opaque batch, otherwise TYPE_ALL.
   */
  GetType(batchType)
  {
    return batchType === TriBatchType.TRIBATCHTYPE_OPAQUE
      ? EveMeshOverlayEffect.OverlayType.TYPE_OPAQUEONLY
      : EveMeshOverlayEffect.OverlayType.TYPE_ALL;
  }

  /**
   * Reports whether the overlay contributes any transparent effects, which
   * decides whether it needs a transparent pass.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when there is at least one transparent effect.
   */
  HasTransparentArea()
  {
    return this.transparentEffects.length > 0;
  }

  /**
   * Sets a shader option on every effect across all five batch lists.
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The option value set on every effect.
   */
  SetShaderOption(name, value)
  {
    const items = this._effectLists();
    for (let i = 0; i < items.length; i++)
    {
      const effects = items[i];
      for (let j = 0; j < effects.length; j++)
      {
        const effect = effects[j];
        effect.SetOption(name, value);
      }
    }
  }

  /**
   * Links each controller that is not already linked to this overlay so it can
   * resolve the overlay's variables; always succeeds.
   *
   * @adapted Blue root locking is represented by the hydrated JavaScript object identity.
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      if (!controller.IsLinked()) controller.Link(this);
    }
    return true;
  }

  /**
   * Applies a Blue list notification for the controller list: links inserted
   * controllers, unlinks removed ones and unlinks all of them on unload start;
   * loading events and notifications for any other list are ignored.
   *
   * @adapted Plain JavaScript arrays do not raise Blue IList notifications; callers forward
   *   the equivalent event explicitly.
   * @carbon
   * @param {number} event The list event, a BLUELISTEVENT value with its flags.
   * @param {number} [_key=0] The index of the changed entry; unused.
   * @param {number} [_key2=0] The second index of a swap or move; unused.
   * @param {ITr2Controller|null} [value=null] The inserted or removed controller.
   * @param {BlueList} [list=this.controllers] The list that changed; only the controller list is handled.
   */
  OnListModified(event, _key = 0, _key2 = 0, value = null, list = this.controllers)
  {
    if (list !== this.controllers || (event & BLUELISTEVENT.BELIST_LOADING) !== 0) return;

    switch (event & BLUELISTEVENT.BELIST_EVENTMASK)
    {
      case BLUELISTEVENT.BELIST_INSERTED:
        value.Link(this);
        break;
      case BLUELISTEVENT.BELIST_REMOVED:
        value.Unlink();
        break;
      case BLUELISTEVENT.BELIST_UNLOADSTART:
        for (let i = 0; i < this.controllers.length; i++)
        {
          const controller = this.controllers[i];
          controller.Unlink();
        }
        break;
    }
  }

  /**
   * Forwards a named variable value to every controller.
   *
   * @implemented
   * @carbon
   * @param {string} name The controller variable name.
   * @param {number} value The value handed to every controller.
   */
  SetControllerVariable(name, value)
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.SetVariable(name, value);
    }
  }

  /**
   * Forwards a named event to every controller.
   *
   * @implemented
   * @carbon
   * @param {string} name The event name handed to every controller.
   */
  HandleControllerEvent(name)
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.HandleEvent(name);
    }
  }

  /**
   * Starts every controller attached to the overlay.
   *
   * @implemented
   * @carbon
   */
  StartControllers()
  {
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Start();
    }
  }

  /**
   * Plays the overlay's curve set when its name matches: a named time range
   * plays that range, otherwise the range is reset and the set plays from the
   * start; a name that does not match is ignored.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} [rangeName=""] The named time range to play; empty plays from the start.
   */
  PlayCurveSet(name, rangeName = "")
  {
    const curveSet = this._matchingCurveSet(name);
    if (!curveSet) return;
    if (rangeName) curveSet.PlayTimeRange(rangeName);
    else
    {
      curveSet.ResetTimeRange();
      curveSet.Play();
    }
  }

  /**
   * Stops the overlay's curve set when its name matches, and does nothing
   * otherwise.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   */
  StopCurveSet(name)
  {
    const curveSet = this._matchingCurveSet(name);
    if (curveSet !== null) curveSet.Stop();
  }

  /**
   * Returns the longest curve duration in the named curve set, or 0 when the
   * name does not match the overlay's set.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @returns {number} The longest curve duration, or 0.
   */
  GetCurveSetDuration(name)
  {
    // Carbon cpp:240-254: max( 0, duration ) when the name matches.
    const curveSet = this._matchingCurveSet(name);
    return curveSet ? Math.max(0, curveSet.GetMaxCurveDuration()) : 0;
  }

  /**
   * Returns the duration of a named time range within the named curve set, or 0
   * when either name does not match.
   *
   * @implemented
   * @carbon
   * @param {string} name The curve set name to match.
   * @param {string} rangeName The named time range to measure.
   * @returns {number} The range duration, or 0.
   */
  GetRangeDuration(name, rangeName)
  {
    // Carbon cpp:256-271.
    const curveSet = this._matchingCurveSet(name);
    return curveSet ? Math.max(0, curveSet.GetRangeDuration(rangeName)) : 0;
  }

  /**
   * Advances the curve set with the supplied real and simulation times and steps
   * every controller, matching Carbon's fixed 0.5 controller step; skipped
   * entirely when updates are disabled or no curve set is assigned.
   *
   * @implemented
   * @carbon
   * @param {number} realTime The real time handed to the curve set.
   * @param {number} simTime The simulation time handed to the curve set.
   */
  Update(realTime, simTime)
  {
    if (!this.update || !this.curveSet) return;
    this.curveSet.Update__RealTimeSimTime(realTime, simTime);
    for (let i = 0; i < this.controllers.length; i++)
    {
      const controller = this.controllers[i];
      controller.Update(0.5);
    }
  }

  /**
   * Returns the five per-batch effect lists so callers can apply an operation to
   * every effect the overlay owns.
   *
   * @returns {Array<BlueList>} The opaque, decal, transparent, additive and distortion lists.
   */
  _effectLists()
  {
    return [
      this.opaqueEffects,
      this.decalEffects,
      this.transparentEffects,
      this.additiveEffects,
      this.distortionEffects
    ];
  }

  /**
   * Returns the owned curve set when its name matches the requested one,
   * otherwise null.
   *
   * @param {string} name The curve set name to match.
   * @returns {TriCurveSet|null} The owned curve set, or null.
   */
  _matchingCurveSet(name)
  {
    const curveSet = this.curveSet;
    return curveSet !== null && curveSet.GetName() === name ? curveSet : null;
  }

  // Carbon's free functions declared in EveMeshOverlayEffect.h:107-133, as statics on their owner.
  // The two EmitOverlayBatches overloads differ only in their vector type, one array in JS.

  /**
   * Builds Carbon's two cached overlay area-block lists for a normal mesh.
   * TYPE_ALL contains opaque, transparent and decal areas; TYPE_OPAQUEONLY
   * contains opaque areas alone. Tr2MeshBase applies Carbon's shadow-casting
   * filter while collecting opaque blocks.
   *
   * @param {Tr2MeshBase} mesh The mesh whose area blocks are collected.
   * @param {Array<Array<TriRenderBatchAreaBlock>>} out The two block lists, indexed by OverlayType; both are cleared and refilled.
   * @returns {Array<Array<TriRenderBatchAreaBlock>>} `out`.
   */
  static collectOverlayAreaBlocks(mesh, out)
  {
    for (let i = 0; i < out.length; i++)
    {
      const blocks = out[i];
      blocks.length = 0;
    }

    const all = out[EveMeshOverlayEffect.OverlayType.TYPE_ALL];
    mesh.CollectAreaBlocks(all, TriBatchType.TRIBATCHTYPE_OPAQUE);
    mesh.CollectAreaBlocks(all, TriBatchType.TRIBATCHTYPE_TRANSPARENT);
    mesh.CollectAreaBlocks(all, TriBatchType.TRIBATCHTYPE_DECAL);
    mesh.CollectAreaBlocks(
      out[EveMeshOverlayEffect.OverlayType.TYPE_OPAQUEONLY],
      TriBatchType.TRIBATCHTYPE_OPAQUE);

    for (let j = 0; j < out.length; j++)
    {
      const blocks = out[j];
      TriRenderBatchAreaBlock.Optimize(blocks);
    }
    return out;
  }

  /**
   * Emits one overlay vector over its batch-type-selected area blocks.
   *
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on every batch.
   * @param {number} batchType The TriBatchType that selects each overlay's effects and block list.
   * @param {Array<EveMeshOverlayEffect>} overlays The overlays to draw.
   * @param {Array<Array<TriRenderBatchAreaBlock>>} areaBlocks The block lists from collectOverlayAreaBlocks.
   * @param {TriGeometryRes} geometry The geometry the blocks index into.
   * @param {number} meshIndex The mesh within the geometry.
   * @param {object|null} [lod=null] The mesh LOD the draw arguments are resolved against.
   * @param {boolean} [reverseWinding=false] True to draw with reversed winding.
   * @returns {boolean} True when any batch was committed.
   */
  static emitOverlayBatches(
    accumulator,
    perObjectData,
    batchType,
    overlays,
    areaBlocks,
    geometry,
    meshIndex,
    lod = null,
    reverseWinding = false)
  {
    let committed = false;

    for (let i = 0; i < overlays.length; i++)
    {
      const overlay = overlays[i];
      const effects = overlay.GetEffects(batchType);
      if (!effects) continue;

      const blocks = areaBlocks[overlay.GetType(batchType)];
      for (let j = 0; j < effects.length; j++)
      {
        const effect = effects[j];
        // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
        if (!effect.IsGood()) continue;
        for (let k = 0; k < blocks.length; k++)
        {
          const block = blocks[k];
          committed = EveMeshOverlayEffect._commitOverlayBlock(
            accumulator, perObjectData, effect, geometry, meshIndex, block, lod, 0, reverseWinding) || committed;
        }
      }
    }

    return committed;
  }

  /**
   * Emits Carbon's maximum-priority armor/hull damage pass over TYPE_ALL.
   *
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batches.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on every batch.
   * @param {Tr2Effect} effect The damage material; nothing is drawn while it is not good.
   * @param {Array<Array<TriRenderBatchAreaBlock>>} areaBlocks The block lists from collectOverlayAreaBlocks.
   * @param {TriGeometryRes} geometry The geometry the blocks index into.
   * @param {number} meshIndex The mesh within the geometry.
   * @param {object|null} [lod=null] The mesh LOD the draw arguments are resolved against.
   * @param {boolean} [reverseWinding=false] True to draw with reversed winding.
   * @returns {boolean} True when any batch was committed.
   */
  static emitDamageOverlayBatches(
    accumulator,
    perObjectData,
    effect,
    areaBlocks,
    geometry,
    meshIndex,
    lod = null,
    reverseWinding = false)
  {
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    if (!effect.IsGood()) return false;
    let committed = false;
    const items = areaBlocks[EveMeshOverlayEffect.OverlayType.TYPE_ALL];
    for (let i = 0; i < items.length; i++)
    {
      const block = items[i];
      committed = EveMeshOverlayEffect._commitOverlayBlock(
        accumulator, perObjectData, effect, geometry, meshIndex, block, lod, 0xffffffff, reverseWinding) || committed;
    }
    return committed;
  }

  /**
   * One overlay block batch (EveMeshOverlayEffect.cpp:338-351): the LOD's mesh
   * declaration and allocations, drawn over the block's areas. The declaration
   * is interned from the mesh's decoded elements, as Tr2MeshBase's area batches
   * do; the LOD rides on the geometry source so the render context realizes
   * the same LOD the draw arguments were resolved against.
   *
   * @param {ITriRenderBatchAccumulator} accumulator Receives the batch.
   * @param {Tr2PerObjectData} perObjectData The per-object data set on the batch.
   * @param {Tr2Effect} material The material of the batch.
   * @param {TriGeometryRes} geometry The geometry the block indexes into.
   * @param {number} meshIndex The mesh within the geometry.
   * @param {TriRenderBatchAreaBlock} block The index range to draw.
   * @param {object|null} lod The mesh LOD the draw arguments are resolved against.
   * @param {number} priority The batch priority; 0 leaves the default.
   * @param {boolean} reverseWinding True to draw with reversed winding.
   * @returns {boolean} True when the batch was committed.
   */
  static _commitOverlayBlock(
    accumulator,
    perObjectData,
    material,
    geometry,
    meshIndex,
    block,
    lod,
    priority,
    reverseWinding)
  {
    const batch = new Tr2RenderBatch();
    batch.SetMaterial(material);
    if (!batch.IsValid()) return false;

    batch.SetGeometrySource(geometry, meshIndex, block.startIndex, block.count, reverseWinding, lod);

    const elements = CarbonVertexElements(geometry.GetMeshVertexElements(meshIndex));
    if (elements.length)
    {
      batch.SetVertexDeclaration(Tr2EffectStateManager.getVertexDeclarationHandle(elements));
    }

    batch.SetPerObjectData(perObjectData);
    if (priority !== 0) batch.SetPriority(priority);

    const draw = Tr2RenderBatch.resolveDrawArguments(
      lod, block.startIndex, block.count, reverseWinding);
    if (!draw) return false;

    batch.SetDrawIndexedInstanced(
      draw.indexCountPerInstance,
      draw.instanceCount,
      draw.startIndexLocation,
      draw.baseVertexLocation,
      draw.startInstanceLocation);

    return accumulator.Commit(batch) === true;
  }

  /** @carbon */
  static OverlayType = Object.freeze({
    TYPE_OPAQUEONLY: 0,
    TYPE_ALL: 1,
    TYPE_COUNT: 2
  });

  /**
   * Reads one named controller variable.
   *
   * @adapted Returns a value or null in place of Carbon's boolean plus float output.
   * @param {string} _name The variable's name.
   * @returns {number|null} Its value, or null when no controller exposes it.
   * @carbon
   * @delegates ITr2ControllerOwner#GetControllerValueByName
   */
  GetControllerValueByName(_name)
  {
    return ITr2ControllerOwner.prototype.GetControllerValueByName.call(this, _name);
  }

  /**
   * Names the roots a dynamic binding path may start from.
   *
   * Carbon's default contributes the owner itself, and so does this one: an
   * object with no other roots to offer is still a binding root.
   *
   * @adapted Writes the receiver into a JavaScript object map and returns that map.
   * @param {object} out Caller-owned map, mutated in place.
   * @returns {object} The same map.
   * @carbon
   * @delegates ITr2ControllerOwner#GetBindingRoots
   */
  GetBindingRoots(out)
  {
    return ITr2ControllerOwner.prototype.GetBindingRoots.call(this, out);
  }

  /**
   * Adopts a controller, however it arrived - SOF, a resource, or code.
   *
   * @implemented
   * @param {object} _controller An `ITr2Controller`.
   * @carbon
   * @returns {void}
   * @delegates ITr2ControllerOwner#AddController
   */
  AddController(_controller)
  {
    return ITr2ControllerOwner.prototype.AddController.call(this, _controller);
  }

  /**
   * Leaves explicit curve-set updates to owners that override this native default.
   *
   * @implemented
   * @param {string} _name The curve set name.
   * @param {number} _time The time supplied by the caller.
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#UpdateCurveSet
   */
  UpdateCurveSet(_name, _time)
  {
    return ITr2CurveSetOwner.prototype.UpdateCurveSet.call(this, _name, _time);
  }

  /**
   * Leaves starting all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#PlayAllCurveSets
   */
  PlayAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.PlayAllCurveSets.call(this);
  }

  /**
   * Leaves stopping all curve sets to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2CurveSetOwner#StopAllCurveSets
   */
  StopAllCurveSets()
  {
    return ITr2CurveSetOwner.prototype.StopAllCurveSets.call(this);
  }
}
