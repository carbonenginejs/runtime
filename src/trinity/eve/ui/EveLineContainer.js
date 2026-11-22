import { IRoot } from "../../../blue/exposure/IRoot.js";
import { exposure as be } from "#be";
// Source: trinity/trinity/Eve/UI/EveLineContainer.h
// Source: trinity/trinity/Eve/UI/EveLineContainer.cpp
// Source: trinity/trinity/Eve/UI/EveLineContainer_Blue.cpp
// Promoted to hand-maintained source 2026-08-22; this is portable CPU graph policy.
import { type } from "#schema";
import { IEveSpaceObject2 } from "../IEveSpaceObject2.js";
import { BlueList } from "#blue";
import { EveConnector } from "./EveConnector.js";


/** Owns and updates a connector-built EveCurveLineSet. */
@be.define({
  name: "EveLineContainer",
  // EveLineContainer.h:14-15: the C++ base list, in Carbon's order.
  inherit: [ IEveSpaceObject2 ],
  // EveLineContainer_Blue.cpp:10-17, in Carbon's order.
  interfaces: [ IEveSpaceObject2 ],
  members: [
    [ be.ATTR, "name", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "display", be.READWRITE ],
    [ be.ATTR, "connectors", be.READ | be.PERSIST ],
    [ be.ATTR, "lineSet", be.READWRITE | be.PERSIST ]
  ]
})
export class EveLineContainer extends IRoot
{

  /** m_connectors (PEveConnectorVector) [READ, PERSIST] */

  @type.list("EveConnector")
  connectors = new BlueList(EveConnector, { className: "EveConnector" });

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */

  @type.string
  name = "";

  /** m_lineSet (EveCurveLineSetPtr) [READWRITE, PERSIST] */

  @type.object.ref("EveCurveLineSet")
  lineSet = null;

  /** m_display (bool) [READWRITE] */
  @type.boolean
  display = true;

  /**
   * Rebuilds the complete logical line set from the authored connectors.
   *
   * @implemented
   * @carbon
   */

  Update(context)
  {
    if (!this.lineSet)
    {
      return;
    }

    this.lineSet.ClearLines();
    for (const connector of this.connectors)
    {
      connector.Update(context);
      connector.AddLine(this.lineSet);
    }
    this.lineSet.SubmitChanges();
  }

  /**
   * Carbon's synchronous phase owns the connector rebuild.
   *
   * @implemented
   * @carbon
   */

  UpdateSyncronous(updateContext)
  {
    this.Update(updateContext);
  }

  /**
   * Carbon performs no asynchronous work for this container.
   *
   * @implemented
   * @carbon
   */

  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Delegates transformed visibility only while this container is displayed.
   *
   * @implemented
   * @carbon
   */

  @be.contextual(["camera"])
  UpdateVisibility(updateContext, parentTransform)
  {
    if (this.display && this.lineSet)
    {
      this.lineSet.UpdateVisibility(updateContext, parentTransform);
    }
  }

  /**
   * Collects the concrete line set only while this container is displayed.
   *
   * @implemented
   * @carbon
   */

  GetRenderables__Impostors(renderables, impostors)
  {
    if (this.display && this.lineSet)
    {
      this.lineSet.GetRenderables__Impostors(renderables, impostors);
    }
  }

  /**
   * Delegates the line set's local bound when one is authored.
   *
   * @implemented
   * @carbon
   */

  GetBoundingSphere(sphere, query = 0)
  {
    return this.lineSet ? this.lineSet.GetBoundingSphere(sphere, query) : false;
  }

  /**
   * Delegates Carbon's model-center update hook.
   *
   * @implemented
   * @carbon
   */

  UpdateModelCenterWorldPosition(position, time)
  {
    if (this.lineSet)
    {
      this.lineSet.UpdateModelCenterWorldPosition(position, time);
    }
  }

  /**
   * Delegates Carbon's non-updating model-center query.
   *
   * @implemented
   * @carbon
   */

  GetModelCenterWorldPosition(position)
  {
    if (this.lineSet)
    {
      this.lineSet.GetModelCenterWorldPosition(position);
    }
  }

  /**
   * Delegates a local AABB query when the line set can supply one.
   *
   * @implemented
   * @carbon
   */

  GetLocalBoundingBox(minBounds, maxBounds)
  {
    return this.lineSet ? this.lineSet.GetLocalBoundingBox(minBounds, maxBounds) : false;
  }

  /**
   * Delegates Carbon's local-to-world query without inventing a fallback.
   *
   * @implemented
   * @carbon
   */

  GetLocalToWorldTransform(transform)
  {
    if (this.lineSet)
    {
      this.lineSet.GetLocalToWorldTransform(transform);
    }
  }

}
