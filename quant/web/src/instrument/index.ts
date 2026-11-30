// The page grammar every tab shares: `import { Instrument, Scope, Rail, useSelection } from "../instrument";`
export { Instrument, Rail, RailHead, RailSection, Figures, Reading, Chips, Caveats, Method, Lineage, RangeBar, type Figure, type Chip } from "./Instrument";
export { Scope, ShapeKey, type ScopeProps, type ScopePoint, type ScopeLink, type ScopeLine, type ScopeBar, type ScopeMark, type Shape, type Tone } from "./Scope";
export { useSelection, selClass, SEL_PARAM } from "./select";
export { useLineage, useMachineGraph, lineageOf, machineHref, nodeId, type Lineage as LineageData } from "./lineage";
export type { Axis } from "./geom";
