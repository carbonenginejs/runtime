// Source: trinity/trinity/Tr2GrannyAnimationLayer.h
// Source: trinity/trinity/Tr2GrannyAnimationLayer.cpp
import { meta } from "#schema";
import { CjsGrannyCurves } from "../../curves/track/CjsGrannyCurves.js";
import { CjsCmfFormat } from "#resource/formats/cmf";
import { Tr2Renderer } from "../Tr2Renderer.js";


/** Carbon `cmf::AnimationPlayer::GetDurationLeft`'s "never ends" value (mesh/src/cmf/animation.cpp:690-693). */
const NEVER = Infinity;

/** A queue request's animation duration in seconds: 0 for a request still waiting for its clip, never negative. */
function getRequestDuration(request)
{
  return request.animation ? Math.max(0, CjsGrannyCurves.getAnimationDuration(request.animation)) : 0;
}

/** Scratch for a Granny morph sample, a float as GrannyEvaluateCurveAtT writes it. */
const morphSample = new Float32Array(1); // alloc: module scratch, made once at load.

// Each additive base pose, by the clip it is sampled from, then by the rig's decoded model: `{ time, pose }`, sampled
// on its first request and again when its time changes (Tr2GrannyAnimationLayer._GetBasePose).
const basePosesByClip = new WeakMap();

/**
 * Carbon: MorphTrack::SampleTrack (trinity/trinity/Tr2GrannyAnimationLayer.cpp:550-571)
 *
 * A CMF track samples its curve with cmf::SampleScalarCurve; a Granny track evaluates its value curve at the time,
 * over the duration, from a default of 0.
 *
 * @adapted a Granny value curve is decoded once, at registration, and sampled through the Granny curve sampler, as
 *   GrannyEvaluateCurveAtT is closed Granny SDK.
 * @param {{ name: string, cmfCurve: ?object, grannyCurve: ?object }} track A registered morph track.
 * @param {number} time The player's local time.
 * @param {number} duration The player's loop duration.
 * @returns {number} The track's value.
 */
function sampleMorphTrack(track, time, duration)
{
  if (track.cmfCurve) return CjsCmfFormat.sampleScalarCurve(track.cmfCurve, time);

  morphSample[0] = 0;
  CjsGrannyCurves.sampleGrannyCurve(morphSample, track.grannyCurve, time, false, duration);
  return morphSample[0];
}


/**
 * One animation layer of a Tr2GrannyAnimation: the base layer, or a named
 * layer masked to a bone set. Not Blue-exposed in Carbon; reached through
 * `Tr2GrannyAnimation::GetAnimationLayer` (Tr2GrannyAnimation.cpp:305-319).
 *
 * Carbon's cmf::AnimationSequencer is modelled by `queue`, whose head is the
 * one playing request and whose tail are the chained requests, and on a CMF
 * rig by `_finishedAnimations`, its players past their stop. Each request is
 * `{ name, animation, loopCount, elapsed, startDelay, speed, clearWhenDone, held, morphTracks, stopAt? }`,
 * `elapsed` counting unscaled layer seconds since its start (negative while
 * delayed), `startDelay` the seconds after the play at which Carbon's player
 * starts (its m_startTime less the play time: the delay, plus an enqueue's
 * wait, cpp:231-250), `morphTracks` the player's registered morph tracks (its
 * m_morphTracks entry; null until its clip is found, or once
 * _FreeCompletedControls drops them). The layer samples its
 * requests through the owner, which decodes the clips for its rig
 * (Tr2GrannyAnimation._sampleAtLocalTime).
 *
 * @carbon
 */
@meta.define("Tr2GrannyAnimationLayer")
export class Tr2GrannyAnimationLayer
{

  /**
   * Carbon m_name (public, Tr2GrannyAnimationLayer.h:106).
   *
   * @carbon
   */
  name = "";

  /** Carbon m_layerWeight. */
  weight = 1;

  /**
   * Carbon m_bones (h:143): the bone names added to the layer, applied again when the rig is built.
   *
   * @carbon
   */
  bones = [];

  /**
   * Carbon m_defaultBoneWeight (h:148): the weight every bone starts at when
   * the rig is built - 1 for the base layer, 0 for added layers.
   *
   * @carbon
   */
  defaultBoneWeight = 0;

  /**
   * Carbon m_trackMaskName (h:164): the skeleton bone mask this layer blends by, or null.
   *
   * @carbon
   */
  trackMaskName = null;

  /**
   * Carbon m_boneMask.boneWeights (h:166): one weight per skeleton bone, or
   * null while the layer has no skeleton.
   *
   * @type {Float32Array|null}
   * @carbon
   */
  boneMask = null;

  /** The playing request followed by chained requests (see the class JSDoc). */
  queue = [];

  /**
   * Carbon m_animationQueue (Tr2GrannyAnimationLayer.h:116): the plays made before the resources were prepared, as
   * { animationName, replace, loopCount, start, speed, clearWhenDone }, played by ConsumeAnimationQueue.
   *
   * @carbon
   */
  _animationQueue = [];

  /**
   * Carbon m_paused (h:161).
   *
   * @carbon
   */
  _paused = false;

  /**
   * Carbon m_pauseTime (h:160): the layer's animation time when it was paused.
   *
   * @carbon
   */
  _pauseTime = 0;

  /**
   * Carbon m_totalPauseOffset (h:162): the time spent paused, which the layer's animation time leaves out.
   *
   * @carbon
   */
  _totalPauseOffset = 0;

  /**
   * Requests Tr2GrannyAnimation._advanceLayer retired on a CMF rig, in play order: the cmf::AnimationSequencer's
   * players past their stop, which it keeps (only StopAnimations' RemoveFinishedAnimations, cpp:474,
   * mesh/src/cmf/animation.cpp:821-827, and ClearAnimations, cpp:495-510, remove one).
   *
   * Quirk (cpp:667-674, :693-712, :723-728): with a control parameter every player is sampled, active or not, so a
   * stopped player keeps posing bones until one of those removes it. Without one the sequencer samples only active
   * players (animation.cpp:810-819), and these are not.
   */
  _finishedAnimations = [];

  /**
   * The request Tr2GrannyAnimation._advanceLayer retired this advance on a Granny rig, while its morph tracks are
   * still registered, or null. Carbon keeps that control's m_controlMorphTracks entry until FreeCompletedControls
   * (Tr2GrannyAnimationLayer.cpp:814-825) frees the complete control after the morph tracks are sampled, so
   * _SampleMorphTracks samples it once more and _FreeCompletedControls drops it.
   */
  _stoppedRequest = null;

  /**
   * Carbon m_cmfBasePose (Tr2GrannyAnimationLayer.h:157): an additive layer's base, its clip at local time 0.
   *
   * @adapted the pose the layer last added over, held from the shared base poses (`_GetBasePose`); null until it adds.
   * @carbon
   */
  _cmfBasePose = null;

  /**
   * The additive base clip's animation name, or "" for Carbon's base, the playing clip's first frame
   * (Tr2GrannyAnimationLayer.cpp:700-704). Ours: the creator's face, breath and mouth clips are static, so against
   * their own first frame they add nothing; their graph authors a separate base clip. Set through
   * Tr2GrannyAnimation.SetLayerBaseAnimation. Cleanup keeps it as an
   * authored layer setting.
   */
  baseAnimationName = "";

  /**
   * The clip baseAnimationName names, found when the layer first samples its base, as a queued play finds its clip;
   * null until then. Ours, with baseAnimationName. Cleanup drops it, so the layer holds no clip of a resource let go.
   */
  baseAnimation = null;

  /** Where the base clip is sampled, as a fraction of its loop, as `controlParam` is. Ours, with `baseAnimationName`. */
  baseControlParam = 0;

  /**
   * Carbon m_controlParam.
   *
   * @carbon
   */
  controlParam = 0;

  /**
   * Carbon m_controlParamTarget.
   *
   * @carbon
   */
  controlParamTarget = 0;

  /**
   * Carbon m_controlParamEnabled.
   *
   * @carbon
   */
  controlParamEnabled = false;

  /** Carbon m_skewRate. */
  controlParamSkewRate = 0;

  /**
   * Carbon m_lastControlUpdateTime, held as the animation time elapsed since it: Tr2GrannyAnimation._advanceLayer adds
   * each sample's time, and _UpdateControlParam spends it. It starts at 0, as the layer has no clock reading before its
   * owner's first sample.
   */
  _timeSinceControlUpdate = 0;

  /**
   * Seconds until the layer's animations reach the end of their CURRENT loop,
   * the maximum over its players (Tr2GrannyAnimationLayer.cpp:836-861).
   *
   * Carbon truncates each player's loop count to `loopIndex + 1` and reads
   * `GetDurationLeft`. Quirk (mesh/src/cmf/animation.cpp:602-607): a player
   * with an EXPLICIT stop time - a finite `clearWhenDone` play
   * (Tr2GrannyAnimationLayer.cpp:257-260) or StopAnimations - ignores the
   * truncation, so it reports the time to its pinned stop, all remaining
   * loops included. An infinite loop reports the end of the current loop.
   * Zero speed never ends (animation.cpp:690-693).
   *
   * @adapted a chained request here starts when its predecessor finishes,
   *   not when Carbon's chaining truncated it, so its start is derived from the
   *   JS queue. A request whose animation has no positive duration contributes 0.
   * @returns {number} Remaining seconds; Infinity when a player never ends.
   * @carbon
   */
  GetAnimationRemainingTime()
  {
    let maxRemaining = 0;
    // Seconds from now until the request under inspection starts playing.
    let startsIn = 0;
    for (let index = 0; index < this.queue.length; index++)
    {
      const request = this.queue[index];
      const elapsed = index === 0 ? request.elapsed : request.elapsed - startsIn;
      const duration = getRequestDuration(request);
      const speed = request.speed;
      const loops = request.loopCount;
      const stop = Tr2GrannyAnimationLayer._getStopElapsed(request, duration, speed);

      let remaining = 0;
      if (speed <= 0)
      {
        remaining = NEVER;
      }
      else if (duration > 0)
      {
        if (stop.explicit)
        {
          remaining = Math.max(0, stop.value - elapsed);
        }
        else
        {
          // cmf AnimationPlayer::GetLoopIndex (animation.cpp:702-716), int32 truncation.
          const played = elapsed * speed;
          const loopIndex = loops > 0 && played >= duration * loops
            ? loops - 1
            : Math.trunc(played / duration);
          remaining = Math.max(0, duration * (Math.max(0, loopIndex) + 1) / speed - elapsed);
        }
      }
      if (remaining > maxRemaining)
      {
        maxRemaining = remaining;
      }
      // The next request begins once this one is retired by _advanceLayer.
      startsIn = Math.max(0, stop.value - elapsed);
    }
    return maxRemaining;
  }

  /**
   * When a request stops, in its own elapsed seconds, and whether that stop is
   * Carbon-explicit (pinned) rather than derived from the loop count
   * (animation.cpp:602-616; Tr2GrannyAnimationLayer.cpp:257-260).
   *
   * @param {object} request The queued animation request.
   * @param {number} duration The animation's duration in seconds.
   * @param {number} speed The playback speed.
   * @returns {{explicit: boolean, value: number}} The stop time in the request's elapsed seconds, and whether it was pinned.
   */
  static _getStopElapsed(request, duration, speed)
  {
    // A finite clear-when-done play is pinned at play time, so every explicit stop is `stopAt`.
    if (request.stopAt !== undefined)
    {
      return { explicit: true, value: request.stopAt };
    }
    const natural = request.loopCount > 0 && speed > 0 ? duration * request.loopCount / speed : NEVER;
    return { explicit: false, value: natural };
  }

  /**
   * Ends every player at the end of its current loop
   * (Tr2GrannyAnimationLayer.cpp:410-441): each player's loop count becomes
   * its loop index + 1. Carbon clears only m_animationQueue, the requests not
   * yet handed to the sequencer; players chained by an enqueueing play stay
   * and run once each.
   *
   * @adapted Carbon's players are the JS queue, chained ones included, so
   *   nothing is dropped; this port has no separate pre-sequencer queue.
   * @carbon
   */
  EndAnimation()
  {
    // cpp:414, :425: with a sequencer or model instance, here a built rig (boneMask).
    if (this.boneMask) this._animationQueue.length = 0;
    for (let index = 0; index < this.queue.length; index++)
    {
      const request = this.queue[index];
      const loopIndex = Tr2GrannyAnimationLayer._GetLoopIndex(request, getRequestDuration(request));
      if (loopIndex >= 0) request.loopCount = loopIndex + 1;
    }
  }

  /**
   * Carbon: cmf::AnimationPlayer::GetLoopIndex (mesh/src/cmf/animation.cpp:702-716)
   *
   * The loop a request is in, clamped to its last loop once finished. A static here because the queue's requests
   * stand in for cmf players, as for _IsActive and _GetLocalTime.
   *
   * @adapted the elapsed time stands in for Carbon's time less the start time, clamped at 0 so a delayed request answers loop 0; a clip with no positive duration answers -1, where Carbon divides by zero.
   * @param {object} request A queue request.
   * @param {number} duration Its animation's duration in seconds.
   * @returns {number} The loop index, or -1 when the animation has no positive duration.
   */
  static _GetLoopIndex(request, duration)
  {
    // Carbon divides by the loop duration, undefined at 0; speed is never negative (SetSpeed clamps).
    if (!(duration > 0)) return -1;
    const played = Math.max(0, request.elapsed) * request.speed;
    if (request.loopCount > 0 && played >= duration * request.loopCount) return request.loopCount - 1;
    return Math.trunc(played / duration);
  }

  /**
   * Stops all animations, current and queued, `delay` seconds from now
   * (Tr2GrannyAnimationLayer.cpp:460-475). A non-positive delay removes the
   * active animation immediately; a positive delay pins its stop time.
   *
   * @adapted the single active request carries the pinned stop as `stopAt`
   *   in its own elapsed seconds, with the pending queue dropped.
   * @adapted unported divergence: with delay > 0 Carbon re-pins every player, finished and chained ones included (cpp:467-469), so RemoveFinishedAnimations removes none and the sequencer samples the first active one, a finished player at its clamped end before the head; ours drops them all.
   * @param {number} [delay=0] Seconds from now until the animations stop.
   * @carbon
   */
  StopAnimations(delay = 0)
  {
    this._animationQueue.length = 0;
    // cpp:474: RemoveFinishedAnimations removes every player whose stop has passed.
    this._finishedAnimations.length = 0;

    const request = this.queue[0];
    this.queue.length = 0;
    const stopDelay = Number(delay) || 0;
    if (request && stopDelay > 0)
    {
      // Carbon: player.SetStopTime(animationTime + delay) - the layer clock
      // and request.elapsed advance in the same unscaled seconds.
      request.stopAt = request.elapsed + stopDelay;
      this.queue.push(request);
    }
  }

  /**
   * Drops every animation, playing and queued (Tr2GrannyAnimationLayer.cpp:495-525).
   *
   * @implemented
   * @carbon
   */
  ClearAnimations()
  {
    this._animationQueue.length = 0;
    this.queue.length = 0;
    this._finishedAnimations.length = 0;
  }

  /**
   * Carbon GetLayerWeight (Tr2GrannyAnimationLayer.cpp:1071-1074).
   *
   * @returns {number} The layer weight.
   * @implemented
   * @carbon
   */
  GetLayerWeight()
  {
    return this.weight;
  }

  /**
   * Carbon SetLayerWeight (Tr2GrannyAnimationLayer.cpp:1076-1079).
   *
   * @param {number} layerWeight The layer weight.
   * @implemented
   * @carbon
   */
  SetLayerWeight(layerWeight)
  {
    this.weight = Number(layerWeight) || 0;
  }

  /**
   * Carbon SetControlParam (Tr2GrannyAnimationLayer.cpp:1081-1085).
   *
   * @param {number} controlParam The control parameter target; setting it enables control-parameter driving.
   * @implemented
   * @carbon
   */
  SetControlParam(controlParam)
  {
    this.controlParamTarget = Number(controlParam) || 0;
    this.controlParamEnabled = true;
  }

  /**
   * Carbon SetControlParamSkewRate (Tr2GrannyAnimationLayer.cpp:1087-1090).
   *
   * @param {number} skewRate The control parameter's maximum rate of change.
   * @implemented
   * @carbon
   */
  SetControlParamSkewRate(skewRate)
  {
    this.controlParamSkewRate = Number(skewRate) || 0;
  }

  /**
   * Carbon AddBone (Tr2GrannyAnimationLayer.cpp:929-970): records the name,
   * and once the layer has a skeleton sets that bone's weight to 1.
   *
   * @implemented
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {string} name Bone name.
   * @returns {void}
   * @carbon
   */
  AddBone(grannyAnimation, name)
  {
    this.bones.push(name);
    if (!this.boneMask) return;
    const boneIndex = grannyAnimation.FindBoneByName(name);
    if (boneIndex === -1) return;
    this.boneMask[boneIndex] = 1;
  }

  /**
   * Carbon AddAllBones (Tr2GrannyAnimationLayer.cpp:972-982): AddBone for
   * each bone the owner lists now. Before the rig is built the list is empty.
   *
   * @implemented
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @returns {void}
   * @carbon
   */
  AddAllBones(grannyAnimation)
  {
    const boneList = grannyAnimation.GetAnimationBoneList();
    for (let i = 0; i < boneList.length; i++)
    {
      const name = boneList[i];
      this.AddBone(grannyAnimation, name);
    }
  }

  /**
   * Carbon RemoveBone (Tr2GrannyAnimationLayer.cpp:1029-1069): forgets every
   * copy of the name, and once the layer has a skeleton sets that bone's
   * weight to 0, whether the weight came from AddBone or the track mask.
   *
   * @implemented
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {string} name Bone name.
   * @returns {void}
   * @carbon
   */
  RemoveBone(grannyAnimation, name)
  {
    for (let index = this.bones.length - 1; index >= 0; index--)
    {
      if (this.bones[index] === name) this.bones.splice(index, 1);
    }
    if (!this.boneMask) return;
    const boneIndex = grannyAnimation.FindBoneByName(name);
    if (boneIndex === -1) return;
    this.boneMask[boneIndex] = 0;
  }

  /**
   * Carbon Tr2GrannyAnimationLayer::PlayAnimation (cpp:209-350): plays the named animation on this layer. False when no
   * resource has it. Replacing clears the layer; otherwise every playing request is capped at the end of its current
   * loop and the new one waits for the longest remainder.
   *
   * @adapted the layer's queue of requests stands in for the cmf::AnimationSequencer and the Granny controls: a request
   *   carries its own elapsed time, advanced by Tr2GrannyAnimation._advanceLayer, in place of a player's start time.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {string} animName The animation name.
   * @param {boolean} replace True clears the layer first; false queues after the current animation.
   * @param {number} loopCount How many times to loop; 0 loops forever.
   * @param {number} delay Seconds from now before the animation starts.
   * @param {number} speed Playback speed; negative plays backwards.
   * @param {boolean} clearWhenDone True clears the animation when done, false keeps it playing.
   * @returns {boolean} False when no resource has the animation.
   * @carbon
   */
  PlayAnimation(grannyAnimation, animName, replace, loopCount, delay, speed, clearWhenDone)
  {
    const name = String(animName ?? "");
    const animation = grannyAnimation._findAnimation(name);
    if (!animation)
    {
      return false;
    }
    if (replace)
    {
      // Carbon cpp:226-229 (CMF), :294-297 (Granny).
      this.ClearAnimations();
    }
    else
    {
      // Carbon (Tr2GrannyAnimationLayer.cpp:229-246): enqueueing caps every
      // player at the end of its current loop - loop count to loop index + 1,
      // stop time pinned there - so an endless loop hands over at its next
      // loop boundary. Carbon then delays the new player by the longest
      // remainder; here the queue starts it when its predecessor retires.
      const queue = this.queue;
      for (let i = 0; i < queue.length; i++)
      {
        const queued = queue[i];
        // An explicit stop (StopAnimations, or a finite clear-when-done play's
        // pin) survives: SetLoopCount's AdjustStopTime returns early for it
        // (animation.cpp:602-607) and SetStopTime(now + GetDurationLeft)
        // re-pins the same time - CE-44's mechanism.
        if (queued.stopAt !== undefined) continue;
        const duration = grannyAnimation._getAnimationDuration(queued.animation);
        const loopIndex = Tr2GrannyAnimationLayer._GetLoopIndex(queued, duration);
        if (loopIndex < 0) continue;
        queued.loopCount = loopIndex + 1;
        queued.stopAt = duration * queued.loopCount / queued.speed;
      }
    }
    // Carbon cpp:231-250: an enqueued player waits for the longest remainder, measured after the caps above.
    const waited = replace ? 0 : this.GetAnimationRemainingTime();
    const request = {
      name,
      animation,
      loopCount: Math.max(0, Math.trunc(Number(loopCount) || 0)),
      elapsed: -Math.max(0, Number(delay) || 0),
      startDelay: Math.max(0, Number(delay) || 0) + waited,
      // cmf AnimationPlayer::SetSpeed clamps to 0 (animation.cpp:634-638): a negative speed freezes the clip.
      speed: Number.isFinite(Number(speed)) ? Math.max(0, Number(speed)) : 1,
      clearWhenDone: !!clearWhenDone,
      held: false,
      morphTracks: null
    };
    // Carbon starts a player at the animation time it is played. The next PrePhysicsAnimation advances the layers
    // by everything since the last sample, so the part before this play is taken off first.
    if (grannyAnimation._lastSampleTime !== null)
    {
      request.elapsed -= grannyAnimation._AnimationTimeSince(grannyAnimation._lastSampleTime);
    }
    // A finite clear-when-done play pins its stop at play time
    // (Tr2GrannyAnimationLayer.cpp:257-260), so a later EndAnimation or
    // enqueue leaves it where it is. Quirk CE-169: Carbon adds the delay
    // (the caller's, plus the remainder an enqueue waits for) to a
    // GetDurationLeft that already counts it, so the pin is that much late.
    const duration = grannyAnimation._getAnimationDuration(animation);
    const playSpeed = request.speed;
    if (request.loopCount > 0 && request.clearWhenDone && duration > 0 && playSpeed > 0)
    {
      request.stopAt = duration * request.loopCount / playSpeed + Math.max(0, Number(delay) || 0) + waited;
    }
    this.queue.push(request);
    // cpp:262 (CMF), :348 (Granny).
    this._RegisterMorphTracks(grannyAnimation, request);
    return true;
  }

  /**
   * Carbon Tr2GrannyAnimationLayer::QueueAnimation (cpp:169-180): keeps a play for ConsumeAnimationQueue.
   *
   * @implemented
   * @param {string} animName The animation name.
   * @param {boolean} replace True clears the layer first; false queues after the current animation.
   * @param {number} loopCount How many times to loop; 0 loops forever.
   * @param {number} delay Seconds before the animation starts.
   * @param {number} speed Playback speed.
   * @param {boolean} clearWhenDone True clears the animation when done.
   * @returns {void}
   * @carbon
   */
  QueueAnimation(animName, replace, loopCount, delay, speed, clearWhenDone)
  {
    this._animationQueue.push({ animationName: animName, replace, loopCount, start: delay, speed, clearWhenDone });
  }

  /**
   * Not ported: the layer holds no absolute animation clock in this port.
   *
   * @param {...*} _args Carbon's arguments; unused, the method throws.
   * @throws {Error} Always.
   * @notImplemented not yet ported: returns GetLayerAnimationTime plus GetAnimationRemainingTime
   * @carbon
   */
  GetAnimationChainCompleteTime(..._args)
  {
    throw new Error("Tr2GrannyAnimationLayer.GetAnimationChainCompleteTime is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon InitializeAnimationLayer (Tr2GrannyAnimationLayer.cpp:85-150),
   * run when the owner's rig is built and when a layer is added to a built
   * rig: the mask comes from the track mask when the layer has one, else
   * every bone starts at the default weight. Then each added bone is set to
   * the DEFAULT weight, not 1 (cpp:112-119), so on an added layer a bone
   * named before the rig was built does not move (CE-170).
   *
   * @adapted the cmf::AnimationSequencer is not created; the layer's queue
   *   stands in for it and is left as it is.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @returns {void}
   * @carbon
   */
  InitializeAnimationLayer(grannyAnimation)
  {
    const boneCount = grannyAnimation.GetAnimationBoneList().length;
    if (!boneCount) return;
    if (this.trackMaskName !== null)
    {
      this.ExtractTrackMask(grannyAnimation, this.trackMaskName);
    }
    else
    {
      this.boneMask = new Float32Array(boneCount).fill(this.defaultBoneWeight); // alloc: once per rig build.
    }
    const bones = this.bones;
    for (let i = 0; i < bones.length; i++)
    {
      const name = bones[i];
      const boneIndex = grannyAnimation.FindBoneByName(name);
      if (boneIndex !== -1) this.boneMask[boneIndex] = this.defaultBoneWeight;
    }
  }

  /**
   * Carbon Tr2GrannyAnimationLayer::ConsumeAnimationQueue (cpp:152-167): plays each queued request, from a copy since
   * a replacing play clears the queue, then clears it.
   *
   * @implemented
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @returns {void}
   * @carbon
   */
  ConsumeAnimationQueue(grannyAnimation)
  {
    const queueSnapshot = this._animationQueue.slice();
    for (let i = 0; i < queueSnapshot.length; i++)
    {
      const it = queueSnapshot[i];
      this.PlayAnimation(grannyAnimation, it.animationName, it.replace, it.loopCount, it.start, it.speed, it.clearWhenDone);
    }
    this._animationQueue.length = 0;
  }

  /**
   * Releases the layer's sampling state (Tr2GrannyAnimationLayer.cpp:901-928). Once the rig was built the players go
   * (the CMF sequencer is reset, cpp:924; the Granny controls freed by ClearAnimations, cpp:904-906).
   *
   * @adapted the layer keeps no m_useCMF, so it follows Carbon's Granny branch: ClearAnimations empties the queued
   *   plays (m_animationQueue) with the players, where Carbon's CMF branch keeps them for the rebuild (cpp:924).
   * @adapted The JS queue owns decoded animation references in place of
   *   native controls/sequencer players; authored layer settings survive, the explicit base by its name only.
   * @adapted this port models the sequencer with the queue, so there is no sequencer to test; a built rig is told by the layer's mask, which InitializeAnimationLayer makes with the sequencer (cpp:97-110).
   * @carbon
   */
  Cleanup()
  {
    if (this.boneMask) this.ClearAnimations();
    this.boneMask = null;
    // cpp:925-926; the pose is shared, so the layer lets go of it.
    this._cmfBasePose = null;
    this.baseAnimation = null;
  }

  /**
   * Carbon SampleAnimation, the base layer's overload (Tr2GrannyAnimationLayer.cpp:663-680): unmasked and
   * unweighted. With a control parameter the result pose is rest-posed and every player samples at the parameter's
   * fraction of its loop; otherwise the sequencer samples its first active player at the animation time, writing
   * only the curves the clip has, so a bone it does not animate keeps the pose's value.
   *
   * @adapted the owner is passed in place of the sequencer, as it decodes the clips; the queue's requests carry
   *   their own elapsed time (advanced by Tr2GrannyAnimation._advanceLayer, as is the control update's), so no
   *   animation time is passed; the listener is unused on the CMF branch.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {Array<object>} resultPose The pose sampled into (the owner's m_pose).
   * @returns {void}
   * @carbon
   */
  SampleAnimation(grannyAnimation, resultPose)
  {
    // cpp:665-666.
    this._SampleMorphTracks(grannyAnimation, false);
    this._FreeCompletedControls(grannyAnimation);

    if (this.controlParamEnabled)
    {
      this._UpdateControlParam();
      this._sampleControlParam(grannyAnimation, resultPose);
    }
    else
    {
      this._sampleSequencer(grannyAnimation, resultPose);
    }
  }

  /**
   * Carbon SampleAnimation, a named layer's overload (Tr2GrannyAnimationLayer.cpp:682-736).
   *
   * Additive: the first active player (any player, with a control parameter) is sampled at local time 0 over a
   * rest pose into m_cmfBasePose (ours: the clip baseAnimationName names, at baseControlParam, once found); the
   * composite pose is the clip at the parameter's fraction (over a rest pose) or the sequencer at the animation time;
   * cmf::BlendAdditivePose then applies composite relative to base to every bone by its mask weight times the layer
   * weight.
   *
   * Override: the sequencer samples into the composite pose and cmf::BlendPoses moves every bone of the result
   * toward it by its mask weight times the layer weight.
   *
   * Quirk (Tr2GrannyAnimation.cpp:1724-1727 with cpp:714, :730): the composite pose is the owner's one m_tmpPose,
   * shared by every named layer and never rest-posed between layers or frames when no control parameter is set.
   * The sequencer writes only the curves its clip has, so for a bone the clip does not animate the composite holds
   * whatever was last written there: the rest pose, this layer's previous frame, or another layer's sample. A masked
   * bone this layer does not animate is blended toward that value (override), or receives that value's delta from
   * the bone's rest (additive), so one layer's sample leaks into the next layer's masked bones. It is the CMF
   * body's: Carbon's Granny branch samples every bone of its composite (GrannySampleModelAnimations, cpp:790, :795),
   * and this port runs gr2 clips through the CMF body.
   *
   * Quirk CE-43 (cpp:725): an override layer with a control parameter rest-poses and samples into the RESULT pose,
   * replacing what the base layer sampled this frame unmasked and unweighted, then blends toward the stale
   * composite pose.
   *
   * @adapted the owner is passed in place of the sequencer and no animation time is passed (see SampleAnimation);
   *   the listener is unused on the CMF branch. Carbon's Granny branch (cpp:752-798, GrannyMaskedAdditiveBlend and
   *   GrannyModulationCompositeLocalPose) is closed Granny SDK, so gr2 clips take this CMF body too.
   * @adapted a named additive base replaces the frame-0 base once its clip is found (cpp:702-703).
   * @adapted the base pose is kept (`_GetBasePose`) where Carbon rests and samples it every frame (cpp:702-703); the pose is the same.
   * @adapted a zero-weight additive layer skips sampling and blending so inactive visemes leave the poses untouched (cpp:702-718). Carbon's sample can carry into later layers (quirk above), and its matrix round trip can change low bits, lose shear, or produce NaN at zero scale.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {Array<object>} compositePose The scratch pose a layer samples into (the owner's m_tmpPose).
   * @param {Array<object>} resultPose The pose blended into (the owner's m_pose).
   * @param {boolean} [additive=false] Whether the layer blends additively (the owner's m_additiveMode).
   * @returns {void}
   * @carbon
   */
  SampleAnimation__CompositePose(grannyAnimation, compositePose, resultPose, additive = false)
  {
    // cpp:684-689.
    this._SampleMorphTracks(grannyAnimation, additive);
    this._FreeCompletedControls(grannyAnimation);
    if (this.controlParamEnabled)
    {
      this._UpdateControlParam();
    }
    const skeleton = grannyAnimation._runtimeModel.bones;

    if (additive)
    {
      // Quirk (cpp:693-704): with a control parameter the first player is taken, active or not, so a finished one
      // the sequencer still holds (_finishedAnimations) comes before the queue.
      let animation = this.controlParamEnabled && this._finishedAnimations.length > 0 ? this._finishedAnimations[0] : null;
      for (let index = 0; index < this.queue.length && !animation; index++)
      {
        const request = this.queue[index];
        if (!request.animation) continue;
        // Only the head can be active: the tail starts when it retires.
        if (!this.controlParamEnabled && (index > 0 || !Tr2GrannyAnimationLayer._IsActive(request, grannyAnimation.IsUsingCMF()))) continue;
        animation = request;
      }

      if (animation)
      {
        if (this.baseAnimation === null && this.baseAnimationName !== "")
        {
          this.baseAnimation = grannyAnimation._findAnimation(this.baseAnimationName);
        }
        // Ours: a layer at weight 0 adds nothing, so it samples and blends nothing (cpp:702-718).
        if (this.weight === 0) return;

        // cpp:702-703, kept.
        this._cmfBasePose = this.baseAnimation
          ? Tr2GrannyAnimationLayer._GetBasePose(grannyAnimation, this.baseAnimation, this.baseControlParam * grannyAnimation._getAnimationDuration(this.baseAnimation))
          : Tr2GrannyAnimationLayer._GetBasePose(grannyAnimation, animation.animation, 0);
        // cpp:709-718.
        if (this.controlParamEnabled)
        {
          CjsCmfFormat.restPose(compositePose, skeleton);
          const duration = grannyAnimation._getAnimationDuration(animation.animation);
          grannyAnimation._sampleAtLocalTime(compositePose, animation.animation, this.controlParam * duration);
        }
        else
        {
          this._sampleSequencer(grannyAnimation, compositePose);
        }
        CjsCmfFormat.blendAdditivePose(resultPose, resultPose, this._cmfBasePose, compositePose, this.boneMask, this.weight);
      }
    }
    else
    {
      if (this.controlParamEnabled)
      {
        this._sampleControlParam(grannyAnimation, resultPose);
      }
      else
      {
        this._sampleSequencer(grannyAnimation, compositePose);
      }
      CjsCmfFormat.blendPoses(resultPose, resultPose, compositePose, this.boneMask, this.weight);
    }
  }

  /**
   * Ours: an additive base pose, a rest pose with a clip sampled over it at a local time on the owner's rig, as
   * Carbon's composite sample makes `m_cmfBasePose` (Tr2GrannyAnimationLayer.cpp:702-703). It depends on the clip,
   * the time and the rig alone, so it is kept and shared by every layer and animation adding over them: sampled on its
   * first request and again when its time changes; a rig rebuilt from new data is a new key.
   *
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation, whose rig and sampler are used.
   * @param {object} clip The decoded clip the base is sampled from.
   * @param {number} time Seconds into the clip.
   * @returns {Array<object>} The base pose, shared: read only.
   */
  static _GetBasePose(grannyAnimation, clip, time)
  {
    let byRig = basePosesByClip.get(clip);
    if (byRig === undefined) basePosesByClip.set(clip, byRig = new WeakMap()); // alloc: once per clip.

    const rig = grannyAnimation._runtimeModel.model;
    let base = byRig.get(rig);
    if (base === undefined) byRig.set(rig, base = { time: NaN, pose: [] }); // alloc: once per clip and rig.

    if (base.time !== time)
    {
      CjsCmfFormat.restPose(base.pose, grannyAnimation._runtimeModel.bones);
      grannyAnimation._sampleAtLocalTime(base.pose, clip, time);
      base.time = time;
    }
    return base.pose;
  }

  /**
   * Ours: Carbon's control-parameter sample (Tr2GrannyAnimationLayer.cpp:671-674, :725-728), shared by both
   * SampleAnimation overloads: the pose is rest-posed, then every sequencer player, in play order, samples at the
   * parameter's fraction of its loop, so a later player overwrites an earlier one's bones.
   *
   * Quirk (cpp:672-673, :726-727): IsActive is not asked, so the finished players the sequencer still holds
   * (_finishedAnimations) pose too, before the queue.
   *
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {Array<object>} pose The pose sampled into.
   * @returns {void}
   */
  _sampleControlParam(grannyAnimation, pose)
  {
    CjsCmfFormat.restPose(pose, grannyAnimation._runtimeModel.bones);

    const finished = this._finishedAnimations;
    for (let index = 0; index < finished.length; index++)
    {
      const request = finished[index];
      const duration = grannyAnimation._getAnimationDuration(request.animation);
      grannyAnimation._sampleAtLocalTime(pose, request.animation, this.controlParam * duration);
    }

    for (let index = 0; index < this.queue.length; index++)
    {
      const request = this.queue[index];
      if (!request.animation) continue;
      const duration = grannyAnimation._getAnimationDuration(request.animation);
      grannyAnimation._sampleAtLocalTime(pose, request.animation, this.controlParam * duration);
    }
  }

  /**
   * Carbon cmf::AnimationSequencer::Sample (mesh/src/cmf/animation.cpp:810-819): the first player active at the
   * animation time samples at its local time. Only the queue's head can be active: the tail starts when it retires.
   *
   * @adapted the queue's head stands in for the sequencer's players; its local time comes from its elapsed time.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {Array<object>} pose The pose sampled into.
   * @returns {void}
   */
  _sampleSequencer(grannyAnimation, pose)
  {
    const request = this.queue[0];
    if (!request || !Tr2GrannyAnimationLayer._IsActive(request, grannyAnimation.IsUsingCMF())) return;

    const duration = grannyAnimation._getAnimationDuration(request.animation);
    grannyAnimation._sampleAtLocalTime(pose, request.animation, Tr2GrannyAnimationLayer._GetLocalTime(request, duration));
  }

  /**
   * Carbon: cmf::AnimationPlayer::IsActive (mesh/src/cmf/animation.cpp:697-700)
   *
   * Started, and not past its stop. With no pinned stop the stop is the end of the last loop, or never for an
   * endless loop or zero speed (AdjustStopTime, animation.cpp:602-616); trinity never sets m_extrapolateAfter, so a
   * finite clip not cleared when done goes inactive at its natural end and its bones are no longer written. A static
   * here because the queue's requests stand in for cmf players, as for _GetLoopIndex and _GetLocalTime.
   *
   * @adapted a request is active once its delay has run (elapsed >= 0), the elapsed time standing in for Carbon's
   *   time less the start time.
   * @adapted on a Granny rig (cmf false) a request with no pinned stop stays active at its end: Carbon's control
   *   (GrannySampleModelAnimations, Tr2GrannyAnimationLayer.cpp:752-798) is closed Granny SDK.
   * @param {object} request A queue request.
   * @param {boolean} cmf Whether the owner animates a CMF rig (Tr2GrannyAnimation.IsUsingCMF).
   * @returns {boolean} Whether it samples.
   */
  static _IsActive(request, cmf)
  {
    if (!request.animation || request.elapsed < 0) return false;
    if (request.stopAt !== undefined) return request.elapsed < request.stopAt;
    if (!cmf) return true;

    const stop = Tr2GrannyAnimationLayer._getStopElapsed(request, getRequestDuration(request), request.speed);
    return request.elapsed < stop.value;
  }

  /**
   * Carbon: cmf::AnimationPlayer::GetLocalTime (mesh/src/cmf/animation.cpp:717-731)
   *
   * The time into the current loop; the loop duration once a finite loop count is played out.
   *
   * @adapted the elapsed time stands in for Carbon's time less the start time; a clip with no positive duration
   *   answers the scaled elapsed time, where Carbon's fmod would answer NaN.
   * @param {object} request A queue request.
   * @param {number} duration Its animation's duration in seconds.
   * @returns {number} Local seconds.
   */
  static _GetLocalTime(request, duration)
  {
    const time = request.elapsed * request.speed;
    if (!(duration > 0)) return time;

    const totalDuration = request.loopCount > 0 ? duration * request.loopCount : Infinity;
    return time >= totalDuration ? duration : time % duration;
  }

  /**
   * Carbon ExtractTrackMask (Tr2GrannyAnimationLayer.cpp:986-1024): keeps the
   * name and, once there is a skeleton, REPLACES the whole mask with the
   * skeleton's named mask - on the CMF branch the skeleton's bone mask
   * (cmf::ExtractBoneWeights), on the Granny branch each bone's extended-data
   * member of that name (GrannyExtractTrackMask). Weights set earlier by
   * AddBone are lost; a bone the mask does not name weighs 0.
   *
   * @adapted the weights are a Float32Array by bone index rather than a
   *   cmf::BoneWeights or granny_track_mask.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {string} name Track mask name.
   * @returns {void}
   * @carbon
   */
  ExtractTrackMask(grannyAnimation, name)
  {
    this.trackMaskName = name;
    const weights = grannyAnimation._ExtractTrackMaskWeights(name);
    if (!weights) return;
    this.boneMask = weights;
  }

  /**
   * Carbon Tr2GrannyAnimationLayer::TogglePauseAnimation (cpp:193-206): pausing keeps the layer's animation time;
   * resuming adds the time spent paused to the offset it leaves out.
   *
   * @implemented
   * @param {boolean} pause Whether to pause.
   * @returns {void}
   * @carbon
   */
  TogglePauseAnimation(pause)
  {
    if (this._paused && !pause)
    {
      this._paused = false;
      this._totalPauseOffset = Tr2Renderer.GetAnimationTime() - this._pauseTime;
      this._pauseTime = 0;
    }
    else if (!this._paused && pause)
    {
      this._paused = true;
      this._pauseTime = Tr2Renderer.GetAnimationTime() - this._totalPauseOffset;
    }
  }

  /**
   * Carbon private GetLayerAnimationTime (cpp:183-190). Not ported: no layer clock.
   *
   * @notImplemented not yet ported: returns m_pauseTime while paused, else Tr2Renderer::GetAnimationTime less m_totalPauseOffset
   * @carbon
   */
  _GetLayerAnimationTime()
  {
    throw new Error("Tr2GrannyAnimationLayer.GetLayerAnimationTime is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon private FreeCompletedControls (Tr2GrannyAnimationLayer.cpp:801-828), run after the morph tracks are
   * sampled (cpp:665-666, :684-685). CMF: every player not active at the layer time loses its morph tracks
   * (ClearMorphTracks, cpp:443-446) and stays in the sequencer. Granny: a complete control is freed with its tracks.
   *
   * Quirk (cpp:803-811 with mesh/src/cmf/animation.cpp:697-700): IsActive is also false for a player that has not
   * started, so a delayed play, or a chained one (delayed by its predecessors' remaining time, cpp:231-250), loses its
   * morph tracks at the first sample before it starts and never samples them once it plays. The Granny branch
   * (cpp:814-825) frees only complete controls, so there a delayed control keeps its tracks.
   *
   * @adapted the queue's requests stand in for the players: one whose player starts after its play (startDelay > 0) loses its tracks while it is not active, the head by _IsActive and a chained request always, as it starts when its predecessors retire (Carbon keeps one whose start falls before that sample); one starting at once keeps them, as the queue may promote it a sample late, until it is the head past the end of its last loop.
   * @adapted the Granny branch is _advanceLayer retiring complete requests, which takes their tracks with them.
   * @adapted EndAnimation's call (cpp:440) is not made: the layer holds no clock to test activity between samples, so the next sample's call decides, which differs only for a delay ending between the two.
   * @adapted on Granny, a request retired this advance (_stoppedRequest) loses its tracks: its control is complete (GrannyCompleteControlAt, cpp:484).
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @returns {void}
   * @carbon
   */
  _FreeCompletedControls(grannyAnimation)
  {
    // cpp:820-824 (Granny): the retired control's tracks go after their last sample.
    if (this._stoppedRequest)
    {
      this._ClearMorphTracks(this._stoppedRequest);
      this._stoppedRequest = null;
    }

    if (!grannyAnimation.IsUsingCMF()) return;

    // cpp:806-808: a finished player is past its stop, so not active.
    const finished = this._finishedAnimations;
    for (let index = 0; index < finished.length; index++)
    {
      if (finished[index].morphTracks) this._ClearMorphTracks(finished[index]);
    }

    for (let index = 0; index < this.queue.length; index++)
    {
      const request = this.queue[index];
      if (!request.morphTracks) continue;
      if (index === 0 && Tr2GrannyAnimationLayer._IsActive(request, true)) continue;

      // cpp:806-808: the head, started and inactive, is past the end of its last loop.
      const playedOut = index === 0 && request.elapsed >= 0;
      if (request.startDelay === 0 && !playedOut) continue;

      // cpp:806-808, quirk: a player not yet started is not active either.
      this._ClearMorphTracks(request);
    }
  }

  /**
   * Carbon private IsUsingCMF. Not ported: one decoded-payload path only.
   *
   * @notImplemented not yet ported: returns m_useCMF, always true in a build without Granny
   * @carbon
   */
  _IsUsingCMF()
  {
    throw new Error("Tr2GrannyAnimationLayer.IsUsingCMF is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon private UpdateControlParam (cpp:1092-1125): moves the control parameter toward its target by the skew rate
   * times the animation time elapsed. SampleAnimation runs it before it samples.
   *
   * Fix (Tr2GrannyAnimationLayer.cpp:1105-1120; Carbon known defect CE-410): Carbon's increment is the signed
   * `timeIncrement * m_skewRate`, so with a negative skew rate the parameter moves away from its target and never
   * reaches it; the port steps by the absolute increment, so a negative skew rate still reaches its target.
   *
   * The time since the last update is _timeSinceControlUpdate. While the parameter sits at its target the update
   * returns before it spends that time, so the first step toward a new target spans the whole wait.
   *
   * @adapted fixes Carbon known defect CE-410: the step is the absolute increment
   * @returns {void}
   * @carbon
   */
  _UpdateControlParam()
  {
    if (this.controlParam === this.controlParamTarget) return;
    if (this._timeSinceControlUpdate === 0) return;

    const timeIncrement = this._timeSinceControlUpdate;
    const controlIncrement = Math.abs(timeIncrement * this.controlParamSkewRate);
    if (this.controlParamSkewRate === 0 || Math.abs(this.controlParamTarget - this.controlParam) <= controlIncrement)
    {
      this.controlParam = this.controlParamTarget;
    }
    else if (this.controlParamTarget - this.controlParam < 0)
    {
      this.controlParam -= controlIncrement;
    }
    else
    {
      this.controlParam += controlIncrement;
    }
    this._timeSinceControlUpdate = 0;
  }

  /**
   * Carbon private RegisterTextTracks (Granny-only). Not ported.
   *
   * @notImplemented not yet ported: keeps a TextEventTrack for each Granny text track of the control's animation (WITH_GRANNY builds)
   * @carbon
   */
  _RegisterTextTracks()
  {
    throw new Error("Tr2GrannyAnimationLayer.RegisterTextTracks is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon private RegisterMorphTracks, both overloads, run when a player is made (PlayAnimation,
   * Tr2GrannyAnimationLayer.cpp:262 CMF, :348 Granny). CMF (cpp:367-375): every channel whose target type is
   * MorphTarget, with its curve. Granny (cpp:390-407): every one-dimensional vector track of the first track group
   * named "root".
   *
   * @adapted the tracks are stored on the request, which stands in for the player Carbon keys m_morphTracks by, so they go with it; a request whose clip is found after the play (the queued play, ConsumeAnimationQueue cpp:152-167) registers then.
   * @adapted the tracks are built once per clip and kept on its file record (CjsGrannyCurves.getClipRecord), shared by every request and animation playing it, each curve decoded once there; a Granny track whose curve does not decode is not registered, as the closed SDK's evaluator is not here to read it.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {object} request The queue request whose clip was found.
   * @returns {void}
   * @carbon
   */
  _RegisterMorphTracks(grannyAnimation, request)
  {
    const animation = request.animation, record = CjsGrannyCurves.getClipRecord(animation);
    let tracks = record.morphTracks.get(animation);
    if (tracks !== undefined)
    {
      request.morphTracks = tracks;
      return;
    }
    tracks = []; // alloc: once per clip.

    if (grannyAnimation.IsUsingCMF())
    {
      for (let index = 0; index < animation.channels.length; index++)
      {
        const channel = animation.channels[index];
        if (channel.targetType !== "MorphTarget") continue;

        const cmfCurve = CjsGrannyCurves.getDecodedCurve(record, animation.curves[channel.curveIndex], true);
        tracks.push({ name: channel.target, cmfCurve, grannyCurve: null });
      }
    }
    else
    {
      const groups = CjsGrannyCurves.getTrackGroups(animation);
      for (let index = 0; index < groups.length; index++)
      {
        if (groups[index].name !== "root") continue;

        const vectorTracks = groups[index].vectorTracks;
        for (let trackIndex = 0; trackIndex < vectorTracks.length; trackIndex++)
        {
          const track = vectorTracks[trackIndex];
          if (track.dimension !== 1) continue;

          const grannyCurve = CjsGrannyCurves.getDecodedCurve(record, track.valueCurve, false);
          if (grannyCurve) tracks.push({ name: track.name, cmfCurve: null, grannyCurve });
        }
        break;
      }
    }

    record.morphTracks.set(animation, tracks);
    request.morphTracks = tracks;
  }

  /**
   * Carbon private ClearTextTracks (Granny-only). Not ported.
   *
   * @notImplemented not yet ported: erases the control's entry from m_controlTextTracks (WITH_GRANNY builds)
   * @carbon
   */
  _ClearTextTracks()
  {
    throw new Error("Tr2GrannyAnimationLayer.ClearTextTracks is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon private ClearMorphTracks, both overloads (cpp:443-446 CMF, :454-457 Granny): erases the player's entry
   * from m_morphTracks.
   *
   * @adapted the request stands in for the player Carbon keys the tracks by, so its tracks are dropped from it; StopAnimations and ClearAnimations (cpp:469-472, :502-505) drop the whole request instead.
   * @param {object} request The queue request whose tracks go.
   * @returns {void}
   * @carbon
   */
  _ClearMorphTracks(request)
  {
    request.morphTracks = null;
  }

  /**
   * Carbon private SampleTextTracks (Granny-only). Not ported.
   *
   * @notImplemented not yet ported: samples each Granny control's text tracks at its local clock and hands the events to the listener
   * @carbon
   */
  _SampleTextTracks()
  {
    throw new Error("Tr2GrannyAnimationLayer.SampleTextTracks is not implemented in CarbonEngineJS.");
  }

  /**
   * Carbon private SampleMorphTracks (Tr2GrannyAnimationLayer.cpp:604-631 CMF, :634-659 Granny): for each player
   * whose local time lies in [0, duration), each registered track's value times the layer weight replaces the map's
   * value or, additive, adds to it; a name not yet in the map is set.
   *
   * Quirk (cpp:604-661 with :801-828): nothing here tests IsActive, and FreeCompletedControls runs after this. A
   * player stopped by StopAnimations(delay > 0) partway through a loop is sampled once more, on the first sample
   * past its stop, before its tracks are cleared; its local time is still inside the loop. Its bones are not
   * (cmf AnimationPlayer::Sample, mesh/src/cmf/animation.cpp:734-746).
   *
   * @adapted only the playing request and the retired ones whose tracks are still registered (_finishedAnimations on CMF, _stoppedRequest on Granny) are sampled, as only the queue's head can be active (the tail starts when it retires).
   * @adapted retired requests are sampled before the playing one, so the playing one's value wins a shared name; Carbon's order is its unordered_map's, which is unspecified.
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {boolean} [additive=false] Whether values add to the map.
   * @returns {void}
   * @carbon
   */
  _SampleMorphTracks(grannyAnimation, additive = false)
  {
    const finished = this._finishedAnimations;
    for (let index = 0; index < finished.length; index++)
    {
      this._sampleRequestMorphTracks(grannyAnimation, finished[index], additive);
    }
    if (this._stoppedRequest) this._sampleRequestMorphTracks(grannyAnimation, this._stoppedRequest, additive);

    const request = this.queue[0];
    if (request) this._sampleRequestMorphTracks(grannyAnimation, request, additive);
  }

  /**
   * Ours: the body of _SampleMorphTracks's loop for one request, Carbon's per-player step (cpp:608-630), shared by
   * the playing request and the retired ones. A request whose local time lies outside
   * [0, duration) is skipped.
   *
   * @param {import("./Tr2GrannyAnimation.js").Tr2GrannyAnimation} grannyAnimation The owning animation.
   * @param {object} request A queue request.
   * @param {boolean} additive Whether values add to the map.
   * @returns {void}
   */
  _sampleRequestMorphTracks(grannyAnimation, request, additive)
  {
    if (!request.morphTracks) return;

    const duration = grannyAnimation._getAnimationDuration(request.animation);
    const time = Tr2GrannyAnimationLayer._GetLocalTime(request, duration);
    if (time < 0 || time >= duration) return;

    const morphAnimations = grannyAnimation._morphAnimations;
    const tracks = request.morphTracks;
    for (let index = 0; index < tracks.length; index++)
    {
      const track = tracks[index];
      const value = sampleMorphTrack(track, time, duration) * this.weight;
      const previous = morphAnimations.get(track.name);
      morphAnimations.set(track.name, additive && previous !== undefined ? previous + value : value);
    }
  }

}
