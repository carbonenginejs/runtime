import { BeClasses } from "#exposure/registry";
import { blue } from "#blue";

import { exposure as be } from "#be";
// Source: trinity/trinity/Curves/Tr2GrannyTrack.h
// Source: trinity/trinity/Curves/Tr2GrannyTrack.cpp
import { IsMatch } from "#blue";
import { IInitialize } from "#exposure/interfaces/IInitialize";
import { meta, type } from "#schema";
import { INotify, ITriFunction, ITriCurveLength } from "#blue";
import { CjsGrannyCurves } from "./CjsGrannyCurves.js";
import { TriGrannyRes } from "../../resources/geometry/granny/TriGrannyRes.js";
import { IBlueAsyncResNotifyTarget } from "../../../blue/interfaces/IBlueAsyncResNotifyTarget.js";


/**
 * Base for curves sampled out of a Granny animation resource, owning the
 * resource path, group and track name plus the cycle flag and resolved duration;
 * subclasses supply the track binding and sampling.
 *
 * @abstract
 */
@be.define({
  name: "Tr2GrannyTrack",
  abstract: true,
  // Tr2GrannyTrack.h:55-60: the C++ base list, in Carbon's order.
  inherit: [ ITriFunction, IInitialize, ITriCurveLength, INotify, IBlueAsyncResNotifyTarget ],
  // Tr2GrannyTrack_Blue.cpp:11-21, in Carbon's order.
  interfaces: [ ITriFunction, IInitialize, INotify ],
  members: [
    [ be.ATTR_CHOOSER, "grannyResPath", be.READWRITE | be.PERSIST | be.NOTIFY, "blue.TriGR2Chooser" ],
    [ be.ATTR, "grannyRes", be.READ ],
    [ be.ATTR, "name", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "group", be.READWRITE | be.PERSIST | be.NOTIFY ],
    [ be.ATTR, "duration", be.READ ],
    [ be.ATTR, "cycle", be.READWRITE | be.PERSIST ]
  ]
})
export class Tr2GrannyTrack extends ITriFunction
{
  /** Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/Curves/Tr2GrannyTrack_Blue.cpp:16); chooser TriGR2Chooser (trinity/trinity/TriConstants.cpp:87). */
  @type.path
  grannyResPath = "";

  /** m_cycle (bool) [READWRITE, PERSIST] */
  @type.boolean
  cycle = false;

  /** m_duration (granny_real32) [READ] */
  @type.float32
  duration = 0;

  /**
   * m_grannyRes (TriGrannyResPtr) [READ]
   * Carbon: MAP_ATTRIBUTE (trinity/trinity/Curves/Tr2GrannyTrack_Blue.cpp:17).
   *
   * Also holds a decoded source assigned directly, which has no lifetime and is never linked.
   */
  @type.object.ref("TriGrannyRes")
  grannyRes = null;

  /** Prevents a destroyed track from reacquiring an expired resource. */
  _destroyed = false;


  /** m_name (std::string) [READWRITE, PERSIST, NOTIFY] */
  @type.string
  name = "";


  /** m_group (std::string) [READWRITE, PERSIST, NOTIFY] */
  @type.string
  group = "";

  /**
   * Initializes the resource-backed track.
   *
   * @implemented
   * @returns {boolean} True.
   * @carbon
   */
  Initialize()
  {
    this.SetGrannyResource();
    return true;
  }

  /**
   * Carbon OnModified (Tr2GrannyTrack.cpp:49-65): a new resource path relinks
   * the resource; a new name or group rebuilds the curves. The two checks are
   * independent, so a batched change runs both.
   *
   * @param {string} propertyName The changed member's name.
   * @returns {boolean} True.
   * @carbon
   * @adapted the graph root's OnModified dispatches to this per-member body.
   * @renamed OnModified the graph root's OnModified calls this body once per changed member.
   */
  _OnNotifyMember(propertyName)
  {
    if (IsMatch(propertyName, "grannyResPath")) this.SetGrannyResource();
    if (IsMatch(propertyName, "name") || IsMatch(propertyName, "group"))
    {
      this.ResetTracks();
      this.duration = 0;
      this.SetCurves();
    }
    return true;
  }

  /**
   * Carbon ReleaseCachedData (Tr2GrannyTrack.cpp:68-75): the tracks go with the
   * resource.
   *
   * @implemented
   * @param {TriGrannyRes|null} resource Resource losing its data.
   * @carbon
   */
  ReleaseCachedData(resource)
  {
    if (resource === this.grannyRes)
    {
      this.duration = 0;
      this.ResetTracks();
    }
  }

  /**
   * Lets go of an expired resource: the tracks built from it, then the reference.
   *
   * Carbon never expires a resource, so it has no such callback. resMan calls this when the link expires, and UpdateValue reacquires from grannyResPath.
   *
   * @param {TriGrannyRes} resource The expired resource.
   * @returns {void}
   */
  RemoveCachedData(resource)
  {
    this.ReleaseCachedData(resource);
    if (this.grannyRes === resource) this.grannyRes = null;
    // Expiry releases the cached tracks and the resource notification link together.
    resource.RemoveNotifyTarget(this);
  }

  /**
   * Stops JavaScript reloads and releases decoded cache references before native unlinking.
   * @adapted JavaScript reload fencing and decoded cache release have no native destructor counterpart.
   * @param {object} [options] Ending options passed by the destruction manager.
   */
  OnDestruct(options)
  {
    this._destroyed = true;
    this.ReleaseCachedData(this.grannyRes);
  }

  /**
   * Unlinks the resource before clearing the held pointer.
   * Carbon: ~Tr2GrannyTrack (trinity/trinity/Curves/Tr2GrannyTrack.cpp:14-21).
   * @adapted JavaScript has no reference count; explicit native Unlock clears the pointer without ending the resource. Direct decoded data has no notification link.
   * @returns {void}
   */
  _Destructor()
  {
    const resource = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
    if (resource) resource.RemoveNotifyTarget(this);
    this.grannyRes = null;
  }

  /**
   * Carbon RebuildCachedData (Tr2GrannyTrack.cpp:78-84): binds the tracks once
   * the resource is good.
   *
   * @implemented
   * @param {TriGrannyRes} resource Resource that finished preparing.
   * @carbon
   */
  RebuildCachedData(resource)
  {
    if (resource === this.grannyRes && resource.IsGood()) this.SetCurves();
  }

  /**
   * Relinks the authored Granny resource path.
   *
   * Carbon: Tr2GrannyTrack::SetGrannyResource (Tr2GrannyTrack.cpp:86-107). The
   * link's registration rebuilds a prepared resource at once, as AddNotifyTarget
   * does, and a resource still loading binds through RebuildCachedData.
   *
   * @adapted Tracks reset first, because a rebind here can follow a bound resource.
   * @carbon
   */
  SetGrannyResource()
  {
    this.ResetTracks();
    this.duration = 0;
    if (this.grannyRes)
    {
      const resource = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
      if (resource) resource.RemoveNotifyTarget(this);
      this.grannyRes = null;
    }

    if (this.grannyResPath) this.grannyRes = blue.resMan.GetResource(this.grannyResPath, { ex: "raw" });
    else this.ReleaseCachedData(this.grannyRes);

    if (this.grannyRes) this.grannyRes.AddNotifyTarget(this);
  }

  /**
   * Updates the track value.
   *
   * @adapted Ours: JavaScript links expire without use where Carbon's reference
   *   keeps the resource, so use renews the link and reloads an expired resource.
   * @param {number} time Time in seconds; wrapped into the duration when cycle is set.
   * @carbon
   */
  UpdateValue(time)
  {
    if (!this.grannyRes && this.grannyResPath && !this._destroyed) this.SetGrannyResource();
    const resource = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
    if (resource) resource.IsGood(this);

    if (!this.TracksReady())
    {
      return;
    }
    const duration = this.Length();
    const localTime = this.cycle && duration > 0 ? time % duration : time;
    if (localTime >= 0 && localTime <= duration)
    {
      this.UpdateValueImpl(localTime);
    }
  }

  /**
   * Gets track duration.
   *
   * @implemented
   * @returns {number} The track's duration in seconds, or 0.
   * @carbon
   */
  Length()
  {
    return Number(this.duration) || 0;
  }


  /**
   * Locates resource curves.
   *
   * @adapted the Granny SDK is not available in JavaScript: walks the decoded GR2 through CjsGrannyCurves; a grannyRes
   *   that is not a TriGrannyRes is itself taken as the decoded file, and a track group's name is read as `name` or
   *   `Name`; a null animation or track group is not skipped; not yet ported: the two error logs.
   * @carbon
   */
  SetCurves()
  {
    if (!this.name || !this.group || !this.grannyRes)
    {
      return;
    }
    // Carbon reads m_grannyRes->GetGrannyFile() (Tr2GrannyTrack.cpp:116).
    const resource = BeClasses.DynamicCast(this.grannyRes, TriGrannyRes);
    const source = CjsGrannyCurves.getTrackSource(resource ? resource.GetGrannyFile() : this.grannyRes);
    if (!source)
    {
      return;
    }
    for (const animation of CjsGrannyCurves.getAnimations(source))
    {
      for (const trackGroup of CjsGrannyCurves.getTrackGroups(animation))
      {
        const groupName = trackGroup.name ?? trackGroup.Name;
        if (groupName === this.group)
        {
          this.ApplyTracks(trackGroup, CjsGrannyCurves.getAnimationDuration(animation), CjsGrannyCurves.getAnimationTimeStep(animation));
          return;
        }
      }
    }
  }

  /**
   * Carbon's pure virtual `UpdateValueImpl( double time )` (Tr2GrannyTrack.h:86):
   * the subclass samples its tracks at a local time.
   *
   * @abstract
   * @param {number} _time Local time in seconds.
   * @carbon
   */
  @meta.abstract
  UpdateValueImpl(_time)
  {
  }

  /**
   * Carbon's pure virtual `ResetTracks( void )` (Tr2GrannyTrack.h:87): the
   * subclass drops its resource track handles.
   *
   * @abstract
   * @carbon
   */
  @meta.abstract
  ResetTracks()
  {
  }

  /**
   * Carbon's pure virtual `ApplyTracks( granny_track_group* group, float
   * duration, float timeStep )` (Tr2GrannyTrack.h:88): the subclass binds its
   * tracks from the named group.
   *
   * @abstract
   * @param {object} _group The decoded track group.
   * @param {number} _duration Animation duration in seconds.
   * @param {number} _timeStep Animation time step in seconds.
   * @carbon
   */
  @meta.abstract
  ApplyTracks(_group, _duration, _timeStep)
  {
  }

  /**
   * Carbon's pure virtual `TracksReady( void )` (Tr2GrannyTrack.h:89).
   *
   * @abstract
   * @returns {boolean} Whether the subclass's track handles are bound.
   * @carbon
   */
  @meta.abstract
  TracksReady()
  {
  }
}
