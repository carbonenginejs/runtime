import { meta } from "#schema";
// Source: trinity/trinity/Eve/UI/EveLineSet.h
import { vec3 } from "#math/vec3";
import { vec4 } from "#math/vec4";
import { type } from "#schema";


/**
 * One line in an EveLineSet: two endpoints, each with its own colour.
 *
 * @carbon
 */
@meta.define("EveLineData")
export class EveLineData
{
  /** @carbon */
  @type.vec3
  position1 = vec3.create();

  /** @carbon */
  @type.color
  color1 = vec4.create();

  /** @carbon */
  @type.vec3
  position2 = vec3.create();

  /** @carbon */
  @type.color
  color2 = vec4.create();
}
