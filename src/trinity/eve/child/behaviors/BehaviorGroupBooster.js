import { exposure as be } from "#be";

// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/BehaviorGroupBooster.h
import { IsMatch, INotify, blue, CcpTime } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/BehaviorGroupBooster.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { meta, type } from "#schema";
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { quat } from "#math/quat";
import { vec2 } from "#math/vec2";
import { mat4 } from "#math/mat4";
import { color } from "#math/color";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { TriBatchType, TR2SHADERMODEL } from "#consts/graphics";
import { Tr2Renderer } from "../../../core/Tr2Renderer.js";
import { Tr2RenderBatch } from "../../../core/batch/TriRenderBatch/index.js";
import { Tr2VertexDefinition } from "../../../core/vertex/Tr2VertexDefinition/index.js";
import { Tr2EffectStateManager } from "../../../shader/Tr2EffectStateManager.js";
import { MakeBoosterBoxBuffer } from "../../attachment/booster/boosterUtilities.js";
import { EveChildQuad } from "../EveChildQuad.js";
import { EveChildModifierHalo } from "../modifiers/EveChildModifierHalo.js";
import { packQuadInstanceData, QUAD_INSTANCE_FLOATS, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES, QUAD_INSTANCE_SIZE } from "../packQuadInstanceData.js";
import { perlin1DCarbon } from "#math/noise";
import { Tr2Effect } from "../../../shader/Tr2Effect.js";
import { Tr2QuadRenderer } from "../../../core/Tr2QuadRenderer/index.js";

// Module scratch for the light registration path.
const LIGHT_COLOR = vec4.create();
const LIGHT_POSITION = vec3.create();
const HALO_TRANSFORM = mat4.create();
const HALO_OFFSET = vec3.create();
const GROUP_SCALE = vec3.create();
const HALO_ROTATION = quat.fromValues(0, 1, 0, 0);

// Debug-draw scratch (debug drawing runs sequentially).
const DEBUG_TRANSFORM = mat4.create();
const DEBUG_CAP0 = vec3.fromValues(0, 0, 0);
const DEBUG_CAP1 = vec3.fromValues(0, 0, -1);
const DEBUG_COLOR = color.create();

/** A drone-group component that builds and drives the group's shared booster and ambient or halo flare effects and contributes their point light to the scene. */
@be.define({
  name: "BehaviorGroupBooster",
  // BehaviorGroupBooster.h:21-23: the C++ base list, in Carbon's order.
  inherit: [ IInitialize, INotify ],
  // BehaviorGroupBooster_Blue.cpp:10-48, in Carbon's order.
  interfaces: [ IInitialize, INotify ],
  members: [
    [ be.ATTR, "display", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "flareCount", be.READ ],
    [ be.ATTR, "boosterOffset", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "atlasIndex0", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "atlasIndex1", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "boosterEffect", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloFlareEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloFlareOffset", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloFlareScale", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloFlareBrightness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloFlareColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "haloFlareNoiseSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloFlareNoiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "haloFlareNoiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientFlareEffect", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ambientFlareOffset", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ambientFlareScale", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ambientFlareBrightness", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ambientFlareColor", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "ambientFlareNoiseSpeed", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientFlareNoiseAmplitude", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "ambientFlareNoiseOctaves", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightRadius", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "lightColor", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "displayBoosters", be.READWRITE ],
    [ be.ATTR, "displayHazeFlare", be.READWRITE ],
    [ be.ATTR, "displayAmbientFlare", be.READWRITE ],
    [ be.METHOD, "InitializeEffects", be.WRAP ]
  ]
})
export class BehaviorGroupBooster extends IInitialize
{

  /** @carbon */
  _vertexBuffer = MakeBoosterBoxBuffer();

  /** @carbon */
  _vertexDeclarationHandle = Tr2EffectStateManager.Unknown;

  /** @carbon */
  _haloModifier = new EveChildModifierHalo();

  /**
   * m_haloMatrix (Matrix, h:128): turns the halo for the halo modifier; identity from the constructor (cpp:60) until
   * SetupQuads sets it (cpp:193).
   *
   * @carbon
   */
  _haloMatrix = mat4.create();

  // Carbon constructs this Quad value before Initialize (BehaviorGroupBooster.cpp:75-76).
  // Adapted: JS arrays start at zero; allocated storage is not initialized flare data.
  /** @carbon */
  _haloFlare = {
    parentTransform0: vec4.create(),
    parentTransform1: vec4.create(),
    parentTransform2: vec4.create(),
    localTransform0: vec4.create(),
    localTransform1: vec4.create(),
    localTransform2: vec4.create(),
    color: vec4.create(),
    brightness: vec2.create()
  };

  // Carbon constructs this Quad value before Initialize (BehaviorGroupBooster.cpp:75-76).
  // Adapted: JS arrays start at zero; allocated storage is not initialized flare data.
  /** @carbon */
  _ambientFlare = {
    parentTransform0: vec4.create(),
    parentTransform1: vec4.create(),
    parentTransform2: vec4.create(),
    localTransform0: vec4.create(),
    localTransform1: vec4.create(),
    localTransform2: vec4.create(),
    color: vec4.create(),
    brightness: vec2.create()
  };

  /** @carbon */
  _haloFlares = [];

  /** @carbon */
  _ambientFlares = [];

  /** Scratch for one packed quad instance handed to AddQuads. */
  _quadBytes = new Uint8Array(QUAD_INSTANCE_SIZE);

  /** The transform floats of _quadBytes, a view made once. */
  _quadFloats = new Float32Array(this._quadBytes.buffer, 0, QUAD_INSTANCE_FLOATS);

  /** The color and brightness halves of _quadBytes, a view made once. */
  _quadHalves = new Uint16Array(this._quadBytes.buffer, QUAD_INSTANCE_HALF_OFFSET, QUAD_INSTANCE_HALVES);

  /**
   * m_haloFlareHash (h:118): the halo flare's quad-renderer key, 0 until registered (cpp:52).
   *
   * @carbon
   */
  _haloFlareHash = 0;

  /**
   * m_ambientFlareHash (h:131): the ambient flare's quad-renderer key, 0 until registered (cpp:61).
   *
   * @carbon
   */
  _ambientFlareHash = 0;

  /** m_display (bool) [READWRITE, PERSIST] */
  @type.boolean
  display = true;

  /** m_boosterOffset (Vector3) [READWRITE, PERSIST] */
  @type.vec3
  boosterOffset = vec3.create();

  /** m_atlasIndex0 (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  atlasIndex0 = 0;

  /** m_atlasIndex1 (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  atlasIndex1 = 0;

  /** m_boosterEffect (Tr2EffectPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2Effect")
  boosterEffect = null;

  /** m_flareCount (unsigned int) [READ] */
  @type.uint32
  flareCount = 0;

  /** m_displayAmbientFlare (bool) [READWRITE] */
  @type.boolean
  displayAmbientFlare = true;

  /** m_displayBoosters (bool) [READWRITE] */
  @type.boolean
  displayBoosters = true;

  /** m_displayHazeFlare (bool) [READWRITE] */
  @type.boolean
  displayHazeFlare = true;

  /** m_ambientFlareBrightness (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareBrightness = 0;

  /** m_haloFlareBrightness (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareBrightness = 0;

  /** m_ambientFlareColor (Color) [READWRITE, PERSIST, NOTIFY] */


  @type.color
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareColor = vec4.fromValues(1, 1, 1, 1);

  /** m_haloFlareColor (Color) [READWRITE, PERSIST, NOTIFY] */


  @type.color
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareColor = vec4.fromValues(1, 1, 1, 1);

  /** m_lightColor (Color) [READWRITE, PERSIST] */
  @type.color
  @meta.ui({
    group: "Light"
  })
  lightColor = vec4.fromValues(1, 1, 1, 1);

  /** m_ambientFlareEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareEffect = null;

  /** m_haloFlareEffect (Tr2EffectPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2Effect")
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareEffect = null;

  /** m_ambientFlareNoiseAmplitude (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareNoiseAmplitude = 0.2;

  /** m_haloFlareNoiseAmplitude (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareNoiseAmplitude = 0.2;

  /** m_ambientFlareNoiseOctaves (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareNoiseOctaves = 1;

  /** m_haloFlareNoiseOctaves (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareNoiseOctaves = 1;

  /** m_ambientFlareNoiseSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareNoiseSpeed = 1;

  /** m_haloFlareNoiseSpeed (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareNoiseSpeed = 1;

  /** m_ambientFlareOffset (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareOffset = vec3.create();

  /** m_haloFlareOffset (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareOffset = vec3.create();

  /** m_lightRadius (float) [READWRITE, PERSIST] */
  @type.float32
  @meta.ui({
    group: "Light"
  })
  lightRadius = 3.5;

  /** m_ambientFlareScale (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  @meta.ui({
    group: "Ambient Flare"
  })
  ambientFlareScale = vec3.fromValues(1, 1, 1);

  /** m_haloFlareScale (Vector3) [READWRITE, PERSIST, NOTIFY] */


  @type.vec3
  @meta.ui({
    group: "Halo Flare"
  })
  haloFlareScale = vec3.fromValues(1, 1, 1);

  /**
   * Carbon InitializeEffects (cpp:112-129): creates the hardcoded booster and
   * flare effects when absent, registering each new flare effect with the
   * quad renderer, then rebuilds the flare templates.
   *
   * @implemented
   */
  InitializeEffects()
  {
    if (this.boosterEffect === null)
    {
      this.boosterEffect = this._CreateBoosterEffect("BOOSTER_LOD_HIGH");
    }
    if (this.ambientFlareEffect === null)
    {
      this.ambientFlareEffect = this._CreateFlareEffect();
      this._InitializeAmbientFlare();
    }
    // Both default flares come from the same _CreateFlareEffect and register the same hash, so halo quads land in an identical effect's bucket and render the same; a script-set halo effect gets its own hash.
    if (this.haloFlareEffect === null)
    {
      this.haloFlareEffect = this._CreateFlareEffect();
      this._InitializeHaloFlare();
    }
    this.SetupQuads();
  }

  /**
   * Carbon InitializeHaloFlare (cpp:131-135, private): keys the halo flare
   * effect by its hash and registers it with the global quad renderer.
   *
   * @implemented
   * @carbon
   */
  _InitializeHaloFlare()
  {
    this._haloFlareHash = this.haloFlareEffect.GetHashValue();
    Tr2QuadRenderer.Instance().RegisterEffect(this._haloFlareHash, TriBatchType.TRIBATCHTYPE_ADDITIVE,
      QUAD_INSTANCE_SIZE, 1, EveChildQuad.GetQuadDefinition(), this.haloFlareEffect);
  }

  /**
   * Carbon InitializeAmbientFlare (cpp:137-141, private): keys the ambient
   * flare effect by its hash and registers it with the global quad renderer.
   *
   * @implemented
   * @carbon
   */
  _InitializeAmbientFlare()
  {
    this._ambientFlareHash = this.ambientFlareEffect.GetHashValue();
    Tr2QuadRenderer.Instance().RegisterEffect(this._ambientFlareHash, TriBatchType.TRIBATCHTYPE_ADDITIVE,
      QUAD_INSTANCE_SIZE, 1, EveChildQuad.GetQuadDefinition(), this.ambientFlareEffect);
  }

  /**
   * Carbon BehaviorGroupBooster::GetDisplay (cpp:254-257).
   *
   * @returns {boolean} Whether the booster is displayed.
   * @implemented
   * @carbon
   */
  GetDisplay()
  {
    return this.display;
  }

  /**
   * Carbon BehaviorGroupBooster::GetLightSize (cpp:259-266).
   *
   * @returns {number} The light radius while displayed, otherwise 0.
   * @implemented
   * @carbon
   */
  GetLightSize()
  {
    if (this.display)
    {
      return this.lightRadius;
    }
    return 0;
  }

  /**
   * Carbon BehaviorGroupBooster::GetOffset (cpp:268-271).
   *
   * @returns {vec3} The booster offset.
   * @implemented
   * @carbon
   */
  GetOffset()
  {
    return this.boosterOffset;
  }

  /**
   * Carbon BehaviorGroupBooster::GetAtlasIndex0 (cpp:273-276).
   *
   * @returns {number} The first texture atlas index.
   * @implemented
   * @carbon
   */
  GetAtlasIndex0()
  {
    return this.atlasIndex0;
  }

  /**
   * Carbon BehaviorGroupBooster::GetAtlasIndex1 (cpp:278-281).
   *
   * @returns {number} The second texture atlas index.
   * @implemented
   * @carbon
   */
  GetAtlasIndex1()
  {
    return this.atlasIndex1;
  }

  /**
   * Carbon BehaviorGroupBooster::GetEffect (cpp:365-368).
   *
   * @returns {object|null} The booster effect.
   * @implemented
   * @carbon
   */
  GetEffect()
  {
    return this.boosterEffect;
  }

  /**
   * Resizes the authored flare lists after an agent-count change.
   *
   * @param {number} count The flare count, at least 0, stored as an integer.
   * @implemented
   * @carbon
   */
  RebuildFlareBuffer(count)
  {
    this.flareCount = Math.max(0, Number(count) | 0);
    this.AdjustFlareLists();
  }

  /**
   * Carbon SetupQuads updates the templates, retaining already-sized flare
   * records as native vector::resize does. JavaScript stores explicit row fields.
   *
   * @adapted JavaScript has no structs, so the Quad templates are objects of explicit row fields, with colour and
   *   brightness kept as numbers.
   * @carbon
   */
  SetupQuads()
  {
    if (!this.ambientFlareEffect && !this.haloFlareEffect) return;
    const list = [
      ["_ambientFlare", this.ambientFlareColor, [1, 1, 1], this.ambientFlareOffset],
      ["_haloFlare", this.haloFlareColor, this.haloFlareScale, [0, 0, 0]]
    ];
    for (let i = 0; i < list.length; i++)
    {
      const entry = list[i];
      const name = entry[0], color = entry[1], scale = entry[2], offset = entry[3];
      this[name] = {
        parentTransform0: vec4.fromValues(1, 0, 0, 0), // alloc: persistent native Quad template.
        parentTransform1: vec4.fromValues(0, 1, 0, 0), // alloc: persistent native Quad template.
        parentTransform2: vec4.fromValues(0, 0, 1, 0), // alloc: persistent native Quad template.
        localTransform0: vec4.fromValues(scale[0], 0, 0, offset[0]), // alloc: persistent native Quad template.
        localTransform1: vec4.fromValues(0, scale[1], 0, offset[1]), // alloc: persistent native Quad template.
        localTransform2: vec4.fromValues(0, 0, scale[2], offset[2]), // alloc: persistent native Quad template.
        color: vec4.clone(color), // alloc: persistent native Quad template.
        brightness: vec2.create() // alloc: persistent native Quad template.
      };
    }

    // Turn the halo correctly so it works with the halo modifier (cpp:192-193).
    mat4.fromQuat(this._haloMatrix, HALO_ROTATION);

    this.AdjustFlareLists();
  }

  /**
   * Carbon AdjustFlareLists preserves old records and copies templates on growth.
   * Ordering caveat: callers must establish authored templates through SetupQuads
   * before consuming copied flare values. Native resize copies only new entries;
   * a later SetupQuads does not refresh entries copied before initialization.
   * This is a potential lifecycle hazard, not a confirmed native execution bug.
   * See BehaviorGroupBooster.cpp:177-215 and BlackReader.cpp:395-406.
   *
   * @adapted JavaScript has no vector::resize with a fill value: grown entries are cloned from the template.
   * @carbon
   */
  AdjustFlareLists()
  {
    if ((!this.ambientFlareEffect && !this.haloFlareEffect) || !this.flareCount) return;
    const flareLists = [
      [this._ambientFlares, this._ambientFlare], [this._haloFlares, this._haloFlare]
    ];
    for (let i = 0; i < flareLists.length; i++)
    {
      const entry = flareLists[i];
      const list = entry[0], template = entry[1];
      if (list.length > this.flareCount) list.length = this.flareCount;
      while (list.length < this.flareCount)
      {
        list.push({
          parentTransform0: vec4.clone(template.parentTransform0), // alloc: owned native Quad value on list growth.
          parentTransform1: vec4.clone(template.parentTransform1), // alloc: owned native Quad value on list growth.
          parentTransform2: vec4.clone(template.parentTransform2), // alloc: owned native Quad value on list growth.
          localTransform0: vec4.clone(template.localTransform0), // alloc: owned native Quad value on list growth.
          localTransform1: vec4.clone(template.localTransform1), // alloc: owned native Quad value on list growth.
          localTransform2: vec4.clone(template.localTransform2), // alloc: owned native Quad value on list growth.
          color: vec4.clone(template.color), // alloc: owned native Quad value on list growth.
          brightness: vec2.clone(template.brightness) // alloc: owned native Quad value on list growth.
        });
      }
    }
  }

  /**
   * Carbon OnModified (BehaviorGroupBooster.cpp:143-174): a new halo or
   * ambient flare effect is registered (InitializeHaloFlare /
   * InitializeAmbientFlare) and the templates rebuilt; a removed one clears its
   * flare list; any other member rebuilds the templates.
   * @param {string} value The modified member.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(value)
  {
    if (IsMatch(value, "haloFlareEffect"))
    {
      if (this.haloFlareEffect !== null)
      {
        this._InitializeHaloFlare();
        this.SetupQuads();
      }
      else
      {
        this._haloFlares.length = 0;
      }
    }
    else if (IsMatch(value, "ambientFlareEffect"))
    {
      if (this.ambientFlareEffect !== null)
      {
        this._InitializeAmbientFlare();
        this.SetupQuads();
      }
      else
      {
        this._ambientFlares.length = 0;
      }
    }
    else
    {
      this.SetupQuads();
    }
    return true;
  }

  /**
   * Registers one booster point light with the light manager (Carbon AddLight, cpp:398-408).
   *
   * Fix (BehaviorGroupBooster.cpp:398-408; Carbon known defect CE-30): Carbon ignores parentTransform and registers the
   * agent-local position, while the flare is placed with the parent's world location (BehaviorGroup.cpp:798-799), so a
   * booster light sits apart from its flare. Here the position is taken into world space by parentTransform, as the
   * light debug drawing does (BehaviorGroup.cpp:1140).
   *
   * @adapted fixes CE-30 (the position is transformed by parentTransform); submits the light through the supplied
   *   manager's AddPointLight method.
   * @param {Object} lightManager
   * @param {Float32Array} position - light position in the behaviour system's space (xyz read)
   * @param {number} radiusModifier
   * @param {number} agentIndex - phase-offsets the noise
   * @param {mat4} parentTransform - the behaviour system's world transform
   * @carbon
   */
  AddLight(lightManager, position, radiusModifier, agentIndex, parentTransform)
  {
    vec4.copy(LIGHT_COLOR, this.lightColor);
    if (this.ambientFlareNoiseAmplitude !== 0)
    {
      // Carbon TimeAsDouble( GetCurrentFrameTime() + TimeFromMS( agentIndex * 10 ) ) (cpp:403), as AddFlare reads it.
      const time = CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime() + CcpTime.timeFromMS(agentIndex * 10));
      const noise = perlin1DCarbon(time * this.ambientFlareNoiseSpeed, 2, 2, this.ambientFlareNoiseOctaves);
      vec4.scale(LIGHT_COLOR, LIGHT_COLOR, ((noise + 1) / 2) * this.ambientFlareNoiseAmplitude);
    }

    vec3.transformMat4(LIGHT_POSITION, position, parentTransform);
    lightManager.AddPointLight(LIGHT_POSITION, radiusModifier * this.lightRadius, LIGHT_COLOR);
  }

  /**
   * Carbon Initialize (cpp:82-110): registers the flare effects that are set,
   * rebuilds the flare templates, then builds the booster declaration and
   * reserves the shared quad indices.
   *
   * @returns {boolean} Always true.
   * @implemented
   * @carbon
   */
  Initialize()
  {
    if (this.ambientFlareEffect !== null) this._InitializeAmbientFlare();
    if (this.haloFlareEffect !== null) this._InitializeHaloFlare();
    this.SetupQuads();
    const definition = new Tr2VertexDefinition();
    definition.Add("FLOAT32_3", "POSITION");
    definition.Add("FLOAT32_2", "TEXCOORD");
    for (let index = 1; index <= 3; index++) definition.Add("FLOAT32_4", "TEXCOORD", index, 1, 1);
    this._vertexDeclarationHandle = Tr2EffectStateManager.getVertexDeclarationHandle(definition);
    Tr2Renderer.ReserveQuadListIndexBuffer(6);
    return true;
  }

  /**
   * Carbon AddFlare writes world/local quad rows and the two authored LOD curves.
   * Existing quad packing handles float16 storage. The noise reads the frame
   * time plus the agent's milliseconds, as seconds.
   *
   * @param {mat4} agentTransform The agent's world transform.
   * @param {number} lod The agent's mesh-to-sprite blend factor; shapes the halo and ambient brightness.
   * @param {number} intensity The agent's booster intensity.
   * @param {number} agentIndex Index of the agent's flare; also offsets the noise phase.
   * @param {number} shipBoundingSphereRadius The group's bounding sphere radius; sizes the far ambient flare.
   * @param {number} groupScale The group's scale.
   * @adapted JavaScript has no Float_16: the brightness is kept as a number and packed to half by the quad packer.
   * @carbon
   */
  AddFlare(agentTransform, lod, intensity, agentIndex, shipBoundingSphereRadius, groupScale)
  {
    if (!this.flareCount) return;

    // Carbon groupScaleMatrix (cpp:418).
    vec3.set(GROUP_SCALE, groupScale, groupScale, groupScale);

    if (this.haloFlareEffect && this._haloFlares.length === this.flareCount)
    {
      const quad = this._haloFlares[agentIndex];
      const mod = Math.max(0, (1 + lod) ** 2 * (lod - 1) ** 2);
      let brightness = 0.1 + 0.9 * intensity * this.haloFlareBrightness * mod;
      vec3.scale(HALO_OFFSET, this.haloFlareOffset, mod);
      // Carbon (row-vector): m_haloMatrix * ( TranslationMatrix( modOffset ) * groupScaleMatrix ) * agentTransform
      // (cpp:429-431) - the halo matrix first; gl-matrix builds agent * scale * translation * halo.
      mat4.scale(HALO_TRANSFORM, agentTransform, GROUP_SCALE);
      mat4.translate(HALO_TRANSFORM, HALO_TRANSFORM, HALO_OFFSET);
      mat4.multiply(HALO_TRANSFORM, HALO_TRANSFORM, this._haloMatrix);
      this._haloModifier.ApplyTransform(HALO_TRANSFORM, 0, null, HALO_TRANSFORM);
      if (this.haloFlareNoiseAmplitude !== 0)
      {
        // Carbon TimeAsDouble( GetCurrentFrameTime() + TimeFromMS( agentIndex * 10 ) ) (cpp:435).
        const time = CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime() + CcpTime.timeFromMS(agentIndex * 10));
        brightness *= (perlin1DCarbon(time * this.haloFlareNoiseSpeed, 2, 2, this.haloFlareNoiseOctaves) + 1) / 2 * this.haloFlareNoiseAmplitude;
      }
      quad.brightness[0] = brightness;
      BehaviorGroupBooster._setParentRows(quad, HALO_TRANSFORM);
    }
    if (this.ambientFlareEffect && this._ambientFlares.length === this.flareCount)
    {
      const quad = this._ambientFlares[agentIndex];
      const mod = (1 - lod) * (lod + 1) * (lod - 1) ** 2;
      let brightness = (0.25 + 0.25 * intensity + 0.5 * mod * intensity) * this.ambientFlareBrightness;
      if (this.ambientFlareNoiseAmplitude !== 0)
      {
        // Carbon TimeAsDouble( GetCurrentFrameTime() + TimeFromMS( agentIndex * 10 ) ) (cpp:459).
        const time = CcpTime.timeAsDouble(blue.os.GetCurrentFrameTime() + CcpTime.timeFromMS(agentIndex * 10));
        brightness *= (perlin1DCarbon(time * this.ambientFlareNoiseSpeed, 2, 2, this.ambientFlareNoiseOctaves) + 1) / 2 * this.ambientFlareNoiseAmplitude;
      }
      quad.brightness[0] = brightness;
      BehaviorGroupBooster._setParentRows(quad, agentTransform);
      const farScale = (1 - mod) * shipBoundingSphereRadius * groupScale * 2;
      for (let row = 0; row < 3; row++)
      {
        const local = quad[`localTransform${row}`];
        local[row] = mod * this.ambientFlareScale[row] * groupScale + farScale;
        local[3] = mod * this.ambientFlareOffset[row] * groupScale;
      }
    }
  }

  /**
   * Writes Carbon Quad's three parent rows using the shared matrix byte layout.
   *
   * @param {object} quad The quad record whose parentTransform0..2 rows are written.
   * @param {mat4} transform The transform whose columns become the rows.
   */
  static _setParentRows(quad, transform)
  {
    for (let row = 0; row < 3; row++)
    {
      const target = quad[`parentTransform${row}`];
      for (let column = 0; column < 4; column++) target[column] = transform[column * 4 + row];
    }
  }

  /**
   * Carbon GetVertexDeclaration returns the combined box/instance declaration.
   *
   * @returns {number} The booster vertex declaration handle.
   * @implemented
   * @carbon
   */
  GetVertexDeclaration()
  {
    return this._vertexDeclarationHandle;
  }

  /**
   * Carbon GetBatch binds the shared box and the owning system's instance stream.
   *
   * @param {object} instanceBuffer The owning system's booster instance buffer.
   * @param {number} startInstance The group's first instance in the buffer.
   * @param {number} instanceDataStride Bytes per instance.
   * @param {number} count Number of instances to draw.
   * @returns {Tr2RenderBatch} The batch; left empty when the booster cannot draw.
   * @adapted Ours: asks the booster effect IsGood before drawing, which renews its device resources; the shared vertex
   *   resource is null until a device makes it, where Carbon's is an invalid allocation, so it is tested for null. The
   *   indices are set from the index allocation's buffer and stride, where Carbon passes the allocation to SetInidices.
   * @carbon
   */
  GetBatch(instanceBuffer, startInstance, instanceDataStride, count)
  {
    const batch = new Tr2RenderBatch();
    const vertices = this._vertexBuffer.GetSharedResource();
    if (!instanceBuffer || !this.displayBoosters || !this.display || !vertices || !vertices.IsValid()) return batch;
    if (Tr2Renderer.GetShaderModel() < TR2SHADERMODEL.TR2SM_3_0_HI) return batch;
    const indices = Tr2Renderer.GetQuadListIndexBuffer();
    if (!indices.IsValid()) return batch;
    // Ask before drawing: renews what the effect holds, and skips it while its resource is not good.
    if (!this.boosterEffect.IsGood()) return batch;
    batch.SetMaterial(this.boosterEffect);
    batch.SetVertexDeclaration(this.GetVertexDeclaration());
    batch.SetIndices(indices.GetBuffer(), indices.GetStride());
    batch.SetStreamSource(0, vertices.GetBuffer(), vertices.GetStride());
    batch.SetStreamSource(1, instanceBuffer, instanceDataStride);
    batch.SetDrawIndexedInstanced(36, count, indices.GetStartIndex(), vertices.GetOffset() / vertices.GetStride(), startInstance);
    return batch;
  }

  /**
   * Carbon CreateBuffer selects the shared box for high shader quality.
   *
   * @implemented
   * @carbon
   */
  CreateBuffer()
  {
    if (Tr2Renderer.GetShaderModel() >= TR2SHADERMODEL.TR2SM_3_0_HI) this._vertexBuffer = MakeBoosterBoxBuffer();
  }

  /**
   * Carbon RegisterWithQuadRenderer (cpp:365-378): keys each set flare effect
   * by its hash and registers it, in the child-quad layout, with the given
   * quad renderer.
   *
   * @param {object} quadRenderer The Tr2QuadRenderer the flare effects are registered with.
   * @implemented
   * @carbon
   */
  RegisterWithQuadRenderer(quadRenderer)
  {
    if (this.ambientFlareEffect !== null)
    {
      this._ambientFlareHash = this.ambientFlareEffect.GetHashValue();
      quadRenderer.RegisterEffect(this._ambientFlareHash, TriBatchType.TRIBATCHTYPE_ADDITIVE,
        QUAD_INSTANCE_SIZE, 1, EveChildQuad.GetQuadDefinition(), this.ambientFlareEffect);
    }

    if (this.haloFlareEffect !== null)
    {
      this._haloFlareHash = this.haloFlareEffect.GetHashValue();
      quadRenderer.RegisterEffect(this._haloFlareHash, TriBatchType.TRIBATCHTYPE_ADDITIVE,
        QUAD_INSTANCE_SIZE, 1, EveChildQuad.GetQuadDefinition(), this.haloFlareEffect);
    }
  }

  /**
   * Carbon AddQuadsToQuadRenderer (cpp:380-396): submits the flare lists,
   * with their independent display switches, at the stored m_haloFlareHash
   * and m_ambientFlareHash. It registers nothing: InitializeHaloFlare and
   * InitializeAmbientFlare (cpp:131-141) register with the global quad
   * renderer, RegisterWithQuadRenderer (cpp:365-378) with the renderer it is
   * given. So, as in Carbon, a flare effect set after RegisterWithQuadRenderer
   * reaches only the global renderer, and another view's renderer drops its
   * quads until the booster is registered with it again.
   *
   * @param {object} _frustum The TriFrustum; unused.
   * @param {object} quadRenderer The Tr2QuadRenderer that receives the flare quads.
   * @adapted Carbon copies m_flareCount Quad structs in one AddQuads; ours
   *   packs each Quad record into its instance bytes and adds them one at a
   *   time, which accumulates the same bytes.
   * @carbon
   */
  AddQuadsToQuadRenderer(_frustum, quadRenderer)
  {
    if (!this.display) return;

    if (this._haloFlares.length && this.haloFlareEffect && this.displayHazeFlare)
    {
      for (let index = 0; index < this.flareCount; index++)
      {
        packQuadInstanceData(this._haloFlares[index], this._quadFloats, this._quadHalves);
        quadRenderer.AddQuads(this._haloFlareHash, this._quadBytes, 1);
      }
    }

    if (this._ambientFlares.length && this.ambientFlareEffect && this.displayAmbientFlare)
    {
      for (let index = 0; index < this.flareCount; index++)
      {
        packQuadInstanceData(this._ambientFlares[index], this._quadFloats, this._quadHalves);
        quadRenderer.AddQuads(this._ambientFlareHash, this._quadBytes, 1);
      }
    }
  }

  /**
   * Carbon BehaviorGroupBooster::RenderBoosterDebug (cpp:480-493): a unit
   * cylinder along -Z at the booster offset in the agent's frame.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Tr2DebugObjectReference} owner
   * @param {mat4} agentTransform The agent's world transform.
   * @carbon
   */
  RenderBoosterDebug(renderer, owner, agentTransform)
  {
    // Carbon (row-vector): boosterTransform * agentTransform, boosterTransform = TranslationMatrix( m_boosterOffset ).
    mat4.translate(DEBUG_TRANSFORM, agentTransform, this.boosterOffset);

    renderer.DrawCylinder__TransformCaps(
      owner,
      DEBUG_TRANSFORM,
      DEBUG_CAP0,
      DEBUG_CAP1,
      1.0,
      8,
      ITr2DebugRenderer2.Effect.Lit,
      Tr2DebugColor.create__Uint32ZFail(0x88ffff00, 0x22ffff00));
  }

  /**
   * Carbon BehaviorGroupBooster::RenderLightDebug (cpp:495-500): a
   * half-transparent solid sphere of the light's radius and colour.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {Tr2DebugObjectReference} owner
   * @param {mat4} agentTransform The light's world transform.
   * @carbon
   */
  RenderLightDebug(renderer, owner, agentTransform)
  {
    const c = color.copy(DEBUG_COLOR, this.lightColor);
    c[3] = 0.5;
    renderer.DrawSphere__TransformRadius(owner, agentTransform, this.lightRadius, 10, ITr2DebugRenderer2.Effect.Solid, Tr2DebugColor.create__Color(c));
  }

  /**
   * Carbon SetupBoosterEffect (cpp:246-283, private): the drone booster
   * effect's default noise, colour, atlas and scale parameters and its four
   * textures.
   *
   * @implemented
   * @param {Tr2Effect} effect The effect to configure.
   * @carbon
   */
  _SetupBoosterEffect(effect)
  {
    effect.AddParameterFloat("NoiseSpeed0", 6);
    effect.AddParameterVector4("NoiseAmplitudeStart0", vec4.fromValues(-0.05, -0.05, -0.05, -0.05));
    effect.AddParameterVector4("NoiseAmplitudeEnd0", vec4.fromValues(0.1, 0.1, 0.1, 0.2));
    effect.AddParameterVector4("NoiseFrequency0", vec4.fromValues(0.1, 0.1, 0, 0.1));
    effect.AddParameterColor("Color0", vec4.fromValues(10, 13, 15, 0));
    effect.AddParameterFloat("NoiseSpeed1", 6);
    effect.AddParameterVector4("NoiseAmplitudeStart1", vec4.fromValues(-0.05, -0.05, -0.05, -0.05));
    effect.AddParameterVector4("NoiseAmplitudeEnd1", vec4.fromValues(0.14, 0.7, 0.14, 0.14));
    effect.AddParameterColor("Color1", vec4.fromValues(15, 13, 13, 0));

    // omitted warping, since these drones don't warp yet (Carbon comment);
    // NoiseFrequency1 is likewise absent in Carbon's setup.

    effect.AddParameterVector4("ShapeAtlasSize", vec4.fromValues(256, 8, 0, 0));
    effect.AddParameterVector4("BoosterScale", vec4.fromValues(1, 1, 1, 1));

    effect.AddResourceTexture2D("ShapeMap", "res:/dx9/model/booster/shape01.dds");
    effect.AddResourceTexture2D("GradientMap0", "res:/dx9/model/booster/gradient01.dds");
    effect.AddResourceTexture2D("GradientMap1", "res:/dx9/model/booster/gradient02.dds");
    effect.AddResourceTexture2D("NoiseMap", "res:/Texture/Global/noise32cube_volume.dds");
  }

  /**
   * Carbon CreateBoosterEffect (cpp:285-299, private): the volumetric drone
   * booster effect at the given LOD option, configured by SetupBoosterEffect.
   *
   * @implemented
   * @param {string} lodOption The BOOSTER_LOD option value.
   * @returns {Tr2Effect} The new effect.
   * @carbon
   */
  _CreateBoosterEffect(lodOption)
  {
    const effect = new Tr2Effect();
    effect.StartUpdate();

    effect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/Booster/DroneBoosterVolumetric.fx");
    effect.SetOption("BOOSTER_LOD", lodOption);

    this._SetupBoosterEffect(effect);

    // finish effect and set it
    effect.EndUpdate();
    return effect;
  }

  /**
   * Carbon CreateFlareEffect (cpp:301-312, private): the flare-quad effect
   * used by both the ambient and halo flares.
   *
   * @implemented
   * @returns {Tr2Effect} The new effect.
   * @carbon
   */
  _CreateFlareEffect()
  {
    const effect = new Tr2Effect();
    effect.StartUpdate();

    effect.SetEffectPathName("res:/Graphics/Effect/Managed/Space/SpecialFX/FlareQuad.fx");

    effect.EndUpdate();
    return effect;
  }

}
