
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
export class EveLineContainer extends IEveSpaceObject2
{

  /** m_connectors (PEveConnectorVector) [READ, PERSIST] */
  @type.list("EveConnector")
  connectors = new BlueList();

  /** m_name (BlueSharedString) [READWRITE, PERSIST] */
  @type.sharedString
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
   * @param {EveUpdateContext} context Passed to every connector's Update.
   */
  Update(context)
  {
    if (!this.lineSet)
    {
      return;
    }

    this.lineSet.ClearLines();
    for (let i = 0; i < this.connectors.length; i++)
    {
      const connector = this.connectors[i];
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
   * @param {EveUpdateContext} updateContext Passed on to Update.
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
   * @param {EveUpdateContext} _updateContext The update context; unused.
   */
  UpdateAsyncronous(_updateContext)
  {
  }

  /**
   * Delegates transformed visibility only while this container is displayed.
   *
   * @implemented
   * @carbon
   * @param {EveUpdateContext} updateContext Passed to the line set.
   * @param {mat4} parentTransform Passed to the line set.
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
   * @param {Array} renderables Receives the line set's renderables.
   * @param {*} impostors The impostor manager, passed to the line set.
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
   * @param {vec4} sphere Receives the line set's sphere.
   * @param {number} [query=0] The bounding-sphere query, passed to the line set.
   * @returns {boolean} The line set's answer, or false without a line set.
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
   * @param {vec3} position Passed to the line set.
   * @param {number} time Passed to the line set.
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
   * @param {vec3} position Receives the line set's model centre.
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
   * @param {vec3} minBounds Receives the minimum corner.
   * @param {vec3} maxBounds Receives the maximum corner.
   * @returns {boolean} The line set's answer, or false without a line set.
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
   * @param {mat4} transform Receives the line set's transform; left untouched without a line set.
   */
  GetLocalToWorldTransform(transform)
  {
    if (this.lineSet)
    {
      this.lineSet.GetLocalToWorldTransform(transform);
    }
  }

}
