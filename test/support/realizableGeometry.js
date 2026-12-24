import { prepareResourceFixture, resourceIdentityFixture } from "./resourceFixtures.js";
import { TriGeometryRes } from "../../npm/dist/trinity/resources/geometry/index.js";

const POSITION_DECL = [ { usage: "Position", usageIndex: 0, type: "Float32", elementCount: 3, offset: 0 } ];
const TRIANGLE = [ -1, -1, 0, 1, -1, 0, 0, 1, 0 ];

/**
 * Fills a geometry resource with one mesh the shared geometry buffer can hold - three vertices, one triangle per
 * area by default - and prepares it, so the batch builders can realize its LOD when they build a batch. They do that
 * through the main-thread context, so a test that builds mesh batches also gives that context a device
 * (MainStubContext).
 *
 * @param {object} [options] The geometry's shape.
 * @param {TriGeometryRes} [options.resource] The resource to fill; a new TriGeometryRes by default.
 * @param {string} [options.path] Its res path.
 * @param {number} [options.primitiveCount] Triangles per area.
 * @param {number} [options.areaCount] Areas.
 * @param {Array<object>} [options.decl] The vertex declaration.
 * @param {object} [options.vertex] The vertex channels, three vertices each.
 * @returns {TriGeometryRes} The prepared resource.
 */
export function RealizableGeometry({
  resource = new TriGeometryRes(),
  path = "res:/geometry/fixture.cmf",
  primitiveCount = 1,
  areaCount = 5,
  decl = POSITION_DECL,
  vertex = { position: TRIANGLE }
} = {})
{
  resourceIdentityFixture(resource, path);
  const areas = [], faces = [];
  for (let i = 0; i < areaCount; i++)
  {
    areas.push({ firstElement: i, elementCount: primitiveCount });
    faces.push(0, 1, 2);
  }
  resource.ReadCMFFile({ meshes: [ { decl, vertex, indices: [ { faces } ], areas } ] });
  prepareResourceFixture(resource);
  return resource;
}
