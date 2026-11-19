import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { jsProvenance, headerEnums } from "../scripts/lib/carbon-header-shape.js";
import { sourceIndex } from "../scripts/lib/carbon-source-index.js";

test("an inserted import cannot hide module provenance or enum attribution", () =>
{
    const header = "// Source: donor/Owner.h\n// More context\n";
    const before = header + "import { notify } from './notify.js';\nexport const Code = { FIRST: 0 };";
    const after = "import { notify } from './notify.js';\n" + header + "export const Code = { FIRST: 0 };";
    assert.equal(jsProvenance(after), jsProvenance(before));
    assert.match(jsProvenance(after), /donor\/Owner\.h/);
});

test("provenance parsing ignores fake comments in strings and citations inside methods", () =>
{
    const source = "import './setup.js';\n// Source: donor/Real.h\n" +
        "const text = `\n// Source: donor/Fake.h\n`;\n" +
        "class Owner { Run() {\n// Source: donor/Method.h\nreturn text; } }";
    assert.equal(jsProvenance(source), "// Source: donor/Real.h");
});

test("source indexing retains imported-first donors and exposes their enum declarations", async t =>
{
    const directory = await mkdtemp(join(tmpdir(), "carbon-provenance-"));
    t.after(() =>
    {
        const target = resolve(directory);
        assert.equal(dirname(target), resolve(tmpdir()));
        assert.ok(basename(target).startsWith("carbon-provenance-"));
        return rm(target, { recursive: true, force: true });
    });
    const packageRoot = join(directory, "package"), carbonRoot = join(directory, "carbon");
    await mkdir(join(packageRoot, "src"), { recursive: true });
    await mkdir(join(carbonRoot, "donor"), { recursive: true });
    await writeFile(join(carbonRoot, "donor", "Owner.h"), "class Owner { public: enum Code { FIRST = 3, SECOND = 7 }; };\n");
    await writeFile(join(packageRoot, "src", "Owner.js"), "import './setup.js';\n// Source: donor/Owner.h\nexport class Owner {}\n");
    const index = await sourceIndex(packageRoot, carbonRoot);
    assert.equal(index.problems.size, 0);
    assert.equal(index.sources.has("donor/Owner.h"), true, "moving a source comment below an import must not remove the donor");
    const enums = headerEnums(index.sources.get("donor/Owner.h").source);
    assert.equal(enums.length, 1);
    assert.equal(enums[0].owner, "Owner");
    assert.deepEqual([...enums[0].members], [["FIRST", 3], ["SECOND", 7]]);
});

test("Carbon class comments declare a ported donor; Modelled on comments do not", async t =>
{
    const directory = await mkdtemp(join(tmpdir(), "carbon-provenance-"));
    t.after(() =>
    {
        const target = resolve(directory);
        assert.equal(dirname(target), resolve(tmpdir()));
        assert.ok(basename(target).startsWith("carbon-provenance-"));
        return rm(target, { recursive: true, force: true });
    });
    const packageRoot = join(directory, "package"), carbonRoot = join(directory, "carbon");
    await mkdir(join(packageRoot, "src", "dropped"), { recursive: true });
    await mkdir(join(carbonRoot, "donor"), { recursive: true });
    await writeFile(join(carbonRoot, "donor", "Owner.h"), "class Owner {};\n");
    await writeFile(join(packageRoot, "src", "Ported.js"), `
        /** Carbon: Replicated (donor/Owner.h:1) */
        export class CjsPorted {}
        CjsSchema.be.define(CjsPorted, {name: "CjsPorted", fields: {}});
        /** Carbon: Decorated (donor/Owner.h:1) */
        @blue.define("CjsDecorated") export class CjsDecorated {}`);
    await writeFile(join(packageRoot, "src", "Modelled.js"), `
        /** Modelled on: Modelled (donor/Owner.h:1) */
        export class CjsModelled {}
        CjsSchema.meta.define(CjsModelled, {name: "CjsModelled"});
        @meta.define({name: "CjsNested", carbon: "Nested"}) export class CjsNested {}`);
    await writeFile(join(packageRoot, "src", "dropped", "Record.js"),
        "@meta.define({ name: \"Record\", carbon: \"RecordDonor\" })\nexport class Record {}\n");
    const { classes } = await sourceIndex(packageRoot, carbonRoot);
    for (const donor of [ "Replicated", "Decorated", "Nested" ])
    {
        assert.ok((classes.get(donor) ?? []).some(entry => entry.declared && !entry.dropped), `${donor} is declared`);
    }
    assert.ok(classes.get("RecordDonor").some(entry => entry.declared && entry.dropped));
    assert.equal(classes.has("Modelled"), false, "a Modelled on comment does not claim a port");
});

test("source indexing reads class donor annotations without crediting unrelated text", async t =>
{
    const directory = await mkdtemp(join(tmpdir(), "carbon-provenance-"));
    t.after(() =>
    {
        const target = resolve(directory);
        assert.equal(dirname(target), resolve(tmpdir()));
        assert.ok(basename(target).startsWith("carbon-provenance-"));
        return rm(target, { recursive: true, force: true });
    });
    const packageRoot = join(directory, "package"), carbonRoot = join(directory, "carbon");
    await mkdir(join(packageRoot, "src"), { recursive: true });
    await mkdir(carbonRoot, { recursive: true });
    await writeFile(join(packageRoot, "src", "Ported.js"), `
        import { meta as provenance } from '#schema';
        /** @carbon */ @provenance.define('Qualified::Native') class Ported {}
        /** @carbon */ class Explicit {}
        provenance.define('ExplicitNative')(Explicit);
        // provenance.define('CommentOnly')(Explicit);
        const text = "provenance.define('StringOnly')(Explicit)";
        other.define('Unrelated')(Explicit);
        provenance.define('UnknownTarget')(Missing);
        provenance.define(computed)(Explicit);
        /** Modelled on: ModelledOnly (donor/Owner.h:1) */ class Modelled {}
        meta.define('Modelled')(Modelled);
        /** @carbon */ class Tagged {}
        provenance.define('TaggedNative')(Tagged);
        /**
         * A tagged bag.
         *
         * @carbon
         */
        @provenance.define({ name: 'TaggedBag', members: [] }) class TaggedBag {}
        class Untagged {}
        provenance.define('UntaggedOurs')(Untagged);
    `);
    const { classes } = await sourceIndex(packageRoot, carbonRoot);
    for (const donor of ['Qualified::Native', 'ExplicitNative', 'TaggedNative', 'TaggedBag'])
        assert.ok(classes.get(donor).some(entry => entry.declared), donor);
    for (const donor of ['CommentOnly', 'StringOnly', 'Unrelated', 'UnknownTarget', 'ModelledOnly', 'UntaggedOurs'])
        assert.equal(classes.has(donor), false, donor);
});
