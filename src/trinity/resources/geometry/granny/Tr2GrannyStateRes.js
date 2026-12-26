import { blue as blueService } from "#blue/blue";
import { exposure as be } from "#be";
// Source: trinity/trinity/Resources/Tr2GrannyStateRes.h
import { BlueAsyncRes, IBlueResource, ICacheable } from "#blue";
import { assertResourcePayloadObject, resourceFormatRequiredError, resourcePayloadError } from "../../resourceBoundary.js";
import { GeometryIO } from "#geometryio";

/**
 * Runtime-owned GState resource.
 *
 * A `.gsf` is a Granny container whose root is a character animation STATE
 * MACHINE rather than geometry: the state graph, the animation slots it binds
 * clips into, and animation sets that reference external `.gr2` animation
 * files by relative path. It carries no geometry and no skeleton — the
 * skeleton lives in the referenced `.gr2`.
 *
 * Carbon's `Tr2GrannyStateRes` holds the parsed container plus a map of those
 * referenced animations loaded as separate `TriGrannyRes`, and binds them
 * through `GStateBindCharacterFileReferences`. `Tr2GStateAnimation` is the
 * consumer: named parameters drive the state machine, active states sample
 * clips from the referenced sets, and the composited pose becomes bone
 * matrices for skinning.
 *
 * THE GUARD THIS REPLACES WAS FABRICATED. It demanded `skeleton` or an
 * `additiveAnimations` array — two fields that appear in no reader output, no
 * Carbon struct, and no schema. `CjsGr2Format.readGsf` returns
 * `{format, container, character, stateMachine, animationSlots, animationSets,
 * uniqueTokenCount, editorData, extendedData}`, so the guard rejected 100% of
 * the only GSF data this organization can produce. It survived because its
 * test built a literal to satisfy the guard rather than reading a file, which
 * is a test proving its own premise.
 */
export class Tr2GrannyStateRes extends BlueAsyncRes
{
  /** Carbon's class name; never Function.name. */
  static className = "Tr2GrannyStateRes";

  /** Resolved animation path to its loaded resource, as Carbon's m_gStateAnimFiles. */
  _animations = new Map();

  /**
   * m_dataSize: the byte length of the file `DoLoad` read, or 0 when handed a document.
   *
   * @carbon
   */
  _dataSize = 0;

  /**
   * Carbon: ~Tr2GrannyStateRes (trinity/trinity/Resources/Tr2GrannyStateRes.cpp:22-29), which calls Cleanup (cpp:221-233).
   * @adapted Existing family cleanup releases the decoded JS file; no Granny file handle, animation lock or notify subscription is acquired by this port's explicit animation map.
   */
  _Destructor()
  {
    this._OnShutdown();
  }




  /**
   * Carbon DoLoad (Tr2GrannyStateRes.cpp:47-76): the file's GState graph, read before it replaces the resource's.
   *
   * @adapted the Granny SDK read Carbon's DoLoad makes (`ProtectedGrannyReadEntireFileFromMemory`,
   *   Tr2GrannyStateRes.cpp:60-63) is the JS Granny reader's GState projection (`CjsGr2Format.readGsf`)
   * @returns {Promise<number>} Native LoadingResult.
   * @carbon
   */
  async _DoLoad()
  {
    const bytes = this._dataStream.data;
    const payload = GeometryIO.getGeometryHandler("gsf").readGsf(bytes);
    this._animations.clear();
    this._dataSize = bytes.byteLength || 0;
    assertResourcePayloadObject("Tr2GrannyStateRes", payload);
    // The state machine is what makes it a GState. Carbon walks the animation
    // sets straight after, so an absent or malformed set list is worth
    // rejecting here rather than at the first bind.
    if (!payload.stateMachine)
    {
      throw resourcePayloadError(
        "Tr2GrannyStateRes",
        "Expected a GState payload carrying stateMachine."
      );
    }
    if (payload.animationSets !== undefined && !Array.isArray(payload.animationSets))
    {
      throw resourcePayloadError(
        "Tr2GrannyStateRes",
        "animationSets must be an array of animation sets when present."
      );
    }
    this._gStateFile = payload;
    return BlueAsyncRes.LoadingResult.LR_SUCCESS;
  }

  /**
   * The authored animation state graph.
   *
   * @implemented
   * @returns {object|null} The state machine, or null without a loaded file.
   */
  GetStateMachine()
  {
    return this._gStateFile ? this._gStateFile.stateMachine ?? null : null;
  }

  /**
   * Named slots the state machine binds clips into.
   *
   * @implemented
   * @returns {Array} The animation slots; empty without a loaded file.
   */
  GetAnimationSlots()
  {
    return this._gStateFile ? this._gStateFile.animationSlots ?? [] : [];
  }

  /**
   * Animation sets, each naming external `.gr2` clips.
   *
   * @implemented
   * @returns {Array} The animation sets; empty without a loaded file.
   */
  GetAnimationSets()
  {
    return this._gStateFile ? this._gStateFile.animationSets ?? [] : [];
  }

  /**
   * Carbon GetCharacterFile (Tr2GrannyStateRes.h:48-51): the loaded file, or null.
   *
   * @adapted the Granny SDK is not ported: returns the decoded GSF document, where Carbon returns its granny_file
   * @returns {object|null} The decoded file, or null before load.
   * @carbon
   */
  GetCharacterFile()
  {
    return this._gStateFile;
  }

  /**
   * Which model in the referenced geometry this graph drives, and its retarget source.
   *
   * Carbon: Tr2GrannyStateRes::GetCharacterInfo (Tr2GrannyStateRes.cpp:175-182).
   *
   * @adapted the GState SDK is not ported: returns the decoded file's character record, which readGsf always writes,
   *   where Carbon asks GStateGetCharacterInfo
   * @returns {object|null} The character record, or null without a loaded file.
   * @carbon
   */
  GetCharacterInfo()
  {
    return this._gStateFile ? this._gStateFile.character : null;
  }

  /**
   * Every `.gr2` source-file reference of every animation set, as authored and
   * with duplicates (Tr2GrannyStateRes.cpp:236-254). References are relative
   * to the `.gsf`; Carbon resolves them when it loads them (`LoadAnimResources`,
   * cpp:258-267, through `GetFullAnimPath`), and so does `ResolveAnimPath` here.
   *
   * @adapted the GState SDK is not ported: reads the decoded file's animation sets, where Carbon asks GStateGetSourceFileReferenceFromIndex.
   * @returns {string[]} The authored references.
   * @carbon
   */
  GetGStateAnimFileRefPaths()
  {
    const path_list = [];
    const sets = this.GetAnimationSets();
    for (let i = 0; i < sets.length; i++)
    {
      const set = sets[i];
      const sourceFileReferences = set.sourceFileReferences;
      for (let j = 0; j < sourceFileReferences.length; j++)
      {
        const reference = sourceFileReferences[j];
        path_list.push(reference);
      }
    }
    return path_list;
  }

  /**
   * Carbon's free GetFullAnimPath (Tr2GrannyStateRes.cpp:78-101): resolves one authored reference against the GSF's
   * own directory. It drops the file name, walks up one directory per leading `..`, drops a leading `.`, joins, and
   * turns backslashes into slashes.
   *
   * Quirk (Tr2GrannyStateRes.cpp:83-93; Carbon known defect CE-442): it tests only the dots and then erases three
   * characters for `..` and two for `.`, so a name that begins with dots loses its first characters.
   *
   * @param {string} reference Authored, usually relative, reference.
   * @param {string} owner Path of the `.gsf` that carries it.
   * @returns {string} Resolved path.
   */
  static ResolveAnimPath(reference, owner)
  {
    let sourceFilenameString = String(reference);
    let dirPath = String(owner);
    dirPath = dirPath.slice(0, Math.max(dirPath.lastIndexOf("/"), dirPath.lastIndexOf("\\")));

    while (sourceFilenameString.startsWith(".."))
    {
      sourceFilenameString = sourceFilenameString.slice(3);
      dirPath = dirPath.slice(0, Math.max(dirPath.lastIndexOf("/"), dirPath.lastIndexOf("\\")));
    }

    if (sourceFilenameString.startsWith("."))
    {
      sourceFilenameString = sourceFilenameString.slice(2);
    }

    return (dirPath + "/" + sourceFilenameString).replace(/\\/gu, "/");
  }

  /**
   * Attach a loaded animation resource for one resolved reference.
   *
   * Carbon keeps the same map (`m_gStateAnimFiles`) and binds the whole set
   * once every reference is present. Who fetches them is the caller's business;
   * this resource only records what has arrived.
   *
   * @param {string} path Resolved animation path.
   * @param {*} resource Loaded animation resource.
   * @returns {Tr2GrannyStateRes} This resource.
   */
  SetAnimationResource(path, resource)
  {
    this._animations.set(String(path), resource);
    return this;
  }

  /**
   * The animation resource attached for a resolved reference, if any.
   *
   * @param {string} path Resolved animation path.
   * @returns {*} The attached resource, or null.
   */
  GetAnimationResource(path)
  {
    return this._animations.get(String(path)) ?? null;
  }

  /**
   * Whether every referenced animation has been attached.
   *
   * Carbon gates binding on exactly this: the state machine cannot sample a
   * clip whose file has not arrived. A GSF that references nothing is fully
   * loaded once its own document is present, not before.
   *
   * @adapted the GState binding that sets m_anim_bound is not ported: answers whether a file is held and every
   *   referenced animation has a resource attached, without asking whether each is good, where Carbon returns
   *   m_anim_bound; fixes Carbon known defect CE-443: a clip named twice counts once
   * @returns {boolean}
   * @carbon
   */
  IsFullyLoaded()
  {
    if (!this._gStateFile) return false;

    // Fix (Tr2GrannyStateRes.cpp:149-153; Carbon known defect CE-443): Carbon's IsAllAnimGood, which gates
    // m_anim_bound, compares the reference count, duplicates included, with the map's, so a GSF that names one clip
    // twice never binds; the port compares the distinct references.
    const path = this.GetPath();
    const animPaths = new Set(this.GetGStateAnimFileRefPaths().map(reference => Tr2GrannyStateRes.ResolveAnimPath(reference, path)));
    if (animPaths.size !== this._animations.size) return false;

    for (const animPath of animPaths)
    {
      if (!this._animations.has(animPath)) return false;
    }
    return true;
  }


  /**
   * Carbon `IsMemoryUsageKnown` (Tr2GrannyStateRes.cpp:32-35): known once loaded.
   *
   * @implemented
   * @returns {boolean}
   */
  IsMemoryUsageKnown()
  {
    return !this.IsLoading();
  }

  /**
   * Carbon `GetMemoryUsage` (Tr2GrannyStateRes.cpp:37-47): the file's size plus
   * the character-file pointer while a file is held, otherwise 1024.
   *
   * @adapted a document decoded elsewhere arrives without its file, so it
   *   reports the 1024 Carbon reports with no file.
   * @returns {number} Bytes.
   */
  GetMemoryUsage()
  {
    // sizeof( m_characterFile ): one 64-bit pointer.
    return this._dataSize ? this._dataSize + 8 : 1024;
  }


  /** m_gStateFile: the decoded browser GState projection. */
  _gStateFile = null;

  /**
   * Explicitly drop owned state and animation references at JS teardown.
   *
   * @adapted explicit JS teardown replaces native destruction.
   * @returns {void}
   */
  _OnShutdown()
  {
    this._animations.clear();
    this._gStateFile = null;
    this._dataSize = 0;
  }

  /**
   * Carbon DoPrepare (Tr2GrannyStateRes.cpp:164-168) reports success after
   * starting animation acquisition. GState SDK binding is not ported; the
   * explicit animation-resource map remains the binding input.
   *
   * @adapted LoadAnimResources is not ported, so no referenced animation is requested here
   * @returns {boolean} Always true.
   * @carbon
   */
  _DoPrepare()
  {
    return true;
  }

}


be.define({
  name: "Tr2GrannyStateRes",
  chainTo: BlueAsyncRes,
  interfaces: [ IBlueResource, ICacheable ],
  members: [
    [ be.ICACHEABLE_METHODS ]
  ],
  // Tr2GrannyStateRes.h:30-33: the C++ base list, in Carbon's order, less IBlueAsyncResNotifyTarget (h:33).
  // IBlueAsyncResNotifyTarget is ported (blue/interfaces), but this class does not implement its ReleaseCachedData,
  // RebuildCachedData and RemoveCachedData (ours): listing it would install the interface's abstract throwers and make a cast
  // to it succeed.
  // Carbon known defect CE-343 (Tr2GrannyStateRes.cpp:215-234): Carbon's ReleaseCachedData runs Cleanup for any child's
  // release, which unbinds the state machine and leaves every child's notify list until the state resource reloads; not
  // reached in the port, which ports none of IBlueAsyncResNotifyTarget's methods.
  inherit: [ BlueAsyncRes, ICacheable ],
})(Tr2GrannyStateRes);
// Tr2GrannyStateRes_Blue.cpp:25-26, in Carbon's order.
// Carbon: Tr2GrannyStateRes::ExposeToBlue (trinity/trinity/Resources/Tr2GrannyStateRes_Blue.cpp:30).





