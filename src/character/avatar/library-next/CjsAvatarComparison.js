import { CjsAvatar } from "../CjsAvatar.js";
import { CjsAvatarDoll } from "../CjsAvatarDoll.js";
import { CjsAvatarDefinition } from "../CjsAvatarDefinition.js";
import { CjsAvatarPart } from "../CjsAvatarPart.js";
import { CjsAvatarFactory } from "../CjsAvatarFactory.js";
import { CjsAvatarDataMgr } from "../data/CjsAvatarDataMgr.js";
import { CjsAvatarNextLibrary } from "./CjsAvatarNextLibrary.js";
import { CjsAvatarNextLibraryBuilder } from "./CjsAvatarNextLibraryBuilder.js";
import { CjsAvatarNextDataMgr } from "./CjsAvatarNextDataMgr.js";
import { CjsAvatarNextBuildData } from "./CjsAvatarNextBuildData.js";
import { Tr2GrannyAnimation } from "../../../trinity/core/animation/Tr2GrannyAnimation.js";
import { vec3 } from "#math/vec3";

/**
 * Test-only bind-pose comparison fixture; keeps character preparation out of the Graphene host.
 * Modelled on: EveSOF::BuildChild (trinity/trinity/Eve/SpaceObjectFactory/EveSOF.cpp:403-405)
 * EveSOF gives the child an empty animation updater there; this fixture does the same.
 * Both paths deliberately use bind pose, without controller defaults, clips or saved state.
 */
export class CjsAvatarComparison
{
    /** Stable identity for this non-graph test fixture. */
    static className = "CjsAvatarComparison";

    /**
     * Builds the selected catalogue's aashape with the same native bind-pose updater.
     * @param {string} mode old, source or prebuilt.
     * @param {string} sex female or male.
     * @param {string} prebuiltResPath The saved comparison document, used only by prebuilt.
     * @param {string} [fixture="naked"] naked, shirt, outer, disabled or colour.
     * @returns {Promise<object>} The avatar, retained manager and exact prepared inputs.
     */
    static async fetch(mode, sex, prebuiltResPath, fixture = "naked")
    {
        const definition = new CjsAvatarDefinition(), part = new CjsAvatarPart();
        definition.sex = sex;
        part.option = "archetypes/aashape";
        part.enabled = true;
        definition.SetPart("archetype", part);
        if (fixture !== "naked")
        {
            if (sex !== "female" || !["shirt", "outer", "disabled", "colour"].includes(fixture)) throw new Error("Unknown wearable comparison fixture " + sex + "/" + fixture);
            const shirt = new CjsAvatarPart(); shirt.option = "shirtmilf01_lightgrey"; shirt.enabled = fixture !== "disabled";
            definition.SetPart("topOuter", shirt);
            if (fixture === "outer" || fixture === "disabled")
            {
                const outer = new CjsAvatarPart(); outer.option = "spacesuit_01_top_f_white"; outer.enabled = true;
                definition.SetPart("outer", outer);
            }
        }
        const factory = new CjsAvatarFactory();
        let manager, prepared;
        if (mode === "old")
        {
            manager = new CjsAvatarDataMgr();
            manager.SetData(CjsAvatarDataMgr.shippedData());
            factory.SetDataMgr(manager);
            if (!await factory.LoadRecords(definition)) throw new Error("Old comparison records failed to load");
            if (fixture === "colour")
            {
                const inputs = factory.ReadRulesData(definition);
                const read = factory._ReadPartSource(definition, "topOuter", inputs.generic, inputs.options, null);
                const shirt = definition.GetPart("topOuter"); shirt.customColors = true;
                for (let i = 0; i < 3; i++)
                {
                    shirt["color" + (i + 1)] = Float32Array.from(read.source.palettes.colors[i]);
                    shirt["specularColor" + (i + 1)] = Float32Array.from(read.source.palettes.specularColors[i]);
                }
                shirt.color1 = Float32Array.from([0.2, 0.4, 0.7, 1]);
            }
            if (!await factory.LoadModels(definition)) throw new Error("Old comparison models failed to load");
            const settled = factory._ApplyBuildRules(definition, [], rules => rules.parts.filter(name => name !== "archetype"));
            const data = factory.ReadBuildData(definition, settled.rules, settled.failures);
            prepared = { data, options: factory.ReadRulesData(definition).options, archetypeResPath: data.sex.root + part.option };
        }
        else
        {
            manager = new CjsAvatarNextDataMgr();
            if (mode === "source") await manager.LoadSources(true);
            else if (mode === "prebuilt")
            {
                if (!await manager.LoadData(prebuiltResPath)) throw new Error("Prebuilt comparison document failed to load");
            }
            else throw new Error("Unknown comparison mode " + mode);
            const names = manager.GetLibrary()[sex].eyelashes.ListNames();
            if (names.length !== 1) throw new Error("The fixture requires one explicitly identified eyelash item");
            if (fixture === "colour" && mode === "source")
            {
                const set = manager.GetLibrary()[sex].topOuter, item = await set.Fetch("shirtmilf01_lightgrey");
                item.color.color1 = Float32Array.from([0.2, 0.4, 0.7, 1]);
                set.Set(item.name, item);
            }
            prepared = fixture === "naked" ? await CjsAvatarNextBuildData.fetchNaked(manager, definition, names[0])
                : await CjsAvatarNextBuildData.fetchWearable(manager, definition, names[0]);
        }
        const doll = new CjsAvatarDoll();
        factory.BuildPrepared(definition, doll, prepared.data, prepared.options, prepared.archetypeResPath);
        const avatar = new CjsAvatar(), updater = new Tr2GrannyAnimation();
        avatar.SetScaling(vec3.fromValues(definition.scale, definition.scale, definition.scale)); // alloc: once per fixture build
        updater.resPath = prepared.data.foundation.skeleton;
        avatar.animationUpdater = updater;
        avatar.SetFrontDoll(doll);
        return { avatar, doll, manager, definition, prepared, mode, fixture, pose: "bind" };
    }

    /**
     * Emits only this comparison's explicit selections and their acquired support records.
     * The selected fixture uses inline colours; this is not the full catalogue export.
     * @param {object} result The source-mode fixture returned by fetch.
     * @returns {object} Checked prebuilt graph values for the selected fixture.
     */
    static getValues(result)
    {
        const library = result.manager.GetLibrary(), sex = result.definition.sex;
        const owner = library[sex], selected = new CjsAvatarNextLibrary(), destination = selected[sex];
        for (const name of result.definition.GetPartTypeNames())
        {
            const part = result.definition.GetPart(name);
            for (const row of owner[name].listing)
            {
                if (name === "archetype" ? row.path === owner.foundation.root + part.option : row.name === part.option) destination[name].listing.Append(row);
            }
            if (destination[name].listing.length !== 1) throw new Error("Comparison selection is not unique: " + name);
        }
        for (const row of owner.eyelashes.listing) destination.eyelashes.listing.Append(row);
        for (const row of owner.parts.listing) destination.parts.listing.Append(row);
        return CjsAvatarNextLibraryBuilder.getValues(selected);
    }

}
