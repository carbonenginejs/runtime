import { exposure as be } from "#be";

// Source: trinity/trinity/Particle/Tr2StaticEmitter.h
// Source: trinity/trinity/Particle/Tr2StaticEmitter.cpp
import { blue, IsMatch, INotify } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import * as CcpLog from "#logging";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { ITr2GenericEmitter } from "../ITr2GenericEmitter/index.js";
import { Tr2ParticleElementDeclarationName } from "../element/Tr2ParticleElementDeclarationName.js";
import { Tr2Renderer } from "../../core/Tr2Renderer.js";
import { BuildFromGrannyVertexDecl, CarbonUsageFromChannel, CarbonUsageFromCmf } from "../../core/vertex/vertexUsage.js";
import { Tr2VertexUsageCode } from "../../core/vertex/usageCode.js";
import { Tr2VertexDefinition } from "../../core/vertex/Tr2VertexDefinition/Tr2VertexDefinition.js";
import { TelemetryZone } from "../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../global/statistics/trinityTelemetryCategory.js";

/**
 * One particle element's source in the geometry: Carbon's DeclarationMapping
 * (Tr2StaticEmitter.h:61-76).
 *
 * @typedef {object} Tr2StaticEmitterMapping
 * @property {ArrayLike<number>|null} channel The vertex channel the element reads, or null.
 * @property {number} components Components per vertex in that channel.
 * @property {number} buffer Particle buffer index (Carbon's buffer type).
 * @property {number} offset Element offset in the particle buffer.
 * @property {number} length Element length (dimension).
 * @property {boolean} isEmpty Whether the element has no source and is zero-filled.
 */

/** Decoded channel names (CarbonUsageFromChannel's vocabulary) for the usages a Granny vertex carries. */
const GRANNY_CHANNEL_NAMES = {
  [Tr2VertexUsageCode.POSITION]: "position", [Tr2VertexUsageCode.NORMAL]: "normal", [Tr2VertexUsageCode.TANGENT]: "tangent",
  [Tr2VertexUsageCode.BITANGENT]: "binormal", [Tr2VertexUsageCode.COLOR]: "color", [Tr2VertexUsageCode.TEXCOORD]: "texcoord"
};

/**
 * IEEE half to float.
 *
 * @param {number} h Half bits.
 * @returns {number} The value.
 */
function HalfToFloat(h)
{
  const sign = h & 0x8000 ? -1 : 1, exponent = (h >> 10) & 0x1f, fraction = h & 0x3ff;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}


/** A one-shot particle emitter that spawns one particle per vertex of a geometry mesh on first update. */
@be.define({
  name: "Tr2StaticEmitter",
  // Tr2StaticEmitter.h:20-23: the C++ base list, in Carbon's order.
  inherit: [ ITr2GenericEmitter, INotify, IInitialize ],
  // Tr2StaticEmitter_Blue.cpp:10-39, in Carbon's order.
  interfaces: [ ITr2GenericEmitter, INotify, IInitialize ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "geometryResourcePath", be.READWRITE | be.NOTIFY | be.PERSIST ],
    [ be.ATTR, "geometryResource", be.READ ],
    [ be.ATTR, "particleSystem", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "meshIndex", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "Spawn", be.WRAP ],
    [ be.METHOD, "ForceSpawn", be.WRAP, "DoSpawn" ]
  ]
})
export class Tr2StaticEmitter extends ITr2GenericEmitter
{

  /** @carbon */
  _isThreadSafe = false;

  /**
   * Carbon's internal one-shot spawn state.
   *
   * @carbon
   */
  @type.boolean
  hasSpawnedParticles = false;

  /** m_name (std::string) [READWRITE, PERSIST] */
  @type.string
  name = "";

  /**
   * m_geometryResource (TriGrannyResPtr) [READ]
   *
   * Adapted: holds a TriGeometryRes. Carbon requests the "raw" variant, a
   * TriGrannyRes; ours has no load path, and TriGeometryRes carries the same
   * meshes in CMF form.
   */
  @type.object.ref("TriGeometryRes")
  geometryResource = null;

  /** m_meshIndex (uint32_t) [READWRITE, PERSIST] */
  @type.uint32
  meshIndex = 0;

  /** m_particleSystem (Tr2ParticleSystemPtr) [READWRITE, PERSIST, NOTIFY] */


  @type.object.ref("Tr2ParticleSystem")
  particleSystem = null;

  /** m_geometryResourcePath (std::string) [READWRITE, NOTIFY, PERSIST] */


  @type.path("TriGeometryRes")
  geometryResourcePath = "";

  /**
   * Carbon Spawn (Tr2StaticEmitter.cpp:314-317): spawns again on the next update.
   *
   * @implemented
   */
  Spawn()
  {
    this.hasSpawnedParticles = false;
  }

  /**
   * Carbon: Tr2StaticEmitter::DoSpawn (Tr2StaticEmitter.cpp:96-262), exposed as ForceSpawn
   * (Tr2StaticEmitter_Blue.cpp:39, MAP_METHOD_AND_WRAP( "ForceSpawn", DoSpawn, ... )): once
   * the particle system is valid and the geometry is good, clears the system
   * and inserts one particle per vertex of mesh `meshIndex`. Each particle
   * element reads the vertex element of the matching usage (LIFETIME from
   * TANGENT, POSITION from POSITION, VELOCITY from NORMAL, MASS from
   * BITANGENT, CUSTOM from TEXCOORD at its usage index); an element with no
   * source is zero-filled.
   *
   * @adapted Carbon reads the CMF vertex buffer (or Granny's vertex data) and
   *   converts Float16 components itself. Ours reads the mesh's decoded
   *   channels, which the format has already converted to floats, and still
   *   refuses a vertex element that is neither Float32 nor Float16. An element
   *   longer than its vertex channel is zero-filled past the channel, where
   *   Carbon would read on into the next vertex element.
   * @returns {void}
   */
  DoSpawn()
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "Tr2StaticEmitter::DoSpawn");
    try
    {
      const system = this.particleSystem;
      const geometry = this.geometryResource;
      if (!system || !system.IsValid() || !geometry || !geometry.IsGood() || !Tr2Renderer.IsResourceCreationAllowed())
      {
        return;
      }

      this.hasSpawnedParticles = true;

      // Carbon's Granny branch counts and indexes the file's meshes (TriGrannyRes, cpp:229-237).
      const grannyMeshes = geometry.IsUsingCMF() ? null : geometry.GetGrannyInfo().Meshes;
      if (this.meshIndex >= (grannyMeshes ? grannyMeshes.length : geometry.GetMeshCount()))
      {
        CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Invalid mesh index for Tr2StaticEmitter with geometry path %s", this.geometryResourcePath);
        return;
      }

      const mesh = grannyMeshes
        ? Tr2StaticEmitter.DecodeGrannyMesh(grannyMeshes[this.meshIndex], this.geometryResourcePath)
        : geometry.GetCMFData().meshes[this.meshIndex];
      if (!mesh) return;
      const mappings = Tr2StaticEmitter.CreateDeclarationMap(mesh, system.GetElementDeclaration(), this.geometryResourcePath);
      if (!mappings) return;

      system.ClearParticles();

      const vertexCount = Tr2StaticEmitter.GetVertexCount(mesh);
      const particle = [];
      for (let vertex = 0; vertex < vertexCount; vertex++)
      {
        if (!system.InsertParticle(particle)) continue;
        for (let j = 0; j < mappings.length; j++)
        {
          const mapping = mappings[j];
          const target = particle[mapping.buffer];
          const available = mapping.isEmpty ? 0 : Math.min(mapping.length, mapping.components);
          const start = vertex * mapping.components;
          for (let i = 0; i < mapping.length; i++)
          {
            target[mapping.offset + i] = i < available ? mapping.channel[start + i] : 0;
          }
        }
        system.DoneInsertingParticle();
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * IInitialize.Initialize (Tr2StaticEmitter.cpp:35-48): starts loading the
   * geometry and propagates the thread-safe flag.
   *
   * @implemented
   * @returns {boolean} Always true.
   * @carbon
   */
  Initialize()
  {
    if (this.geometryResourcePath) this.geometryResource = Tr2StaticEmitter.GetGeometry(this.geometryResourcePath);
    if (this.particleSystem && this._isThreadSafe)
    {
      this.particleSystem.SetThreadSafeFlag();
    }
    return true;
  }

  /**
   * INotify.OnModified (Tr2StaticEmitter.cpp:60-76): a new geometry path
   * starts loading it; a new particle system takes the thread-safe flag.
   *
   * @param {string|null} [propertyName=null] The modified member, by exposed name.
   * @returns {boolean} Always true.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName = null)
  {
    if (IsMatch(propertyName, "geometryResourcePath"))
    {
      this.geometryResource = Tr2StaticEmitter.GetGeometry(this.geometryResourcePath);
    }
    else if (IsMatch(propertyName, "particleSystem") && this._isThreadSafe && this.particleSystem)
    {
      this.particleSystem.SetThreadSafeFlag();
    }
    return true;
  }

  /** ITr2GenericEmitter.SetThreadSafeFlag (Tr2StaticEmitter.cpp:83-90). */
  /**
   * Marks the emitter thread-safe and propagates the flag to its particle system.
   *
   * @adapted JavaScript updates are single-threaded; the flag is retained and propagated
   *   only for Carbon contract parity.
   * @carbon
   */
  SetThreadSafeFlag()
  {
    this._isThreadSafe = true;
    if (this.particleSystem) this.particleSystem.SetThreadSafeFlag();
  }

  /**
   * Carbon's SpawnParticles is empty for the static emitter - it only spawns
   * once from Update; the start-end overload calls it (Tr2StaticEmitter.cpp:293-308).
   *
   * @implemented
   * @param {ITr2GenericEmitterUpdateArguments} _arguments The update arguments; not read.
   * @param {?vec3} [_position=null] The spawn position; not read.
   * @param {?vec3} [_velocity=null] The spawn velocity; not read.
   * @param {number} [_rateModifier=1] The rate modifier; not read.
   * @carbon
   */
  SpawnParticles(_arguments, _position = null, _velocity = null, _rateModifier = 1)
  {
  }

  /**
   * Carbon's start/end SpawnParticles overload (Tr2StaticEmitter.cpp:300-308): hands the segment end and the time
   * step to the point overload.
   *
   * @adapted no overloading: Carbon's start/end overload under a suffixed name.
   * @param {ITr2GenericEmitterUpdateArguments} arguments_ The update arguments.
   * @param {?vec3} _positionStart The segment start; not read.
   * @param {?vec3} positionEnd The segment end, passed as the position.
   * @param {?vec3} _velocityStart The start velocity; not read.
   * @param {?vec3} velocityEnd The end velocity, passed as the velocity.
   * @param {number} deltaTime The time step, passed as the rate modifier.
   * @carbon
   */
  SpawnParticles__StartEnd(arguments_, _positionStart, positionEnd, _velocityStart, velocityEnd, deltaTime)
  {
    this.SpawnParticles(arguments_, positionEnd, velocityEnd, deltaTime);
  }

  /**
   * ITr2GenericEmitter.Update (Tr2StaticEmitter.cpp:274-280): spawns once.
   *
   * @implemented
   * @param {ITr2GenericEmitterUpdateArguments} _updateArguments The update arguments; not read.
   * @returns {void}
   * @carbon
   */
  Update(_updateArguments)
  {
    if (!this.hasSpawnedParticles) this.DoSpawn();
  }

  /**
   * Carbon's createDeclarationMap (Tr2StaticEmitter.cpp:100-158): for each
   * particle element, the vertex element with the matching usage, or a
   * zero-fill when there is none.
   *
   * @param {object} mesh Decoded mesh: `decl` and vertex channels.
   * @param {Map<string, object>} elements The particle system's element declaration.
   * @param {string} path Geometry path, for messages.
   * @returns {Tr2StaticEmitterMapping[]|null} The mappings, or null when a vertex element has an unusable type.
   */
  static CreateDeclarationMap(mesh, elements, path)
  {
    const channels = Tr2StaticEmitter._getChannels(mesh);
    const name = new Tr2ParticleElementDeclarationName();
    const mappings = [];
    for (const element of elements.values())
    {
      name.type = element.elementType;
      name.name = element.customName;
      const usage = name.GetD3DUsage();
      const usageIndex = element.elementType === Tr2ParticleElementDeclarationName.Type.CUSTOM ? element.usageIndex : 0;
      const item = (mesh.decl ?? []).find(entry => CarbonUsageFromCmf(entry.usage) === usage && (entry.usageIndex ?? 0) === usageIndex);
      const mapping = { channel: null, components: 0, buffer: element.bufferIndex, offset: element.startOffset, length: element.dimension, isEmpty: true };

      if (item)
      {
        if (item.type !== "Float32" && item.type !== "Float16")
        {
          CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Incompatible type for particle elements \"%s\" in Tr2StaticEmitter geometry %s", name.GetName(), path);
          return null;
        }
        const channel = Tr2StaticEmitter.FindChannel(channels, usage, usageIndex);
        if (channel)
        {
          mapping.channel = channel;
          mapping.components = item.elementCount;
          mapping.isEmpty = false;
        }
      }
      if (mapping.isEmpty)
      {
        CcpLog.CCP_LOG_CH(CcpLog.GetModuleChannel("trinity"), "No data for particle elements \"%s\" in Tr2StaticEmitter geometry %s - filling with zeroes", name.GetName(), path);
      }
      mappings.push(mapping);
    }
    return mappings;
  }

  /**
   * Carbon's Granny branch reads the vertex bytes through BuildFromGrannyVertexDecl (cpp:236-259);
   * this decodes each float element of a Granny mesh's vertices into a channel the mapping reads,
   * with a declaration in the decoded-mesh shape CreateDeclarationMap takes.
   *
   * The emitter's mapping reads decoded channels rather than vertex bytes.
   *
   * @param {object|null} grannyMesh Granny mesh from the file info.
   * @param {string} path Geometry path, for messages.
   * @returns {{decl: object[], vertex: Object<string, Float32Array>}|null} The decoded mesh, or null.
   */
  static DecodeGrannyMesh(grannyMesh, path)
  {
    if (!grannyMesh || !grannyMesh.PrimaryVertexData)
    {
      CcpLog.CCP_LOGERR_CH(CcpLog.GetModuleChannel("trinity"), "Invalid granny file for Tr2StaticEmitter with geometry path %s", path);
      return null;
    }
    const vertices = grannyMesh.PrimaryVertexData.Vertices;
    const view = new DataView(vertices.bytes.buffer, vertices.bytes.byteOffset, vertices.bytes.byteLength);
    const decl = [], vertex = {};
    const list = BuildFromGrannyVertexDecl(vertices.type).items;
    for (let i = 0; i < list.length; i++)
    {
      const item = list[i];
      const match = /^(FLOAT32|FLOAT16)_(d)$/u.exec(item.type);
      const elementCount = match ? Number(match[2]) : Tr2VertexDefinition.getDataTypeSizeInMembers(item.type);
      decl.push({ usage: item.usage, usageIndex: item.usageIndex, elementCount,
        type: match ? (match[1] === "FLOAT32" ? "Float32" : "Float16") : item.type });
      const channelName = GRANNY_CHANNEL_NAMES[item.usage];
      if (!match || !channelName) continue;
      const channel = new Float32Array(vertices.count * elementCount); // alloc: decoded once per spawn
      for (let index = 0; index < vertices.count; index++)
      {
        for (let component = 0; component < elementCount; component++)
        {
          const offset = index * vertices.stride + item.offset + component * (match[1] === "FLOAT32" ? 4 : 2);
          channel[index * elementCount + component] = match[1] === "FLOAT32"
            ? view.getFloat32(offset, true) : HalfToFloat(view.getUint16(offset, true));
        }
      }
      vertex[channelName + item.usageIndex] = channel;
    }
    return { decl, vertex };
  }

  /**
   * A decoded mesh's vertex channels: its first LOD's, or its own where the LOD carries none.
   *
   * @param {object} mesh The decoded mesh.
   * @returns {Object<string, ArrayLike<number>>} The channels by name.
   */
  static _getChannels(mesh)
  {
    const lod = mesh.lods && mesh.lods.length ? mesh.lods[0] : null;
    return (lod ? lod.vertex : null) ?? mesh.vertex ?? {};
  }

  /**
   * The decoded channel carrying a vertex usage.
   *
   * @param {Object<string, ArrayLike<number>>} channels Decoded vertex channels by name.
   * @param {number} usage Carbon usage code.
   * @param {number} usageIndex Usage index.
   * @returns {ArrayLike<number>|null} The channel, or null.
   */
  static FindChannel(channels, usage, usageIndex)
  {
    const items = Object.entries(channels);
    for (let i = 0; i < items.length; i++)
    {
      const entry = items[i];
      const key = entry[0];
      const channel = entry[1];
      const pair = CarbonUsageFromChannel(key);
      if (pair && pair.usage === usage && pair.usageIndex === usageIndex && channel && channel.length) return channel;
    }
    return null;
  }

  /**
   * The mesh's vertex count: its first declared element's channel length over
   * that element's components.
   *
   * @param {object} mesh Decoded mesh.
   * @returns {number} Vertices.
   */
  static GetVertexCount(mesh)
  {
    const channels = Tr2StaticEmitter._getChannels(mesh);
    const items = mesh.decl ?? [];
    for (let i = 0; i < items.length; i++)
    {
      const item = items[i];
      const channel = Tr2StaticEmitter.FindChannel(channels, CarbonUsageFromCmf(item.usage), item.usageIndex ?? 0);
      if (channel && item.elementCount > 0) return Math.floor(channel.length / item.elementCount);
    }
    return 0;
  }

  /**
   * Carbon: Initialize / OnModified (trinity/trinity/Particle/Tr2StaticEmitter.cpp:35-42, 60-67).
   * Adapted: Requests ordinary TriGeometryRes rather than Carbon's "raw" suffix;
   * the emitter consumes its decoded mesh channels instead of Granny SDK handles.
   *
   * @param {string} path Geometry path.
   * @returns {object|null} The TriGeometryRes, or null for an empty path.
   */
  static GetGeometry(path)
  {
    return path ? blue.resMan.GetResource(path) : null;
  }

}
