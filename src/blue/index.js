// Ports of Carbon's two Blue libraries, which live side by side here because
// every subsystem uses both:
//
//   - blueexposure (blueexposure/): the class-exposure and object-model layer.
//     BlueClasses / IBlueClasses, Copier / ICopier /
//     ICopierCustomAssignment, BlueList, ICustomPersist, IInitialize, IList,
//     IListNotify and INotify.
//   - blue (blue/): the runtime services. The OS and clock interfaces
//     (IBlueOS, BlueOS, BeInfo, IBlueEvents, ICatchupTicks, IVariableTicker,
//     ISimTimeRebaseNotify), paths, the resource manager and file systems
//     (IBlueResMan, BlueResMan, MotherLode, ICacheable, IBlueResFileSystem,
//     BlueResFileSystemRemote, BlueResFileSystemLocal, CjsBlueResFileSystemFetch,
//     CjsBlueResFileSystemCallback, and the outputs a writer writes through
//     (ICjsBlueResOutput, CjsBlueResOutputs, CjsBlueResOutputMemory),
//     BlueFileUtil, RemoteFileCache), object metadata, placement
//     observers, the lazy object holder (BlueObjectProxy, IBlueObjectProxy,
//     IBlueObjectBuilder, IUnloadable), the time-sliced reference index
//     (AllReferences), the ITri* curve/function interfaces,
//     ICurveSetDriver, and the
//     red/black readers and writers (IRootReader*, IRootWriter, DictReader,
//     YamlWriter).
//
// CcpTime and CcpDateTime port core/include/CcpTime.h. Files with no Carbon
// header of the same name (BlueScriptCallback,
// CjsLoadingObject, the lowercase helper modules) state their
// donor, or that they have none, in their own headers.
//

/**
 * Native resource flags and persistent notifications live on BlueAsyncRes.
 * resMan owns pending promises and plain/object data; concrete resources own
 * their decoded family data. Only a policy purge permits implicit revival.
 */

export * from "#exposure/BlueScriptCallback";
export * from "./interfaces/IBlueDynamicResourceConstructor.js";
export * from "./services/BeInfo.js";
export * from "./interfaces/IBlueEvents.js";
export * from "./interfaces/IBlueEventListener.js";
export * from "./interfaces/IBluePlacementObserver.js";
export * from "./interfaces/PositionDescription.js";
export * from "./interfaces/IBlueMultiPlacementObserver.js";
export * from "./interfaces/IVariableTicker.js";
export * from "./interfaces/ICatchupTicks.js";
export * from "./interfaces/ISimTimeRebaseNotify.js";
export * from "./interfaces/IBlueOS.js";
export * from "./services/BlueOS.js";
export { BlueStatistics, g_statistics } from "./services/BlueStatistics.js";
export { CcpStatisticsEntry } from "./services/CcpStatisticsEntry.js";
export { BlueStatisticsTelemetryConfig } from "./services/BlueStatisticsTelemetryConfig.js";
export { BlueTelemetryCategory } from "./services/BlueTelemetryCategory.js";
export { BlueTelemetryColor } from "./services/BlueTelemetryColor.js";
export { TelemetryCategoryError } from "./services/TelemetryCategoryError.js";
export * from "./CcpDateTime.js";
export * from "./CcpTime.js";
export * from "./interfaces/IBlueResMan.js";
export * from "./interfaces/IBlueResManNotifications.js";
export * from "./interfaces/IBlueResource.js";
export * from "./interfaces/IBlueAsyncResNotifyTarget.js";
export * from "./resman/BlueAsyncRes.js";
export * from "./resman/BufferRes.js";
export * from "#exposure/interfaces/IPythonMethods";
export * from "./interfaces/ICacheable.js";
export * from "#exposure/IRoot";
export * from "#exposure/interfaces/IInitialize";
export * from "./interfaces/IUnloadable.js";
export * from "./interfaces/IBlueObjectBuilder.js";
export * from "./interfaces/IBlueObjectProxy.js";
export * from "./services/BlueObjectProxy.js";
export { AllReferences } from "./services/AllReferences.js";
export * from "./interfaces/ICurveSetDriver.js";
export * from "./interfaces/ITriFunction.js";
export * from "./interfaces/ITriScalarFunction.js";
export * from "./interfaces/ITriVectorFunction.js";
export * from "./interfaces/ITriQuaternionFunction.js";
export * from "./interfaces/ITriColorFunction.js";
export * from "./interfaces/ITriCurveLength.js";
export * from "./interfaces/ICcpStatisticsAccumulator.js";
export * from "./interfaces/IMotherLode.js";
export * from "#exposure/interfaces/IList";
export * from "#exposure/IBlueDict";
export * from "#exposure/BlueDict";
export * from "#exposure/BlueList";
export * from "#exposure/interfaces/IListNotify";
export * from "#exposure/interfaces/INotify";
export * from "./interfaces/IBlueResFileSystem.js";
export * from "./io/RemoteFileCache.js";
export * from "./io/BlueResFileSystemRemote.js";
export * from "./io/BlueResFileSystemLocal.js";
export * from "./io/CjsBlueResFileSystemFetch.js";
export * from "./io/CjsBlueResFileSystemCallback.js";
export * from "./interfaces/ICjsBlueResOutput.js";
export * from "./io/CjsBlueResOutputs.js";
export * from "./io/CjsBlueResOutputMemory.js";
export * from "./services/BlueFileUtil.js";
export * from "./services/BluePaths.js";
export * from "./interfaces/IBlueStream.js";
export * from "./interfaces/IBlueMemStream.js";
export * from "./io/MemStream.js";
export * from "./interfaces/IBlueCallbackMan.js";
export * from "./services/BlueCallbackMan.js";
export * from "./services/BlueCallbackManTicker.js";
export * from "./interfaces/IBlueThreadMonitor.js";
export * from "./services/BlueThreadMonitor.js";
export * from "./services/ScopedThreadStatus.js";
export * from "./worker/BlueCallbackManWorker.js";
// The resource manager core: Carbon's BlueResMan, BlueAsyncRes and MotherLode
// live in Blue, and so does ours. Formats and concrete resources stay in
// resource and register with it.
export * from "./resman/CjsLoadingObject.js";
export * from "./resman/MotherLode.js";
export * from "./worker/CjsResManMainThreadLoader.js";
export * from "./worker/CjsResManWorkerLoader.js";
export * from "./resman/BlueResMan.js";
export * from "./interfaces/IBluePaths.js";
export * from "#exposure/interfaces/IBlueClasses";
export * from "#exposure/BlueClasses";
export { ClassInfo } from "#exposure/ClassInfo";
export { VarEntry } from "#exposure/VarEntry";
export { BlueVariable } from "#exposure/BlueVariable";
export { BlueMemberIterator } from "#exposure/BlueMemberIterator";
export { BlueWeakHelper } from "#exposure/BlueWeakHelper";
export { BlueWeakRef } from "#exposure/BlueWeakRef";
export { BlueWrapper } from "#exposure/BlueWrapper";
export { SliceList } from "#exposure/SliceList";
export { IBlueRtti } from "#exposure/interfaces/IBlueRtti";
export { BlueRttiValue } from "#exposure/BlueRttiValue";
export { BlueRttiType } from "#exposure/BlueRttiType";
export * from "#exposure/interfaces/ICopier";
export * from "#exposure/interfaces/ICopierCustomAssignment";
export * from "#exposure/interfaces/ICustomPersist";
export * from "#exposure/Copier";
export { CjsBlue } from "./services/CjsBlue.js";
export { CjsSettings } from "./services/CjsSettings.js";
export { blue } from "./blue.js";
export { CjsBlueEnumRegistry, EnumRegistrationType } from "#enums/CjsBlueEnumRegistry";
// The values engine: Blue's dictionary reader and a writer modelled on YamlWriter.
export * from "./interfaces/IBlueObjectMetadata.js";
export * from "./services/BlueObjectMetadata.js";
export * from "./format/IRootReader.js";
export * from "./format/IRootReaderException.js";
export * from "./format/InvalidAttributeException.js";
export { IRootReaderBase } from "./format/IRootReaderBase.js";
export * from "./formats/graph/DictReader.js";
export * from "./formats/graph/GraphReader.js";
export * from "./formats/graph/GraphWriter.js";
export * from "./format/IRootWriter.js";
export * from "./formats/yaml/YamlWriter.js";
export * from "./formats/black/BlackWriter.js";
export * from "./formats/yaml/YamlReader.js";

export { CjsBlueScenes } from "#exposure/CjsBlueScenes";

export * from "./interfaces/ITriObserverLocal.js";

// Composition owns the concrete manager dependency. The holder module imports
// no manager or resource implementation, so resources and MotherLode can use
// its live references without an import cycle or deferred constructor lookup.
import { blue } from "./blue.js";
import { BlueResMan } from "./resman/BlueResMan.js";
import { BeCallbackMan } from "./services/BlueCallbackMan.js";
blue.resMan = new BlueResMan();
blue.callbackMan = BeCallbackMan;

// resMan's settings are members of the one manager, as Carbon's are: no decorator fits an instance, so each is one
// registerSetting. A member that applies a change has a setter that applies it when written.
import { registerSetting, SettingCategory } from "#exposure/meta";
for (const [ name, key ] of [
  [ "resManMaxAllowedInPrepareQueue", "maxAllowedInPrepareQueue" ],
  [ "resManUrgentResourceLoads", "urgentResourceLoads" ],
  [ "resManMaxConcurrentLoads", "maxConcurrentLoads" ],
  [ "resManCacheSize", "cacheSize" ],
  [ "resManLoadObjectCacheSize", "loadObjectCacheSize" ],
  [ "resManFailedResourceTime", "failedResourceTime" ],
  [ "resManUseWorkerLoading", "useWorkerLoading" ]
]) registerSetting(blue.resMan, key, { name, category: SettingCategory.RESOURCES }, false);

// The lower exposure manager receives its dependencies; it never imports the holder or services.
import { CjsBlueDesMan } from "#exposure/CjsBlueDesMan";
import { CjsBlueTraversal } from "./services/CjsBlueTraversal.js";
import { CjsBlueScheduler } from "./services/CjsBlueScheduler.js";
import { BeObjectMetadata } from "./services/BlueObjectMetadata.js";
blue.traversal = new CjsBlueTraversal();
blue.scheduler = new CjsBlueScheduler();
blue.desMan = new CjsBlueDesMan();
blue.classes.graph.desMan = blue.desMan;
blue.classes.graph.traversal = blue.traversal;
blue.classes.graph.metadata = BeObjectMetadata;
blue.scheduler.traversal = blue.traversal;

// The desMan's pass time is the scheduler's to set: a goal, not a rule. Carbon's default is 1 ms (BlueClasses.cpp:241).
registerSetting(blue.scheduler.AddManager(blue.desMan, "maxTimeForPendingDeletes", 1, 1), "slice",
  { name: "desManMaxTimeForPendingDeletes", category: SettingCategory.RESOURCES }, false);

// The desMan's claims rounds start when its oldest waiting entry reaches the wait, or the count reaches the limit; the
// scheduler applies both as given. The count is Carbon's backlog limit, past which its pass budget stops applying
// (10000, BlueClasses.cpp:242); the wait, 5 s, is ours.
const desManClaims = blue.scheduler.AddClaims(blue.desMan, 5000, 10000);
registerSetting(desManClaims, "maxWait", { name: "desManClaimsMaxWait", category: SettingCategory.RESOURCES }, false);
registerSetting(desManClaims, "maxWaiting", { name: "desManClaimsMaxWaiting", category: SettingCategory.RESOURCES }, false);

// RecordUse charges resMan's first slice, the main queue. Each LoadObject reader has its own yield interval.
// Carbon defaults both to 5 ms (BlueResMan.cpp:73,78). The scheduler writes them in seconds at frame start.
registerSetting(blue.scheduler.AddManager(blue.resMan, "_scheduledMainThreadTimeSlice", 5, 1000), "slice",
  { name: "resManMainThreadTimeSlice", category: SettingCategory.RESOURCES }, false);
registerSetting(blue.scheduler.AddManager(blue.resMan, "_loadObjectTimeSlice", 5, 1000), "slice",
  { name: "resManLoadObjectTimeSlice", category: SettingCategory.RESOURCES }, false);

// resMan's byte caches housekeep each frame, as Carbon's MotherLode does on its own tick (MotherLode.cpp:320-323), and
// its file watch runs each frame. Its inactivity sweep runs every resManPurgeInterval milliseconds of its purge clock.
blue.scheduler.AddJob(blue.resMan, "HousekeepCaches");
blue.scheduler.AddJob(blue.resMan, "UpdateWatched");
registerSetting(blue.scheduler.AddPurge(blue.resMan, 1000), "interval",
  { name: "resManPurgeInterval", category: SettingCategory.RESOURCES }, false);

// resMan's job: the keep-alive walk over the scenes, drawn or not, each pass spread over half the purge window and the
// next begun only when that has run. Its slice, the most it may take in a frame, is the scheduler's setting.
registerSetting(blue.scheduler.AddWalk(blue.traversal.keepAlivePlan, blue.scenes, 1,
  blue.resMan.autoPurgeMaxIdleMilliseconds / 2, "keepAlive"), "slice",
{ name: "resManKeepAliveSlice", category: SettingCategory.RESOURCES }, false);
export * from "./interfaces/Tr2DebugColor.js";
export * from "./interfaces/Tr2DebugObjectReference.js";
export * from "./interfaces/ITr2DebugRenderer2.js";
export * from "./interfaces/ITr2DebugRenderable.js";
