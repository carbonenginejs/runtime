import { BeClasses } from "#exposure/registry";
import { exposure as be } from "#be";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp
import { IsMatch, BlueList } from "#blue";
import { EveEntity } from "../../EveEntity.js";
import { INotify } from "#exposure/interfaces/INotify";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { mat3 } from "#math/mat3";
import { mat4 } from "#math/mat4";
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { TriTextureRes } from "#trinity/resources";
import { IEveSpaceObjectAttachment } from "../IEveSpaceObjectAttachment.js";
import { EvePlaneLight } from "./EvePlaneLight.js";
import { EvePlaneSetVolatileData } from "./EvePlaneSetVolatileData.js";
import { EveComponentType } from "../../EntityComponents.js";
import { EveSpaceObjectAttachmentUtils } from "../EveSpaceObjectAttachmentUtils.js";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { CreateItemSetBoundingBoxes, GetItemSetAabb } from "../itemSetBounds.js";
import { num } from "#math/num";
import { TriBatchType } from "#consts/graphics";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "../../lights/lightConversion.js";
import { LightFeatures } from "../../lights/LightFeatures.js";
import { LightData } from "../../lights/LightData.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { EvePlaneSetItem } from "./EvePlaneSetItem.js";

const WHITE = new Float32Array([1, 1, 1, 1]);

// Carbon's function-local s_spriteVertexDecl (EvePlaneSet.cpp:154-168), all
// stream 1: it lands on EvePlaneSet::PlaneVertex (EvePlaneSet.h:124-138) -
// transform1..3 and color as float4 at 0..63, the four layer vectors and
// blinkData as half4 at 64..103, then index, boneIndex, maskMapAtlasIndex and
// pickBufferID as bytes at 104..107.
const PLANE_VERTEX_DEFINITION = new Tr2VertexDefinition();
PLANE_VERTEX_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 0, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 1, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT32_4", "TEXCOORD", 2, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT32_4", "COLOR", 0, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 3, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 4, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 5, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 6, 1, 1);
PLANE_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 8, 1, 1);
PLANE_VERTEX_DEFINITION.Add("UBYTE_4", "TEXCOORD", 7, 1, 1);

/** sizeof( EvePlaneSet::PlaneVertex ). */
const PLANE_VERTEX_SIZE = 108;

/** PlaneVertex in floats, for the float view of the items. */
const PLANE_VERTEX_FLOATS = PLANE_VERTEX_SIZE / 4;

/**
 * Carbon's XMQuaternionRotationMatrix: the rotation of the upper 3x3, read as
 * it stands (no scale is divided out, unlike mat4.getRotation). The byte
 * layouts agree, so gl-matrix's fromMat3 yields the same quaternion.
 * @param {quat} out
 * @param {mat4} m
 * @returns {quat} out
 */
function QuaternionRotationMatrix(out, m)
{
  return quat.fromMat3(out, mat3.fromMat4(DEBUG_BASIS, m));
}

// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_BASIS = mat3.create();
const DEBUG_BONE = mat4.create();
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_WORLD = mat4.create();
const DEBUG_ROTATION = quat.create();
const DEBUG_BONE_ROTATION = quat.create();
const DEBUG_POSITION = vec3.create();
const DEBUG_BOUNDS = box3.create();
const DEBUG_AVERAGE_COLOR = vec4.create();
const DEBUG_LIGHT_COLOR = vec4.create();

/** The near-flat box Carbon draws for each plane (cpp:404-405). */
const DEBUG_BOX_MIN = vec3.fromValues(-0.5, -0.5, -0.005);
const DEBUG_BOX_MAX = vec3.fromValues(0.5, 0.5, 0.005);

/** Carbon's plane debug colours (cpp:407). */
const DEBUG_PLANE_COLOR = vec4.fromValues(0.0, 0.7, 0.9, 0.5);
const DEBUG_PLANE_ZFAIL_COLOR = vec4.fromValues(0.0, 0.7, 0.9, 0.1);


/**
 * A hull's authored textured planes, owning their static and per-bone bounds,
 * the four shared texture parameters and the plane lights.
 */
@be.define({
  notOwned: [
    "imageMapParameter",
    "layerMap1Parameter",
    "layerMap2Parameter",
    "maskMapParameter"
  ],
  name: "EvePlaneSet",
  // EvePlaneSet.h:53-58: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectAttachment, IInitialize, INotify, ITr2LightOwner, EveEntity ],
  // EvePlaneSet_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ IInitialize, INotify, IEveSpaceObjectAttachment, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "hideOnLowQuality", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "pickBufferID", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "skinned", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "planes", be.READ | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ meta.ATTR, "lights", meta.PERSIST ],
    [ meta.ATTR, "imageMapParameter", meta.PERSIST ],
    [ meta.ATTR, "layerMap1Parameter", meta.PERSIST ],
    [ meta.ATTR, "layerMap2Parameter", meta.PERSIST ],
    [ meta.ATTR, "maskMapParameter", meta.PERSIST ]
  ]
})
export class EvePlaneSet extends IEveSpaceObjectAttachment
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /**
   * Carbon EvePlaneSet.cpp:116: only the pick buffer change rebuilds.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {*} propertyName The changed member, matched by name with IsMatch.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "pickBufferID")) this.Rebuild();
    return true;
  }


  /** m_pickBufferID (uint8_t) [READWRITE, PERSIST, NOTIFY] */
  @type.uint8
  pickBufferID = 0;

  /** m_hideOnLowQuality (bool) [READWRITE, PERSIST] */
  @type.boolean
  hideOnLowQuality = false;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_isSkinned (bool) [READWRITE, PERSIST] */
  @type.boolean
  skinned = false;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** m_planes (PEvePlaneSetItemVector) [READ, PERSIST] */
  @type.list("EvePlaneSetItem")
  planes = new BlueList();

  /** @carbon */
  @type.object.embed.array("EvePlaneLight")
  lights = [];

  // SOF-authored shared texture parameters; persisted so the values
  // interchange reproduces Carbon's hidden plane-set bindings.
  /** @carbon */
  @type.object.ref("TriTextureParameter")
  imageMapParameter = null;

  /** @carbon */
  @type.object.ref("TriTextureParameter")
  layerMap1Parameter = null;

  /** @carbon */
  @type.object.ref("TriTextureParameter")
  layerMap2Parameter = null;

  /** @carbon */
  @type.object.ref("TriTextureParameter")
  maskMapParameter = null;

  /**
   * m_effectHash: the quad renderer's key.
   *
   * @carbon
   */
  _effectHash = 0;

  /**
   * m_items: one PlaneVertex per visible plane, packed bytes.
   *
   * @carbon
   */
  _items = new Uint8Array(0);

  /**
   * The floats of _items (27 per plane), a view made with the buffer; null before the first rebuild.
   *
   * @type {Float32Array|null}
   */
  _itemFloats = null;

  /** The parent transform the items were last packed with, valid while _itemsPackedValid. */
  _itemsPackedTransform = mat4.create();

  /** The activation the items were last packed with. */
  _itemsPackedActivation = 0;

  /** Whether the items hold an unskinned pack for _itemsPackedTransform and _itemsPackedActivation. */
  _itemsPackedValid = false;

  /**
   * m_volatileData: one VolatileData per packed plane.
   * @type {Array<EvePlaneSetVolatileData>}
   * @carbon
   */
  _volatileData = [];

  /** m_aabb - the union of every unskinned, non-transparent plane (cpp:323-355). */
  _staticBounds = box3.create();

  /** m_boundingBoxes - [{ boneIndex, bounds }], ascending. */
  _boneBounds = [];

  /** Carbon m_activationStrength (ctor 0, EvePlaneSet.cpp:76). Lights are
   *
   * @carbon
   * BLACK until UpdateLights runs. */
  _activationStrength = 0;

  /**
   * Recomputes the static and per-bone bounds from the authored planes -
   * skipping any plane whose colour is fully zero, which contributes nothing -
   * and marks the packed geometry stale.
   *
   * @adapted JavaScript has no struct vectors: the PlaneVertex items are packed into one new Uint8Array through a
   *   DataView, whose transform, color, index and pickBufferID bytes are zero where Carbon leaves them unset;
   *   m_volatileData is a new array of EvePlaneSetVolatileData objects; CreateBoundingBoxes is not a method here, its
   *   body being the shared CreateItemSetBoundingBoxes over the planes that are not fully transparent
   */
  Rebuild()
  {
    // Carbon Rebuild (cpp:292-318): each plane that is not fully transparent
    // keeps its local transform and colour for the frame, and packs its layer
    // vectors and blink data as halves with its bone and mask-atlas bytes. The
    // pick buffer id and index stay zero, as Carbon leaves them.
    const packed = this.planes.filter(item => !EvePlaneSet._IsFullyTransparent(item));
    this._items = new Uint8Array(packed.length * PLANE_VERTEX_SIZE);
    this._itemFloats = new Float32Array(this._items.buffer); // alloc: a view of the buffer, made with it
    this._itemsPackedValid = false;
    const view = new DataView(this._items.buffer);
    this._volatileData = packed.map((plane, i) =>
    {
      const base = i * PLANE_VERTEX_SIZE;
      [ plane.layer1Transform, plane.layer2Transform, plane.layer1Scroll, plane.layer2Scroll, plane.blinkData ].forEach((vector, slot) =>
      {
        for (let c = 0; c < 4; c++) view.setUint16(base + 64 + slot * 8 + c * 2, num.toHalfFloat(vector[c]), true);
      });
      this._items[base + 105] = plane.boneIndex & 0xff;
      this._items[base + 106] = plane.maskAtlasID & 0xff;

      // Carbon TransformationMatrix( scaling, rotation, position ), pushed by
      // value with the colour as a Vector4 (cpp:302-303).
      const data = new EvePlaneSetVolatileData();
      mat4.fromRotationTranslationScale(data.transform, plane.rotation, plane.position, plane.scaling);
      vec4.set(data.color, plane.color[0], plane.color[1], plane.color[2], plane.color[3]);
      return data;
    });

    // Carbon CreateBoundingBoxes (cpp:323-355) is the shared builder plus one
    // filter: a fully transparent plane contributes NO bounds at all.
    CreateItemSetBoundingBoxes(
      this._staticBounds,
      this._boneBounds,
      this.skinned,
      this.planes.filter(item => !EvePlaneSet._IsFullyTransparent(item))
    );
  }

  /**
   * Runs the first Rebuild so the set has bounds before its first visibility
   * test.
   *
   * @adapted
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.Rebuild();
    if (this.effect) this._effectHash = Number(this.effect.GetHashValue()) >>> 0;
    return true;
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:147-171): the key from the effect's
   * current hash, one quad per plane, additive.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.effect) this._effectHash = Number(this.effect.GetHashValue()) >>> 0;
    quadRenderer.RegisterEffect(this._effectHash, TriBatchType.TRIBATCHTYPE_ADDITIVE, PLANE_VERTEX_SIZE, 1, PLANE_VERTEX_DEFINITION, this.effect);
  }

  /**
   * Carbon AddToQuadRenderer (cpp:173-234): each plane's world matrix (through
   * its bone when skinned and the bone exists) as its three columns, and its
   * colour times activation.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer that receives the quads.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {number} activation The parent's activation strength; scales each plane's colour.
   * @param {number} _boosterGain Unused.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @adapted the buffer keeps last frame's pack and is written again only where an input changed; the bytes are the same
   */
  AddToQuadRenderer(quadRenderer, parentTransform, activation, _boosterGain, bones, boneCount)
  {
    if (!this.display) return;
    if (this.hideOnLowQuality && Tr2Renderer.IsLowQuality()) return;
    if (!this._volatileData.length) return;

    // The items keep last frame's pack: an unskinned set packs again only when the parent transform or the
    // activation has changed.
    if (!this.skinned && this._itemsPackedValid && Object.is(activation, this._itemsPackedActivation)
      && mat4.exactEquals(this._itemsPackedTransform, parentTransform))
    {
      quadRenderer.AddQuads(this._effectHash, this._items, this._volatileData.length);
      return;
    }

    const floats = this._itemFloats;
    const m = EvePlaneSet._matrixScratch;
    const bone = EvePlaneSet._boneScratch;

    for (let i = 0; i < this._volatileData.length; i++)
    {
      const data = this._volatileData[i];
      const f = i * PLANE_VERTEX_FLOATS;
      const boneIndex = this._items[i * PLANE_VERTEX_SIZE + 105];

      // Carbon's row-vector data.transform * bone * parent.
      if (this.skinned && boneIndex < boneCount)
      {
        MatrixCopyFrom3x4(bone, bones, boneIndex);
        mat4.multiply(m, bone, data.transform);
        mat4.multiply(m, parentTransform, m);
      }
      else
      {
        mat4.multiply(m, parentTransform, data.transform);
      }

      // transformN = (m._1N, m._2N, m._3N, m._4N), column N; Carbon's _rc
      // sits at memory (r - 1) * 4 + (c - 1).
      for (let r = 0; r < 3; r++)
      {
        for (let c = 0; c < 4; c++) floats[f + r * 4 + c] = m[c * 4 + r];
      }
      for (let c = 0; c < 4; c++) floats[f + 12 + c] = data.color[c] * activation;
    }

    mat4.copy(this._itemsPackedTransform, parentTransform);
    this._itemsPackedActivation = activation;
    this._itemsPackedValid = !this.skinned;
    quadRenderer.AddQuads(this._effectHash, this._items, this._volatileData.length);
  }

  static _matrixScratch = mat4.create();

  static _boneScratch = mat4.create();

  /**
   * Sets the effect that draws the planes.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The effect, or null.
   */
  SetEffect(effect)
  {
    this.effect = effect ?? null;
  }

  /**
   * Sets the 8-bit pick buffer id written by the plane geometry, rebuilding
   * immediately when planes are already authored because the id is packed into
   * it.
   *
   * @adapted JavaScript numbers have no uint8_t, so the id is masked to its low eight bits; Number() converts the
   *   argument first
   * @carbon
   * @param {number} pickBufferID The pick buffer id; only the low eight bits are kept.
   */
  SetPickBufferID(pickBufferID)
  {
    this.pickBufferID = Number(pickBufferID) & 0xff;
    if (this.planes.length) this.Rebuild();
  }

  /**
   * Carbon EvePlaneSet::GetAabb (cpp:273-276): the item-set bounds, with the bone
   * list forwarded only when the set is skinned.
   *
   * @implemented
   * @carbon
   * @param {box3} out Receives the bounds.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @returns {box3} out
   */
  GetAabb(out, bones = null, boneCount = 0)
  {
    return GetItemSetAabb(
      out,
      this._staticBounds,
      this._boneBounds,
      bones,
      this.skinned ? boneCount : 0
    );
  }

  /**
   * Carbon EvePlaneSet::UpdateVisibility (cpp:236-246): an uninitialized set is
   * NOT visible; otherwise the bounds move into world space and take the
   * frustum box test. No LOD and no display gate.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext The frame's update context; supplies the frustum.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @returns {boolean} Whether the set's box is in the frustum.
   */
  UpdateVisibility(updateContext, parentTransform, bones = null, boneCount = 0)
  {
    const aabb = this.GetAabb(EvePlaneSet._aabbScratch, bones, boneCount);
    if (box3.isEmpty(aabb))
    {
      return false;
    }

    box3.transformMat4(aabb, aabb, parentTransform);
    return updateContext.GetFrustum().IsBoxVisible(aabb);
  }

  /**
   * Sets whether the planes ride skeleton bones, which is what decides if
   * GetAabb consults the caller's bone list at all.
   *
   * @implemented
   * @carbon
   * @param {boolean} skinned Whether the planes ride bones.
   */
  SetIsSkinned(skinned)
  {
    this.skinned = !!skinned;
  }

  /**
   * Appends an authored plane item; the bounds only pick it up on the next
   * Rebuild.
   *
   * @implemented
   * @carbon
   * @param {EvePlaneSetItem} item The plane item.
   */
  AddPlaneItem(item)
  {
    this.planes.push(item);
  }

  /**
   * The live plane item list, not a copy.
   *
   * @implemented
   * @carbon
   * @returns {Array<EvePlaneSetItem>} The plane items.
   */
  GetPlanes()
  {
    return this.planes;
  }

  /**
   * Carbon EvePlaneSet::GetDebugOptions (cpp:374-379).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Plane Sets");
    options.add("Plane Sets Bounds");
    options.add("Plane Sets Lights");
  }

  /**
   * Carbon EvePlaneSet::RenderDebugInfo (cpp:381-470): three independent
   * options.
   *
   * "Plane Sets" draws every plane twice - wireframe, then solid with a zero
   * colour - as a near-flat box (z +/- 0.005), owned by the plane. A plane
   * with a bone in range has its position moved through the bone and its
   * rotation followed by the bone's rotation; an out-of-range bone is ignored.
   *
   * "Plane Sets Bounds" draws the item-set box in the parent space, and
   * "Plane Sets Lights" draws each light twice, inner then outer radius, in
   * the authored colour times the textures' average colour, saturated, with
   * alpha scaled by the light's fade - the same colour GetLights emits.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} parentTransform
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount
   * @carbon
   */
  RenderDebugInfo(renderer, parentTransform, bones, boneCount)
  {
    if (renderer.HasOption(this, "Plane Sets"))
    {
      for (const plane of this.planes)
      {
        const rotation = quat.copy(DEBUG_ROTATION, plane.rotation);
        const position = vec3.copy(DEBUG_POSITION, plane.position);
        const boneIndex = plane.boneIndex;

        // Carbon quirk (cpp:391): `> 0`, not `>= 0`, so a plane on bone 0 is
        // drawn unskinned. Reproduced.
        if (boneIndex > 0 && boneIndex < boneCount)
        {
          const boneTF = mat4.identity(DEBUG_BONE);
          MatrixCopyFrom3x4(boneTF, bones, boneIndex);
          vec3.transformMat4(position, position, boneTF);

          // Carbon: XMQuaternionMultiply( rotation, XMQuaternionRotationMatrix( boneTF ) ) -
          // rotation first, then the bone's, so the Hamilton product is bone * rotation.
          QuaternionRotationMatrix(DEBUG_BONE_ROTATION, boneTF);
          quat.multiply(rotation, DEBUG_BONE_ROTATION, rotation);
        }

        // Carbon (row-vector): XMMatrixTransformation( 0, identity, scaling, 0, rotation, position ) = S * R * T.
        const t = mat4.fromRotationTranslationScale(DEBUG_TRANSFORM, rotation, position, plane.scaling);
        // Carbon (row-vector): t * parentTransform.
        const world = mat4.multiply(DEBUG_WORLD, parentTransform, t);

        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__Object(plane),
          world,
          DEBUG_BOX_MIN,
          DEBUG_BOX_MAX,
          ITr2DebugRenderer2.Effect.Wireframe,
          Tr2DebugColor.create__ColorZFail(DEBUG_PLANE_COLOR, DEBUG_PLANE_ZFAIL_COLOR));
        renderer.DrawBox__Transform(
          Tr2DebugObjectReference.create__Object(plane),
          world,
          DEBUG_BOX_MIN,
          DEBUG_BOX_MAX,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Uint32(0));
      }
    }

    if (renderer.HasOption(this, "Plane Sets Bounds"))
    {
      const aabb = this.GetAabb(DEBUG_BOUNDS, bones, boneCount);
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        parentTransform,
        box3.$min(aabb),
        box3.$max(aabb),
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff00ff00));
    }

    if (renderer.HasOption(this, "Plane Sets Lights"))
    {
      const averageColor = vec4.set(DEBUG_AVERAGE_COLOR, 0, 0, 0, 0);
      if (this.lights.length > 0)
      {
        this.GetAverageColor(averageColor);
      }

      for (const l of this.lights)
      {
        const t = mat4.fromTranslation(DEBUG_TRANSFORM, l.lightData.position);
        // Carbon (row-vector): TranslationMatrix( l.lightData.position ) * l.boneMatrix.
        mat4.multiply(t, l.boneMatrix, t);

        const c = vec4.copy(DEBUG_LIGHT_COLOR, l.lightData.color);
        const fade = EveSpaceObjectAttachmentUtils.fade(l.fadeType, l.blinkRate, l.blinkPhase);

        vec4.multiply(c, c, averageColor);
        EveSpaceObjectAttachmentUtils.saturate(c, c, l.saturation);

        c[3] = 0.5 * fade;

        // Carbon quirk (cpp:449): `>` not `>=`, so an index equal to the plane
        // count reads one past the end; reproduced as an undefined read.
        const planeItem = l.index > this.planes.length ? null : this.planes[l.index];

        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(planeItem),
          t,
          l.lightData.innerRadius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));

        c[3] = 0.3 * fade;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(planeItem),
          t,
          l.lightData.radius,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));
      }
    }
  }

  /**
   * Sets a shader option on the plane effect, doing nothing when no effect is attached.
   *
   * @implemented
   * @carbon
   * @param {string} name The shader option name.
   * @param {string} value The shader option value.
   */
  SetShaderOption(name, value)
  {
    if (this.effect)
    {
      this.effect.SetOption(name, value);
    }
  }

  /**
   * Sets the shared image map texture parameter; its average colour is one of
   * the four factors tinting the plane lights.
   * Carbon: EvePlaneSet::SetImageMapParameter (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp:479-482).
   *
   * @implemented
   * @carbon
   * @param {TriTextureParameter|null} parameter The texture parameter, or null.
   */
  SetImageMapParameter(parameter)
  {
    this.imageMapParameter = parameter;
  }

  /**
   * Sets the shared first layer map texture parameter; its average colour is one
   * of the four factors tinting the plane lights.
   * Carbon: EvePlaneSet::SetLayerMap1Parameter (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp:484-487).
   *
   * @implemented
   * @carbon
   * @param {TriTextureParameter|null} parameter The texture parameter, or null.
   */
  SetLayerMap1Parameter(parameter)
  {
    this.layerMap1Parameter = parameter;
  }

  /**
   * Sets the shared second layer map texture parameter; its average colour is
   * one of the four factors tinting the plane lights.
   * Carbon: EvePlaneSet::SetLayerMap2Parameter (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp:489-492).
   *
   * @implemented
   * @carbon
   * @param {TriTextureParameter|null} parameter The texture parameter, or null.
   */
  SetLayerMap2Parameter(parameter)
  {
    this.layerMap2Parameter = parameter;
  }

  /**
   * Sets the shared mask map texture parameter; its average colour is one of the
   * four factors tinting the plane lights.
   * Carbon: EvePlaneSet::SetMaskMapParameter (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp:494-497).
   *
   * @implemented
   * @carbon
   * @param {TriTextureParameter|null} parameter The texture parameter, or null.
   */
  SetMaskMapParameter(parameter)
  {
    this.maskMapParameter = parameter;
  }

  /**
   * Appends a value copy of an already constructed attachment light.
   * Carbon: EvePlaneSet::AddLightFromSOF (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EvePlaneSet.cpp:530-533).
   *
   * @adapted Explicit Copy replaces std::vector's implicit struct copy.
   * @param {EvePlaneLight} light The typed light to append.
   * @returns {void}
   */
  AddLightFromSOF(light)
  {
    this.lights.push(new EvePlaneLight().Copy(light));
  }

  /**
   * Carbon EvePlaneSet::RegisterComponents (cpp:535-542): LightOwner when
   * lights are authored.
   *
   * @implemented
   * @carbon
   */
  RegisterComponents()
  {
    const registry = this.GetComponentRegistry();
    if (registry && this.lights.length)
    {
      registry.RegisterComponent(EveComponentType.LightOwner, this);
    }
  }

  /**
   * Carbon EvePlaneSet::UpdateLights (cpp:248-267): the shared packed-set
   * bone pattern (boneIndex >= 0; column-stride Float4x3 unpack; 4th
   * column zeroed, [15] = 1; boneMatrix *= parentTransform - Carbon
   * row-vector, bone FIRST: gl operands SWAP; else copy the parent). Stamps
   * the activation strength (boosterGain unused by planes).
   *
   * @adapted Carbon skips bone 0 here (EvePlaneSet.cpp:252; CE-27), so a light on binding 0
   *   gets only the parent transform. Binding 0 is a mesh bone binding and can
   *   be animated - the Bowhead (orecs2_t1) moves its MASTER binding through
   *   Normal2Warp - so ours applies bone 0 like any other.
   * @carbon
   * @param {mat4} parentTransform The parent's world transform.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @param {number} activationStrength The parent's activation strength, stored for GetLights.
   * @param {number} _boosterGain Unused.
   */
  UpdateLights(parentTransform, bones, boneCount, activationStrength, _boosterGain = 0)
  {
    for (let i = 0; i < this.lights.length; i++)
    {
      const light = this.lights[i];
      const boneIndex = light.lightData.boneIndex;
      if (bones && boneIndex >= 0 && boneIndex < boneCount)
      {
        MatrixCopyFrom3x4(light.boneMatrix, bones, boneIndex);
        light.boneMatrix[3] = 0;
        light.boneMatrix[7] = 0;
        light.boneMatrix[11] = 0;
        light.boneMatrix[15] = 1;
        // Carbon (row-vector): boneMatrix * parentTransform - bone first.
        mat4.multiply(light.boneMatrix, parentTransform, light.boneMatrix);
      }
      else
      {
        mat4.copy(light.boneMatrix, parentTransform);
      }
    }
    this._activationStrength = Number(activationStrength) || 0;
  }

  /**
   * Carbon's GetAverageColor( const TriTextureParameterPtr& map )
   * (EvePlaneSet.h:122, cpp:514-528): the average colour of a texture
   * parameter's resource, white when the parameter or its resource is missing,
   * so an absent map is a no-op in the four-way product.
   *
   * @implemented
   * @param {TriTextureParameter|null} map
   * @returns {ArrayLike<number>}
   * @carbon
   */
  GetAverageColor__Map(map)
  {
    if (!map || !map.GetResource()) return WHITE;
    const resource = BeClasses.DynamicCast(map.GetResource(), TriTextureRes);
    if (!resource) return WHITE;
    return resource.GetAverageColor();
  }

  /**
   * Multiplies the two layer, image and mask textures' average colours componentwise.
   * Each missing texture contributes white through GetAverageColor__Map.
   * Carbon GetAverageColor (EvePlaneSet.cpp:499-528).
   *
   * @adapted Writes and returns the caller's colour vector instead of a Color value.
   * @param {vec4} out Destination colour.
   * @returns {vec4} The destination colour.
   * @carbon
   */
  GetAverageColor(out)
  {
    const layer1 = this.GetAverageColor__Map(this.layerMap1Parameter);
    const layer2 = this.GetAverageColor__Map(this.layerMap2Parameter);
    const image = this.GetAverageColor__Map(this.imageMapParameter);
    const mask = this.GetAverageColor__Map(this.maskMapParameter);
    for (let channel = 0; channel < 4; channel++)
    {
      out[channel] = layer1[channel] * layer2[channel] * image[channel] * mask[channel];
    }
    return out;
  }

  /**
   * Ours: a light profile has loaded. Nothing is built from it here; the light manager reads it at each collection.
   * Carbon's lights hold the profile without a notify target.
   *
   * @param {Tr2LightProfileRes} _resource The profile.
   * @returns {void}
   */
  RebuildCachedData(_resource)
  {
  }

  /**
   * Ours: a light profile is about to reload or has failed; nothing here was built from it.
   *
   * @param {Tr2LightProfileRes} _resource The profile.
   * @returns {void}
   */
  ReleaseCachedData(_resource)
  {
  }

  /**
   * Ours: a light profile's link expired, so the lights let go of it; the next collection loads it again.
   *
   * @param {Tr2LightProfileRes} resource The expired profile.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    EveSpaceObjectAttachmentUtils.releaseLightProfile(this, this.lights, resource);
  }

  /**
   * Ours: lets go of the light profiles' links when the set ends.
   *
   * @param {object} _options Destruct options.
   * @returns {void}
   */
  OnDestruct(_options)
  {
    const lights = this.lights;
    for (let index = 0; index < lights.length; index++)
    {
      const profile = lights[index].lightProfile;
      if (profile !== null) EveSpaceObjectAttachmentUtils.releaseLightProfile(this, lights, profile);
    }
  }

  /**
   * Carbon EvePlaneSet::GetLights (cpp:544-568): parentBrightness set once;
   * average color computed only when lights exist (cpp:550-553; zero
   * otherwise - moot, the loop is empty); the loop iterates BY VALUE
   * (cpp:555-557 `auto light` + lightDataCopy) so the stored items are never
   * mutated - a scratch copy carries: color = authored * averageColor
   * componentwise, then Saturate (extrapolating above 1), then brightness *=
   * Fade(fadeType, ...) (cpp:558-564); point conversion on the bone matrix.
   *
   * @adapted Light-profile packing follows the adapted light-manager surface.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    const features = EvePlaneSet._features;
    features.parentBrightness = this._activationStrength;
    features.parentScale = 1;
    const averageColor = EvePlaneSet._averageColorScratch;
    if (this.lights.length > 0)
    {
      this.GetAverageColor(averageColor);
    }
    const quality = lightManager.GetCurrentSpaceSceneShadowQuality();
    const record = EvePlaneSet._lightRecord;
    const dataCopy = EvePlaneSet._lightDataScratch;

    for (const light of this.lights)
    {
      dataCopy.Copy(light.lightData);
      dataCopy.color[0] *= averageColor[0];
      dataCopy.color[1] *= averageColor[1];
      dataCopy.color[2] *= averageColor[2];
      dataCopy.color[3] *= averageColor[3];
      EveSpaceObjectAttachmentUtils.saturate(dataCopy.color, dataCopy.color, light.saturation);
      dataCopy.brightness *= EveSpaceObjectAttachmentUtils.fade(light.fadeType, light.blinkRate, light.blinkPhase);
      dataCopy.AsPerPointLightData(light.boneMatrix, features, quality, record);
      record.lightType = Tr2Light.POINT_LIGHT;
      record.lightData = light.lightData;
      record.lightProfile = EveSpaceObjectAttachmentUtils.lightProfile(this, light);
      record.owner = this;
      lightManager.AddLight(record);
      ReleaseLightRecord(record);
    }
  }

  static _features = new LightFeatures();

  /** Carbon CreateBoundingBoxes skips an item whose color is exactly
   * Color(0, 0, 0, 0) (cpp:332-335) - an authored "off" plane contributes no
   * bounds. Any non-zero channel, alpha included, counts.
   *
   * @param {EvePlaneSetItem} item The plane item.
   * @returns {boolean} True when every colour channel is zero.
   */
  static _IsFullyTransparent(item)
  {
    const color = item.color;
    return !color[0] && !color[1] && !color[2] && !color[3];
  }

  /** Per-frame scratch - UpdateVisibility must not allocate. */
  static _aabbScratch = box3.create();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = CreateLightRecord();

  static _lightDataScratch = new LightData();

  static _averageColorScratch = new Float32Array(4);

  /**
   * Carbon EvePlaneSet::VolatileData (private, EvePlaneSet.h:140-144).
   *
   * @carbon
   */
  static VolatileData = EvePlaneSetVolatileData;

  /**
   * Leaves adding a light to owners that override this native default.
   *
   * @implemented
   * @param {object} _light The Tr2Light.
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#AddLight
   */
  AddLight(_light)
  {
    return ITr2LightOwner.prototype.AddLight.call(this, _light);
  }

  /**
   * Leaves clearing lights to owners that override this native default.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates ITr2LightOwner#ClearLights
   */
  ClearLights()
  {
    return ITr2LightOwner.prototype.ClearLights.call(this);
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
   * Override point where a subclass releases the components it published; nothing by default.
   * Carbon: EveEntity::UnRegisterComponents (EveEntity.h:49), inherited unchanged.
   *
   * @implemented
   * @returns {void}
   * @carbon
   * @delegates EveEntity#UnRegisterComponents
   */
  UnRegisterComponents()
  {
    return EveEntity.prototype.UnRegisterComponents.call(this);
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

// EvePlaneSet_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
