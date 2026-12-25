import { exposure as be } from "#be";
import { INotify } from "#exposure/interfaces/INotify";
// Source: trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorVolume.h
import { IInitialize } from "#exposure/interfaces/IInitialize";
// Maintained CarbonEngineJS implementation; generated schema is reference-only.
import { quat } from "#math/quat";
import { vec3 } from "#math/vec3";
import { meta, type } from "#schema";
import { IEveDistributionPlacementGenerators } from "./IEveDistributionPlacementGenerators.js";
import { InitialPlacement } from "../attributeModifiers/InitialPlacement.js";
import { PlacementDataWithIdentifier } from "../../PlacementDataWithIdentifier.js";

/** Samples a volume into oriented distribution placements and requests regeneration when the volume or sampling settings change. */
@be.define({
  name: "EveDistributionPlacementGeneratorVolume",
  // EveDistributionPlacementGeneratorVolume.h:9-12: the C++ base list, in Carbon's order.
  inherit: [ IEveDistributionPlacementGenerators, IInitialize, INotify ],
  // EveDistributionPlacementGeneratorVolume_Blue.cpp:12-23, in Carbon's order.
  interfaces: [ IEveDistributionPlacementGenerators, IInitialize, INotify ],
  members: [
    [ be.ATTR, "volume", be.PERSISTONLY, "_volume" ],
    [ be.PROP, "volume" ],
    [ be.ATTR, "numGenerated", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "hollowVolume", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "falloffFactor", be.READWRITE | be.PERSIST | be.NOTIFY ]
  ]
})
@meta.ui({
  icon: "chart-scatter-3d"
})
export class EveDistributionPlacementGeneratorVolume extends IEveDistributionPlacementGenerators
{
  /**
   * Removes the volume-change subscription held by this generator.
   * Carbon: ~EveDistributionPlacementGeneratorVolume (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorVolume.cpp:16-19).
   * @implemented
   * @returns {void}
   */
  _Destructor()
  {
    this.RemoveVolumeCallbacks();
  }

  /** @carbon */
  _isRequestingRegeneration = true;

  /** @carbon */
  _volumeCallbackID = 0;


  /** m_numGenerated (uint32_t) [READWRITE, PERSIST, NOTIFY] */


  @type.uint32
  numGenerated = 10;

  /** m_hollowVolume (bool) [READWRITE, PERSIST, NOTIFY] */


  @type.boolean
  hollowVolume = false;

  /** m_falloffFactor (float) [READWRITE, PERSIST, NOTIFY] */


  @type.float32
  falloffFactor = 1.5;

  /**
   * m_volume (IEveVolumePtr, private, h:39), persisted under its exposed name
   * by MAP_ATTRIBUTE "volume" PERSISTONLY
   * (EveDistributionPlacementGeneratorVolume_Blue.cpp:18). Readers write it
   * directly, bypassing the setter; Initialize then subscribes to it.
   * Carbon: EveDistributionPlacementGeneratorVolume::m_volume (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorVolume.h:39); MAP_ATTRIBUTE (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorVolume_Blue.cpp:18).
   */

  /** Carbon: m_volume (trinity/trinity/Eve/SpaceObject/Utils/EveDistributionMethods/DistributionPlacementGenerators/EveDistributionPlacementGeneratorVolume.h:39).
   */
  @type.object.ref("IEveVolume")
  _volume = null;

  /**
   * Carbon MAP_PROPERTY "volume" over GetVolume/SetVolume
   * (EveDistributionPlacementGeneratorVolume_Blue.cpp:19): the setter moves
   * the change subscription to the replacement volume.
   *
   * @implemented
   * @returns {IEveVolume|null} The assigned volume.
   */
  @type.rootRef("IEveVolume")
  get volume()
  {
    return this.GetVolume();
  }

  /**
   * Moves the regeneration subscription to the replacement volume.
   *
   * @implemented
   * @param {IEveVolume|null} value The replacement volume.
   */
  set volume(value)
  {
    this.SetVolume(value);
  }

  /**
   * Appends one placement per point sampled from the assigned volume, translated by the volume's bounding-sphere centre and oriented so +Y points along the sampled radial direction; appends nothing when no volume is assigned.
   *
   * Carbon EveDistributionPlacementGeneratorVolume::GetInitialPlacements
   * (EveDistributionPlacementGeneratorVolume.cpp:34-64).
   *
   * @adapted JavaScript has no reference parameters: trackingID is a mutable { value } object.
   * @param placements Caller-owned pool array that is appended to.
   * @param trackingID Mutable counter shared across all generators; each placement consumes one unique id from it.
   * @carbon
   */
  GetInitialPlacements(placements, trackingID)
  {
    if (!this._volume)
    {
      return;
    }

    const points = [];
    this._volume.GeneratePointsInVolume(points, this.numGenerated, this.hollowVolume, this.falloffFactor);
    const offset = this._volume.GetBoundingSphere().center;
    const direction = vec3.create();
    const up = vec3.fromValues(0, 1, 0);

    for (let i = 0; i < points.length; i++)
    {
      const point = points[i];
      const data = new PlacementDataWithIdentifier();
      vec3.add(data.initialTranslation, offset, point);
      vec3.normalizeCarbon(direction, point);
      quat.rotationArcCarbon(data.initialRotation, up, direction);
      vec3.set(data.initialScale, 1, 1, 1);
      data.boneIndex = -1;
      data.uniqueID = trackingID.value++;
      data.lifeTime = 0;

      const placement = new InitialPlacement();
      placement.placement = data;
      placement.timeOutDuration = 0;
      placements.push(placement);
    }

    this._isRequestingRegeneration = false;
  }

  /**
   * Carbon GetVolume (EveDistributionPlacementGeneratorVolume.cpp:21).
   *
   * @implemented
   * @carbon
   * @returns {IEveVolume|null} The assigned volume.
   */
  GetVolume()
  {
    return this._volume;
  }

  /**
   * Carbon SetVolume (cpp:26): the ORDERED swap - the old volume is
   * unsubscribed before the new one subscribes.
   *
   * @implemented
   * @carbon
   * @param {IEveVolume|null} volume The replacement volume; null clears it.
   */
  SetVolume(volume)
  {
    this.RemoveVolumeCallbacks();
    this._volume = volume ?? null;
    this.AddVolumeCallbacks();
  }

  /**
   * Carbon AddVolumeCallbacks (cpp:76): subscribe RequestRegeneration to the
   * assigned volume and keep the token. Also runs from Initialize (cpp:98).
   *
   * @implemented
   * @carbon
   */
  AddVolumeCallbacks()
  {
    if (this._volume)
    {
      this._volumeCallbackID = this._volume.RegisterForChanges(() => this.RequestRegeneration());
    }
  }

  /**
   * Carbon RemoveVolumeCallbacks (cpp:85-94): unsubscribe from the current volume when a token is held. The token is
   * not zeroed: SetVolume removes before it assigns (cpp:26-31), and with no volume there is nothing to remove from.
   *
   * @implemented
   * @carbon
   */
  RemoveVolumeCallbacks()
  {
    if (this._volume && this._volumeCallbackID !== 0)
    {
      this._volume.UnregisterForChanges(this._volumeCallbackID);
    }
  }

  /**
   * Marks the placement pool as stale so the owning distribution rebuilds it.
   *
   * @implemented
   * @carbon
   */
  RequestRegeneration()
  {
    this._isRequestingRegeneration = true;
  }

  /**
   * Reports whether the pool is stale; the owning distribution restarts while
   * this is true, and it clears once new placements are generated.
   *
   * @implemented
   * @carbon
   * @returns {boolean} True when the pool needs regenerating.
   */
  IsRequestingRegeneration()
  {
    return this._isRequestingRegeneration;
  }

  /**
   * Carbon Initialize (cpp:98-102): subscribe to the assigned volume's changes.
   *
   * Fix (EveDistributionPlacementGeneratorVolume.cpp:98-102; Carbon known defect CE-477): Carbon subscribes without
   * unsubscribing first, so after a SetVolume, or a second Initialize, the first callback is never removed and keeps
   * requesting regeneration; ours removes it first, as SetVolume does.
   *
   * @adapted fixes CE-477: removes the held callback before subscribing
   * @carbon
   * @returns {boolean} Always true.
   */
  Initialize()
  {
    this.RemoveVolumeCallbacks();
    this.AddVolumeCallbacks();
    return true;
  }

  /**
   * Carbon OnModified (cpp:106-110): any authored change requests regeneration.
   *
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   * @param {string|null} [_value=null] The changed member's name; unused, since any change requests regeneration.
   * @returns {boolean} Always true.
   */
  _OnNotifyMember(_value = null)
  {
    this.RequestRegeneration();
    return true;
  }

}
