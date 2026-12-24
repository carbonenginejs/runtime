import { exposure as be } from "#be";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.cpp
import { EveEntity } from "../../EveEntity.js";
import { EveSpriteSetSpriteData } from "./EveSpriteSetSpriteData.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { meta, type } from "#schema";
import { IEveSpaceObjectAttachment } from "../IEveSpaceObjectAttachment.js";
import { EveSpriteLight } from "./EveSpriteLight.js";
import { EveSpriteSetItem } from "./EveSpriteSetItem.js";
import { EveComponentType } from "../../EntityComponents.js";
import { EveSpaceObjectAttachmentUtils } from "../EveSpaceObjectAttachmentUtils.js";
import { CreateItemSetBoundingBoxes, GetItemSetAabb } from "../itemSetBounds.js";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "../../lights/lightConversion.js";
import { LightFeatures } from "../../lights/LightFeatures.js";
import { TriBatchType } from "#consts/graphics";
import { num } from "#math/num";
import { Tr2QuadRenderer } from "../../../core/Tr2QuadRenderer/index.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { BlueList } from "#blue";

// Carbon PoolVertex (EveSpriteSet.h:56-70): 32 bytes -
// position float3 @0; TEXCOORD0 half4 @12 = activation, blinkPhase,
// blinkRate, minScale; TEXCOORD1 half2 @20 = maxScale, falloff;
// COLOR0 @24; COLOR1 (warp) @28.
const POOL_VERTEX_SIZE = 32;

/** PoolVertex in floats and in halves, for the pool's views. */
const POOL_VERTEX_FLOATS = POOL_VERTEX_SIZE / 4;
const POOL_VERTEX_HALVES = POOL_VERTEX_SIZE / 2;

// Carbon PoolVertex::GetDefinition (EveSpriteSet.cpp:18-33), built the way
// Carbon builds it - through Tr2VertexDefinition.Add with its automatic
// per-stream offsets, which land exactly on the struct layout above.
const POOL_VERTEX_DEFINITION = new Tr2VertexDefinition();
POOL_VERTEX_DEFINITION.Add("FLOAT32_1", "TEXCOORD", 5);
POOL_VERTEX_DEFINITION.Add("FLOAT32_3", "POSITION", 0, 1, 1);
POOL_VERTEX_DEFINITION.Add("FLOAT16_4", "TEXCOORD", 0, 1, 1);
POOL_VERTEX_DEFINITION.Add("FLOAT16_2", "TEXCOORD", 1, 1, 1);
POOL_VERTEX_DEFINITION.Add("UBYTE_4_NORM", "COLOR", 0, 1, 1);
POOL_VERTEX_DEFINITION.Add("UBYTE_4_NORM", "COLOR", 1, 1, 1);

/** One float colour channel as the byte Carbon's uint32 Color carries. */
function colorByte(value)
{
  return Math.min(255, Math.max(0, Math.round(Number(value) * 255))) | 0;
}


/**
 * A hull's authored blinking sprites, owning their static and per-bone bounds
 * and the point lights the sprites emit.
 */
@be.define({
  name: "EveSpriteSet",
  // EveSpriteSet.h:39-43: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectAttachment, IInitialize, ITr2LightOwner, EveEntity ],
  // EveSpriteSet_Blue.cpp:11-49, in Carbon's order.
  interfaces: [ IInitialize, IEveSpaceObjectAttachment, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "sprites", be.READ | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "skinned", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "intensity", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ meta.ATTR, "lights", meta.PERSIST ]
  ]
})
export class EveSpriteSet extends IEveSpaceObjectAttachment
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_sprites (PEveSpriteSetItemVector) [READ, PERSIST, NOTIFY] */
  @type.list("EveSpriteSetItem")
  sprites = new BlueList();

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";


  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_skinned (bool) [READWRITE, PERSIST] */
  @type.boolean
  skinned = false;

  /** m_intensity (float) [READWRITE, PERSIST] */
  @type.float32
  intensity = 1;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** @carbon */
  @type.object.embed.array("EveSpriteLight")
  lights = [];

  /** m_aabb (h:140) - the union of every unskinned sprite's bounds. */
  _staticBounds = box3.create();

  /** m_boundingBoxes (h:142) - [{ boneIndex, bounds }], ascending. */
  _boneBounds = [];

  /** Carbon m_activationStrength (ctor default 0, EveSpriteSet.cpp:67 - NOT
   * 1: packed-set lights are BLACK until the owner's update calls
   *
   * @carbon
   * UpdateLights). */
  _activationStrength = 0;

  /** m_effectHash (unsigned): the quad renderer key. @carbon */
  _effectKey = 0;

  /** m_buffer (TrackableStdVector<PoolVertex>, h:132): the instance buffer Rebuild packs and the submission paths change in place. @carbon */
  _poolBuffer = new Uint8Array(0);

  /**
   * The floats of _poolBuffer (8 per sprite), a view made with the buffer; null before the first rebuild.
   *
   * @type {Float32Array|null}
   */
  _poolFloats = null;

  /**
   * The halves of _poolBuffer (16 per sprite), a view made with the buffer; null before the first rebuild.
   *
   * @type {Uint16Array|null}
   */
  _poolHalves = null;

  /** The activation half last stamped by AddToQuadRenderer, or -1 when the pool no longer holds it. */
  _poolActivation16 = -1;

  /** The transform the pool's positions were last moved by, valid while _poolTransformValid. */
  _poolTransform = mat4.create();

  /** Whether the pool's positions are _poolTransform applied to the sprite positions. */
  _poolTransformValid = false;

  /** @carbon */
  _spriteData = [];

  static _positionScratch = vec3.create();

  static _boneScratch = mat4.create();

  /**
   * Drops every sprite and every light; the bounds only follow on the next
   * Rebuild.
   *
   * @implemented
   * @carbon
   */
  Clear()
  {
    this.sprites.Clear();
    this.lights.length = 0;
  }

  /**
   * Carbon EveSpriteSet::UpdateLights (cpp:142-161): per light - only
   * boneIndex >= 0 takes the bone path (as Tr2Light::SetBoneMatrix's >= 0;
   * -1 is no bone): the Float4x3 bone is
   * unpacked column-stride, the 4th column zeroed with [15] = 1, then
   * boneMatrix *= parentTransform - Carbon row-vector, bone FIRST, so the
   * gl-matrix operands SWAP; otherwise boneMatrix = parentTransform. Stamps
   * the activation strength (boosterGain is accepted but unused by sprites).
   *
   * @adapted Carbon skips bone 0 here (EveSpriteSet.cpp:146; CE-27), so a light on binding 0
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
   * Carbon's Add( EveSpriteSetItemPtr newItem ) (EveSpriteSet.h:80): appends a
   * ready-made item. Adapted: returns the item, which Carbon's void does not.
   *
   * @adapted
   * @param {EveSpriteSetItem} newItem
   * @returns {EveSpriteSetItem}
   * @carbon
   */
  Add(newItem)
  {
    this.sprites.push(newItem);
    return newItem;
  }

  /**
   * Carbon's Add( pos, scale, color, warpColor ) (EveSpriteSet.h:79): a
   * non-blinking sprite of one scale. Named after scale, the parameter that
   * carries its meaning (docs 22d1237). Adapted: returns the new item.
   *
   * @adapted JavaScript has no overloads, so the Add( pos, scale, ... ) overload is named; returns the new item.
   * @param {vec3} pos The sprite position.
   * @param {number} scale The sprite scale, used as both the minimum and maximum scale.
   * @param {vec4} color The sprite colour.
   * @param {vec4} warpColor The sprite colour in warp.
   * @returns {EveSpriteSetItem}
   * @carbon
   */
  Add__Scale(pos, scale, color, warpColor)
  {
    return this.Add__Blink(pos, 0, 0, scale, scale, 0, color, warpColor);
  }

  /**
   * Carbon's Add( pos, blinkRate, blinkPhase, minScale, maxScale, falloff,
   * color, warpColor ) (EveSpriteSet.h:78): a blinking sprite. Named after the
   * blink parameters that carry its meaning. Adapted: returns the new item.
   *
   * @adapted JavaScript has no overloads, so the Add( pos, blinkRate, ... ) overload is named; returns the new item;
   *   the five scalars are converted with Number() at the Blue boundary, where Carbon's parameters are float.
   * @param {vec3} pos The sprite position.
   * @param {number} blinkRate The blink rate.
   * @param {number} blinkPhase The blink phase.
   * @param {number} minScale The scale between blinks.
   * @param {number} maxScale The scale at the blink peak.
   * @param {number} falloff The sprite falloff.
   * @param {vec4} color The sprite colour.
   * @param {vec4} warpColor The sprite colour in warp.
   * @returns {EveSpriteSetItem} The new item, on bone 0.
   * @carbon
   */
  Add__Blink(pos, blinkRate, blinkPhase, minScale, maxScale, falloff, color, warpColor)
  {
    const item = new EveSpriteSetItem();
    vec3.copy(item.position, pos);
    item.blinkRate = Number(blinkRate);
    item.blinkPhase = Number(blinkPhase);
    item.minScale = Number(minScale);
    item.maxScale = Number(maxScale);
    item.falloff = Number(falloff);
    vec4.copy(item.color, color);
    vec4.copy(item.warpColor, warpColor);
    item.boneIndex = 0;

    return this.Add(item);
  }

  /**
   * The live sprite item list, not a copy.
   *
   * @implemented
   * @carbon
   * @returns {Array<EveSpriteSetItem>} The sprite items.
   */
  GetSprites()
  {
    return this.sprites;
  }

  /**
   * The authored set name, which SOF uses to match this set to its DNA entry.
   *
   * @implemented
   * @carbon
   * @returns {string} The set name.
   */
  GetName()
  {
    return this.name;
  }

  /**
   * Sets the authored set name, coercing null or undefined to an empty string.
   *
   * @implemented
   * @carbon
   * @param {string|null} name The set name; empty when missing.
   */
  SetName(name)
  {
    this.name = String(name ?? "");
  }

  /**
   * The effect that draws the sprites.
   *
   * @implemented
   * @carbon
   * @returns {Tr2Effect|null} The effect.
   */
  GetEffect()
  {
    return this.effect;
  }

  /**
   * Sets the effect that draws the sprites.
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
   * Sets whether the sprites ride skeleton bones, which is what decides if
   * GetAabb consults the caller's bone list at all.
   *
   * @implemented
   * @carbon
   * @param {boolean} skinned Whether the sprites ride bones.
   */
  SetSkinned(skinned)
  {
    this.skinned = !!skinned;
  }

  /**
   * Recomputes the static and per-bone bounds from the authored sprites and
   * marks the packed geometry stale.
   *
   * @implemented
   */
  Rebuild()
  {
    // Carbon Rebuild (cpp:300-343): refresh the effect key, pack every
    // authored sprite into the persistent PoolVertex buffer, mirror the
    // positions and bone indices, then the bounds. Carbon's colour packing
    // is a B/R byte swap of the uint32 ARGB Color (cpp:319-327) - which in
    // little-endian byte terms is simply r,g,b,a written in order.
    // `activation` (@12) stays zero: the submission paths stamp it per
    // frame (cpp:214-218 / cpp:109-121).
    if (this.effect)
    {
      this._effectKey = Number(this.effect.GetHashValue()) >>> 0;
    }

    const n = this.sprites.length;
    if (this._poolBuffer.length !== n * POOL_VERTEX_SIZE)
    {
      this._poolBuffer = new Uint8Array(n * POOL_VERTEX_SIZE);
      this._poolFloats = new Float32Array(this._poolBuffer.buffer); // alloc: a view of the buffer, made with it
      this._poolHalves = new Uint16Array(this._poolBuffer.buffer); // alloc: a view of the buffer, made with it
    }
    const floats = this._poolFloats, halves = this._poolHalves;
    this._spriteData.length = n;
    for (let i = 0; i < n; i++)
    {
      const sprite = this.sprites[i];
      const base = i * POOL_VERTEX_SIZE, f = i * POOL_VERTEX_FLOATS, h = i * POOL_VERTEX_HALVES;
      floats[f] = sprite.position[0];
      floats[f + 1] = sprite.position[1];
      floats[f + 2] = sprite.position[2];
      halves[h + 6] = 0; // activation - per frame
      halves[h + 7] = num.toHalfFloat(sprite.blinkPhase);
      halves[h + 8] = num.toHalfFloat(sprite.blinkRate);
      halves[h + 9] = num.toHalfFloat(sprite.minScale);
      halves[h + 10] = num.toHalfFloat(sprite.maxScale);
      halves[h + 11] = num.toHalfFloat(sprite.falloff);
      for (let c = 0; c < 4; c++)
      {
        this._poolBuffer[base + 24 + c] = colorByte(sprite.color[c]);
        this._poolBuffer[base + 28 + c] = colorByte(sprite.warpColor[c]);
      }
      // m_spriteData holds SpriteData by value (h:70-74): the position is copied.
      const data = this._spriteData[i] ?? (this._spriteData[i] = new EveSpriteSetSpriteData());
      vec3.copy(data.position, sprite.position);
      // uint32_t (EveSpriteSet.h:73): a negative index wraps and misses every bone.
      data.boneIndex = sprite.boneIndex >>> 0;
    }

    this._poolActivation16 = 0;
    this._poolTransformValid = false;

    // Carbon rebuilds the item-set bounds at the tail of the same pack
    // (cpp:342).
    CreateItemSetBoundingBoxes(this._staticBounds, this._boneBounds, this.skinned, this.sprites);
  }

  /**
   * Carbon EveSpriteSet::SetShaderOption (EveSpriteSet.cpp:430-438): the option changes the effect's permutation and
   * so its hash, and the set registers again under it. Does nothing without an effect.
   *
   * @implemented
   * @param {string} name Shader option name.
   * @param {string} value Shader option value.
   * @returns {void}
   * @carbon
   */
  SetShaderOption(name, value)
  {
    if (this.effect)
    {
      this.effect.SetOption(name, value);
      this._effectKey = Number(this.effect.GetHashValue()) >>> 0;
      this.RegisterWithQuadRenderer(Tr2QuadRenderer.Instance());
    }
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:168-171): one additive-batch
   * registration keyed by the effect hash. RegisterEffect is
   * idempotent-by-key, so an effect-option change registers again under the
   * new key (SetShaderOption).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer; nothing registers without an effect.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (!this.effect) return;
    this._effectKey = Number(this.effect.GetHashValue()) >>> 0;
    quadRenderer.RegisterEffect(
      this._effectKey,
      TriBatchType.TRIBATCHTYPE_ADDITIVE,
      POOL_VERTEX_SIZE,
      1,
      POOL_VERTEX_DEFINITION,
      this.effect
    );
  }

  /**
   * Carbon AddToQuadRenderer (cpp:173-219): move every sprite position into
   * world space (through its bone when skinned and the bone exists, else
   * directly), stamp activation * intensity as a half into every instance,
   * and hand the exact bytes to the quad renderer. boosterGain is accepted
   * and unused, as in Carbon.
   *
   * @implemented
   * @param {object} quadRenderer Tr2QuadRenderer.
   * @param {Float32Array} parentTransform World matrix.
   * @param {number} activation Activation strength.
   * @param {number} _boosterGain Accepted for signature parity (cpp:174).
   * @param {Float32Array} [bones] Flat Float4x3 list, stride 12.
   * @param {number} [boneCount] Bones available.
   * @adapted the buffer keeps last frame's pack and is written again only where an input changed; the bytes are the same
   * @carbon
   */
  AddToQuadRenderer(quadRenderer, parentTransform, activation, _boosterGain = 0, bones = null, boneCount = 0)
  {
    if (!this.display || this._spriteData.length === 0) return;

    const n = this._spriteData.length;
    if (!this.skinned || !bones)
    {
      this._TransformPositions(parentTransform);
    }
    else
    {
      const position = EveSpriteSet._positionScratch;
      const bone = EveSpriteSet._boneScratch;
      for (let i = 0; i < n; i++)
      {
        const data = this._spriteData[i];
        if (data.boneIndex < boneCount)
        {
          MatrixCopyFrom3x4(bone, bones, data.boneIndex);
          vec3.transformMat4(position, data.position, bone);
          vec3.transformMat4(position, position, parentTransform);
        }
        else
        {
          vec3.transformMat4(position, data.position, parentTransform);
        }
        this._WritePosition(i, position);
      }
      this._poolTransformValid = false;
    }

    // The pool keeps what was stamped last frame, so the stamp is written only when it changes.
    const activation16 = num.toHalfFloat(Math.fround(activation * this.intensity));
    if (activation16 !== this._poolActivation16)
    {
      const halves = this._poolHalves;
      for (let i = 0; i < n; i++) halves[i * POOL_VERTEX_HALVES + 6] = activation16;
      this._poolActivation16 = activation16;
    }
    quadRenderer.AddQuads(this._effectKey, this._poolBuffer, this.sprites.length);
  }

  /**
   * Carbon AddBoosterGlowToQuadRenderer (cpp:83-124): world-transform the
   * positions, then repurpose the instance halves - activation/blinkRate/
   * falloff carry the world Z axis (transform[8..10], Carbon GetZ) - and
   * overwrite both colours' alpha bytes with the gains. The overwrites are
   * DESTRUCTIVE in the shared persistent buffer, exactly as Carbon's: a set
   * serves either path each frame, and whichever runs repacks it.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer that receives the quads.
   * @param {mat4} world The booster's world transform.
   * @param {number} boosterGain The booster gain, written as a byte.
   * @param {number} warpIntensity The warp intensity, written as a byte.
   * @adapted the buffer keeps last frame's pack and is written again only where an input changed; the bytes are the same
   */
  AddBoosterGlowToQuadRenderer(quadRenderer, world, boosterGain, warpIntensity)
  {
    if (!this.display || this._spriteData.length === 0) return;

    this._TransformPositions(world);

    const
      zDirX = num.toHalfFloat(world[8]),
      zDirY = num.toHalfFloat(world[9]),
      zDirZ = num.toHalfFloat(world[10]),
      gain = Math.min(Math.trunc(boosterGain * 255), 255),
      warp = Math.min(Math.trunc(warpIntensity * 255), 255);

    const halves = this._poolHalves;
    for (let i = 0; i < this._spriteData.length; i++)
    {
      const base = i * POOL_VERTEX_SIZE, h = i * POOL_VERTEX_HALVES;
      halves[h + 6] = zDirX; // activation slot
      halves[h + 8] = zDirY; // blinkRate slot
      halves[h + 11] = zDirZ; // falloff slot
      this._poolBuffer[base + 27] = gain;
      this._poolBuffer[base + 31] = warp;
    }
    this._poolActivation16 = -1;
    quadRenderer.AddQuads(this._effectKey, this._poolBuffer, this.sprites.length);
  }

  /**
   * Carbon PoolVertex::GetDefinition (cpp:18-33), the instance layout.
   *
   * @returns {Tr2VertexDefinition} The instance vertex definition.
   */
  static getDefinition()
  {
    return POOL_VERTEX_DEFINITION;
  }

  /** Carbon sizeof( PoolVertex ): bytes per instance, shared with EveSpriteLineSet. */
  static poolVertexSize = POOL_VERTEX_SIZE;

  /**
   * The unskinned XMVector3TransformCoordStream (cpp:184-191 / cpp:101-107). The pool keeps the positions it was last
   * given, so they are moved again only when the transform has changed.
   *
   * @param {mat4} transform The transform applied to every sprite position.
   */
  _TransformPositions(transform)
  {
    if (this._poolTransformValid && mat4.exactEquals(this._poolTransform, transform)) return;
    mat4.copy(this._poolTransform, transform);
    this._poolTransformValid = true;

    const position = EveSpriteSet._positionScratch;
    for (let i = 0; i < this._spriteData.length; i++)
    {
      vec3.transformMat4(position, this._spriteData[i].position, transform);
      this._WritePosition(i, position);
    }
  }

  /**
   * Writes one sprite position as three floats in the vertex pool.
   *
   * @param {number} index The sprite's index in the pool.
   * @param {vec3} position The position to write.
   */
  _WritePosition(index, position)
  {
    const f = index * POOL_VERTEX_FLOATS, floats = this._poolFloats;
    floats[f] = position[0];
    floats[f + 1] = position[1];
    floats[f + 2] = position[2];
  }

  /**
   * Carbon EveSpriteSet::GetAabb (cpp:163-166): the item-set bounds, with the
   * bone list forwarded only when the set is skinned.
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
   * Carbon EveSpriteSet::UpdateVisibility (cpp:130-140): an uninitialized set
   * is NOT visible; otherwise its bounds move into world space and take the
   * frustum box test. No LOD and no display gate - Carbon tests display at draw
   * time, not here.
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
    const aabb = this.GetAabb(EveSpriteSet._aabbScratch, bones, boneCount);
    if (box3.isEmpty(aabb))
    {
      return false;
    }

    box3.transformMat4(aabb, aabb, parentTransform);
    return updateContext.GetFrustum().IsBoxVisible(aabb);
  }

  /**
   * Runs the first Rebuild so the set has bounds before its first visibility
   * test.
   *
   * @implemented
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.Rebuild();
    return true;
  }

  /**
   * Appends a value copy of an already constructed attachment light.
   * Carbon: EveSpriteSet::AddLightFromSOF (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteSet.cpp:440-443).
   *
   * @adapted Explicit Copy replaces std::vector's implicit struct copy.
   * @param {EveSpriteLight} light The typed light to append.
   * @returns {void}
   */
  AddLightFromSOF(light)
  {
    this.lights.push(new EveSpriteLight().Copy(light));
  }

  /**
   * Carbon EveSpriteSet::RegisterComponents (cpp:445-452): LightOwner when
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
   * Carbon EveSpriteSet::GetLights (cpp:454-469): parentBrightness =
   * activationStrength once before the loop; per light the point conversion
   * on the bone matrix, then Blink scales BOTH radius and innerRadius AFTER
   * conversion (cpp:464-466). No gates - registration covers presence. The
   * profile rides the record by reference (Carbon: GetTextureIndex() with NO
   * +1, unlike Tr2Light::AddLight - the asymmetry is moot by-reference but
   * recorded).
   *
   * @adapted Profile-index packing is by-reference per lightConversion.js.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    const features = EveSpriteSet._features;
    features.parentBrightness = this._activationStrength;
    features.parentScale = 1;
    const quality = lightManager.GetCurrentSpaceSceneShadowQuality();
    const record = EveSpriteSet._lightRecord;

    for (const light of this.lights)
    {
      light.lightData.AsPerPointLightData(light.boneMatrix, features, quality, record);
      const blinkScale = EveSpaceObjectAttachmentUtils.blink(light.blinkRate, light.blinkPhase, light.minScale, light.maxScale);
      record.radius *= blinkScale;
      record.innerRadius *= blinkScale;
      record.lightType = Tr2Light.POINT_LIGHT;
      record.lightData = light.lightData;
      record.lightProfile = EveSpaceObjectAttachmentUtils.lightProfile(this, light);
      record.owner = this;
      lightManager.AddLight(record);
      ReleaseLightRecord(record);
    }
  }

  /**
   * Carbon EveSpriteSet::GetDebugOptions (cpp:345-350).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Sprite Sets");
    options.add("Sprite Sets Bounds");
    options.add("Sprite Sets Lights");
  }

  /**
   * Carbon EveSpriteSet::RenderDebugInfo (cpp:352-427): three independent
   * options.
   *
   * "Sprite Sets" draws a lit sphere of the sprite's maxScale at its position,
   * under its bone when it has one and the parent transform; a sprite whose
   * bone index is out of range is drawn red instead of cyan. Each sprite is
   * its own owner.
   *
   * "Sprite Sets Bounds" draws the item-set box in the parent space, and
   * "Sprite Sets Lights" draws each light twice, inner then outer radius
   * scaled by the light's current blink, owned by the light's sprite.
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
    if (renderer.HasOption(this, "Sprite Sets"))
    {
      for (const sprite of this.sprites)
      {
        const transform = mat4.copy(EveSpriteSet._debugTransform, parentTransform);
        const boneIndex = sprite.boneIndex;
        let color = Tr2DebugColor.create__ColorZFail(EveSpriteSet._debugSpriteColor, EveSpriteSet._debugSpriteZFailColor);
        if (boneIndex >= 0)
        {
          if (boneIndex < boneCount)
          {
            const boneTF = mat4.identity(EveSpriteSet._debugBone);
            MatrixCopyFrom3x4(boneTF, bones, boneIndex);
            // Carbon (row-vector): transform = boneTF * transform - the bone applies first.
            mat4.multiply(transform, transform, boneTF);
          }
          else
          {
            color = Tr2DebugColor.create__ColorZFail(EveSpriteSet._debugMissingBoneColor, EveSpriteSet._debugMissingBoneZFailColor);
          }
        }

        renderer.DrawSphere__TransformCenterRadius(
          Tr2DebugObjectReference.create__Object(sprite),
          transform,
          sprite.position,
          sprite.maxScale,
          6,
          ITr2DebugRenderer2.Effect.Lit,
          color);
      }
    }

    if (renderer.HasOption(this, "Sprite Sets Bounds"))
    {
      const aabb = this.GetAabb(EveSpriteSet._debugBounds, bones, boneCount);
      renderer.DrawBox__Transform(
        Tr2DebugObjectReference.create__Object(this),
        parentTransform,
        box3.$min(aabb),
        box3.$max(aabb),
        ITr2DebugRenderer2.Effect.Wireframe,
        Tr2DebugColor.create__Uint32(0xff00ff00));
    }

    if (renderer.HasOption(this, "Sprite Sets Lights"))
    {
      for (const l of this.lights)
      {
        const t = mat4.fromTranslation(EveSpriteSet._debugTransform, l.lightData.position);
        // Carbon (row-vector): TranslationMatrix( l.lightData.position ) * l.boneMatrix.
        mat4.multiply(t, l.boneMatrix, t);

        const c = vec4.copy(EveSpriteSet._debugLightColor, l.lightData.color);
        const blinkScale = EveSpaceObjectAttachmentUtils.blink(l.blinkRate, l.blinkPhase, l.minScale, l.maxScale);

        c[3] = 0.5;

        // Carbon quirk (cpp:408): `>` not `>=`, so an index equal to the
        // sprite count reads one past the end; reproduced as an undefined read.
        const sprite = l.index > this.sprites.length ? null : this.sprites[l.index];

        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(sprite),
          t,
          l.lightData.innerRadius * blinkScale,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));

        c[3] = 0.3;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(sprite),
          t,
          l.lightData.radius * blinkScale,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));
      }
    }
  }

  /** Per-frame scratch - UpdateVisibility must not allocate. */
  static _aabbScratch = box3.create();

  static _features = new LightFeatures();

  /**
   * Per-light scratch (Tr2LightManager::PerLightData, Tr2LightManager.h:55-85).
   *
   * @adapted A reused static record stands in for Carbon's per-call local;
   *   ReleaseLightRecord clears its object references after each submission
   *   to keep the local's lifetime.
   */
  static _lightRecord = CreateLightRecord();

  static _debugTransform = mat4.create();

  static _debugBone = mat4.create();

  static _debugBounds = box3.create();

  static _debugLightColor = vec4.create();

  /** Color( 0.0f, 0.7f, 0.9f, 0.5f ) / Color( 0.0f, 0.7f, 0.9f, 0.1f ) (cpp:360). */
  static _debugSpriteColor = vec4.fromValues(0.0, 0.7, 0.9, 0.5);

  static _debugSpriteZFailColor = vec4.fromValues(0.0, 0.7, 0.9, 0.1);

  /** Color( 0.9f, 0.2f, 0.2f, 0.5f ) / Color( 0.9f, 0.2f, 0.2f, 0.1f ) (cpp:371). */
  static _debugMissingBoneColor = vec4.fromValues(0.9, 0.2, 0.2, 0.5);

  static _debugMissingBoneZFailColor = vec4.fromValues(0.9, 0.2, 0.2, 0.1);

  /**
   * Carbon EveSpriteSet::SpriteData (public, EveSpriteSet.h:70-74).
   *
   * @carbon
   */
  static SpriteData = EveSpriteSetSpriteData;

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

// EveSpriteSet_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
