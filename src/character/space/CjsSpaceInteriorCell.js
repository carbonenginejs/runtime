import { blue, IsMatch } from "#blue";
import { meta, type } from "#schema";
import { BLUELISTEVENT } from "#consts/blue";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { EveChildContainer } from "../../trinity/eve/child/EveChildContainer.js";
import { Tr2VariableStore } from "../../trinity/core/variable/Tr2VariableStore.js";
import { TriVariableContentType } from "../../trinity/generated/trinityCore/enums.js";

/**
 * A cell of `CjsSpaceInterior`: one room, an Eve child container whose children (`objects`) are the room's statics as
 * `EveChildMesh` children. Its interior updates it, culls it and draws it as `EveSpaceObject2` does its effect
 * children, handing itself as the space object parent, so the cell's meshes take the interior's per-object data, its
 * SH among it, as any child mesh takes its parent's (EveChildMesh.cpp:995-997). It is placed in the interior's space
 * by its own scaling, rotation and translation.
 *
 * Its reflection map, its own (`reflectionMapPath`) or the one its interior hands it, is `CellReflectionMap` in its
 * variable store, which it hands to its statics' effects, as Incarna's cell was its statics' store
 * (Tr2InteriorStatic.cpp:202-223 at trinity 24d033fa~1). Its box, the union of its statics' boxes in the interior's
 * space, decides which characters it holds; each takes the map of a cell it is in (`TestCellIntersectionAndAdd`).
 *
 * Ours: current Carbon has no interior cell (Incarna's `Tr2InteriorCell` was removed in trinity 24d033fa). Incarna's
 * statics in a space scene are Eve children.
 *
 * Modelled on: EveChildContainer (trinity/trinity/Eve/SpaceObject/Children/EveChildContainer.h:33-49)
 */
@meta.define({
  name: "CjsSpaceInteriorCell",
  inherit: [ EveChildContainer ],
  chainTo: EveChildContainer,
  members: [
    [ meta.ATTR, "reflectionMapPath", meta.READWRITE | meta.NOTIFY | meta.PERSIST ],
    [ meta.ATTR, "isUnbounded", meta.READWRITE | meta.PERSIST ],
    [ meta.ATTR, "variableStore", meta.READ ]
  ]
})
export class CjsSpaceInteriorCell extends EveChildContainer
{
  /** Its own reflection map, which takes the place of its interior's; empty for none (Tr2InteriorCell m_reflectionMapPath). */
  @type.path("TriTextureRes")
  reflectionMapPath = "";

  /** Whether it holds every character, whatever its box (Tr2InteriorCell m_isUnbounded). */
  @type.boolean
  isUnbounded = false;

  /** The store its statics' effects read `CellReflectionMap` from, over the global store (Tr2InteriorCell m_variableStore). */
  @type.object.ref("Tr2VariableStore")
  variableStore = new Tr2VariableStore();

  /** Its own reflection map, from `reflectionMapPath` (Tr2InteriorCell m_reflectionMapRes). */
  _reflectionMap = null;

  /** The reflection map its interior hands it. */
  _interiorReflectionMap = null;

  /** Its box in its interior's space, and whether a static has given it one (Tr2InteriorCell m_minBounds, m_maxBounds, m_boundingBoxReady). */
  _minBounds = vec3.create();
  _maxBounds = vec3.create();
  _boundingBoxReady = false;

  /** The characters it holds (Tr2InteriorCell m_dynamics). */
  _dynamics = [];

  static scratch = {
    mat4_0: mat4.create(),
    vec3_0: vec3.create(),
    vec3_1: vec3.create()
  };

  /**
   * Its container's initialization, then its reflection map loaded, as `Tr2InteriorCell::Initialize` loads it
   * (Tr2InteriorCell.cpp:59-62 at trinity 24d033fa~1).
   *
   * @returns {boolean} True.
   */
  Initialize()
  {
    super.Initialize();
    this._SetReflectionMapPath();
    return true;
  }

  /**
   * A change of `reflectionMapPath` loads the map again, as `Tr2InteriorCell::OnModified` does
   * (Tr2InteriorCell.cpp:104-107 at trinity 24d033fa~1); every change then reaches its container.
   *
   * @param {*} [value] The changed member.
   * @returns {boolean} True.
   */
  _OnNotifyMember(value = null)
  {
    if (IsMatch(value, "reflectionMapPath")) this._SetReflectionMapPath();
    return super._OnNotifyMember(value);
  }

  /**
   * Its own reflection map from `reflectionMapPath`, through resMan; none for an empty path. Modelled on:
   * Tr2InteriorCell::SetReflectionMapPath (Interior/Tr2InteriorCell.cpp:85-99 at trinity 24d033fa~1).
   *
   * @returns {void}
   */
  _SetReflectionMapPath()
  {
    this._reflectionMap = this.reflectionMapPath ? blue.resMan.GetResource(this.reflectionMapPath) : null;
  }

  /**
   * Takes the reflection map its interior hands it, which its own takes the place of.
   *
   * @param {object|null} map The interior's reflection map.
   * @returns {void}
   */
  SetInteriorReflectionMap(map)
  {
    this._interiorReflectionMap = map;
  }

  /**
   * Its reflection map: its own, or its interior's. Modelled on: Tr2InteriorCell::GetReflectionMap
   * (Interior/Tr2InteriorCell.cpp:326-329 at trinity 24d033fa~1), which has no interior's to fall back to.
   *
   * @returns {object|null} The map.
   */
  GetReflectionMap()
  {
    return this._reflectionMap ?? this._interiorReflectionMap;
  }

  /**
   * Its container's list handling, then each static it takes reads its store: every area's effect of the static's
   * mesh, as `Tr2InteriorStatic::BindLowLevelShaders` hands its cell's store to its meshes
   * (Interior/Tr2InteriorStatic.cpp:202-223 at trinity 24d033fa~1).
   *
   * @param {number} event The BLUELISTEVENT.
   * @param {number} [key] The index.
   * @param {number} [key2] The second index.
   * @param {object|null} [value] The item.
   * @param {BlueList|null} [list] The list.
   * @returns {void}
   */
  OnListModified(event, key = 0, key2 = 0, value = null, list = null)
  {
    super.OnListModified(event, key, key2, value, list);
    if (list === this.objects && (event & BLUELISTEVENT.BELIST_EVENTMASK) === BLUELISTEVENT.BELIST_INSERTED && value.mesh !== null)
    {
      const areas = value.mesh.GetAllAreas();
      for (let i = 0; i < areas.length; i++) areas[i].effect.SetVariableStore(this.variableStore);
    }
  }

  /**
   * Its container's update, then its reflection map registered in its store, kept alive while it is its own, as
   * `Tr2InteriorCell::Update` registers its maps (Interior/Tr2InteriorCell.cpp:313-323 at trinity 24d033fa~1).
   *
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {EveChildUpdateParams} params Its interior's update parameters.
   * @returns {void}
   */
  UpdateSyncronous(updateContext, params)
  {
    super.UpdateSyncronous(updateContext, params);
    if (this._reflectionMap !== null) this._reflectionMap.KeepAlive();
    this.variableStore.RegisterVariableInternal("CellReflectionMap", TriVariableContentType.TRIVARIABLE_TEXTURE_RES, this.GetReflectionMap());
  }

  /**
   * Its container's update, then its box rebuilt from its statics' new transforms.
   *
   * @param {object} updateContext The frame's EveUpdateContext.
   * @param {EveChildUpdateParams} params Its interior's update parameters.
   * @returns {void}
   */
  UpdateAsyncronous(updateContext, params)
  {
    super.UpdateAsyncronous(updateContext, params);
    this.RebuildBoundingBox();
  }

  /**
   * Its box in its interior's space: the union of each static's mesh bounds under the static's transform and its own;
   * ready once a static's mesh has bounds. Modelled on: Tr2InteriorCell::RebuildBoundingBox
   * (Interior/Tr2InteriorCell.cpp:555-577 at trinity 24d033fa~1).
   *
   * @adapted rebuilt every update, where Incarna rebuilt it while it was not ready, since the cell has a transform of
   *   its own.
   * @returns {void}
   */
  RebuildBoundingBox()
  {
    const { mat4_0, vec3_0, vec3_1 } = CjsSpaceInteriorCell.scratch;
    vec3.set(this._minBounds, Infinity, Infinity, Infinity);
    vec3.set(this._maxBounds, -Infinity, -Infinity, -Infinity);
    this._boundingBoxReady = false;

    const objects = this.objects;
    for (let i = 0; i < objects.length; i++)
    {
      const mesh = objects[i].mesh;
      if (mesh === null) continue;
      const bounds = mesh.GetBounds();
      if (bounds === null) continue;

      // Carbon (row-vector): static local * cell local - the static's transform first.
      mat4.multiply(mat4_0, this.localTransform, objects[i].localTransform);
      vec3.copy(vec3_0, bounds.min);
      vec3.copy(vec3_1, bounds.max);
      box3.bounds.boundingBoxTransformCarbon(vec3_0, vec3_1, mat4_0);
      box3.bounds.union(this._minBounds, this._maxBounds, this._minBounds, this._maxBounds, vec3_0, vec3_1);
      this._boundingBoxReady = true;
    }
  }

  /**
   * Its box, and whether it is ready. Modelled on: Tr2InteriorCell::GetBoundingBox
   * (Interior/Tr2InteriorCell.cpp:223-229 at trinity 24d033fa~1).
   *
   * @param {vec3} min Receives the minimum.
   * @param {vec3} max Receives the maximum.
   * @returns {boolean} Whether the box is ready.
   */
  GetBoundingBox(min, max)
  {
    vec3.copy(min, this._minBounds);
    vec3.copy(max, this._maxBounds);
    return this._boundingBoxReady;
  }

  /**
   * Whether it holds every character. Modelled on: Tr2InteriorCell::IsUnbounded
   * (Interior/Tr2InteriorCell.cpp:247-250 at trinity 24d033fa~1).
   *
   * @returns {boolean}
   */
  IsUnbounded()
  {
    return this.isUnbounded;
  }

  /**
   * Whether a box in its interior's space touches its own: always while unbounded, never while its box is not ready.
   * Modelled on: Tr2InteriorCell::IntersectsAABB (Interior/Tr2InteriorCell.cpp:713-729 at trinity 24d033fa~1), with
   * IntersectAxisAlignedBoxAxisAlignedBox's inclusive test (Utilities/BoundingBox.cpp:268-280).
   *
   * @param {vec3} min The box's minimum.
   * @param {vec3} max The box's maximum.
   * @returns {boolean}
   */
  IntersectsAABB(min, max)
  {
    if (this.isUnbounded) return true;
    if (!this._boundingBoxReady) return false;

    const cellMin = this._minBounds, cellMax = this._maxBounds;
    return !(cellMin[0] > max[0] || cellMin[1] > max[1] || cellMin[2] > max[2] ||
      min[0] > cellMax[0] || min[1] > cellMax[1] || min[2] > cellMax[2]);
  }

  /**
   * Holds a character that is in it. Modelled on: Tr2InteriorCell::AddDynamic
   * (Interior/Tr2InteriorCell.cpp:365-398 at trinity 24d033fa~1), without its skinned list and shadow marks.
   *
   * @param {ITr2InteriorDynamic} dynamic The character.
   * @returns {boolean} Whether it was not held before.
   */
  AddDynamic(dynamic)
  {
    if (this._dynamics.includes(dynamic)) return false;
    this._dynamics.push(dynamic);
    return true;
  }

  /**
   * Lets go of a character that has left it. Modelled on: Tr2InteriorCell::RemoveDynamic
   * (Interior/Tr2InteriorCell.cpp:408-438 at trinity 24d033fa~1), without its skinned list and shadow marks.
   *
   * @param {ITr2InteriorDynamic} dynamic The character.
   * @returns {boolean} Whether it was held.
   */
  RemoveDynamic(dynamic)
  {
    const index = this._dynamics.indexOf(dynamic);
    if (index === -1) return false;
    this._dynamics.splice(index, 1);
    return true;
  }
}
