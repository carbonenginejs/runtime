// Source: trinity/trinity/Curves/Tr2GrannyEventTrack.h
// Source: trinity/trinity/Curves/Tr2GrannyEventTrack.cpp
import { exposure as be } from "#be";
import { meta, type } from "#schema";
import { CjsGrannyCurves } from "./CjsGrannyCurves.js";
import { Tr2GrannyTrack } from "./Tr2GrannyTrack.js";


/**
 * Granny track that replays a text track's timed entries as engine events,
 * firing each entry once as the playhead crosses it.
 */
@be.define({
  name: "Tr2GrannyEventTrack",
  // Tr2GrannyEventTrack.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ Tr2GrannyTrack ],
  // Tr2GrannyEventTrack_Blue.cpp:10-13, in Carbon's order.
  // A counted pointer to the listener its events go to (IBlueEventListenerPtr m_eventListener, Tr2GrannyEventTrack.h:31),
  // set by the application and not persisted: ending the track leaves it alive.
  notOwned: [
    "eventListener"
  ],
  members: [
    [ be.ATTR, "eventListener", be.READWRITE ]
  ],
  chainTo: Tr2GrannyTrack
})
@meta.ui({
  icon: "tree/trirotationcurve.png",
  deprecated: true
})
export class Tr2GrannyEventTrack extends Tr2GrannyTrack
{
  /** m_eventListener (IBlueEventListenerPtr) [READWRITE] */
  @type.object.ref("IBlueEventListener")
  eventListener = null;

  /** The entries of m_track (granny_text_track*), read when the track binds, or null before. */
  _entries = null;

  /** @carbon */
  _previousTime = 0;

  /** @carbon */
  _previousIndex = 0;

  /**
   * Checks whether event track handles are ready.
   *
   * @implemented
   * @returns {boolean} Whether the text track's entries have been read.
   * @carbon
   */
  TracksReady()
  {
    return this._entries !== null;
  }

  /**
   * Clears event track handles.
   *
   * @implemented
   * @carbon
   */
  ResetTracks()
  {
    this._entries = null;
    this._previousTime = 0;
    this._previousIndex = 0;
  }

  /**
   * Applies event track handles.
   *
   * @adapted the Granny SDK is not available in JavaScript: finds the text track and reads its entries from the
   *   decoded GR2 through CjsGrannyCurves, which copies every entry as { time, text }, where Carbon keeps a pointer
   *   to the track.
   * @param {object} group The track group to find the named text track in.
   * @param {number} duration The animation's duration in seconds.
   * @param {number} _timeStep The animation's time step in seconds; unused.
   * @carbon
   */
  ApplyTracks(group, duration, _timeStep)
  {
    const track = CjsGrannyCurves.findTextTrack(group, this.name);
    if (!track)
    {
      return;
    }
    this.duration = duration;
    this._entries = CjsGrannyCurves.getTextTrackEntries(track);
    this._previousTime = 0;
    this._previousIndex = 0;
  }

  /**
   * Emits resource events when available.
   *
   * @adapted no granny_text_track pointer in JavaScript: walks the entries decoded in ApplyTracks.
   * @param {number} time Track-local time in seconds.
   * @carbon
   */
  UpdateValueImpl(time)
  {
    const entries = this._entries;
    if (time < this._previousTime)
    {
      this._previousTime = 0;
      this._previousIndex = 0;
    }
    while (this._previousIndex < entries.length)
    {
      const entry = entries[this._previousIndex];
      if (entry.time >= this._previousTime && entry.time <= time)
      {
        if (this.eventListener !== null) this.eventListener.HandleEvent(entry.text);
      }
      else if (entry.time > time)
      {
        break;
      }
      this._previousIndex++;
    }
    this._previousTime = time;
  }
}
