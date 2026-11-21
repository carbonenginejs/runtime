import { CjsGraph } from "../../npm/dist/global/graph/CjsGraph.js";
import assert from "node:assert/strict";
import test from "node:test";

import {
  ITr2ActionController,
  ITr2Controller
} from "../../npm/dist/trinity/controllers/index.js";
import { CjsSchema } from "../../npm/dist/blue/schema/index.js";

// Test fixture standing in for `@carbon.inherit(X)` as a base-class
// expression, because these files are plain scripts and carry no decorators.
// Identical semantics: the interface's members install if-absent onto an
// intermediate class, so a subclass's own always win.
function WithInterfaces(Base, ...Interfaces)
{
  // Named for the record its declaration makes.
  const Composed = class extends Base { static className = `With${Interfaces.map(Interface => Interface.className).join("")}`; };
  CjsSchema.exposure.inherit(...Interfaces)(Composed);
  CjsSchema.meta.define({ name: Composed.className })(Composed);
  return Composed;
}

test("the seven defaulted verbs do nothing, which is Carbon's behaviour", () =>
{
  // Only IsLinked is pure virtual in ITr2Controller.h. Link, Unlink, Start,
  // Stop, Update, SetVariable and HandleEvent have EMPTY BODIES. That is what
  // 235 call sites were emulating one `?.` at a time.
  class Silent extends WithInterfaces(Object, ITr2Controller)
  { static className = "Silent";
    IsLinked()
    {
      return true;
    }
  }

  const controller = new Silent();

  assert.equal(controller.Link({}), undefined);
  assert.equal(controller.Unlink(), undefined);
  assert.equal(controller.Start(), undefined);
  assert.equal(controller.Stop(), undefined);
  assert.equal(controller.Update(0.5), undefined);
  assert.equal(controller.SetVariable("speed", 2), undefined);
  assert.equal(controller.HandleEvent("fired"), undefined);
});

test("the one method with no sensible default refuses to guess", () =>
{
  // Answering false would let an owner skip a linked controller; answering true
  // would let it drive an unlinked one. Carbon makes it pure virtual for that
  // reason, so an implementor that forgets it must find out.
  class Forgetful extends WithInterfaces(Object, ITr2Controller) {}

  assert.throws(() => new Forgetful().IsLinked(), /ITr2Controller\.IsLinked\(\)/);
});

test("a class keeps its own implementation, the contract only fills gaps", () =>
{
  class Real extends WithInterfaces(Object, ITr2Controller)
  { static className = "Real";
    constructor()
    {
      super();
      this.updates = 0;
    }

    Update(frequency)
    {
      this.updates += frequency;
    }

    IsLinked()
    {
      return true;
    }
  }

  const controller = new Real();

  controller.Update(2);
  controller.Start();

  assert.equal(controller.updates, 2, "its own Update ran, not the empty one");
});

test("the contract is nominal, so an object literal is not a controller", () =>
{
  // This is the point. A bare `{ Update() {} }` reads as a controller to a
  // `?.Update?.()` call site and is not one, which is how a fake in a test
  // keeps a guard alive in production code.
  class Real extends WithInterfaces(Object, ITr2Controller)
  { static className = "Real";
    IsLinked()
    {
      return true;
    }
  }

  assert.equal(CjsGraph.cast(new Real(), ITr2Controller) !== null, true);
  assert.equal(CjsGraph.cast({ Update() {} }, ITr2Controller) !== null, false);
  assert.equal(CjsGraph.cast(null, ITr2Controller) !== null, false);
  assert.equal(CjsGraph.cast(undefined, ITr2Controller) !== null, false);
});

test("an action controller is also a controller, and the reverse is not true", () =>
{
  // Carbon's ITr2ActionController extends ITr2Controller in the same header.
  // Tr2ControllerReference implements only the first eight methods, so a
  // caller must be able to tell the two apart.
  class Action extends WithInterfaces(Object, ITr2ActionController)
  { static className = "Action";
    IsLinked()
    {
      return true;
    }
  }

  class Plain extends WithInterfaces(Object, ITr2Controller)
  { static className = "Plain";
    IsLinked()
    {
      return true;
    }
  }

  assert.equal(CjsGraph.cast(new Action(), ITr2Controller) !== null, true);
  assert.equal(CjsGraph.cast(new Action(), ITr2ActionController) !== null, true);
  assert.equal(CjsGraph.cast(new Plain(), ITr2Controller) !== null, true);
  assert.equal(CjsGraph.cast(new Plain(), ITr2ActionController) !== null, false);
});

test("the eleven action verbs have no defaults and say so", () =>
{
  // All eleven are pure virtual in Carbon. There is nothing harmless for
  // GetVariableBuffer to return.
  class Action extends WithInterfaces(Object, ITr2ActionController) {}

  const controller = new Action();

  assert.throws(() => controller.GetOwner(), /ITr2ActionController\.GetOwner\(\)/);
  assert.throws(() => controller.Callback("x"), /ITr2ActionController\.Callback\(callbackName\)/);
  assert.throws(() => controller.RegisterUpdateable({}), /ITr2ActionController\.RegisterUpdateable\(updateable\)/);
  assert.throws(() => controller.GetVariableBuffer(), /ITr2ActionController\.GetVariableBuffer\(\)/);

  assert.equal(controller.Update(1), undefined, "but the inherited defaults still do nothing");
});
