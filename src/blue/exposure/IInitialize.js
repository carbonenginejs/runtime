import { IRoot } from "./IRoot.js";
// Source: blueexposure/include/IInitialize.h:12-15
//
// One pure method. The interface is three lines; the whole contract is in who
// calls it and when.
//
// A READER CALLS THIS INSTEAD OF INotify, NEVER BOTH. Every reader casts for
// each and, finding this one, drops the notify pointer - DictReader.cpp:164-169
// says it outright: "If IInitialize is provided, don't do individual
// notifications." So a class implementing this is asking to be told ONCE, after
// every member has been written, rather than once per member as it is written.
// That is the entire reason it exists.
//
// The call comes after ReadMembers returns (DictReader.cpp:83-92,
// BlackReader.cpp:396-402, and the same shape in YamlReader), and only when the
// reader's own m_doInitialize flag is set - a reader can be configured to skip
// it and leave the object uninitialised.
//
// THE RETURN VALUE HAS TWO AUDIENCES. The readers discard it. The paths that
// build or duplicate an object honour it: BlueClasses_Blue.cpp:57 fails
// construction on false, and Copier.cpp:209 returns it as the copy's own
// result. Subclasses chain - `return EveChildMesh::Initialize();` is the
// donor's own idiom (EveChildTurret.cpp:59).

import { CjsSchema, meta } from "#schema";
import { exposure as be } from "#be";

/** `IInitialize` - everything has been written; link it up. */
export class IInitialize extends IRoot
{
  /**
   * `Initialize` - called once after a read fills every member, in place of
   * per-member notification.
   *
   * @abstract
   * @returns {boolean} False when initialization failed. Readers ignore this;
   * object construction and copying do not.
   * @carbon
   */
  Initialize() {}
}

CjsSchema.decorateMethod(IInitialize, "Initialize", meta.abstract);

be.interface("IInitialize")(IInitialize);
