import assert from "node:assert/strict";
import test from "node:test";
import { meta } from "../../npm/dist/blue/exposure/index.js";
import { exposure as be } from "../../npm/dist/blue/exposure/be.js";
import { IRoot } from "../../npm/dist/blue/exposure/IRoot.js";
import { ICjsGraphRoot } from "../../npm/dist/blue/exposure/graph/ICjsGraphRoot.js";
import { check } from "../../scripts/lint-exposure-chains.js";

// The lint reads the built package's registry, so the classes are registered in it first. With no Carbon blocks
// given, only the findings for the classes below are read.
class IExampleInterface {}
meta.interface("LintExampleInterface")(IExampleInterface);

class Unlisted extends IExampleInterface {}
meta.define("LintExampleUnlisted")(Unlisted);

class Chained extends IExampleInterface {}
meta.define({ name: "LintExampleChained", chainTo: IExampleInterface })(Chained);

class Listed extends IExampleInterface {}
meta.define({ name: "LintExampleListed", interfaces: [ IExampleInterface ] })(Listed);

// Two classes that stand for Carbon classes, neither chaining to anything.
class Replacement extends IRoot {}
be.define({ name: "LintReplacesMatching", inherit: [ IRoot ], replaces: "LintDonorUnchained" })(Replacement);

class Mismatched extends IRoot {}
be.define({ name: "LintReplacesMismatched", inherit: [ IRoot ], replaces: "LintDonorChained" })(Mismatched);

// Two classes of ours on our graph root, which has no exposure: one ends unchained, one chains to it.
class OnGraphRoot extends ICjsGraphRoot {}
meta.define({ name: "LintGraphRootUnchained" })(OnGraphRoot);

class ChainedToGraphRoot extends ICjsGraphRoot {}
meta.define({ name: "LintGraphRootChained", chainTo: ICjsGraphRoot })(ChainedToGraphRoot);

test("the exposure-chain lint wants an interface a class extends in its bag's interfaces", async () =>
{
  const allFindings = await check(new Map());
  assert.deepEqual(allFindings.filter(line => line.startsWith("import failed:")), [], "every enumerated module belongs to the selected build");
  const findings = allFindings.filter(line => line.startsWith("LintExample"));
  assert.deepEqual(findings, [
    "LintExampleChained: extends the interface LintExampleInterface and its bag's interfaces do not list it.",
    "LintExampleUnlisted: extends the interface LintExampleInterface and its bag's interfaces do not list it."
  ]);
});

test("the exposure-chain lint checks a class with replaces against the Carbon class it stands for", async () =>
{
  const findings = await check(new Map([
    [ "LintDonorUnchained", { chainTo: null, at: "Donor_Blue.cpp:1" } ],
    [ "LintDonorChained", { chainTo: "LintDonorParent", at: "Donor_Blue.cpp:9" } ]
  ]));
  // A class with replaces is registered under both names, so its finding comes once for each.
  assert.deepEqual([ ...new Set(findings.filter(line => line.startsWith("LintReplaces"))) ], [
    "LintReplacesMismatched: chains to nothing; Carbon's EXPOSURE_CHAINTO( LintDonorParent ) at Donor_Blue.cpp:9."
  ]);
});

test("a class on ICjsGraphRoot ends its exposure unchained, as a Carbon class on IRoot alone does", async () =>
{
  const findings = (await check(new Map())).filter(line => line.startsWith("LintGraphRoot"));
  assert.equal(findings.length, 1);
  assert.match(findings[0], /^LintGraphRootChained: chains to ICjsGraphRoot; its base ICjsGraphRoot has no exposure in Carbon/u);
});
