import { exposure as be } from "#be";
import { IRoot } from "#exposure/IRoot";
// Source: trinity/trinity/Eve/SpaceObject/Children/Behaviors/EveKDdroneManagementTree.h
//   trinity/trinity/Eve/SpaceObject/Children/Behaviors/EveKDdroneManagementTree.cpp
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { PlaneType } from "./enums.js";
import { mat4 } from "#math/mat4";
import { vec3 } from "#math/vec3";
import { color } from "#math/color";
import { ITr2DebugRenderer2 } from "../../../../blue/interfaces/ITr2DebugRenderer2.js";
import { Tr2DebugColor } from "../../../../blue/interfaces/Tr2DebugColor.js";
import { Tr2DebugObjectReference } from "../../../../blue/interfaces/Tr2DebugObjectReference.js";
import { TelemetryZone } from "../../../../global/statistics/TelemetryZone.js";
import { TrinityTelemetryCategory } from "../../../../global/statistics/trinityTelemetryCategory.js";

// Debug-draw scratch (debug drawing runs sequentially). Each primitive's
// endpoints are consumed by the renderer before the next one is built.
const DEBUG_SQUARE_CORNER1 = vec3.create();
const DEBUG_SQUARE_CORNER2 = vec3.create();
const DEBUG_PWT = vec3.create();
const DEBUG_MIN = vec3.create();
const DEBUG_MAX = vec3.create();
const DEBUG_FROM = vec3.create();
const DEBUG_TO = vec3.create();
const DEBUG_COLOR = color.create();

/** A spatial index that builds and incrementally rebalances a k-d tree over a group's drone agents and answers nearest-neighbour and multi-radius range queries against it. */
@be.define({
  name: "EveKDdroneManagementTree",
  // EveKDdroneManagementTree.h:11-12: the C++ base list, in Carbon's order.
  inherit: [ IRoot ],
  // EveKDdroneManagementTree_Blue.cpp:10-11, in Carbon's order.
  members: []
})
export class EveKDdroneManagementTree extends IRoot
{

  /**
   * m_tree (AgentRef, h:103): the root record, held by value. Carbon's
   * AgentRef constructor (h:58-64) nulls agent and children and sets plane X;
   * b and e are left unset.
   *
   * @carbon
   */
  @type.rawStruct("EveKDdroneManagementTree::AgentRef")
  tree = { agent: null, planeType: 0, b: 0, e: 0, left: null, right: null };

  /**
   * m_debugSquareSize (float)
   *
   * @carbon
   */
  @type.float32
  debugSquareSize = 0;

  /**
   * m_updateTimeCounter (float)
   *
   * @carbon
   */
  @type.float32
  updateTimeCounter = 0;

  /**
   * m_maxFoundPerAgent (size_t)
   *
   * @carbon
   */
  @type.uint64
  maxFoundPerAgent = 5;

  /**
   * m_timeBetweenUpdate (float)
   *
   * @carbon
   */
  @type.float32
  timeBetweenUpdate = 1;

  /**
   * m_agentRefs (std::vector<AgentRef>)
   *
   * @carbon
   */
  @type.array({ kind: "rawStruct", className: "EveKDdroneManagementTree::AgentRef" })
  agentRefs = [];

  /**
   * m_groupSearchReturnInfoBlock (std::vector<std::vector<std::vector<DroneAgent*>>>)
   *
   * @carbon
   */
  @type.array("std::vector<std::vector<DroneAgent>>")
  groupSearchReturnInfoBlock = [];

  /** Reused for Carbon's local searchRanges (EveKDdroneManagementTree.cpp:384), rebuilt each FindDronesInRange call. */
  _searchRanges = [];

  /** Carbon's local activeRange (EveKDdroneManagementTree.cpp:426), passed as int& through the recursive search; held here and reset per agent. */
  _activeRange = 0;

  /**
   * Builds the k-d tree over the agents and sizes the per-behavior search
   * result block (Carbon EveKDdroneManagementTree::CreateTree, cpp:18-42).
   *
   * The root AgentRef is copied into m_tree by value (cpp:28-29),
   * so the tree's root is a separate record from its agentRefs entry.
   *
   * @implemented
   * @param {Array} agents - DroneAgent records
   * @param {number} numberOfBehaviors
   * @carbon
   */
  CreateTree(agents, numberOfBehaviors)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveKDdroneManagementTree::CreateTree");
    try
    {
      if (agents.length === 0)
      {
        return;
      }

      this._ChangeAgentsIntoAgentRefs(agents);
      // AgentRef tree = *SplitSort( ... ); m_tree = tree; (cpp:28-29).
      Object.assign(this.tree, this._SplitSort(0, agents.length - 1, EveKDdroneManagementTree.PlaneType.Z));

      const infoBlock = this.groupSearchReturnInfoBlock;
      infoBlock.length = 0;
      for (let j = 0; j < numberOfBehaviors; j++)
      {
        const perAgentData = [];
        for (let i = 0; i < agents.length; i++)
        {
          perAgentData.push([]);
        }
        infoBlock.push(perAgentData);
      }
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Throttled incremental rebalance: every timeBetweenUpdate seconds each node
   * is checked against its children and locally re-sorted when the splitting
   * invariant broke (Carbon UpdateTree, cpp:44-55).
   *
   * @implemented
   * @param {number} dt - delta time in seconds
   * @carbon
   */
  UpdateTree(dt)
  {
    if (this.timeBetweenUpdate !== -1 && this.updateTimeCounter >= this.timeBetweenUpdate)
    {
      this.updateTimeCounter = 0;
      // m_tree = *CompareNodeToChildren( &m_tree ) (cpp:49): copied back by value.
      Object.assign(this.tree, this._CompareNodeToChildren(this.tree));
    }
    else
    {
      this.updateTimeCounter += dt;
    }
  }

  /**
   * Standard nearest-neighbour tree search for callers outside the behavior
   * group (Carbon FindClosestAgent, cpp:276-289).
   *
   * @implemented
   * @param {Float32Array} pos
   * @returns {Object|null} the closest DroneAgent record
   * @carbon
   */
  FindClosestAgent(pos)
  {
    // cpp:278.
    if (this.tree.agent === null)
    {
      return null;
    }

    const closest = {
      agent: this.tree.agent,
      rangeBetween: vec3.distance(this.tree.agent.position, pos)
    };
    this._FindClosestAgentRecursive(pos, this.tree, closest);
    return closest.agent;
  }

  /**
   * Batched range search for every agent against every behavior's search
   * radius at once (Carbon FindDronesInRange, cpp:374-430). The result is
   * indexed [behaviorIndex][agentIndex] -> agents in range (up to
   * maxFoundPerAgent per Carbon's early-out bookkeeping).
   *
   * @implemented
   * @param {Array} agents - DroneAgent records
   * @param {Array<number>} ranges - per-behavior search radii (-1 = don't care)
   * @param {number} behaviorGroupBoundingSphereRadius
   * @returns {Array} groupSearchReturnInfoBlock
   * Carbon declaration: EveKDdroneManagementTree::FindDronesInRange (trinity/trinity/Eve/SpaceObject/Children/Behaviors/EveKDdroneManagementTree.h:23).
   * @carbon
   */
  FindDronesInRange(agents, ranges, behaviorGroupBoundingSphereRadius)
  {
    const zone = TelemetryZone.begin(TrinityTelemetryCategory(), "EveKDdroneManagementTree::FindDronesInRange");
    try
    {
      const searchRanges = this._searchRanges;
      searchRanges.length = 0;
      for (let behaviorNumber = 0; behaviorNumber < ranges.length; behaviorNumber++)
      {
        const radius = ranges[behaviorNumber];
        searchRanges.push({
          behaviorNbr: behaviorNumber,
          radius: radius === -1 ? -1 : radius + behaviorGroupBoundingSphereRadius
        });
      }
      searchRanges.sort(EveKDdroneManagementTree._CompareSearchRanges);

      const infoBlock = this.groupSearchReturnInfoBlock;
      if (infoBlock.length)
      {
        for (let j = 0; j < ranges.length && j < infoBlock.length; j++)
        {
          for (let i = 0; i < agents.length && i < infoBlock[j].length; i++)
          {
            infoBlock[j][i].length = 0;
          }
        }
      }

      if (searchRanges.length === 0)
      {
        return infoBlock;
      }
      if (searchRanges[0].radius === -1)
      {
        return infoBlock;
      }

      this._SearchThroughTree(infoBlock, this.tree, agents, searchRanges);

      return infoBlock;
    }
    finally
    {
      TelemetryZone.end(zone);
    }
  }

  /**
   * Carbon SearchThroughTree (cpp:432-441): the per-agent driver - reset the
   * active range for each agent and run the recursive helper with the
   * agent's running index into the neighbour buckets.
   *
   * @param {Array} infoBlock The result lists, indexed by behavior and agent.
   * @param {object|null} node The tree root.
   * @param {Array} agents The agents to search for.
   * @param {Array} searchRanges The search ranges, sorted by descending radius.
   * @carbon
   */
  _SearchThroughTree(infoBlock, node, agents, searchRanges)
  {
    for (let c = 0; c < agents.length; c++)
    {
      this._activeRange = 0;
      this._SearchThroughTreeHelperFunction(infoBlock, node, agents[c], searchRanges, c);
    }
  }

  // Rebuilds the AgentRef shells over the live agents (Carbon
  // ChangeAgentsIntoAgentRefs, cpp:232-242).
  /**
   * Rebuilds the node shells, with default plane, bounds and null children, over the current live agents.
   *
   * @param {Array} agents The live agents.
   * @carbon
   */
  _ChangeAgentsIntoAgentRefs(agents)
  {
    const refs = this.agentRefs;
    refs.length = 0;
    for (let i = 0; i < agents.length; i++)
    {
      const agent = agents[i];
      refs.push({
        agent,
        planeType: EveKDdroneManagementTree.PlaneType.X,
        b: 0,
        e: 0,
        left: null,
        right: null
      });
    }
  }

  // Recursive median split over agentRefs[b..e] (Carbon SplitSort,
  // cpp:202-230).
  /**
   * Recursively median-splits a range of agent references along an axis, building the tree node by node and cycling the split axis at each level.
   *
   * @param {number} b First index of the range.
   * @param {number} e Last index of the range, inclusive.
   * @param {number} planeType The PlaneType axis to split on.
   * @returns {object|null} The subtree's root node, or null for an empty range.
   * @carbon
   */
  _SplitSort(b, e, planeType)
  {
    const refs = this.agentRefs;
    if (b === e)
    {
      refs[b].b = b;
      refs[b].e = e;
      refs[b].left = null;
      refs[b].right = null;
      return refs[b];
    }

    if (b > e)
    {
      return null;
    }

    this._SortByAxis(refs, b, e + 1, planeType);

    const m = b + ((e - b) >> 1);
    refs[m].b = b;
    refs[m].e = e;

    const nextPlane = EveKDdroneManagementTree._FindNextSplitAxis(planeType);
    refs[m].left = this._SplitSort(b, m - 1, nextPlane);
    refs[m].right = this._SplitSort(m + 1, e, nextPlane);

    return refs[m];
  }

  // Stamps planeType on the range then sorts it by that axis (Carbon
  // SortByAxis, cpp:261-271); the temporary subrange copy replaces
  // std::sort's in-place range sort and only allocates on the throttled
  // rebuild path.
  /**
   * Stamps the given split plane on a subrange of agent references and sorts that subrange along that axis.
   *
   * @param {Array} refs The node references.
   * @param {number} b First index of the subrange.
   * @param {number} endExclusive One past the last index of the subrange.
   * @param {number} planeType The PlaneType axis to sort along.
   * @carbon
   */
  _SortByAxis(refs, b, endExclusive, planeType)
  {
    for (let i = b; i < endExclusive; i++)
    {
      refs[i].planeType = planeType;
    }

    const range = refs.slice(b, endExclusive);
    range.sort((lhs, rhs) => lhs.agent.position[planeType] - rhs.agent.position[planeType]);
    for (let i = 0; i < range.length; i++)
    {
      refs[b + i] = range[i];
    }
  }

  // Checks each split invariant and locally re-sorts broken subtrees (Carbon
  // CompareNodeToChildren, cpp:58-110; the three per-axis cases collapse to
  // one indexed body on the shared vec3 layout).
  /**
   * Recursively checks a node's split invariant against its children and re-splits that subtree from scratch when it no longer holds.
   *
   * @param {object|null} node The subtree root.
   * @returns {object|null} The subtree root, re-split when its invariant broke; null for null.
   * @carbon
   */
  _CompareNodeToChildren(node)
  {
    if (node === null)
    {
      return null;
    }

    if (node.left === null && node.right === null)
    {
      return node;
    }

    const axis = node.planeType;
    if (this._IsBiggestOnAxis(node.left, node.agent.position[axis], axis) &&
      this._IsSmallestOnAxis(node.right, node.agent.position[axis], axis))
    {
      node.left = this._CompareNodeToChildren(node.left);
      node.right = this._CompareNodeToChildren(node.right);
      return node;
    }
    return this._SplitSort(node.b, node.e, axis);
  }

  // Carbon IsBiggestOnAxis (cpp:112-154): on the node's own split axis only
  // the bigger side needs checking; on other axes both sides do.
  /**
   * Whether a node and its relevant subtree all sit at or below a coordinate on an axis.
   *
   * @param {object|null} node The subtree root.
   * @param {number} n The coordinate to compare against.
   * @param {number} planeType The PlaneType axis.
   * @returns {boolean} True when the subtree sits at or below n on the axis.
   * @carbon
   */
  _IsBiggestOnAxis(node, n, planeType)
  {
    if (node === null)
    {
      return true;
    }

    const axis = node.planeType;
    if (planeType === axis)
    {
      return n >= node.agent.position[axis] && this._IsBiggestOnAxis(node.right, n, axis);
    }
    return n >= node.agent.position[axis] &&
      this._IsBiggestOnAxis(node.left, n, axis) &&
      this._IsBiggestOnAxis(node.right, n, axis);
  }

  // Carbon IsSmallestOnAxis (cpp:157-199): mirror of IsBiggestOnAxis.
  /**
   * Whether a node and its relevant subtree all sit at or above a coordinate on an axis.
   *
   * @param {object|null} node The subtree root.
   * @param {number} n The coordinate to compare against.
   * @param {number} planeType The PlaneType axis.
   * @returns {boolean} True when the subtree sits at or above n on the axis.
   * @carbon
   */
  _IsSmallestOnAxis(node, n, planeType)
  {
    if (node === null)
    {
      return true;
    }

    const axis = node.planeType;
    if (planeType === axis)
    {
      return n <= node.agent.position[axis] && this._IsSmallestOnAxis(node.left, n, axis);
    }
    return n <= node.agent.position[axis] &&
      this._IsSmallestOnAxis(node.left, n, axis) &&
      this._IsSmallestOnAxis(node.right, n, axis);
  }

  // Carbon FindClosestAgentRecursive (cpp:291-371): digs through the tree,
  // pruning half-spaces the best-so-far sphere cannot reach.
  /**
   * Recursively searches for the agent closest to a position, pruning subtrees that cannot beat the current best distance.
   *
   * @param {vec3} pos The position to search from.
   * @param {object|null} node The subtree root.
   * @param {{agent: object, rangeBetween: number}} closest The best match so far, updated in place.
   * @carbon
   */
  _FindClosestAgentRecursive(pos, node, closest)
  {
    if (node === null)
    {
      return;
    }

    const distToPoint = vec3.distance(node.agent.position, pos);
    if (closest.rangeBetween > distToPoint)
    {
      closest.rangeBetween = distToPoint;
      closest.agent = node.agent;
    }

    const axis = node.planeType;
    if (node.agent.position[axis] < pos[axis])
    {
      this._FindClosestAgentRecursive(pos, node.right, closest);
      if (node.agent.position[axis] + closest.rangeBetween > pos[axis])
      {
        this._FindClosestAgentRecursive(pos, node.left, closest);
      }
    }
    else
    {
      this._FindClosestAgentRecursive(pos, node.left, closest);
      if (node.agent.position[axis] - closest.rangeBetween < pos[axis])
      {
        this._FindClosestAgentRecursive(pos, node.right, closest);
      }
    }
  }

  // Per-agent range search body (Carbon SearchThroughTreeHelperFunction,
  // cpp:443-517), kept bug-compatible: a found agent is appended once, then
  // once or twice more depending on the fill state, and activeRange advances
  // when the widest range saturates.
  /**
   * Recursively collects one agent's neighbours into the per-behaviour result lists for each configured radius, narrowing the active range as the widest one fills.
   *
   * @param {Array} closeAgents The result lists, indexed by behavior and agent.
   * @param {object|null} node The subtree root.
   * @param {object} agent The agent whose neighbours are collected.
   * @param {Array} ranges The search ranges, sorted by descending radius.
   * @param {number} c Index of the agent in the result lists.
   * @carbon
   */
  _SearchThroughTreeHelperFunction(closeAgents, node, agent, ranges, c)
  {
    if (node === null)
    {
      return;
    }

    if (this._activeRange > ranges.length - 1)
    {
      return;
    }

    if (ranges[this._activeRange].radius === -1)
    {
      return;
    }

    const dist = vec3.squaredDistance(node.agent.position, agent.position);
    const range = ranges[this._activeRange].radius;

    if (dist < range * range)
    {
      EveKDdroneManagementTree._AddAgentToSearchLists(closeAgents, node, dist, ranges, this._activeRange, c);

      const found = closeAgents[ranges[this._activeRange].behaviorNbr][c].length;
      if (found < this.maxFoundPerAgent)
      {
        EveKDdroneManagementTree._AddAgentToSearchLists(closeAgents, node, dist, ranges, this._activeRange, c);
      }
      else if (found === this.maxFoundPerAgent)
      {
        EveKDdroneManagementTree._AddAgentToSearchLists(closeAgents, node, dist, ranges, this._activeRange, c);
        this._activeRange++;
      }
    }

    const axis = node.planeType;
    const delta = node.agent.position[axis] - agent.position[axis];
    if (delta <= range)
    {
      this._SearchThroughTreeHelperFunction(closeAgents, node.right, agent, ranges, c);
    }
    if (delta >= range)
    {
      this._SearchThroughTreeHelperFunction(closeAgents, node.left, agent, ranges, c);
    }
  }

  // Descending-radius ordering (Carbon compareRef for SearchRange, h:81-84).
  /**
   * Orders search ranges by descending radius.
   *
   * @param {{radius: number}} lhs The first search range.
   * @param {{radius: number}} rhs The second search range.
   * @returns {number} Positive when rhs has the larger radius.
   */
  static _CompareSearchRanges(lhs, rhs)
  {
    return rhs.radius - lhs.radius;
  }

  // Carbon AddAgentToSearchLists (cpp:519-532): the ranges are sorted
  // descending, so appending stops at the first range the agent falls out of.
  /**
   * Appends a found neighbour to every behaviour's result list whose radius it still falls within, stopping at the first it falls outside.
   *
   * @param {Array} closeAgents The result lists, indexed by behavior and agent.
   * @param {object} node The node holding the found agent.
   * @param {number} dist Squared distance to the found agent.
   * @param {Array} ranges The search ranges, sorted by descending radius.
   * @param {number} activeRange Index of the first range to test.
   * @param {number} agentNbr Index of the searching agent in the result lists.
   * @carbon
   */
  static _AddAgentToSearchLists(closeAgents, node, dist, ranges, activeRange, agentNbr)
  {
    for (let i = activeRange; i < ranges.length; i++)
    {
      if (dist < ranges[i].radius * ranges[i].radius)
      {
        closeAgents[ranges[i].behaviorNbr][agentNbr].push(node.agent);
      }
      else
      {
        break;
      }
    }
  }

  /**
   * Carbon EveKDdroneManagementTree::RenderDebugInfo (cpp:534-542): the
   * outer debug box, then every split plane of the tree.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {mat4} parentWorldLocation Only its translation offsets the split planes.
   * @carbon
   */
  RenderDebugInfo(renderer, parentWorldLocation)
  {
    const debugSquareCorner1 = vec3.set(DEBUG_SQUARE_CORNER1, this.debugSquareSize, this.debugSquareSize, this.debugSquareSize);
    const debugSquareCorner2 = vec3.scale(DEBUG_SQUARE_CORNER2, debugSquareCorner1, -1);

    // Carbon draws this outer box without the pwt offset the split planes get.
    renderer.DrawBox__MinMax(Tr2DebugObjectReference.create__Object(null), debugSquareCorner1, debugSquareCorner2, ITr2DebugRenderer2.Effect.Wireframe, Tr2DebugColor.create__Uint32(0xff555555));
    const pwt = mat4.getTranslation(DEBUG_PWT, parentWorldLocation);
    this._DrawDebugTree(renderer, this.tree, debugSquareCorner1, debugSquareCorner2, pwt);
  }

  /**
   * Carbon EveKDdroneManagementTree::DrawDebugTree (cpp:544-589): draws a
   * node's split plane as a thin box with its inner lines, recurses into both
   * halves, and grows debugSquareSize to 1.5 times the node's largest
   * absolute coordinate.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {object|null} tree The AgentRef node.
   * @param {vec3} debugSquareCorner1
   * @param {vec3} debugSquareCorner2
   * @param {vec3} pwt The parent world translation.
   * @carbon
   */
  _DrawDebugTree(renderer, tree, debugSquareCorner1, debugSquareCorner2, pwt)
  {
    if (tree === null)
    {
      return;
    }

    if (tree.left === null && tree.right === null)
    {
      return;
    }

    // Carbon's per-call Vector3 locals, pooled because the recursion needs one
    // pair per depth; released after the last use below.
    const newCorner1 = vec3.alloc();
    const newCorner2 = vec3.alloc();
    const { Wireframe } = ITr2DebugRenderer2.Effect;

    switch (tree.planeType)
    {
      case EveKDdroneManagementTree.PlaneType.X:
        vec3.set(newCorner1, tree.agent.position[0] + Math.fround(0.1), debugSquareCorner1[1], debugSquareCorner1[2]);
        vec3.set(newCorner2, tree.agent.position[0] - Math.fround(0.1), debugSquareCorner2[1], debugSquareCorner2[2]);
        renderer.DrawBox__MinMax(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_MIN, newCorner1, pwt), vec3.add(DEBUG_MAX, newCorner2, pwt), Wireframe, Tr2DebugColor.create__Uint32(0xff2222ff));
        this._DrawSquareInnerLines(renderer, tree.agent.position, newCorner1, newCorner2, color.fromARGB(DEBUG_COLOR, 0xff2222ff), EveKDdroneManagementTree.PlaneType.X, pwt);
        this._DrawDebugTree(renderer, tree.left, newCorner1, debugSquareCorner2, pwt);
        this._DrawDebugTree(renderer, tree.right, debugSquareCorner1, newCorner2, pwt);
        break;
      case EveKDdroneManagementTree.PlaneType.Y:
        vec3.set(newCorner1, debugSquareCorner1[0], tree.agent.position[1] + Math.fround(0.1), debugSquareCorner1[2]);
        vec3.set(newCorner2, debugSquareCorner2[0], tree.agent.position[1] - Math.fround(0.1), debugSquareCorner2[2]);
        renderer.DrawBox__MinMax(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_MIN, newCorner1, pwt), vec3.add(DEBUG_MAX, newCorner2, pwt), Wireframe, Tr2DebugColor.create__Uint32(0xff22ff22));
        this._DrawSquareInnerLines(renderer, tree.agent.position, newCorner1, newCorner2, color.fromARGB(DEBUG_COLOR, 0xff22ff22), EveKDdroneManagementTree.PlaneType.Y, pwt);
        this._DrawDebugTree(renderer, tree.left, newCorner1, debugSquareCorner2, pwt);
        this._DrawDebugTree(renderer, tree.right, debugSquareCorner1, newCorner2, pwt);
        break;
      case EveKDdroneManagementTree.PlaneType.Z:
        vec3.set(newCorner1, debugSquareCorner1[0], debugSquareCorner1[1], tree.agent.position[2] + Math.fround(0.1));
        vec3.set(newCorner2, debugSquareCorner2[0], debugSquareCorner2[1], tree.agent.position[2] - Math.fround(0.1));
        renderer.DrawBox__MinMax(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_MIN, newCorner1, pwt), vec3.add(DEBUG_MAX, newCorner2, pwt), Wireframe, Tr2DebugColor.create__Uint32(0xffff2222));
        this._DrawSquareInnerLines(renderer, tree.agent.position, newCorner1, newCorner2, color.fromARGB(DEBUG_COLOR, 0xffff2222), EveKDdroneManagementTree.PlaneType.Z, pwt);
        this._DrawDebugTree(renderer, tree.left, newCorner1, debugSquareCorner2, pwt);
        this._DrawDebugTree(renderer, tree.right, debugSquareCorner1, newCorner2, pwt);
        break;
    }
    vec3.unalloc(newCorner1);
    vec3.unalloc(newCorner2);

    this.debugSquareSize = Math.max(Math.max(Math.max(this.debugSquareSize, 1.5 * Math.abs(tree.agent.position[0])),
      1.5 * Math.abs(tree.agent.position[1])),
    1.5 * Math.abs(tree.agent.position[2]));
  }

  /**
   * Carbon EveKDdroneManagementTree::DrawSquareInnerLines (cpp:591-615):
   * four lines from the agent to the split plane's corners.
   *
   * @implemented
   * @param {ITr2DebugRenderer2} renderer
   * @param {vec3} agentPos
   * @param {vec3} P1
   * @param {vec3} P2
   * @param {Float32Array} C A Color, as Carbon takes it.
   * @param {number} pt A PlaneType.
   * @param {vec3} pwt The parent world translation.
   * @carbon
   */
  _DrawSquareInnerLines(renderer, agentPos, P1, P2, C, pt, pwt)
  {
    switch (pt)
    {
      case EveKDdroneManagementTree.PlaneType.X:
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P1, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P2, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, agentPos[0], P1[1], P2[2]), pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, agentPos[0], P2[1], P1[2]), pwt), Tr2DebugColor.create__Color(C));
        break;
      case EveKDdroneManagementTree.PlaneType.Y:
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P1, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P2, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, P1[0], agentPos[1], P2[2]), pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, P2[0], agentPos[1], P1[2]), pwt), Tr2DebugColor.create__Color(C));
        break;
      case EveKDdroneManagementTree.PlaneType.Z:
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P1, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, P2, pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, P1[0], P2[1], agentPos[2]), pwt), Tr2DebugColor.create__Color(C));
        renderer.DrawLine(Tr2DebugObjectReference.create__Object(null), vec3.add(DEBUG_FROM, agentPos, pwt), vec3.add(DEBUG_TO, vec3.set(DEBUG_TO, P2[0], P1[1], agentPos[2]), pwt), Tr2DebugColor.create__Color(C));
        break;
    }
  }

  // X -> Y -> Z -> X (Carbon FindNextSplitAxis, cpp:244-259).
  /**
   * Cycles the split axis in the order X, Y, Z and back to X.
   *
   * @param {number} planeType The current PlaneType axis.
   * @returns {number} The next PlaneType axis.
   * @carbon
   */
  static _FindNextSplitAxis(planeType)
  {
    switch (planeType)
    {
      case EveKDdroneManagementTree.PlaneType.X:
        return EveKDdroneManagementTree.PlaneType.Y;
      case EveKDdroneManagementTree.PlaneType.Y:
        return EveKDdroneManagementTree.PlaneType.Z;
      default:
        return EveKDdroneManagementTree.PlaneType.X;
    }
  }

  /** @carbon */
  static PlaneType = PlaneType;

}
