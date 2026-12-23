
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.h:141-171
//   trinity/trinity/Eve/SpaceObject/Children/EveCloudEditableVolume.cpp:394-441
//   (the parameter's methods live in the volume's translation unit)
import { type } from "#schema";
import { ITriEffectResourceParameter } from "../../shader/parameter/ITriEffectResourceParameter.js";
import { FNV1_INITIAL, hashFnv1Identity } from "#utils/hash";

/** Binds an editable cloud volume to a named effect texture parameter and records whether the effect consumes it. */
@be.define({
  name: "EveCloudVolumeTextureParameter",
  // EveCloudEditableVolume.h:141-142: the C++ base list, in Carbon's order.
  inherit: [ ITriEffectResourceParameter ],
  // EveCloudEditableVolume_Blue.cpp:49-55, in Carbon's order.
  interfaces: [ ITriEffectResourceParameter ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "volume", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "isUsedByEffect", be.READ ]
  ]
})
export class EveCloudVolumeTextureParameter extends ITriEffectResourceParameter
{

  /** m_volume (EveCloudEditableVolumePtr) [READWRITE, PERSIST] */
  @type.object.ref("EveCloudEditableVolume")
  volume = null;

  /** m_isUsedByEffect (bool) [READ] */
  @type.boolean
  isUsedByEffect = false;

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
  name = "";

  /**
   * Carbon GetHashValue (EveCloudEditableVolume.cpp:435-441): folds the
   * referenced volume's POINTER IDENTITY into the incoming resource-set
   * hash with FNV1. JS has no pointer bytes, so each volume gets a stable
   * per-object id on first hash - same object, same hash, for the life of
   * the process, which is exactly what the pointer bought Carbon.
   *
   * @param {number} [startingHash] The incoming hash the volume's identity is folded into.
   * @returns {number} The combined FNV1 hash.
   * @adapted Carbon hashes the volume pointer's bytes; the parameter library's identity hash
   *   gives the same same-object-same-hash contract.
   * @carbon
   */
  GetHashValue(startingHash = FNV1_INITIAL)
  {
    return hashFnv1Identity(this.volume, startingHash);
  }

  /**
   * Carbon GetParameterName (cpp:394-397).
   *
   * @returns {string} The parameter name.
   * @implemented
   * @carbon
   */
  GetParameterName()
  {
    return this.name;
  }

  /**
   * Carbon RebuildEffectHandles (cpp:399-413): clear the flag, early-out on
   * an empty name or no shader, then mark the parameter used only when the
   * shader actually declares a resource of this name - the
   * effectRes->GetResource(m_name) probe, which is the resource half of the
   * TriTextureParameter convention (donor checks resources only, not
   * constants).
   *
   * @param {object|null} effectRes The effect resource probed for a resource of this name.
   * @implemented
   * @carbon
   */
  RebuildEffectHandles(effectRes)
  {
    this.isUsedByEffect = false;
    if (!this.name || !effectRes) return;
    this.isUsedByEffect = !!effectRes.GetResource(this.name);
  }

  /**
   * Carbon SetSrv (cpp:415-431): binds the volume's texture, or the renderer's 3D fallback texture, in the colour
   * space the flags select.
   *
   * @notImplemented the volume texture is not bound to the render context.
   * @param {number} _stage Shader stage.
   * @param {number} _registerIndex Destination register.
   * @param {number} _flags ResourceFlags word.
   * @param {Tr2RenderContext} _renderContext Binding context.
   * @returns {void}
   * @carbon
   */
  SetSrv(_stage, _registerIndex, _flags, _renderContext)
  {
  }

}
