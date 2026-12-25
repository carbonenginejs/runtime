import { meta } from "#schema";
import { getRegisteredClassName } from "#exposure/className";
import { BeClasses, getRegisteredConstructor } from "#exposure/registry";
import { BlueClasses } from "#exposure/BlueClasses";
import { BlueStructureList } from "#exposure/BlueStructureList";
import { IBlueStructureList } from "#exposure/interfaces/IBlueStructureList";
import { GRAPH_METADATA_KEY } from "#exposure/graphTraits";
import { EveSOF } from "./EveSOF.js";
import { EveSOFDNA } from "./EveSOFDNA.js";
import { EveSOFDataMgr } from "./EveSOFDataMgr.js";
import { TriBatchType } from "#consts/graphics";
import { EveSOFDataArea } from "./shared/EveSOFDataArea.js";
import { EveSOFDataParameter } from "./shared/EveSOFDataParameter.js";
import { EveSOFDataTexture } from "./shared/EveSOFDataTexture.js";
import { EveSOFDataHull } from "./hull/EveSOFDataHull.js";
import { EveSOFDataHullDecalSetItem } from "./hull/EveSOFDataHullDecalSetItem.js";
import { SofValuesBuilder } from "./SofValuesBuilder.js";

// The one placement a root's attachments take (EveSOF.cpp:204, :259).
const IDENTITY_MATRIX = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ];

// The DNA getters of a hull's item sets, which a faction update may change only in colour (_CanUpdateHullFaction).
const ITEM_SET_GETTERS = [ "GetHullSpriteSets", "GetHullSpotlightSets", "GetHullPlaneSets", "GetHullSpriteLineSets", "GetHullHazeSets",
  "GetHullLightSets" ];

// The race booster values a race update writes as they are (_PlanRace).
const RACE_BOOSTER_VALUES = [ "glowScale", "glowColor", "warpGlowColor", "symHaloScale", "haloScaleX", "haloScaleY", "haloColor",
  "warpHaloColor", "lightFlickerAmplitude", "lightFlickerFrequency", "lightRadius", "lightColor", "lightWarpRadius", "lightWarpColor" ];

// The mesh area lists whose effects a pattern may bind (_PatternTargets).
const MESH_AREA_LISTS = [ "opaqueAreas", "transparentAreas", "additiveAreas", "distortionAreas" ];

/**
 * Updates a live SOF root in place for a DNA edit, or answers null so the caller rebuilds. Ours: Carbon only builds
 * from scratch. The updater finds the live objects a DNA edit reaches and gives each its values through the values
 * doors (`blue.classes.graph.SetValues`), which compare, store what differs and tell each object of its changed
 * members. Live objects and unrelated state are retained.
 *
 * A request takes the first path that applies (`UpdateFromDNA`):
 * 1. Faction: the same hull and race, SOF6 on both DNAs, an EveSpaceObject2 root with no layouts, no instanced meshes
 *    on its first hull and no extension build class, and per set the same visibility membership, logo sets and colour
 *    slots (`_CanUpdateHullFaction`). It plans the mesh, the attachment and light colours, the inherited child colours
 *    (the root's `SetInheritProperties`) and the decals, matched in Carbon's build order; a decal effect shared with a
 *    mesh area or another decal answers null. Each attachment set whose items changed calls `Rebuild` once.
 * 2. Race: an EveShip2 root the mesh path accepts, whose DNA after hull:faction:race is unchanged, so a race edit
 *    together with a command edit rebuilds (`_PlanRace`). Booster appearance comes from `EveSOF.CreateBoosterSettings`,
 *    which full construction shares, with no placements; `SetupBoosters` and locator records are left alone, and a
 *    changed booster `lightOffset` answers null. Impact effects follow the race, and of the mesh constants only
 *    `GeneralHeatGlowColor` on primary and reactor areas changes.
 * 3. Pattern, then mesh (`_CanUpdatePatterns`, `_CanUpdateMesh`): roots with no layouts, no instanced meshes on the
 *    first hull and no extension build class.
 * 4. Otherwise the full-values comparison: `BuildValuesFromDNA`, then `_CollectChanges` against the live graph.
 *    Layouts, hull-authored instanced meshes and extension roots always take it.
 * The other paths build no complete values graph and hydrate nothing; only the full-values path builds values.
 *
 * `CreateUpdateRequest` separates the edit's parts. Equal DNA still resolves current catalogue data (`refresh`), so
 * mesh constants and inserts are checked again; a different spelling of the same selection changes only `dna`.
 * `_CompatibleDNA` answers null for a parse error or different hull names. Only `respathinsert`, `material`, `mesh`
 * and `pattern` may differ besides faction and race; other commands, unknown ones included, must be equal, and a
 * `respathinsert` with more than one argument is refused.
 *
 * Mesh: constants come from `EveSOFDNA.GetMeshAreaParameter`, then the generic shader's default parameters by sorted
 * name. Matching covers every root area list, the decal batch folded into `opaqueAreas`, multi-hull index offsets
 * and generated depth areas; on a depth area an insert edit writes only the transparency texture. Insert paths
 * resolve in one `EveSOF.ModifyTextureResPaths` batch and are checked against the same targets after acquisition.
 * Pattern and pattern-material edits leave generated depth areas alone.
 *
 * Patterns: the texture and sampler names open to list edits come from both selections, resolved against current
 * data, and only the root's masks and mesh effects own them. Removing a pattern restores the hull's or the shader's
 * default texture for a name and removes a name with neither. A newly shared texture anchor answers null rather than
 * splitting into two parameters. The PPT option follows the requested layer count, disabled projections included.
 * Texture paths the edit does not touch are never probed for existence.
 *
 * Host state: the texture destinations of the root's external parameters (banner images) belong to the host and are
 * never cleared or reloaded. The full-values path leaves them as they are and answers null for a plan that deletes
 * one; the targeted paths answer null for a plan that changes one. In the full-values path a typed record's `dna`
 * member is written with the edit, on children as well as the root; every path writes the root's `dna` last.
 *
 * Use one updater per factory or consumer scope: a newer request for the same root supersedes the older one, which
 * answers false. `isCurrent` returning false cancels; throwing rejects.
 */
@meta.define("CjsSOFUpdater")
export class CjsSOFUpdater
{
  /** The caller's factory, including its catalog, resource resolvers and options. */
  _sof = null;

  /** Latest request per live root; pending work must not keep retired roots indexed. */
  _updates = new WeakMap();

  /**
   * Borrows the factory used to build the live objects.
   * @param {EveSOF} sof Standard factory with the same build configuration.
   */
  constructor(sof)
  {
    if (!BeClasses.DynamicCast(sof, EveSOF)) throw new TypeError("CjsSOFUpdater requires an EveSOF factory.");
    this._sof = sof;
  }

  /**
   * Applies a supported DNA edit after validating its affected targets.
   * Each target is given its values through `SetValues`, which tells it of
   * its changed members once. Build errors reject without applying edits.
   * Superseded requests return false. Application errors propagate; arbitrary
   * consumer notification side effects cannot be rolled back transactionally.
   * A caller that wants the changes compares the root's values before and after.
   * @param {object} object A live, schema-registered SOF root with its original DNA.
   * @param {string} newDna Requested DNA.
   * @param {object} [options] The original build options, including layout seed/time.
   * @param {Function} [isCurrent] Host selection/lifetime guard, checked before writes.
   * @returns {Promise<boolean|null>} True when a member changed, false for no
   * changes or superseded work, null when the caller must rebuild.
   */
  async UpdateFromDNA(object, newDna, options = {}, isCurrent = () => true)
  {
    if (!isCurrent()) return false;
    if (!object || typeof object.dna !== "string" || typeof newDna !== "string") return null;
    const request = {};
    this._updates.set(object, request);
    const originalDna = object.dna;
    const oldSelection = await this._sof.CreateDna(originalDna, options);
    const newSelection = await this._sof.CreateDna(newDna, options);
    if (!isCurrent() || this._updates.get(object) !== request || object.dna !== originalDna) return false;
    if (!this._CompatibleDNA(oldSelection, newSelection)) return null;

    const update = this.CreateUpdateRequest(oldSelection, newSelection);
    const current = () => isCurrent() && this._updates.get(object) === request && object.dna === originalDna;
    if (update.faction)
    {
      if (!this._CanUpdateHullFaction(object, oldSelection, update)) return null;
      const prepared = await this._PrepareMeshUpdate(object, oldSelection, update, options, current, true);
      if (!prepared) return prepared;
      if (!current()) return false;
      // Recheck source membership after acquisition, then plan every affected
      // family before the shared apply stage can change the live object.
      if (!this._CanUpdateHullFaction(object, oldSelection, update)) return null;
      const plan = this._PlanPreparedMesh(object, update, prepared);
      if (!plan || !this._PlanFactionAppearance(object, update, plan)
        || !this._PlanFactionDecals(object, update, plan)) return null;
      return this._ApplyPlan(object, update, plan, current);
    }
    if (update.race)
    {
      const plan = this._PlanRace(object, oldSelection, update);
      return plan ? this._ApplyPlan(object, update, plan, current) : null;
    }

    const patterns = this._CanUpdatePatterns(oldSelection, newSelection);
    if (patterns || this._CanUpdateMesh(oldSelection, newSelection))
    {
      const prepared = await this._PrepareMeshUpdate(object, oldSelection, update, options, current, patterns);
      if (!prepared) return prepared;
      if (!current()) return false;
      // Do not await between final target validation and application. Another
      // editor operation may replace a mesh without changing the root DNA.
      const plan = this._PlanPreparedMesh(object, update, prepared);
      return plan ? this._ApplyPlan(object, update, plan, current) : null;
    }

    // The rebuild repeats the object's scrambled layouts with the time its build kept (EveSOF.SetupLayout).
    const layoutTime = this._sof.GetLayoutTime(object);
    const values = await this._sof.BuildValuesFromDNA(newDna,
      layoutTime === null ? options : { ...options, layoutTime });
    if (!isCurrent() || this._updates.get(object) !== request || object.dna !== originalDna) return false;
    if (!values) return null;
    const anchors = new Map();
    if (!this._IndexValues(values, anchors, new WeakSet())) return null;
    const changes = [];
    const patternTargets = this._PatternTargets(object, oldSelection, newSelection);
    if (!this._CollectChanges(object, values, anchors, new WeakMap(), new WeakMap(), changes, false, patternTargets)) return null;

    // SOF creates banner ImageMap slots empty and exposes them through external
    // parameters. Their paths belong to the host; do not remove or reload them.
    const externalTextures = new Set((object.externalParameters ?? [])
      .filter(parameter => getRegisteredClassName(parameter.constructor) === "Tr2ExternalParameter"
        && parameter.destinationAttribute === "resourcePath")
      .map(parameter => parameter.destinationObject));
    for (let i = 0; i < changes.length; i++)
    {
      const change = changes[i];
      const resources = change.values.resources;
      if (resources && resources.some(value => value._delete && change.object.resources.some(texture =>
        externalTextures.has(texture) && texture.GetGuid() === value._guid))) return null;
    }

    // Children are visited before their owner; publish the root DNA last.
    let changed = false;
    for (let i = 0; i < changes.length; i++)
    {
      const change = changes[i];
      if (!externalTextures.has(change.object) && CjsSOFUpdater._SetValues(change)) changed = true;
    }
    this._sof.KeepLayoutTime(values, object);
    return changed;
  }

  /**
   * Separates complete target DNA from the components changed by a DNA edit.
   * This is our incremental update contract, not a source-definition event.
   * The prepared resolver retains all commands and race context even when their
   * flags are false. In particular an absent insert command, explicit "none"
   * and a named insert remain distinct; no input value means "skip this component".
   * @param {EveSOFDNA} before Previous DNA resolved against the current catalog.
   * @param {EveSOFDNA} after Complete requested DNA resolved against that catalog.
   * @returns {object} Target resolver and change flags for reusable update stages.
   */
  CreateUpdateRequest(before, after)
  {
    const args = (dna, command) => dna.GetDnaCommandArgs(command);
    const changed = command => !areEquivalent(args(before, command), args(after, command));
    const previousPattern = args(before, EveSOFDNA.DnaCommand.CMD_PATTERN);
    const nextPattern = args(after, EveSOFDNA.DnaCommand.CMD_PATTERN);
    const update = {
      dna: after,
      hull: !areEquivalent(before.hullNames, after.hullNames),
      faction: before.GetFactionName() !== after.GetFactionName(),
      race: before.GetRaceName() !== after.GetRaceName(),
      materials: changed(EveSOFDNA.DnaCommand.CMD_MATERIAL),
      respathinsert: changed(EveSOFDNA.DnaCommand.CMD_RESPATHINSERT),
      pattern: getPatternName(previousPattern) !== getPatternName(nextPattern),
      patternMaterials: !areEquivalent(previousPattern !== null ? previousPattern.slice(1) : null, nextPattern !== null ? nextPattern.slice(1) : null),
      refresh: false
    };
    // Equal DNA is still a request to resolve current data, not proof that
    // the existing object was built from today's catalog values.
    update.refresh = !update.hull && !update.faction && !update.race
      && !update.materials && !update.respathinsert && !update.pattern && !update.patternMaterials;
    return update;
  }

  /**
   * Expands changed DNA components into work owned by the mesh stage.
   * Faction reconciliation uses these same calculations. Selecting a different
   * hull intentionally requires a full rebuild, never incremental reconciliation.
   * @param {object} update Complete target DNA and component change flags.
   * @returns {object} Mesh calculations required by this request.
   */
  _GetMeshStages(update)
  {
    const inherited = update.hull || update.faction || update.refresh;
    return {
      materials: inherited || update.materials || update.pattern || update.patternMaterials,
      textures: inherited || update.respathinsert,
      depthMaterials: inherited || update.materials,
      raceOnly: false
    };
  }

  /**
   * Checks compatible SOF6 faction appearance on an
   * unchanged ordinary hull. Membership is compared per source set/item, since
   * two different visible sets can have identical emitted counts and classes.
   * Hull/race changes and membership changes still require host replacement.
   * @param {object} object Live root.
   * @param {EveSOFDNA} before Current-data interpretation of its previous DNA.
   * @param {object} update Complete target DNA and change flags.
   * @returns {boolean} Whether appearance-only reconciliation is supported.
   */
  _CanUpdateHullFaction(object, before, update)
  {
    const after = update.dna;
    if (update.hull || update.race || !before.UsingSof6() || !after.UsingSof6()
      || !BeClasses.DynamicCast(object, getRegisteredConstructor("EveSpaceObject2"))
      || before.GetLayoutCount() || after.GetLayoutCount()
      || before.hullDatas[0].instancedMeshes.length || after.hullDatas[0].instancedMeshes.length
      || after.GetBuildClass() === EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION) return false;
    const visibility = group => before.IsInVisibilityData(group) === after.IsInVisibilityData(group);
    const oldColors = before.GetColorSet(), colors = after.GetColorSet();
    for (let hull = 0; hull < after.GetMultiHullCount(); hull++)
    {
      for (let m = 0; m < ITEM_SET_GETTERS.length; m++)
      {
        const method = ITEM_SET_GETTERS[m];
        const itemSets = after[method](hull);
        for (let i = 0; i < itemSets.length; i++)
        {
          const set = itemSets[i];
          const group = EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup);
          if (!visibility(group)) return false;
          if (!after.IsInVisibilityData(group)) continue;
          for (let j = 0; j < set.items.length; j++)
          {
            const item = set.items[j];
            const slot = method === "GetHullLightSets" ? item.lightColor : item.colorType;
            if (Boolean(oldColors[slot]) !== Boolean(colors[slot])) return false;
          }
        }
      }
      const bannerSets = after.GetHullBannerSets(hull);
      for (let i = 0; i < bannerSets.length; i++)
      {
        const set = bannerSets[i];
        if (!visibility(set.visibilityGroup)) return false;
      }
      const decalSets = after.GetHullDecalSets(hull);
      for (let i = 0; i < decalSets.length; i++)
      {
        const set = decalSets[i];
        const group = EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup);
        if (!visibility(group)) return false;
        if (!after.IsInVisibilityData(group)) continue;
        for (let j = 0; j < set.items.length; j++)
        {
          const item = set.items[j];
          if (Number(item.usage) === EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO
            && before.HasLogoSet(item.logoType) !== after.HasLogoSet(item.logoType)) return false;
        }
      }
    }
    const childSets = after.GetHullChildSets();
    for (let i = 0; i < childSets.length; i++)
    {
      const set = childSets[i];
      if (!visibility(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) return false;
    }
    return true;
  }

  /**
   * Plans SOF6 attachment/light colours from the standard appearance stage.
   * Only whitelisted colours are copied, never placement, blink state, packed
   * effects or banner content. Each changed set is rebuilt once after writes.
   * Placement checks reject ambiguous reordered/edited items until those lists
   * have persistent source associations; they are never silently reassigned.
   * @param {object} object Live root.
   * @param {object} update Complete requested DNA and change flags.
   * @param {object} plan Mesh plan to extend before any live writes.
   * @returns {boolean} Whether every appearance target was matched.
   */
  _PlanFactionAppearance(object, update, plan)
  {
    const document = new SofValuesBuilder(), fields = { attachments: [], lights: [], externalParameters: [] };
    this._sof.SetupAttachments(fields, update.dna, [ IDENTITY_MATRIX ], EveSOFDataHull.BuildFilter.STANDALONE);
    document.AddRoot("default", document.AddNode(getRegisteredClassName(object.constructor), fields));
    const desired = document.ToValues(), anchors = new Map();
    if (!this._IndexValues(desired, anchors, new WeakSet())) return false;
    const resolve = value => value && Object.hasOwn(value, "_ref") ? anchors.get(value._ref) ?? null : value;
    const families = {
      EveSpriteSet: ["sprites", ["color"]],
      EveSpotlightSet: ["spotlightItems", ["coneColor", "flareColor", "spriteColor"]],
      EvePlaneSet: ["planes", ["color"]],
      EveSpriteLineSet: ["spriteLines", ["color"]],
      EveHazeSet: ["hazes", ["color"]]
    };
    const targets = new Map();
    const color = (live, key, value) =>
    {
      if (!live || !value || value.length !== 4 || live[key].length !== 4 || !Array.from(value).every(Number.isFinite)) return false;
      let values = targets.get(live);
      if (!values) { values = {}; targets.set(live, values); }
      if (Object.hasOwn(values, key) && !areEquivalent(Array.from(values[key]), Array.from(value))) return false;
      values[key] = value;
      return true;
    };
    const placementKeys = ["position", "position1", "position2", "rotation", "scaling", "transform", "boneIndex", "index"];
    // Placement is compared as stored: float32, element by element.
    const stored = value => typeof value === "number" ? Math.fround(value)
      : ArrayBuffer.isView(value) || Array.isArray(value) ? Array.from(value, stored) : value;
    const signature = (value, live) => JSON.stringify([value._type,
      ...placementKeys.map(key => !Object.hasOwn(value, key) || !live ? null : stored(value[key]))]);
    const matches = (live, value) =>
    {
      if (!value || !BeClasses.DynamicCast(live, getRegisteredConstructor(value._type))) return false;
      for (let i = 0; i < placementKeys.length; i++)
      {
        const key = placementKeys[i];
        if (Object.hasOwn(value, key) && !areEquivalent(stored(live[key]), stored(value[key]))) return false;
      }
      return true;
    };
    if (object.attachments.length !== desired.attachments.length || object.lights.length !== desired.lights.length) return false;
    const owners = new Map();
    const setSignatures = new Set();
    for (let index = 0; index < desired.attachments.length; index++)
    {
      const live = object.attachments[index], value = resolve(desired.attachments[index]);
      if (!value || !BeClasses.DynamicCast(live, getRegisteredConstructor(value._type))) return false;
      // Banners derive their images and light colours from external content.
      if (value._type === "EveBannerSet")
      {
        if (live.key !== value.key || live.banners.length !== value.banners.length || live.lights.length !== value.lights.length) return false;
        continue;
      }
      const family = families[value._type];
      if (!family) return false;
      const [key, colors] = family;
      if (live[key].length !== value[key].length || live.lights.length !== value.lights.length) return false;
      const signatures = value[key].map((item, index) => signature(resolve(item), live[key][index]));
      const setSignature = JSON.stringify([value._type, signatures]);
      // Until source associations exist, co-located equal-shaped source items
      // cannot prove their identity after an editor reorder. Fall back safely.
      if (new Set(signatures).size !== signatures.length || setSignatures.has(setSignature)) return false;
      setSignatures.add(setSignature);
      const lights = value.lights.map(item => resolve(item));
      const lightSignatures = lights.map((item, index) => JSON.stringify([
        signature(item, live.lights[index]), signature(item.lightData, live.lights[index].lightData)]));
      if (new Set(lightSignatures).size !== lightSignatures.length) return false;
      for (let item = 0; item < value[key].length; item++)
      {
        const target = live[key][item], source = resolve(value[key][item]);
        if (!matches(target, source)) return false;
        if (owners.has(target) && owners.get(target) !== live) return false;
        owners.set(target, live);
        for (let i = 0; i < colors.length; i++)
        {
          const name = colors[i];
          if (!color(target, name, source[name])) return false;
        }
      }
      for (let item = 0; item < value.lights.length; item++)
      {
        const target = live.lights[item], source = resolve(value.lights[item]);
        if (!matches(target, source) || !matches(target.lightData, { _type: "LightData", ...source.lightData })
          || !color(target.lightData, "color", source.lightData.color)) return false;
      }
    }
    const lightSignatures = desired.lights.map((value, index) => signature(resolve(value), object.lights[index]));
    if (new Set(lightSignatures).size !== lightSignatures.length) return false;
    for (let index = 0; index < desired.lights.length; index++)
    {
      const live = object.lights[index], value = resolve(desired.lights[index]);
      if (!matches(live, value) || !color(live, "color", value.color)) return false;
    }
    // A set is rebuilt once after its items change (Rebuild, EveSpriteSet_Blue.cpp:49).
    for (const [target, values] of targets) plan.changes.push({ object: target, values, owner: owners.get(target) ?? null });
    if (!BeClasses.DynamicCast(object.inheritProperties, getRegisteredConstructor("EveChildInheritProperties"))) return false;
    const current = object.inheritProperties.GetProperties();
    const colors = current.map((value, index) => Float32Array.from(update.dna.GetColorSet()[index] ?? [0, 0, 0, 0]));
    if (!areEquivalent(current, colors)) plan.inheritColors = colors;
    return true;
  }

  /**
   * Plans faction-owned decal glow and logo textures while preserving authored
   * placement and runtime counters. Item, shader-default and inherited parent
   * textures take precedence over logos exactly as in standard construction.
   * @param {object} object Live root whose decal source membership is unchanged.
   * @param {object} update Complete target DNA and component change flags.
   * @param {object} plan Validated mesh plan with resolved insert requests.
   * @returns {boolean} Whether named effect fields and shared destinations agree.
   */
  _PlanFactionDecals(object, update, plan)
  {
    const dna = update.dna, usage = EveSOFDataHullDecalSetItem.Usage;
    const shaders = ["decalv5.fx", "decalcounterv5.fx", "decalholev5.fx", "decalcylindricv5.fx", "decalglowcylindricv5.fx", "decalglowv5.fx", "decalv5.fx"];
    const requests = new Map([...(plan.resolvedTextures ?? []), ...(plan.desiredTextures ?? [])]);
    const external = new Set((object.externalParameters ?? []).map(value => value.destinationObject));
    const effects = new Set(["opaqueAreas", "transparentAreas", "additiveAreas", "distortionAreas", "depthAreas"]
      .flatMap(key => object.mesh[key].map(area => area.effect)));
    let index = 0;
    for (let hull = 0; hull < dna.GetMultiHullCount(); hull++)
    {
      const decalSets = dna.GetHullDecalSets(hull);
      for (let i = 0; i < decalSets.length; i++)
      {
        const set = decalSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        for (let j = 0; j < set.items.length; j++)
        {
          const item = set.items[j];
          const kind = Number(item.usage), shaderName = shaders[kind];
          if (!shaderName || (kind === usage.USAGE_LOGO && !dna.HasLogoSet(item.logoType))) continue;
          // Decal membership is unchanged (_CanUpdateHullFaction), so the live decals are in Carbon's build order.
          const decal = object.decals[index++];
          if (decal === undefined) return false;
          const effect = decal.decalEffect;
          if (!BeClasses.DynamicCast(effect, getRegisteredConstructor("Tr2Effect")) || effects.has(effect)) return false;
          effects.add(effect);
          if (kind !== usage.USAGE_STANDARD && kind !== usage.USAGE_LOGO)
          {
            const glow = dna.GetColorSet()[item.glowColorType]
              ?? EveSOFDataParameter.getMapByName(item.parameters).get("DecalGlowColor") ?? null;
            const desired = glow ? [{ name: "DecalGlowColor", value: Array.from(glow) }] : [];
            const values = {};
            if (!this._CollectConstants(effect.constParameters, effect.constParameters.filter(value => value.name === "DecalGlowColor"), desired, values)) return false;
            if (Object.keys(values).length) plan.changes.push({ object: effect, values });
          }
          const shader = dna.GetGenericDecalShaderData(shaderName), wanted = new Map(), logoNames = new Set();
          const itemTextures = EveSOFDataTexture.getMapByName(item.textures);
          for (const [name, value] of itemTextures) wanted.set(name, value.resFilePath);
          for (const [name, value] of shader !== null ? shader.defaultTextures : []) if (!wanted.has(name)) wanted.set(name, value.resFilePath);
          if (item.meshIndex !== -1)
          {
            const parentTextures = shader !== null ? shader.parentTextures : [];
            for (let k = 0; k < parentTextures.length; k++)
            {
              const name = parentTextures[k];
              if (wanted.has(name)) continue;
              const path = dna.GetHullTextureWithMeshIndex(name, item.meshIndex, hull);
              if (path !== null) wanted.set(name, path);
            }
          }
          if (kind === usage.USAGE_LOGO)
            for (const [name, value] of dna.GetLogo(item.logoType).textures)
              if (!wanted.has(name)) { wanted.set(name, value.resFilePath); logoNames.add(name); }
          if (effect.resources.length !== wanted.size || new Set(effect.resources.map(value => value.name)).size !== wanted.size) return false;
          for (let k = 0; k < effect.resources.length; k++)
          {
            const texture = effect.resources[k];
            if (!BeClasses.DynamicCast(texture, getRegisteredConstructor("TriTextureParameter")) || !wanted.has(texture.name)) return false;
            const path = logoNames.has(texture.name) ? wanted.get(texture.name)
              : (plan.resolvedTextures ? plan.resolvedTextures.get(texture) : undefined) ?? texture.resourcePath;
            if (requests.has(texture) && requests.get(texture) !== path) return false;
            requests.set(texture, path);
            if (texture.resourcePath === path) continue;
            if (external.has(texture)) return false;
            const existing = plan.changes.find(change => change.object === texture);
            if (existing && existing.values.resourcePath !== path) return false;
            if (!existing) plan.changes.push({ object: texture, values: { resourcePath: path } });
          }
        }
      }
    }
    return index === object.decals.length;
  }

  /**
   * Plans ordinary ship race settings without building a complete ship graph.
   * Only booster settings/effects, damage effects and mesh heat colours change;
   * hull placements, animation, trail history and impact state remain live.
   * @param {object} object Live ship.
   * @param {EveSOFDNA} before Previous selection.
   * @param {object} update Complete target DNA and component change flags.
   * @returns {object|null} Unapplied validated plan, or fallback.
   */
  _PlanRace(object, before, update)
  {
    const after = update.dna;
    if (!BeClasses.DynamicCast(object, getRegisteredConstructor("EveShip2")) || !this._CanUpdateMesh(before, after)
      || before.GetDnaString().split(":").slice(3).join(":") !== after.GetDnaString().split(":").slice(3).join(":")) return null;
    const plan = this._PlanMesh(object, update,
      { materials: true, textures: false, depthMaterials: true, raceOnly: true });
    if (!plan) return null;
    const document = new SofValuesBuilder(), fields = { locators: [], locatorSets: [] };
    if (object.boosters)
    {
      const race = after.GetRaceBoosterData();
      if (!race) return null;
      fields.boosters = {
        _type: "EveBoosterSet2",
        ...this._sof.CreateBoosterSettings(race, Boolean(object.boosters.trails))
      };
    }
    this._sof.SetupImpactEffects(fields, after, new Map());
    document.AddRoot("default", document.AddNode(getRegisteredClassName(object.constructor), fields));
    const desired = document.ToValues(), anchors = new Map();
    if (!this._IndexValues(desired, anchors, new WeakSet())) return null;
    const visited = new WeakMap(), owners = new WeakMap();
    const collect = (live, value) =>
    {
      if (value && value._ref !== undefined) value = anchors.get(value._ref);
      if (value && (!BeClasses.DynamicCast(live, getRegisteredConstructor("Tr2Effect")) || live.effectFilePath !== value.effectFilePath)) return false;
      return this._CollectChanges(live, value ?? null, anchors, visited, owners, plan.changes);
    };
    const boosters = desired.boosters;
    if (Boolean(boosters) !== Boolean(object.boosters)) return null;
    if (boosters)
    {
      const live = object.boosters;
      if (!BeClasses.DynamicCast(live, getRegisteredConstructor("EveBoosterSet2"))) return null;
      // This is a race light offset, not a hull booster/locator position.
      // It is cached by initialization; until it has a non-destructive refresh,
      // a different value requires fallback. Never rebuild hull placements here.
      if (Math.fround(boosters.lightOffset) !== live.lightOffset) return null;
      const values = {};
      for (let i = 0; i < RACE_BOOSTER_VALUES.length; i++) values[RACE_BOOSTER_VALUES[i]] = boosters[RACE_BOOSTER_VALUES[i]];
      if (!collect(live.effect, boosters.effect) || !collect(live.effectFar, boosters.effectFar)) return null;
      if (Boolean(live.trails) !== Boolean(boosters.trails)) return null;
      if (boosters.trails && !collect(live.trails.effect, boosters.trails.effect)) return null;
      plan.changes.push({ object: live, values });
    }
    const impact = desired.impactOverlay, liveImpact = object.impactOverlay;
    if (Boolean(impact) !== Boolean(liveImpact)) return null;
    if (impact)
    {
      if (!BeClasses.DynamicCast(liveImpact, getRegisteredConstructor("EveImpactOverlay"))
        || !collect(liveImpact.armorDamageShader, impact.armorDamageShader)) return null;
      if (Boolean(liveImpact.mesh) !== Boolean(impact.mesh)) return null;
      if (impact.mesh)
      {
        if (liveImpact.mesh.additiveAreas.length !== 1 || impact.mesh.additiveAreas.length !== 1
          || !collect(liveImpact.mesh.additiveAreas[0].effect, impact.mesh.additiveAreas[0].effect)) return null;
      }
    }
    return plan;
  }

  /**
   * Restricts list edits to ordinary root masks and root mesh pattern bindings.
   * Layouts and instanced attachments retain strict topology matching.
   * @param {object} object Live root.
   * @param {EveSOFDNA} before Previous selection resolved against current data.
   * @param {EveSOFDNA} after Requested selection.
   * @returns {object|null} Eligible owners and pattern texture names.
   */
  _PatternTargets(object, before, after)
  {
    if ((before.GetFactionName() === after.GetFactionName()
      && JSON.stringify(before.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN))
        === JSON.stringify(after.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN)))
      || before.GetLayoutCount() || after.GetLayoutCount()
      || before.hullDatas[0].instancedMeshes.length || after.hullDatas[0].instancedMeshes.length
      || after.GetBuildClass() === EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION) return null;
    const textures = new Set(), samplers = new Set(), effects = new Set();
    const dnas = [before, after];
    for (let i = 0; i < dnas.length; i++)
    {
      const dna = dnas[i];
      const application = dna.GetPatternApplicationData();
      for (let index = 0; index < dna.GetPatternLayerCount(); index++)
      {
        const layer = dna.GetPatternLayerData(application, index);
        if (layer !== null)
        {
          textures.add(layer.textureName);
          samplers.add(`${layer.textureName}Sampler`);
        }
      }
    }
    if (object.mesh !== null)
    {
      for (let i = 0; i < MESH_AREA_LISTS.length; i++)
      {
        const areas = object.mesh[MESH_AREA_LISTS[i]];
        for (let j = 0; j < areas.length; j++) if (areas[j].effect) effects.add(areas[j].effect);
      }
    }
    return { root: object, effects, textures, samplers };
  }

  /**
   * Limits direct mesh matching to ordinary hulls with unchanged projections.
   * Layout/shared and authored instanced meshes need separate source bindings;
   * keep the established values comparison for those graphs, and for extension roots, until then.
   * @param {EveSOFDNA} before Previous selection.
   * @param {EveSOFDNA} after Current selection.
   * @returns {boolean} Whether only root mesh and decal targets are needed.
   */
  _CanUpdateMesh(before, after)
  {
    // An absent command inherits the default pattern; an explicit empty name
    // disables it. Those selections can have different masks/resources.
    const pattern = dna => getPatternName(dna.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN));
    return pattern(before) === pattern(after)
      && !after.GetLayoutCount() && !before.GetLayoutCount()
      && !after.hullDatas[0].instancedMeshes.length && !before.hullDatas[0].instancedMeshes.length
      && after.GetBuildClass() !== EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION;
  }

  /**
   * Selects the direct projection path for ordinary hulls.
   * Combined insert edits share resolved hull paths with the binding planner.
   * This does not alter the material-only path's query footprint.
   * @param {EveSOFDNA} before Previous selection.
   * @param {EveSOFDNA} after Requested selection.
   * @returns {boolean} Whether ordinary pattern bindings can be planned directly.
   */
  _CanUpdatePatterns(before, after)
  {
    return !before.GetLayoutCount() && !after.GetLayoutCount()
      && !before.hullDatas[0].instancedMeshes.length && !after.hullDatas[0].instancedMeshes.length
      && after.GetBuildClass() !== EveSOFDataHull.BuildClass.BUILDCLASS_EXTENSION
      && getPatternName(before.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN))
        !== getPatternName(after.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_PATTERN));
  }

  /**
   * Acquires only the texture-path answers needed by the requested mesh work.
   * Final target planning is synchronous after this preparation completes.
   * @param {object} object Live root.
   * @param {EveSOFDNA} before Previous selection.
   * @param {object} update Complete target DNA and component change flags.
   * @param {object} options Original build options.
   * @param {Function} isCurrent Host and request guard.
   * @param {boolean} [patterns] Also calculate ordinary projection changes.
   * @returns {Promise<object|false|null>} Prepared inputs, cancellation or fallback.
   */
  async _PrepareMeshUpdate(object, before, update, options, isCurrent, patterns = false)
  {
    const after = update.dna, stages = this._GetMeshStages(update);
    const patternTargets = patterns ? this._PatternTargets(object, before, after) : null;
    // Resolve authored insert paths before comparing pattern bindings: a hull
    // texture can also own a pattern slot, or be shared with another effect.
    let initial = null, paths = [];
    if (stages.textures)
    {
      initial = this._PlanMesh(object, update, stages);
      if (!initial) return null;
      paths = initial.textures.length
        ? await this._sof.ModifyTextureResPaths(after.GetDnaString(), initial.textures.map(value => value.path), options) : [];
      if (!isCurrent()) return false;
      if (!paths || paths.length !== initial.textures.length) return null;
    }
    return { initial, paths, stages, patternTargets };
  }

  /**
   * Calculates and validates the final mesh plan after resource acquisition.
   * The caller applies it in the same synchronous continuation, so target
   * replacement cannot race the final validation through an await boundary.
   * @param {object} object Live root.
   * @param {object} update Complete target DNA and component change flags.
   * @param {object} prepared Stage scope and acquired texture-path answers.
   * @returns {object|null} Unapplied plan, or fallback for changed targets.
   */
  _PlanPreparedMesh(object, update, prepared)
  {
    const { initial, paths, stages, patternTargets } = prepared;
    const resolvedTextures = stages.textures
      ? new Map(initial.textures.map((target, index) => [target.object, paths[index]])) : null;
    const plan = this._PlanMesh(object, update, stages, patternTargets, resolvedTextures);
    if (!plan) return null;
    if (stages.textures)
    {
      if (plan.textures.length !== initial.textures.length) return null;
      for (let index = 0; index < paths.length; index++)
      {
        const target = plan.textures[index], earlier = initial.textures[index];
        if (target.object !== earlier.object || target.path !== earlier.path) return null;
        const existing = plan.changes.find(change => change.object === target.object);
        if (existing && existing.values.resourcePath !== paths[index]) return null;
        if (!existing) plan.changes.push({ object: target.object, values: { resourcePath: paths[index] } });
      }
    }
    plan.resolvedTextures = resolvedTextures;
    return plan;
  }

  /**
   * Applies a fully validated targeted plan and publishes its DNA last.
   * Reusable stages collect changes first; none owns root provenance.
   * Host cancellation is checked before any live changes. A set whose items
   * changed is rebuilt once, after every write.
   * @param {object} object Live root.
   * @param {object} update Complete target DNA and component change flags.
   * @param {object} plan Validated changes from the requested stages.
   * @param {Function} isCurrent Host and request lifetime guard.
   * @returns {boolean} Whether a member changed; false for cancellation.
   */
  _ApplyPlan(object, update, plan, isCurrent)
  {
    if (!isCurrent()) return false;
    let changed = false;
    const rebuild = new Set();
    for (let i = 0; i < plan.changes.length; i++)
    {
      const change = plan.changes[i];
      if (!CjsSOFUpdater._SetValues(change)) continue;
      changed = true;
      if (change.owner) rebuild.add(change.owner);
    }
    for (const owner of rebuild) owner.Rebuild();
    if (plan.inheritColors)
    {
      object.SetInheritProperties(plan.inheritColors);
      changed = true;
    }
    if (object.SetValues({ dna: update.dna.GetDnaString() })) changed = true;
    return changed;
  }

  /**
   * Matches only SOF mesh areas and, for inserts, their inherited decal textures.
   * Only the optional pattern branch visits masks. Controllers, boosters,
   * attachments and other unrelated live state are never traversed.
   * @param {object} object Live root.
   * @param {object} update Complete target DNA and component change flags.
   * @param {object} stages Required constants, textures, depth constants and race scope.
   * @param {object|null} [patternTargets] Eligible pattern binding owners/names.
   * @param {Map<object,string>|null} [resolvedTextures] Current insert query results by live texture.
   * @returns {object|null} Validated patches and texture targets, or fallback.
   */
  _PlanMesh(object, update, stages, patternTargets = null, resolvedTextures = null)
  {
    const dna = update.dna, { materials, textures, depthMaterials, raceOnly } = stages;
    const mesh = object.mesh;
    if (!BeClasses.DynamicCast(mesh, getRegisteredConstructor("Tr2Mesh")) || mesh.geometryResPath !== dna.GetHullGeometryResPath()) return null;
    const plan = { changes: [], textures: [] }, effects = new Map(), targets = new Map();
    const patterns = patternTargets && { ...patternTargets, resolvedTextures, processed: new Map(), records: new Map(),
      visited: new WeakMap(), owners: new WeakMap(), anchors: new Map(),
      external: new Set((object.externalParameters ?? []).filter(value => value.destinationAttribute === "resourcePath").map(value => value.destinationObject)) };
    const addTexture = (texture, path) =>
    {
      if (!BeClasses.DynamicCast(texture, getRegisteredConstructor("TriTextureParameter")) || typeof path !== "string") return false;
      if (targets.has(texture)) return targets.get(texture) === path;
      targets.set(texture, path); plan.textures.push({ object: texture, path }); return true;
    };
    const categories = [
      ["opaqueAreas", TriBatchType.TRIBATCHTYPE_OPAQUE], ["opaqueAreas", TriBatchType.TRIBATCHTYPE_DECAL],
      ["transparentAreas", TriBatchType.TRIBATCHTYPE_TRANSPARENT], ["additiveAreas", TriBatchType.TRIBATCHTYPE_ADDITIVE],
      ["distortionAreas", TriBatchType.TRIBATCHTYPE_DISTORTION]
    ];
    const positions = { opaqueAreas: 0, transparentAreas: 0, additiveAreas: 0, distortionAreas: 0 };
    // Depth areas are generated with the mesh. A pattern edit does not own
    // their constants, bindings, samplers or shader options.
    const updateDepth = depthMaterials || textures;
    if (updateDepth) positions.depthAreas = 0;
    const depthShader = updateDepth ? dna.GetGenericAreaShaderData("depthonlyv5.fx") : null;
    const match = (live, area, shader, indexOffset, depth = false) =>
    {
      if (!BeClasses.DynamicCast(live, getRegisteredConstructor("Tr2MeshArea"))) return false;
      const effect = live.effect;
      if (live.name !== area.name
        || live.index !== area.index + indexOffset || live.count !== area.count
        || !BeClasses.DynamicCast(effect, getRegisteredConstructor("Tr2Effect"))
        || effect.effectFilePath !== dna.GetCompleteShaderPath(depth && depthShader ? "depthonlyv5.fx" : area.shader)) return false;
      if (materials && (!depth || depthMaterials))
      {
        const desired = [], names = new Set();
        const includes = name => !raceOnly || (name === "GeneralHeatGlowColor"
          && (area.areaType === EveSOFDataArea.AreaType.TYPE_PRIMARY || area.areaType === EveSOFDataArea.AreaType.TYPE_REACTOR));
        if (!depth || !depthShader)
        {
          const areaParameters = EveSOFDataParameter.getMapByName(area.parameters);
          for (let i = 0; i < shader.parameters.length; i++)
          {
            const name = shader.parameters[i];
            if (!includes(name)) continue;
            const value = dna.GetMeshAreaParameter(area.areaType, name, areaParameters, area.blockedMaterials);
            if (value) { desired.push({ name, value: Array.from(value) }); names.add(name); }
          }
          const defaultParameterNames = [...shader.defaultParameters.keys()].sort();
          for (let i = 0; i < defaultParameterNames.length; i++)
          {
            const name = defaultParameterNames[i];
            if (includes(name) && !names.has(name)) desired.push({ name, value: Array.from(shader.defaultParameters.get(name)) });
          }
        }
        const signature = JSON.stringify(desired);
        if (effects.has(effect) && effects.get(effect) !== signature) return false;
        if (!effects.has(effect))
        {
          effects.set(effect, signature);
          const values = {};
          if (!this._CollectConstants(effect.constParameters, raceOnly ? effect.constParameters.filter(value => includes(value.name)) : effect.constParameters, desired, values)) return false;
          if (Object.keys(values).length) plan.changes.push({ object: effect, values });
        }
      }
      if (textures)
      {
        const names = new Set();
        for (let i = 0; i < effect.resources.length; i++)
        {
          const texture = effect.resources[i];
          if (names.has(texture.name)) return false;
          names.add(texture.name);
        }
        for (const [name, source] of EveSOFDataTexture.getMapByName(area.textures))
        {
          if (depth && depthShader && depthShader.transparencyTextureName !== name) continue;
          const texture = effect.resources.find(value => value.name === name);
          if (!addTexture(texture, source.resFilePath)) return false;
        }
      }
      return depth || !patterns || this._PlanPatternEffect(effect, area, shader, dna, patterns, plan.changes);
    };
    let offset = 0;
    for (let hull = 0; hull < dna.GetMultiHullCount(); hull++)
    {
      let count = 0;
      for (let i = 0; i < categories.length; i++)
      {
        const entry = categories[i];
        const key = entry[0], batch = entry[1];
        const source = dna.GetHullMeshAreas(batch, hull) ?? [];
        count += source.length;
        for (let j = 0; j < source.length; j++)
        {
          const area = source[j];
          const shader = dna.GetGenericAreaShaderData(area.shader);
          if (!shader || !match(mesh[key][positions[key]++], area, shader, offset)) return null;
          if (updateDepth && batch === TriBatchType.TRIBATCHTYPE_TRANSPARENT && shader.doGenerateDepthArea
            && !match(mesh.depthAreas[positions.depthAreas++], area, shader, offset, true)) return null;
        }
      }
      offset += count;
    }
    if (Object.keys(positions).some(key => mesh[key].length !== positions[key])) return null;
    if (textures && !this._PlanDecalTextures(object, dna, addTexture)) return null;
    if (patterns)
    {
      // A decal/hull insert and a pattern layer may point at the same live
      // texture. They must agree even when one side needs no value change.
      if (resolvedTextures)
        for (let i = 0; i < plan.textures.length; i++)
        {
          const target = plan.textures[i];
          const desired = patterns.records.get(target.object);
          if (desired && desired.resourcePath !== resolvedTextures.get(target.object)) return null;
        }
      // Reuse the mask stage, which writes at most two small values records.
      // No mesh, controller, attachment or complete desired graph is constructed.
      const fields = { customMasks: [] };
      this._sof.SetupCustomMask(fields, dna);
      const desired = fields.customMasks;
      if (!this._CollectMasks(object, desired, patterns.anchors, patterns.visited, patterns.owners, plan.changes)) return null;
      plan.desiredTextures = new Map([...patterns.records].map(([target, value]) => [target, value.resourcePath]));
    }
    return plan;
  }

  /**
   * Calculates only pattern-owned bindings and the PPT option for one mesh effect.
   * Hull textures win over layers; the first applicable layer wins over shader
   * defaults. Sampler selection is independent of that texture precedence.
   * Unrelated live resource paths remain untouched, including host overrides.
   * @param {object} effect Matched live effect.
   * @param {object} area Authored mesh area.
   * @param {object} shader Generic shader data.
   * @param {EveSOFDNA} dna Prepared requested selection.
   * @param {object} context Per-plan permissions and identity maps.
   * @param {Array<object>} changes Deferred owner/leaf changes.
   * @returns {boolean} Whether all affected names and shared owners agree.
   */
  _PlanPatternEffect(effect, area, shader, dna, context, changes)
  {
    const layerCount = dna.GetPatternLayerCount(), application = dna.GetPatternApplicationData();
    const layers = new Map();
    for (let index = 0; index < layerCount; index++)
    {
      const layer = dna.GetPatternLayerData(application, index);
      if (dna.IsPatternLayerApplicableToArea(layer, area.areaType) && !layers.has(layer.textureName)) layers.set(layer.textureName, layer);
    }
    const current = new Map(effect.resources.map(value => [value.name, value]));
    if (current.size !== effect.resources.length) return false;
    const areaTextures = EveSOFDataTexture.getMapByName(area.textures);
    for (const name of areaTextures.keys()) if (!current.has(name)) return false;
    for (const name of shader.defaultTextures.keys()) if (!context.textures.has(name) && !current.has(name)) return false;
    const paths = new Map(effect.resources.map(value => [value.name, value.resourcePath]));
    if (context.resolvedTextures)
      for (const name of areaTextures.keys())
      {
        const record = current.get(name);
        if (!context.resolvedTextures.has(record)) return false;
        paths.set(name, context.resolvedTextures.get(record));
      }
    for (const name of context.textures)
    {
      if (areaTextures.has(name)) continue;
      if (layers.has(name)) paths.set(name, layers.get(name).textureResFilePath);
      else if (shader.defaultTextures.has(name)) paths.set(name, shader.defaultTextures.get(name).resFilePath);
      else paths.delete(name);
    }
    const samplerFields = ["addressU", "addressV", "addressW", "filter", "mipFilter", "lodBias", "maxMipLevel", "maxAnisotropy"];
    const samplers = effect.samplerOverrides.filter(value => !context.samplers.has(value.name)).map(value => ({
      _type: "Tr2SamplerOverride", name: value.name, ...Object.fromEntries(samplerFields.map(key => [key, value[key]]))
    }));
    for (const layer of layers.values()) samplers.push({ _type: "Tr2SamplerOverride", name: `${layer.textureName}Sampler`,
      addressU: layer.projectionAddressModeU, addressV: layer.projectionAddressModeV, addressW: 1,
      filter: 3, mipFilter: 2, lodBias: 0, maxMipLevel: 0, maxAnisotropy: 4 });
    const option = effect.options.filter(value => value.name === "SPACE_OBJECT_PPT_ENABLED");
    if (option.length !== 1 || !BeClasses.DynamicCast(option[0], getRegisteredConstructor("Tr2ShaderOption"))) return false;
    const ppt = layerCount > 0 ? "SOPPT_ENABLED" : "SOPPT_DISABLED";
    const signature = JSON.stringify({ paths: [...paths], samplers, ppt });
    if (context.processed.has(effect)) return context.processed.get(effect) === signature;
    context.processed.set(effect, signature);
    for (const [name, record] of current)
      if (context.external.has(record) && paths.get(name) !== record.resourcePath) return false;
    const resources = [];
    for (const [name, resourcePath] of paths)
    {
      const record = current.get(name);
      let value = record && context.records.get(record);
      if (value && value.resourcePath !== resourcePath) return false;
      if (!value)
      {
        value = { _type: "TriTextureParameter", name, resourcePath };
        if (record) context.records.set(record, value);
      }
      resources.push(value);
    }
    const existing = changes.find(change => change.object === effect);
    const patch = existing ? existing.values : {};
    if (!this._CollectPatternBindings(effect, "resources", resources, context.anchors, context.visited, context.owners, changes, patch, context)
      || !this._CollectPatternBindings(effect, "samplerOverrides", samplers, context.anchors, context.visited, context.owners, changes, patch, context)) return false;
    patch.options = CjsSOFUpdater._ListValues(effect.options, new Map([["SPACE_OBJECT_PPT_ENABLED", { value: ppt }]]));
    if (!existing) changes.push({ object: effect, values: patch });
    return true;
  }

  /**
   * Inserts affect decal parent textures only; authored/default/logo slots stay put.
   * Matches Carbon's filtered decal order without allocating effects or buffers.
   * @param {object} object Live root.
   * @param {EveSOFDNA} dna Prepared selection.
   * @param {Function} addTexture Deduplicated target collector.
   * @returns {boolean} Whether all eligible decal targets match.
   */
  _PlanDecalTextures(object, dna, addTexture)
  {
    const shaders = ["decalv5.fx", "decalcounterv5.fx", "decalholev5.fx", "decalcylindricv5.fx",
      "decalglowcylindricv5.fx", "decalglowv5.fx", "decalv5.fx"];
    let index = 0;
    for (let hull = 0; hull < dna.GetMultiHullCount(); hull++)
    {
      const decalSets = dna.GetHullDecalSets(hull);
      for (let i = 0; i < decalSets.length; i++)
      {
        const set = decalSets[i];
        if (!dna.IsInVisibilityData(EveSOFDataMgr.getVisibilityGroupHash(set.visibilityGroup))) continue;
        for (let j = 0; j < set.items.length; j++)
        {
          const item = set.items[j];
          const name = shaders[Number(item.usage)];
          if (!name || (Number(item.usage) === EveSOFDataHullDecalSetItem.Usage.USAGE_LOGO && !dna.HasLogoSet(item.logoType))) continue;
          const decal = object.decals[index++];
          if (!BeClasses.DynamicCast(decal, getRegisteredConstructor("EveSpaceObjectDecal"))) return false;
          const effect = decal.decalEffect;
          if (!BeClasses.DynamicCast(effect, getRegisteredConstructor("Tr2Effect"))
            || effect.effectFilePath !== `${dna.GetDecalShaderLocationResPath()}/${dna.GetShaderPrefix(false)}${name}`) return false;
          const shader = dna.GetGenericDecalShaderData(name);
          if (!shader || item.meshIndex === -1) continue;
          const itemTextures = EveSOFDataTexture.getMapByName(item.textures);
          for (let k = 0; k < shader.parentTextures.length; k++)
          {
            const textureName = shader.parentTextures[k];
            if (itemTextures.has(textureName) || shader.defaultTextures.has(textureName)) continue;
            const path = dna.GetHullTextureWithMeshIndex(textureName, item.meshIndex, hull);
            if (path === null) continue;
            const targets = effect.resources.filter(value => value.name === textureName);
            if (targets.length !== 1 || !addTexture(targets[0], path)) return false;
          }
        }
      }
    }
    return object.decals.length === index;
  }

  /**
   * Compares parsed commands and selections, allowing insert/material/pattern/race/faction edits.
   * @param {EveSOFDNA|null} before Previous selection.
   * @param {EveSOFDNA|null} after Requested selection.
   * @returns {boolean} Whether the command scope is eligible for further stage preflight.
   */
  _CompatibleDNA(before, after)
  {
    if (!before || !after || before.GetParseError() || after.GetParseError()) return false;
    if (JSON.stringify(before.hullNames) !== JSON.stringify(after.hullNames)) return false;
    // Compare all authored commands, including unknown ones, without depending
    // on private parser state. Unknown commands must also remain unchanged.
    const commands = dna => dna.GetDnaString().split(":").slice(3)
      .filter(command => !/^(respathinsert|material|mesh|pattern)\?/.test(command));
    if (JSON.stringify(commands(before)) !== JSON.stringify(commands(after))) return false;
    const insert = after.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_RESPATHINSERT);
    const previousInsert = before.GetDnaCommandArgs(EveSOFDNA.DnaCommand.CMD_RESPATHINSERT);
    return (!insert || insert.length === 1) && (!previousInsert || previousInsert.length === 1);
  }

  /**
   * Indexes values anchors before traversal so forward references can resolve.
   * @param {*} value Values subtree.
   * @param {Map} anchors Model-values identity anchors.
   * @param {WeakSet} seen Already indexed records.
   * @returns {boolean} False for conflicting anchors.
   */
  _IndexValues(value, anchors, seen)
  {
    if (!value || typeof value !== "object" || seen.has(value)) return true;
    seen.add(value);
    if (Object.hasOwn(value, "_id"))
    {
      if (anchors.has(value._id) && anchors.get(value._id) !== value) return false;
      anchors.set(value._id, value);
    }
    const childValues = Object.values(value);
    for (let i = 0; i < childValues.length; i++)
    {
      const child = childValues[i];
      if (!this._IndexValues(child, anchors, seen)) return false;
    }
    return true;
  }

  /**
   * Validates topology and collects leaf and permitted pattern-list edits.
   * Runtime scalar state is deliberately not compared with factory defaults.
   * @param {*} live Live field or model.
   * @param {*} desired Corresponding values field or model.
   * @param {Map} anchors Values reference targets.
   * @param {WeakMap} visited Values-to-live correspondence.
   * @param {WeakMap} owners Live-to-values correspondence.
   * @param {Array<object>} changes Pending member-only patches.
   * @param {boolean} [boosterGlows] Sprite set whose items the booster generates.
   * @param {object|null} [patterns] Ordinary root pattern list-edit permissions.
   * @returns {boolean} Whether every incoming structure can be matched.
   */
  _CollectChanges(live, desired, anchors, visited, owners, changes, boosterGlows = false, patterns = null)
  {
    if (desired === null) return live === null || live === undefined;
    if (typeof desired !== "object") return live === null || typeof live !== "object";
    if (Object.hasOwn(desired, "_ref"))
    {
      if (!anchors.has(desired._ref)) return false;
      return this._CollectChanges(live, anchors.get(desired._ref), anchors, visited, owners, changes, boosterGlows, patterns);
    }
    if (!live || typeof live !== "object") return false;
    if (visited.has(desired)) return visited.get(desired) === live;
    if (owners.has(live)) return owners.get(live) === desired;
    visited.set(desired, live);
    owners.set(live, desired);
    if (Array.isArray(desired))
    {
      if ((!Array.isArray(live) && !ArrayBuffer.isView(live)) || live.length !== desired.length) return false;
      return desired.every((value, index) => this._CollectChanges(live[index], value, anchors, visited, owners, changes, false, patterns));
    }

    const type = getRegisteredClassName(live.constructor);
    if (desired._type && type !== desired._type) return false;
    if (Object.hasOwn(desired, "name") && desired.name !== live.name) return false;
    const patch = {};
    const desiredEntries = Object.entries(desired);
    for (let i = 0; i < desiredEntries.length; i++)
    {
      const entry = desiredEntries[i];
      const key = entry[0], value = entry[1];
      if (key === "_type" || key === "_id") continue;
      // The object metadata the build records in editor mode (EveSOF.cpp:398-402, 4008-4014, 4146-4152): SetValues
      // takes it.
      if (key === GRAPH_METADATA_KEY)
      {
        patch[key] = value;
        continue;
      }
      if (patterns !== null && live === patterns.root && key === "customMasks")
      {
        if (!this._CollectMasks(live, value, anchors, visited, owners, changes)) return false;
        continue;
      }
      if (type === "Tr2Effect" && patterns !== null && patterns.effects.has(live) && (key === "resources" || key === "samplerOverrides"))
      {
        if (!this._CollectPatternBindings(live, key, value, anchors, visited, owners, changes, patch, patterns)) return false;
        continue;
      }
      if (type === "EveCustomMask")
      {
        patch[key] = value;
        continue;
      }
      if (type === "Tr2Effect" && (key === "options" || key === "samplerOverrides"))
      {
        const named = this._CollectPackedFields(live[key], value,
          key === "options" ? "Tr2ShaderOption" : "Tr2SamplerOverride");
        if (named === null) return false;
        patch[key] = CjsSOFUpdater._ListValues(live[key], named);
        continue;
      }
      if (type === "Tr2Effect" && key === "constParameters")
      {
        if (!this._CollectConstants(live.constParameters, live.constParameters, value, patch)) return false;
        continue;
      }
      if (type && live[key] !== null && typeof live[key] === "object"
        && BeClasses.QueryThisInterface(live[key], IBlueStructureList, live[key].constructor, BlueClasses.BLUEQIOPT.BEQI_SILENT) !== null)
      {
        if (!Array.isArray(value) || live[key].length !== value.length) return false;
        patch[key] = value;
        continue;
      }
      // Both booster classes clear and generate their glow sprites during
      // Initialize. An empty authored list is not the live list's topology.
      // This exception is owner-specific; ordinary sprite lists still match.
      if (boosterGlows && type === "EveSpriteSet" && key === "sprites"
        && Array.isArray(value) && value.length === 0 && Array.isArray(live.sprites)) continue;
      // The layout and rows the SOF stores on instance data for the build's calls (sofValues.js TakeInstanceData) are
      // not members, so the values door cannot write them: the SOF's one instance layout needs no check, and rows
      // that differ ask for a rebuild. The live rows are read with GetItem, Carbon's script glue PyGetItem
      // (Tr2RuntimeInstanceData_Blue.cpp:424-480), in layout order.
      if (type === "Tr2RuntimeInstanceData" && key === "layout") continue;
      if (type === "Tr2RuntimeInstanceData" && key === "rows")
      {
        const rows = value.map(row => desired.layout.map(element => row[element.name]));
        // The rows keep each component as SetData took it (`Number`, an integer for a byte element).
        if (live.GetCount() !== rows.length) return false;
        for (let index = 0; index < rows.length; index++)
        {
          const item = live.GetItem(index);
          for (let element = 0; element < item.length; element++)
          {
            const stored = item[element], wanted = rows[index][element];
            for (let component = 0; component < stored.length; component++)
            {
              if (stored[component] !== Number(wanted[component])) return false;
            }
          }
        }
        continue;
      }
      if ((type === "TriTextureParameter" && key === "resourcePath")
        || (desired._type && key === "dna"))
      {
        if (typeof value !== "string" || typeof live[key] !== "string") return false;
        patch[key] = value;
      }
      else if (!this._CollectChanges(live[key], value, anchors, visited, owners, changes,
        key === "glows" && (type === "EveBoosterSet2" || type === "EveChildBoosterSet"), patterns)) return false;
    }
    if (Object.keys(patch).length) changes.push({ object: live, values: patch });
    return true;
  }

  /**
   * Reuses compacted mask output slots and plans only appended/removed slots.
   * Mask index is an output slot, not a stable SOF source-layer identity.
   * A kept slot's fields go to it as its own change; an added slot is made by
   * `SetValues` from its values, and a removed one is named by its `_guid` with `_delete`.
   * @param {object} root Ordinary SOF root.
   * @param {Array<object>} desired Requested masks.
   * @param {Map} anchors Values references.
   * @param {WeakMap} visited Values-to-live correspondence.
   * @param {WeakMap} owners Live-to-values correspondence.
   * @param {Array<object>} changes Pending changes.
   * @returns {boolean} Whether every mask has a supported shape.
   */
  _CollectMasks(root, desired, anchors, visited, owners, changes)
  {
    const live = root.customMasks, Mask = getRegisteredConstructor("EveCustomMask");
    if (!Array.isArray(live) || !Array.isArray(desired)
      || live.length > Mask.CUSTOM_MASK_COUNT || desired.length > Mask.CUSTOM_MASK_COUNT
      || new Set(live).size !== live.length || live.some(mask => !BeClasses.DynamicCast(mask, Mask))) return false;
    const masks = [];
    for (let index = 0; index < desired.length; index++)
    {
      let value = desired[index];
      if (value && Object.hasOwn(value, "_ref")) value = anchors.get(value._ref);
      if (!value || value._type !== "EveCustomMask") return false;
      if (index < live.length)
      {
        if (!this._CollectChanges(live[index], value, anchors, visited, owners, changes)) return false;
      }
      else
      {
        if (visited.has(value)) return false;
        visited.set(value, null);
        const { _id, ...fields } = value;
        masks.push(fields);
      }
    }
    for (let index = desired.length; index < live.length; index++) masks.push({ _guid: live[index].GetGuid(), _delete: true });
    if (masks.length) changes.push({ object: root, values: { customMasks: masks } });
    return true;
  }

  /**
   * Matches effect bindings by name, permitting only pattern-owned additions/removals.
   * Desired paths already include hull/pattern/default precedence from the builder.
   * A kept texture's path goes to it as its own change; an added one is made by
   * `SetValues` from its values and follows the kept ones, and a removed one is
   * named by its `_guid` with `_delete`.
   * @param {object} effect Live effect.
   * @param {string} key Resource or sampler collection.
   * @param {Array<object>} desired Requested bindings.
   * @param {Map} anchors Values references.
   * @param {WeakMap} visited Values-to-live correspondence.
   * @param {WeakMap} owners Live-to-values correspondence.
   * @param {Array<object>} changes Pending changes.
   * @param {object} patch Pending owner values.
   * @param {object} patterns Allowed pattern binding names.
   * @returns {boolean} Whether bindings can be reconciled without unrelated edits.
   */
  _CollectPatternBindings(effect, key, desired, anchors, visited, owners, changes, patch, patterns)
  {
    const texture = key === "resources", className = texture ? "TriTextureParameter" : "Tr2SamplerOverride";
    const allowed = texture ? patterns.textures : patterns.samplers, current = new Map(), incoming = new Map(), edits = new Map();
    if (!Array.isArray(effect[key]) || !Array.isArray(desired)) return false;
    const records = effect[key];
    for (let i = 0; i < records.length; i++)
    {
      const record = records[i];
      if (!BeClasses.DynamicCast(record, getRegisteredConstructor(className)) || typeof record.name !== "string" || current.has(record.name)) return false;
      current.set(record.name, record);
    }
    for (let i = 0; i < desired.length; i++)
    {
      let value = desired[i];
      if (value && Object.hasOwn(value, "_ref")) value = anchors.get(value._ref);
      if (!value || value._type !== className || typeof value.name !== "string" || incoming.has(value.name)) return false;
      incoming.set(value.name, value);
      const record = current.get(value.name);
      if (!record && !allowed.has(value.name)) return false;
      if (texture)
      {
        if (typeof value.resourcePath !== "string"
          || Object.keys(value).some(field => !["_type", "_id", "name", "resourcePath"].includes(field))) return false;
        if (record)
        {
          if (!this._CollectChanges(record, value, anchors, visited, owners, changes)) return false;
        }
        else
        {
          // Creating two named parameters cannot preserve a shared values anchor.
          // Leave that topology to replacement rather than silently split identity.
          if (visited.has(value)) return false;
          visited.set(value, null);
          edits.set(value.name, { _type: className, name: value.name, resourcePath: value.resourcePath });
        }
      }
      else
      {
        const { _type, _id, ...fields } = value;
        edits.set(value.name, fields);
      }
    }
    for (const name of current.keys())
    {
      if (incoming.has(name)) continue;
      if (!allowed.has(name)) return false;
      edits.set(name, null);
    }
    if (!edits.size) return true;
    if (!texture)
    {
      patch.samplerOverrides = CjsSOFUpdater._ListValues(effect.samplerOverrides, edits);
      return true;
    }
    patch.resources = Array.from(edits, ([name, value]) => value ?? { _guid: current.get(name).GetGuid(), _delete: true });
    return true;
  }

  /**
   * Collects packed constants by name as the whole list `SetValues` takes: each
   * named record's value replaced, float32 as stored, and the others kept.
   * Topology changes are left to the caller's rebuild path.
   * @param {BlueStructureList} list The effect's constant list.
   * @param {Array<object>} live The constant records the desired ones name.
   * @param {Array<object>} desired Requested constant records.
   * @param {object} patch Pending effect values.
   * @returns {boolean} Whether constants have compatible names and shapes.
   */
  _CollectConstants(list, live, desired, patch)
  {
    if (!Array.isArray(live) || !Array.isArray(desired) || live.length !== desired.length) return false;
    const edits = new Map(), currentByName = new Map();
    for (let i = 0; i < live.length; i++)
    {
      const current = live[i];
      if (!BeClasses.DynamicCast(current, getRegisteredConstructor("Tr2ConstantEffectParameter"))
        || typeof current.name !== "string" || currentByName.has(current.name)) return false;
      currentByName.set(current.name, current);
    }
    for (let index = 0; index < desired.length; index++)
    {
      const value = desired[index];
      const current = value && currentByName.get(value.name);
      if (!value || !current
        || (value._type && value._type !== "Tr2ConstantEffectParameter")
        || typeof value.name !== "string" || value.name !== current.name || edits.has(value.name)
        || !Array.isArray(value.value) || value.value.length !== 4 || current.value.length !== 4
        || !value.value.every(Number.isFinite)) return false;
      edits.set(value.name, { value: value.value.map(Math.fround) });
    }
    patch.constParameters = CjsSOFUpdater._ListValues(list, edits);
    return true;
  }

  /**
   * Matches same-shape option/sampler records by position and name.
   * @param {Array<object>} live Existing packed records.
   * @param {Array<object>} desired Incoming packed records.
   * @param {string} className Required registered type.
   * @returns {Map<string, object>|null} Incoming fields by name, or null for incompatible input.
   */
  _CollectPackedFields(live, desired, className)
  {
    if (!Array.isArray(live) || !Array.isArray(desired) || live.length !== desired.length) return null;
    const result = new Map();
    for (let index = 0; index < desired.length; index++)
    {
      const value = desired[index];
      const current = live[index];
      if (!value || !BeClasses.DynamicCast(current, getRegisteredConstructor(className))
        || (value._type && value._type !== className) || typeof value.name !== "string"
        || value.name !== current.name || result.has(value.name)) return null;
      const { _type, ...fields } = value;
      result.set(value.name, fields);
    }
    return result;
  }

  /**
   * Gives one planned target its values through the values door. Carbon's effect lists do not notify
   * (Tr2Effect_Blue.cpp:141-168), so an effect whose packed records changed is rebuilt after, as Carbon's
   * RebuildCachedData asks of whoever edits them (Tr2Effect_Blue.cpp:184). An effect whose bindings are added or
   * removed takes them inside StartUpdate and EndUpdate, which hold its list events back and rebuild once
   * (Tr2Effect_Blue.cpp:186-187); a batch its caller opened is left to the caller.
   * @param {{object: object, values: object}} change The target and its values.
   * @returns {boolean} Whether a member changed.
   */
  static _SetValues(change)
  {
    const { object, values } = change;
    const batch = values.resources !== undefined && !object.insideStartUpdate;
    if (batch) object.StartUpdate();
    let changed;
    try
    {
      // A target may be a plain IRoot record with no values door of its own, such as EveSpriteSetItem.
      changed = BeClasses.graph.SetValues(object, values);
    }
    finally
    {
      if (batch) object.EndUpdate();
    }
    if (changed && !batch && (values.constParameters || values.options || values.samplerOverrides)) object.RebuildCachedDataInternal();
    return changed;
  }

  /**
   * A structure list's records as the whole list `SetValues` takes for it: each record by Carbon's script conversion
   * (`blueStructureList_StructurePyObject`), the fields its edit names replaced, a record whose edit is null left out,
   * and an edit naming no record appended.
   * @param {BlueStructureList} list The list.
   * @param {Map<string, ?object>} edits Fields by record name; null removes the record.
   * @returns {Array<object>} The records.
   */
  static _ListValues(list, edits)
  {
    const values = [], names = new Set();
    for (let i = 0; i < list.GetSize(); i++)
    {
      const record = BlueStructureList.blueStructureList_StructurePyObject(list, list.GetAt(i));
      names.add(record.name);
      const edit = edits.get(record.name);
      if (edit !== null) values.push({ ...record, ...edit });
    }
    for (const [name, edit] of edits) if (edit !== null && !names.has(name)) values.push({ name, ...edit });
    return values;
  }
}

/**
 * Whether two values with no row are the same: DNA arguments, hull names and a colour set, element by element for
 * arrays. Numbers compare within a relative 1e-6; NaN equals NaN, as Object.is has it.
 *
 * Ours: the SOF compares its own DNA and data, which have no Blue row and so no BlueVariable.
 *
 * @param {*} a A value.
 * @param {*} b A value.
 * @returns {boolean} Whether they are the same.
 */
function areEquivalent(a, b)
{
  if (Object.is(a, b)) return true;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= 0.000001 * Math.max(1.0, Math.abs(a), Math.abs(b));

  const arrays = (ArrayBuffer.isView(a) && ArrayBuffer.isView(b) && a.constructor === b.constructor) || (Array.isArray(a) && Array.isArray(b));
  if (!arrays || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!areEquivalent(a[i], b[i])) return false;
  return true;
}

/**
 * The pattern a DNA's pattern command names.
 *
 * @param {?Array<string>} args The command's arguments, or null without the command.
 * @returns {?string} The name, or null without the command or a name.
 */
function getPatternName(args)
{
  return args !== null ? args[0] ?? null : null;
}
