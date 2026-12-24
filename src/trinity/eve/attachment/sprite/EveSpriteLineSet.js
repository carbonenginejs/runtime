import { exposure as be } from "#be";
import { ITr2LightOwner } from "../../lights/ITr2LightOwner.js";
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSet.h
// Source: trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSet.cpp
import { EveEntity } from "../../EveEntity.js";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { box3 } from "#math/box3";
import { mat4 } from "#math/mat4";
import { meta, type } from "#schema";
import { IEveSpaceObjectAttachment } from "../IEveSpaceObjectAttachment.js";
import { EveSpriteLight } from "./EveSpriteLight.js";
import { EveComponentType } from "../../EntityComponents.js";
import { EveSpaceObjectAttachmentUtils } from "../EveSpaceObjectAttachmentUtils.js";
import { Tr2Light } from "../../lights/Tr2Light.js";
import { CreateItemSetBoundingBoxes, GetItemSetAabb } from "../itemSetBounds.js";
import { CreateLightRecord, MatrixCopyFrom3x4, ReleaseLightRecord } from "../../lights/lightConversion.js";
import { LightFeatures } from "../../lights/LightFeatures.js";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { num } from "#math/num";
import { TriBatchType } from "#consts/graphics";
import { EveSpriteSet } from "./EveSpriteSet.js";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { BlueList } from "#blue";
import { EveSpriteLineSetItem } from "./EveSpriteLineSetItem.js";
// RenderDebugInfo scratch (debug drawing is single-threaded).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_BONE = mat4.create();
const DEBUG_LIGHT_COLOR = vec4.create();

/** Carbon's `Vector3 lastPos( 0.0, 0.0, 0.0 )` (cpp:281). */
const DEBUG_ORIGIN = vec3.fromValues(0, 0, 0);

/** Carbon's sprite line debug colours (cpp:265, cpp:276). */
const DEBUG_LINE_COLOR = vec4.fromValues(0.0, 0.7, 0.9, 0.5);
const DEBUG_LINE_ZFAIL_COLOR = vec4.fromValues(0.0, 0.7, 0.9, 0.1);
const DEBUG_MISSING_BONE_COLOR = vec4.fromValues(0.9, 0.2, 0.2, 0.5);
const DEBUG_MISSING_BONE_ZFAIL_COLOR = vec4.fromValues(0.9, 0.2, 0.2, 0.1);



/**
 * A hull's authored sprite runs - lines and circles of evenly spaced sprites -
 * owning their static and per-bone bounds and the point lights they emit.
 */
@be.define({
  name: "EveSpriteLineSet",
  // EveSpriteLineSet.h:22-26: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObjectAttachment, IInitialize, ITr2LightOwner, EveEntity ],
  // EveSpriteLineSet_Blue.cpp:10-26, in Carbon's order.
  interfaces: [ IInitialize, IEveSpaceObjectAttachment, ITr2LightOwner, EveEntity ],
  members: [
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "skinned", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "effectHash", be.READ ],
    [ be.ATTR, "spriteLines", be.READ | be.PERSIST ],
    [ be.METHOD, "Rebuild", be.WRAP ],
    [ meta.ATTR, "lights", meta.PERSIST ]
  ]
})
export class EveSpriteLineSet extends IEveSpaceObjectAttachment
{
  // Inherited from EveEntity (EveEntity.h:58-61); its constructor body is empty (EveEntity.cpp:36-41).

  /** m_registry (EveComponentRegistry*) - runtime-only. */
  registry = null;

  /** m_componentIndexLookup (std::vector<std::pair<uint32_t, uint32_t>>) - runtime-only. */
  _componentIndexLookup = new Map();

  /** m_indexInRegistry (size_t) - runtime-only. */
  indexInRegistry = -1;

  /** m_spriteLines (PEveSpriteLineSetItemVector) [READ, PERSIST] */
  @type.list("EveSpriteLineSetItem")
  spriteLines = new BlueList();

  /** m_skinned (bool) [READWRITE, PERSIST] */
  @type.boolean
  skinned = false;

  /** m_effectHash (unsigned int) [READ] */
  @type.uint32
  effectHash = 0;

  /** m_effect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  effect = null;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /** @carbon */
  @type.object.embed.array("EveSpriteLight")
  lights = [];

  /**
   * m_buffer - one EveSpriteSet PoolVertex per sprite, packed bytes.
   *
   * @carbon
   */
  _buffer = new Uint8Array(0);

  /**
   * The floats of _buffer (8 per sprite), a view made with the buffer; null before the first rebuild.
   *
   * @type {Float32Array|null}
   */
  _floats = null;

  /**
   * The halves of _buffer (16 per sprite), a view made with the buffer; null before the first rebuild.
   *
   * @type {Uint16Array|null}
   */
  _halves = null;

  /** The activation half last stamped by AddToQuadRenderer; ReallocateResources stamps 1. */
  _bufferActivation16 = -1;

  /** The transform the buffer's positions were last moved by, valid while _bufferTransformValid. */
  _bufferTransform = mat4.create();

  /** Whether the buffer's positions are _bufferTransform applied to the sprite positions. */
  _bufferTransformValid = false;

  /**
   * m_spriteData - { position, boneIndex } per sprite, in parent space.
   *
   * @carbon
   */
  _spriteData = [];

  /** m_aabb - the union of every unskinned sprite line (cpp:77). */
  _staticBounds = box3.create();

  /** m_boundingBoxes - [{ boneIndex, bounds }], ascending. */
  _boneBounds = [];

  /** Carbon m_activationStrength (ctor default 0, EveSpriteLineSet.cpp:26 -
   *
   * @carbon
   * NOT 1: packed-set lights are BLACK until UpdateLights runs). */
  _activationStrength = 0;

  /**
   * Carbon Rebuild (cpp:74-78): the packed sprites, then the bounds.
   *
   * @implemented
   */
  Rebuild()
  {
    this.ReallocateResources();
    CreateItemSetBoundingBoxes(this._staticBounds, this._boneBounds, this.skinned, this.spriteLines);
  }

  /**
   * Carbon ReallocateResources (cpp:84-138): every line expands to its sprite
   * positions, each packed as an EveSpriteSet PoolVertex - the blink phase
   * stepping by blinkPhaseShift along the line, the warp colour the line's
   * colour, activation 1 - and mirrored with its bone index.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  ReallocateResources()
  {
    if (this.effect) this.effectHash = Number(this.effect.GetHashValue()) >>> 0;

    const size = EveSpriteSet.poolVertexSize;
    const expanded = this.spriteLines.map(line => [ line, line.GetPositions() ]);
    const total = expanded.reduce((sum, [ , positions ]) => sum + positions.length, 0);

    this._buffer = new Uint8Array(total * size);
    this._floats = new Float32Array(this._buffer.buffer); // alloc: a view of the buffer, made with it
    this._halves = new Uint16Array(this._buffer.buffer); // alloc: a view of the buffer, made with it
    this._spriteData = [];
    const floats = this._floats, halves = this._halves, floatsPer = size / 4, halvesPer = size / 2;

    const activation = num.toHalfFloat(1);
    let at = 0;
    for (const [ line, positions ] of expanded)
    {
      // Carbon's B/R swap of the uint32 Color, which is r,g,b,a as bytes.
      const color = [ 0, 1, 2, 3 ].map(c => Math.min(255, Math.max(0, Math.round(Number(line.color[c]) * 255))) | 0);
      positions.forEach((position, index) =>
      {
        const base = at * size, f = at * floatsPer, h = at * halvesPer;
        floats[f] = position[0];
        floats[f + 1] = position[1];
        floats[f + 2] = position[2];
        halves[h + 6] = activation;
        halves[h + 7] = num.toHalfFloat(line.blinkPhase + line.blinkPhaseShift * index);
        halves[h + 8] = num.toHalfFloat(line.blinkRate);
        halves[h + 9] = num.toHalfFloat(line.minScale);
        halves[h + 10] = num.toHalfFloat(line.maxScale);
        halves[h + 11] = num.toHalfFloat(line.falloff);
        this._buffer.set(color, base + 24);
        this._buffer.set(color, base + 28);
        this._spriteData.push({ position, boneIndex: line.boneIndex >>> 0 });
        at++;
      });
    }
    this._bufferActivation16 = activation;
    this._bufferTransformValid = false;
    return true;
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:186-190): additive, one quad per sprite.
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer.
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    quadRenderer.RegisterEffect(this.effectHash, TriBatchType.TRIBATCHTYPE_ADDITIVE, EveSpriteSet.poolVertexSize, 1, EveSpriteSet.getDefinition(), this.effect);
  }

  /**
   * Carbon AddToQuadRenderer (cpp:192-239): sprite positions into world space,
   * through their bone when skinned and the bone exists; activation stamped
   * unscaled (unlike EveSpriteSet, no intensity).
   *
   * @implemented
   * @carbon
   * @param {Tr2QuadRenderer} quadRenderer The quad renderer that receives the quads.
   * @param {mat4} parentTransform The parent's world transform.
   * @param {number} activation The parent's activation strength.
   * @param {number} _boosterGain Unused.
   * @param {Float32Array|null} bones Packed Float4x3 bone matrices.
   * @param {number} boneCount The number of bones.
   * @adapted the buffer keeps last frame's pack and is written again only where an input changed; the bytes are the same
   */
  AddToQuadRenderer(quadRenderer, parentTransform, activation, _boosterGain, bones, boneCount)
  {
    if (!this.display || !this._spriteData.length) return;

    const floatsPer = EveSpriteSet.poolVertexSize / 4, halvesPer = EveSpriteSet.poolVertexSize / 2;
    const count = this._spriteData.length;

    // The buffer keeps what was written last frame: an unskinned set moves its positions again only when the
    // transform has changed, and the activation is stamped only when it has changed.
    if (this.skinned || !this._bufferTransformValid || !mat4.exactEquals(this._bufferTransform, parentTransform))
    {
      const position = EveSpriteLineSet._positionScratch;
      const bone = EveSpriteLineSet._boneScratch;
      const floats = this._floats;
      for (let index = 0; index < count; index++)
      {
        const data = this._spriteData[index];
        if (this.skinned && data.boneIndex < boneCount)
        {
          MatrixCopyFrom3x4(bone, bones, data.boneIndex);
          vec3.transformMat4(position, data.position, bone);
          vec3.transformMat4(position, position, parentTransform);
        }
        else
        {
          vec3.transformMat4(position, data.position, parentTransform);
        }
        const f = index * floatsPer;
        floats[f] = position[0];
        floats[f + 1] = position[1];
        floats[f + 2] = position[2];
      }
      mat4.copy(this._bufferTransform, parentTransform);
      this._bufferTransformValid = !this.skinned;
    }

    const activation16 = num.toHalfFloat(activation);
    if (activation16 !== this._bufferActivation16)
    {
      const halves = this._halves;
      for (let index = 0; index < count; index++) halves[index * halvesPer + 6] = activation16;
      this._bufferActivation16 = activation16;
    }

    quadRenderer.AddQuads(this.effectHash, this._buffer, this._spriteData.length);
  }

  static _positionScratch = vec3.create();

  static _boneScratch = mat4.create();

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
   * Carbon EveSpriteLineSet::GetAabb (cpp:177-180): the item-set bounds, with the bone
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
   * Carbon EveSpriteLineSet::UpdateVisibility (cpp:140-150): an uninitialized set is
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
    const aabb = this.GetAabb(EveSpriteLineSet._aabbScratch, bones, boneCount);
    if (box3.isEmpty(aabb))
    {
      return false;
    }

    box3.transformMat4(aabb, aabb, parentTransform);
    return updateContext.GetFrustum().IsBoxVisible(aabb);
  }

  /**
   * Sets the drawing effect and the skinned flag in one call.
   *
   * @implemented
   * @carbon
   * @param {Tr2Effect|null} effect The effect, or null.
   * @param {boolean} isSkinned Whether the sprite lines ride bones.
   */
  Setup(effect, isSkinned)
  {
    this.effect = effect ?? null;
    this.skinned = !!isSkinned;
  }

  /**
   * Appends an authored sprite line item; the bounds only pick it up on the next
   * Rebuild.
   *
   * @implemented
   * @carbon
   * @param {EveSpriteLineSetItem} item The sprite line item.
   */
  Add(item)
  {
    this.spriteLines.push(item);
  }

  /**
   * Sets a shader option on the sprite line effect, doing nothing when no effect is attached.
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
   * Carbon EveSpriteLineSet::GetDebugOptions (cpp:249-253).
   *
   * @implemented
   * @param {Set<string>} options The caller-owned option set.
   * @carbon
   */
  GetDebugOptions(options)
  {
    options.add("Sprite Line Sets");
    options.add("Sprite Line Sets Lights");
  }

  /**
   * Carbon EveSpriteLineSet::RenderDebugInfo (cpp:255-341): two independent
   * options.
   *
   * "Sprite Line Sets" draws, for every sprite line, a lit sphere of maxScale
   * at each expanded sprite position and a lit cylinder of radius minScale / 2
   * joining each position to the one before, owned by the line. A line whose
   * bone index is out of range is drawn red instead of cyan.
   *
   * "Sprite Line Sets Lights" draws each light twice, inner then outer radius
   * scaled by the light's current blink, owned by the light's line.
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
    if (renderer.HasOption(this, "Sprite Line Sets"))
    {
      // Carbon quirk (cpp:259, cpp:272): the transform is declared once,
      // outside the line loop, so each skinned line's bone is composed onto
      // every earlier line's. Reproduced.
      const transform = mat4.copy(DEBUG_TRANSFORM, parentTransform);

      for (const spriteLine of this.spriteLines)
      {
        const boneIndex = spriteLine.boneIndex;

        let color = Tr2DebugColor.create__ColorZFail(DEBUG_LINE_COLOR, DEBUG_LINE_ZFAIL_COLOR);
        if (boneIndex >= 0)
        {
          if (boneIndex < boneCount)
          {
            const boneTF = mat4.identity(DEBUG_BONE);
            MatrixCopyFrom3x4(boneTF, bones, boneIndex);
            // Carbon (row-vector): transform = boneTF * transform - the bone applies first.
            mat4.multiply(transform, transform, boneTF);
          }
          else
          {
            color = Tr2DebugColor.create__ColorZFail(DEBUG_MISSING_BONE_COLOR, DEBUG_MISSING_BONE_ZFAIL_COLOR);
          }
        }

        let index = 0;
        let lastPos = DEBUG_ORIGIN;
        for (const position of spriteLine.GetPositions())
        {
          if (index !== 0)
          {
            renderer.DrawCylinder__TransformCaps(
              Tr2DebugObjectReference.create__Object(spriteLine),
              transform,
              lastPos,
              position,
              spriteLine.minScale / 2.0,
              8,
              ITr2DebugRenderer2.Effect.Lit,
              color);
          }
          index += 1;
          // GetPositions returns fresh vectors, so keeping the reference is Carbon's copy.
          lastPos = position;

          renderer.DrawSphere__TransformCenterRadius(
            Tr2DebugObjectReference.create__Object(spriteLine),
            transform,
            position,
            spriteLine.maxScale,
            6,
            ITr2DebugRenderer2.Effect.Lit,
            color);
        }
      }
    }

    if (renderer.HasOption(this, "Sprite Line Sets Lights"))
    {
      for (const l of this.lights)
      {
        const t = mat4.fromTranslation(DEBUG_TRANSFORM, l.lightData.position);
        // Carbon (row-vector): TranslationMatrix( l.lightData.position ) * l.boneMatrix.
        mat4.multiply(t, l.boneMatrix, t);

        const c = vec4.copy(DEBUG_LIGHT_COLOR, l.lightData.color);
        const blinkScale = EveSpaceObjectAttachmentUtils.blink(l.blinkRate, l.blinkPhase, l.minScale, l.maxScale);

        c[3] = 0.5;

        // Carbon quirk (cpp:322): `>` not `>=`, so an index equal to the line
        // count reads one past the end; reproduced as an undefined read.
        const spriteLine = l.index > this.spriteLines.length ? null : this.spriteLines[l.index];

        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(spriteLine),
          t,
          l.lightData.innerRadius * blinkScale,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));

        c[3] = 0.3;
        renderer.DrawSphere__TransformRadius(
          Tr2DebugObjectReference.create__Object(spriteLine),
          t,
          l.lightData.radius * blinkScale,
          10,
          ITr2DebugRenderer2.Effect.Solid,
          Tr2DebugColor.create__Color(c));
      }
    }
  }

  /**
   * Appends a value copy of an already constructed attachment light.
   * Carbon: EveSpriteLineSet::AddLightFromSOF (trinity/trinity/Eve/SpaceObject/Attachments/Sets/EveSpriteLineSet.cpp:344-347).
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
   * Carbon EveSpriteLineSet::RegisterComponents (cpp:349-356): LightOwner
   * when lights are authored.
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
   * Carbon EveSpriteLineSet::UpdateLights (cpp:152-171): byte-identical to
   * EveSpriteSet's - boneIndex >= 0 (-1 is no bone), column-stride Float4x3 unpack, 4th column zeroed with [15] = 1,
   * then boneMatrix *= parentTransform - Carbon row-vector, bone FIRST: the
   * gl-matrix operands SWAP; else boneMatrix = parentTransform. Stamps the
   * activation strength (boosterGain unused).
   *
   * @adapted Carbon skips bone 0 here (EveSpriteLineSet.cpp:156; CE-27), so a light on binding 0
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
   * Carbon EveSpriteLineSet::GetLights (cpp:358-373): byte-identical to
   * EveSpriteSet's (shared EveSpriteLight items) - point conversion on the
   * bone matrix, Blink scales radius + innerRadius after conversion, no
   * gates.
   *
   * @adapted Profile-index packing is by-reference per lightConversion.js.
   * @carbon
   * @param {Tr2LightManager} lightManager The light manager that receives the lights.
   */
  GetLights(lightManager)
  {
    const features = EveSpriteLineSet._features;
    features.parentBrightness = this._activationStrength;
    features.parentScale = 1;
    const quality = lightManager.GetCurrentSpaceSceneShadowQuality();
    const record = EveSpriteLineSet._lightRecord;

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

// EveSpriteLineSet_Blue.cpp: native exposure; unported contracts: ITr2LightOwner.
