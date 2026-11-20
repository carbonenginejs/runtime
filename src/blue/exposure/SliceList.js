// Source: blueexposure/BluePyWrap.cpp:1188-1200 (SliceList)
//
// The list a wrapped list's slice, concatenation or repetition returns: a new list of the same items that answers
// the source list's facts from GetInfo.
import { BlueList } from "./BlueList.js";
import { IRoot } from "./IRoot.js";

/**
 * Carbon's `SliceList`, local to BluePyWrap.cpp: a `BlueList<IRoot>` whose `GetInfo` answers the info it was given.
 *
 * Carbon: SliceList (blueexposure/BluePyWrap.cpp:1188-1200)
 * @carbon
 */
export class SliceList extends BlueList
{

  /**
   * The info `GetInfo` answers, filled by the caller after construction (`list->GetInfo(&tmp->mInfo)`,
   * BluePyWrap.cpp:1215-1218); Carbon's `mInfo`.
   * @type {{iid: ?Function, clsid: ?string, listOps: number, notify: ?object}}
   */
  info = { iid: null, clsid: null, listOps: 0, notify: null };

  /**
   * Makes an empty `BlueList<IRoot>`, which admits any Blue object.
   *
   * @implemented
   */
  constructor()
  {
    super(IRoot);
  }

  /**
   * `GetInfo` (BluePyWrap.cpp:1194-1199): the info it was made with.
   *
   * @implemented
   * @param {object} info Caller-owned output record.
   * @returns {void}
   */
  GetInfo(info)
  {
    info.iid = this.info.iid;
    info.clsid = this.info.clsid;
    info.listOps = this.info.listOps;
    info.notify = this.info.notify;
  }

  /** Stable class identity. */
  static className = "SliceList";

}
