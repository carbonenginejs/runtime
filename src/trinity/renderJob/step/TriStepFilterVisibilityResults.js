// Source: trinity/trinity/RenderJob/TriStepFilterVisibilityResults.h
import { exposure as be } from "#be";
// Hand-maintained from Carbon source, promoted out of generated intake.
import { type } from "#schema";
import { TriRenderStep } from "./TriRenderStep.js";
import { FilterType } from "../../generated/renderJob/enums.js";
import { blue, BlueList, IRoot } from "#blue";
import "../../core/context/Tr2VisibilityResults/Tr2VisibilityEvent.js";

/** A render step that filters one visibility-result set into another by event and object filter. */
@be.define({
  name: "TriStepFilterVisibilityResults",
  // TriStepFilterVisibilityResults.h:22-23: the C++ base list, in Carbon's order.
  inherit: [ TriRenderStep ],
  members: [
    [ be.ATTR_CHOOSER, "eventFilter", be.READWRITE | be.PERSIST, "trinity.TRIVISIBILITY_EVENT_TYPE" ],
    [ be.ATTR_CHOOSER, "filterType", be.READWRITE | be.PERSIST | be.ENUM, "trinity.TriStepFilterVisibilityResults.FilterType" ],
    [ be.ATTR, "objects", be.READ | be.PERSIST ],
    [ be.ATTR, "inputResults", be.READWRITE | be.PERSIST ],
    [ be.ATTR, "outputResults", be.READWRITE | be.PERSIST ],
    [ be.METHOD, "__init__", be.WRAP_OPTIONAL_ARGS, 4 ]
  ],
  chainTo: TriRenderStep
})

export class TriStepFilterVisibilityResults extends TriRenderStep
{

  /**
   * m_eventFilter (uint32_t) [READWRITE, PERSIST]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/RenderJob/TriStepFilterVisibilityResults_Blue.cpp:62); chooser TriVisibilityEventTypeChooser (trinity/trinity/RenderJob/TriStepFilterVisibilityResults_Blue.cpp:7).
   */
  @type.uint32
  eventFilter = 0xffffffff;

  /**
   * m_filterType (FilterType - enum FilterType) [READWRITE, PERSIST, ENUM]
   * Carbon: MAP_ATTRIBUTE_WITH_CHOOSER (trinity/trinity/RenderJob/TriStepFilterVisibilityResults_Blue.cpp:69); chooser TriVisibilityResultsFilterTypeChooser (trinity/trinity/RenderJob/TriStepFilterVisibilityResults_Blue.cpp:44).
   */
  @type.int32
  @type.enum("trinity.TriStepFilterVisibilityResults.FilterType")
  filterType = 1;

  /** m_inputResults (Tr2VisibilityResultsPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2VisibilityResults")
  inputResults = null;

  /** m_objects (PIRootVector) [READ, PERSIST] */
  @type.list("IRoot")
  objects = new BlueList();

  /** m_outputResults (Tr2VisibilityResultsPtr) [READWRITE, PERSIST] */
  @type.object.ref("Tr2VisibilityResults")
  outputResults = null;

  /**
   * Carbon method __init__ -> py__init__ (MAP_METHOD_AND_WRAP_OPTIONAL_ARGS).
   *
   * @implemented
   * @param {Tr2VisibilityResults|null} [input] The visibility results read from.
   * @param {Tr2VisibilityResults|null} [output] The visibility results written to.
   * @param {number} [eventFilter] The event-type bitfield; omitted keeps the current one.
   * @param {number} [filter] The FilterType value; omitted keeps the current one.
   */
  __init__(input = null, output = null, eventFilter = undefined, filter = undefined)
  {
    this.SetInputResults(input);
    this.SetOutputResults(output);
    if (eventFilter !== undefined) this.SetEventFilter(eventFilter);
    if (filter !== undefined) this.SetFilterType(filter);
  }

  /**
   * Carbon SetEventFilter (cpp:98): the event-type bitfield Execute masks by.
   *
   * @implemented
   * @param {number} eventFilter The event-type bitfield; stored as an unsigned integer.
   * @carbon
   */
  SetEventFilter(eventFilter)
  {
    this.eventFilter = Number(eventFilter) >>> 0;
  }

  /**
   * Carbon SetFilterType (cpp:112): ONLY_ vs EXCLUDE_OBJECTS_IN_LIST.
   *
   * @implemented
   * @param {number} filterType The FilterType value.
   * @carbon
   */
  SetFilterType(filterType)
  {
    this.filterType = Number(filterType) | 0;
  }

  /**
   * Carbon SetInputResults (h:49-52): the non-owning source result set.
   *
   * @implemented
   * @param {Tr2VisibilityResults|null} results The visibility results read from.
   * @carbon
   */
  SetInputResults(results)
  {
    this.inputResults = results ?? null;
  }

  /**
   * Carbon SetOutputResults (h:53-56): the non-owning destination set.
   *
   * @implemented
   * @param {Tr2VisibilityResults|null} results The visibility results written to.
   * @carbon
   */
  SetOutputResults(results)
  {
    this.outputResults = results ?? null;
  }

  /**
   * Filters the input visibility results into the output set using the event and object masks.
   *
   * @adapted
   * @returns {number} RS_OK.
   * @carbon
   */
  Execute()
  {
    if (this.inputResults && this.outputResults)
    {
      this.outputResults.Clear();
      for (const event of this.inputResults.GetEvents())
      {
        const eventType = event.eventType;
        if (!(eventType & this.eventFilter)) continue;
        const userData = event.userData;
        if (userData)
        {
          const listed = this.objects.includes(userData);
          if (this.filterType === TriStepFilterVisibilityResults.FilterType.EXCLUDE_OBJECTS_IN_LIST ? listed : !listed) continue;
        }
        this.outputResults.AddVisibilityEvent(event);
      }
    }
    return TriRenderStep.Result.RS_OK;
  }

  /** @carbon */
  static FilterType = FilterType;

}
