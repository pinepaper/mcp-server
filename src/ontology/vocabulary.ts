/**
 * PP: VOCABULARY — Types, Edges, Math Functions, Patterns, Generators
 *
 * Ported from FxTool/js/ontology/Vocabulary.js to typed TypeScript.
 *
 * ## Directionality Convention
 * All binary edges read **source → target**: "source <verb> target".
 * Example: `app.addRelation(moonId, earthId, 'orbits')` → "moon orbits earth".
 *
 * ## Behavior Types
 * - **constraint**: Continuously enforced each frame (orbits, follows, attached_to…)
 * - **trigger**: Fire-and-forget or transient (indicates, grows_from, circumscribes)
 * - **procedural**: Expression/noise-driven, no target required (wiggle, time_expression, driven_by)
 *
 * ## MCP Tool References
 * Types and edges include `mcpTool` / `mcpToolRef` fields linking each vocabulary
 * entry to the MCP tool that creates or manipulates it.
 *
 * @module ontology/vocabulary
 * @version 0.4.0
 */

import { UPSTREAM_ITEM_TYPE_MAP, UPSTREAM_TYPES } from './upstream-vocabulary.js';
import type { PinePaperVocabulary } from './types.js';

// =============================================================================
// PP: VOCABULARY
// =============================================================================

export const PP_VOCABULARY: PinePaperVocabulary = {
  // --- Node Types (Canvas Primitives) ---
  types: {
    // Abstract hierarchy parents
    'pp:CanvasElement':  { anchor: 'schema:CreativeWork', description: 'Abstract canvas element', abstract: true },
    'pp:CanvasShape':    { anchor: null, description: 'Abstract shape element', abstract: true, parentType: 'pp:CanvasElement' },
    'pp:CanvasText':     { anchor: null, description: 'Abstract text element', abstract: true, parentType: 'pp:CanvasElement' },
    'pp:CanvasContainer':{ anchor: null, description: 'Abstract container element', abstract: true, parentType: 'pp:CanvasElement' },
    'pp:DiagramElement': { anchor: null, description: 'Abstract diagram element', abstract: true, parentType: 'pp:CanvasElement' },
    'pp:GeoElement':     { anchor: null, description: 'Abstract geographic element', abstract: true, parentType: 'pp:CanvasElement' },
    // A SURFACE IS NOT A SHAPE. Shapes are built as items in the scene tree and
    // drawn from their geometry; a surface has no geometry to build — it is
    // EVALUATED, per pixel or per sample, at the moment a frame is drawn. That
    // is why these have no anchor in the shape hierarchy and why the browser
    // engine cannot construct one: they are a different kind of thing, and the
    // ontology should say so rather than file them under Path because they end
    // up as pixels too.
    'pp:CanvasSurface':  { anchor: null, description: 'Abstract procedural surface — evaluated at render time rather than built as a scene item', abstract: true, parentType: 'pp:CanvasElement' },
    // Concrete types
    'pp:Template':      { anchor: 'schema:VisualArtwork', description: 'A motion graphics template' },
    'pp:Text':          { anchor: 'schema:CreativeWork',  description: 'Text element', parentType: 'pp:CanvasText', mcpTool: 'pinepaper_create_item' },
    'pp:Circle':        { anchor: null, description: 'Circle shape (geometrically: ellipse where rx=ry)', parentType: 'pp:CanvasShape', geometricSupertype: 'pp:Ellipse', mcpTool: 'pinepaper_create_item' },
    'pp:Rectangle':     { anchor: null, description: 'Rectangle shape', parentType: 'pp:CanvasShape', mcpTool: 'pinepaper_create_item' },
    'pp:Path':          { anchor: null, description: 'Vector path — semantically incomplete without open/closed distinction. Defined by its curveType (mathematical function family). Refined to OpenPath or ClosedPath during graph extraction.', parentType: 'pp:CanvasShape', mcpTool: 'pinepaper_create_item' },
    'pp:OpenPath':      { anchor: null, description: 'Open path (trajectory/stroke) — has start and end points, does not enclose area.', parentType: 'pp:Path', mcpTool: 'pinepaper_create_item' },
    'pp:ClosedPath':    { anchor: null, description: 'Closed path (region/boundary) — encloses area, no start/end distinction.', parentType: 'pp:Path', mcpTool: 'pinepaper_create_item' },
    'pp:Star':          { anchor: null, description: 'Star shape (geometrically: concave polygon with alternating radii)', parentType: 'pp:CanvasShape', geometricSupertype: 'pp:Polygon', mcpTool: 'pinepaper_create_item' },
    'pp:Triangle':      { anchor: null, description: 'Triangle shape (geometrically: 3-sided polygon)', parentType: 'pp:CanvasShape', geometricSupertype: 'pp:Polygon', mcpTool: 'pinepaper_create_item' },
    'pp:Polygon':       { anchor: null, description: 'N-sided regular polygon', parentType: 'pp:CanvasShape', mcpTool: 'pinepaper_create_item' },
    'pp:Ellipse':       { anchor: null, description: 'Ellipse shape', parentType: 'pp:CanvasShape', mcpTool: 'pinepaper_create_item' },
    'pp:ShaderSurface': { anchor: null, description: 'Lit surface evaluated per pixel by a fragment program (water, liquid_metal, heatmap, gem_smoke). Carries its own light and material; can be placed behind the vector art as scenery.', parentType: 'pp:CanvasSurface', mcpTool: 'pinepaper_create_item' },
    'pp:ParametricField':{ anchor: null, description: 'A field of marks whose position, size and alpha are expressions of the sample index and the clock — one expression, many marks, re-evaluated every frame.', parentType: 'pp:CanvasSurface', mcpTool: 'pinepaper_create_item' },
    'pp:Line':          { anchor: null, description: 'Line segment — 2-point open path with curveType: linear', parentType: 'pp:CanvasShape', geometricSupertype: 'pp:OpenPath', defaultCurveType: 'linear', mcpTool: 'pinepaper_create_item' },
    'pp:Arc':           { anchor: null, description: 'Arc segment — open path subset with curveType: arc', parentType: 'pp:CanvasShape', geometricSupertype: 'pp:OpenPath', defaultCurveType: 'arc', mcpTool: 'pinepaper_create_item' },
    'pp:Group':         { anchor: null, description: 'Item group/container', parentType: 'pp:CanvasContainer' },
    'pp:LetterCollage': { anchor: null, description: 'Styled text collage', parentType: 'pp:CanvasText', mcpTool: 'pinepaper_create_item' },
    'pp:Precomp':       { anchor: null, description: 'Nested composition', parentType: 'pp:CanvasContainer' },
    'pp:Skeleton':      { anchor: null, description: 'Rigging skeleton', parentType: 'pp:CanvasContainer', mcpTool: 'pinepaper_rigging' },
    'pp:Bone':          { anchor: null, description: 'Skeleton bone', parentType: 'pp:CanvasElement', mcpTool: 'pinepaper_rigging' },
    // Rigging concepts (mirrors FxTool Vocabulary.js). Consolidated onto pinepaper_rigging.
    'pp:Pose':          { anchor: null, description: 'Named bone-angle map saved on a skeleton, addressable by id. Multiple poses form a pose library.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:BreakdownPose': { anchor: null, description: 'A pose keyframe that shapes the ARC and SPACING of the transition between key poses. Carries favor (−1..1 spacing bias) and a breakdown flag; turns robotic pose-to-pose into believable motion.', parentType: 'pp:Pose', mcpTool: 'pinepaper_rigging' },
    'pp:TimingCurve':   { anchor: null, description: 'A per-segment cubic-bezier ease with y UNCLAMPED (overshoot/anticipation representable) — a Disney timing chart as data. Overrides the named ease on a pose keyframe.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:PoseOverlap':   { anchor: null, description: 'Per-bone timing offsets on a pose keyframe { boneId: lag∈[0,0.95) } — lagged bones trail so the tip drags the root: overlapping action / follow-through.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:MovingHold':    { anchor: null, description: 'A pose hold that slowly DRIFTS toward the next key (by holdDrift) instead of dead-stopping — keeps a held pose alive and anticipating.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:IKTargetPath':  { anchor: null, description: "A spatial motion PATH (bezier waypoints) an IK chain's effector follows, so it travels an ARC instead of a straight line to a static target.", parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:ShapeKey':      { anchor: null, description: 'Per-item visual delta (segments, opacity, color, size) saved on a skeleton with a rest baseline. Weighted blends drive facial-style animation.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:IKChain':       { anchor: null, description: 'Inverse-kinematics chain on a skeleton — ordered bones + solver (fabrik / two_bone / ccd), optional pole vector, optional driving target item.', parentType: 'pp:Concept', mcpTool: 'pinepaper_rigging' },
    'pp:Glyph':         { anchor: null, description: 'A single character rendered as an editable vector outline (CompoundPath) — distinct from pp:Text (system-font text). Use to animate, morph, or boolean a letter as geometry.', parentType: 'pp:CanvasShape', mcpTool: 'pinepaper_execute_custom_code' },
    'pp:DiagramShape':  { anchor: null, description: 'Flowchart/UML shape', parentType: 'pp:DiagramElement', mcpTool: 'pinepaper_create_diagram_shape' },
    // Flowchart shape subtypes
    'pp:FlowchartShape':    { anchor: null, description: 'Abstract flowchart shape', abstract: true, parentType: 'pp:DiagramShape' },
    'pp:ProcessShape':      { anchor: null, description: 'Process/task step', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:Task' },
    'pp:DecisionShape':     { anchor: null, description: 'Decision/gateway diamond', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:ExclusiveGateway' },
    'pp:TerminalShape':     { anchor: null, description: 'Start/end terminal', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:Event' },
    'pp:DataShape':         { anchor: null, description: 'Data input/output parallelogram', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:DataObject' },
    'pp:DocumentShape':     { anchor: null, description: 'Document shape', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:DataObject' },
    'pp:DatabaseShape':     { anchor: null, description: 'Database/data store cylinder', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:DataStore' },
    'pp:PreparationShape':  { anchor: null, description: 'Preparation/setup step', parentType: 'pp:FlowchartShape', bpmnEquivalent: 'bpmn:Task' },
    // UML shape subtypes
    'pp:UMLShape':          { anchor: null, description: 'Abstract UML shape', abstract: true, parentType: 'pp:DiagramShape' },
    'pp:UMLClassShape':     { anchor: null, description: 'UML class box', parentType: 'pp:UMLShape' },
    'pp:UMLUseCaseShape':   { anchor: null, description: 'UML use case ellipse', parentType: 'pp:UMLShape' },
    'pp:UMLActorShape':     { anchor: null, description: 'UML actor stick figure', parentType: 'pp:UMLShape' },
    // Network shape subtypes
    'pp:NetworkShape':      { anchor: null, description: 'Abstract network topology shape', abstract: true, parentType: 'pp:DiagramShape' },
    'pp:CloudShape':        { anchor: null, description: 'Cloud/service shape', parentType: 'pp:NetworkShape' },
    'pp:ServerShape':       { anchor: null, description: 'Server/host shape', parentType: 'pp:NetworkShape' },
    // Connector subtypes
    'pp:Connector':     { anchor: null, description: 'Diagram connector', parentType: 'pp:DiagramElement', mcpTool: 'pinepaper_connect' },
    'pp:SequenceConnector':    { anchor: null, description: 'Sequence/control flow connector', parentType: 'pp:Connector', bpmnEquivalent: 'bpmn:SequenceFlow' },
    'pp:DataConnector':        { anchor: null, description: 'Data flow connector', parentType: 'pp:Connector', bpmnEquivalent: 'bpmn:DataAssociation' },
    'pp:AssociationConnector': { anchor: null, description: 'Association connector', parentType: 'pp:Connector', bpmnEquivalent: 'bpmn:Association' },
    'pp:DependencyConnector':  { anchor: null, description: 'Dependency connector', parentType: 'pp:Connector' },
    'pp:MapRegion':     { anchor: 'schema:AdministrativeArea', description: 'Geographic region', parentType: 'pp:GeoElement', mcpTool: 'pinepaper_load_map' },
    'pp:Marker':        { anchor: 'schema:Place', description: 'Map marker', parentType: 'pp:GeoElement', mcpTool: 'pinepaper_add_marker' },
    'pp:MaskedItem':    { anchor: null, description: 'Item with clipping mask', parentType: 'pp:CanvasElement' },
    'pp:Image':         { anchor: 'schema:ImageObject', description: 'Raster/bitmap image', parentType: 'pp:CanvasElement' },
    'pp:CompoundPath':  { anchor: null, description: 'Multiple sub-paths as single item (SVG imports, boolean ops)', parentType: 'pp:CanvasShape' },
    // Data Visualization
    'pp:DataVizElement': { anchor: null, description: 'Abstract data visualization element', abstract: true, parentType: 'pp:CanvasElement' },
    'pp:BarChart':       { anchor: null, description: 'Bar chart — rectangular marks on Cartesian axes', parentType: 'pp:DataVizElement', mcpTool: 'pinepaper_create_chart' },
    'pp:LineChart':      { anchor: null, description: 'Line chart — connected trajectory marks', parentType: 'pp:DataVizElement', mcpTool: 'pinepaper_create_chart' },
    'pp:ScatterPlot':    { anchor: null, description: 'Scatter plot — point marks encoding two quantitative variables', parentType: 'pp:DataVizElement', mcpTool: 'pinepaper_create_chart' },
    'pp:AreaChart':      { anchor: null, description: 'Area chart — filled region under a line', parentType: 'pp:DataVizElement', mcpTool: 'pinepaper_create_chart' },
    // Geometric construction sequencing (Layer 3/4) — abstract concepts, not canvas items
    'pp:Concept':              { anchor: 'schema:Intangible', description: 'Abstract non-visual concept node', abstract: true },
    'pp:ConstructionSequence': { anchor: null, description: 'Ordered set of pp:ConstructionStep, played on the timeline to reveal a geometric construction one step at a time (replayable, scrubbable). Persisted as timed pp:constructionReveal relations, not a script.', parentType: 'pp:Concept', mcpTool: 'pinepaper_construction_sequence' },
    'pp:ConstructionStep':     { anchor: null, description: 'One step of a pp:ConstructionSequence: the item(s) introduced at a given stepOrder, mapped to a timeline reveal time (stepOrder × stepDuration).', parentType: 'pp:Concept', mcpTool: 'pinepaper_construction_sequence' },
    // Object detection — a detected object promoted to an image-anchored design node
    // (relational compositing). Concrete classes (pp:DetectedPerson, …) are dynamic,
    // each rdfs:subClassOf its Wikidata entity; this is their shared root.
    'pp:DetectedObject':       { anchor: null, description: 'An object detected in an image (on-device DETR/YOLO), promoted to a typed, raster-anchored design node that relations can bind to. Concrete classes (pp:DetectedPerson, pp:DetectedCat, …) are Wikidata-aliased subtypes emitted at detection time.', parentType: 'pp:Concept', mcpTool: 'pinepaper_detect_objects' },
    // A design proof: one measured answer to "can this be built, by which route, at what cost, on which build".
    // Not a canvas item: pinepaper_design_proof checks and records it without compiling a scene.
    'pp:DesignProof':          { anchor: null, description: 'A measured proof that a design is (or is not) buildable: subject, route, scene and artifact references, the server and studio builds, cost, and a verdict, with edges to what it exercises, verifies, refutes, exhibits, supersedes and is an instance of.', parentType: 'pp:Concept', mcpTool: 'pinepaper_design_proof' },
    // Relative timing, staggers, FLIP, playback rate and input-driven playback.
    // GSAP's vocabulary for concepts the engine had no NAME for; the maths and
    // the implementations are PinePaper's own.
    'pp:TimelinePosition':    { anchor: 'wd:Q1058791', description: 'WHEN something happens, said relative to something else rather than in absolute seconds. "A quarter second after the title finishes" is how people describe timing; making the author convert that by hand is what breaks whenever an earlier clip changes length. A percentage means different things by form: "-=25%" is a quarter of the clip being INSERTED, "<25%" a quarter of the PREVIOUS one.', parentType: 'pp:Concept', mcpTool: 'pinepaper_sequence' },
    'pp:Pattern':             { anchor: null, description: 'Many items moved by ONE stored declaration instead of one keyframe track each: a wave through a row of letters, a stagger across a grid. The pattern is the node; its members are listed by id, name glob or tag, and changing one parameter changes every member. Saved, undone and restored as one.', parentType: 'pp:Concept', mcpTool: 'pinepaper_pattern' },
    'pp:Stagger':             { anchor: null, description: 'The shape of a delay across many items. Where it STARTS and how it SPREADS is what makes a stagger read as designed rather than as a queue. `each` fixes the gap between neighbours (more items ⇒ longer); `amount` fixes the total (more items ⇒ they crowd). Delays land on the channel the engine and the SMIL exporter already read.', parentType: 'pp:Concept', mcpTool: 'pinepaper_stagger' },
    'pp:StaggerOrigin':       { anchor: null, description: 'Where a stagger begins, and therefore which way it travels: start | end | center | edges | random. The same gap measured from the centre instead of index 0 is the difference between a queue and a ripple.', abstract: true, parentType: 'pp:Stagger' },
    'pp:Flip':                { anchor: null, description: 'A transition DERIVED from a change rather than described — record where things are, let arbitrary code rearrange them, and the motion is the difference. The one animation an author never has to specify, which is what makes it usable for layout changes nobody could enumerate. Named for First, Last, Invert, Play.', parentType: 'pp:Concept', mcpTool: 'pinepaper_flip' },
    'pp:TimeScale':           { anchor: null, description: 'The rate the scene clock runs at. 1 is real time, 0 freezes without stopping, negative runs backwards. Changing it rebases the clock so the current position is preserved. Export is deliberately unaffected — a scene watched at half speed still exports its real duration.', parentType: 'pp:Concept', mcpTool: 'pinepaper_play_timeline' },
    'pp:InputDrivenPlayback': { anchor: 'wd:Q119906', description: 'Progress driven by an input instead of by a clock. Scroll is the canonical case — the scene advances only as far as the reader has got, which is what makes a scroll-told story a story rather than a video on a page. Anchors say where the range starts and ends; scrub makes the played position chase the input rather than snap to it.', parentType: 'pp:Concept', mcpTool: 'pinepaper_play_timeline' },
    // Hatching — value through line density. The maths is p5.brush's, reimplemented
    // from source as VECTOR: vendoring it would put a WebGL2 raster renderer in
    // front of Paper's geometry and forfeit SVG export and the relation graph.
    'pp:Hatching':  { anchor: 'wd:Q1194492', description: 'Ruling a region with closely spaced lines so that DENSITY states value — the same shape at 6px and 3px spacing reads as light and dark with no change of colour. Distinguished from needlepainting (pp:ThreadPainting) by direction: hatch lines all lie the same way; stitches follow the form.', parentType: 'pp:Concept', mcpTool: 'pinepaper_design_medium' },
    'pp:FlowField': { anchor: null, description: 'A per-cell direction field that bends a mark along it — walked as a particle, so a line drifts the way a pen does rather than being displaced sideways. hand | curved | zigzag | waves | seabed | spiral | columns. What makes a ruling read as drawn rather than printed.', parentType: 'pp:Concept', mcpTool: 'pinepaper_design_medium' },
    // Stitchcraft & Procedural Hand-Drawn Animation (parity with FxTool)
    'pp:Stitchcraft':     { anchor: 'schema:VisualArtwork', description: "Procedural embroidery: an item rendered in thread, following a direction field, with optional hand wobble. The engine publishes six stitches through applyThreadPainting — longAndShort (the needlepainting fill, where length variance IS the shading), satin, seed, stem, runningSeam and crossStitch — and refuses any other name rather than stitching a default fill in its place.", parentType: 'pp:CanvasElement', createdWith: 'pp:CanvasShape', mcpTool: 'pinepaper_design_medium' },
    'pp:HandDrawnAnimation': { anchor: 'schema:VisualArtwork', description: 'Procedural hand-drawn canvas animation, sketchy stroke jitter, and stop-motion line reveals.', parentType: 'pp:Concept', mcpTool: 'pinepaper_hand_drawn' },
    // Escape hatch — items that don't match any vocabulary type
    'pp:Unclassified':  { anchor: null, description: 'Item type not expressible in current vocabulary.', parentType: 'pp:CanvasElement' },
  },

  // --- Edge Types (Relations + Structural) ---
  edges: {
    // Abstract hierarchy parents
    'pp:Relation':          { category: 'abstract', description: 'Abstract relation', abstract: true },
    'pp:SpatialRelation':   { category: 'abstract', description: 'Position-based relation', abstract: true, parentType: 'pp:Relation' },
    'pp:TransformRelation': { category: 'abstract', description: 'Orientation/scale-based relation', abstract: true, parentType: 'pp:Relation' },
    'pp:AnimationRelation': { category: 'abstract', description: 'Time-based animation relation', abstract: true, parentType: 'pp:Relation' },
    'pp:ProceduralRelation':{ category: 'abstract', description: 'Procedural/expression relation', abstract: true, parentType: 'pp:Relation' },
    'pp:EventRelation':     { category: 'abstract', description: 'Event-channel relation — source is a pp:event; the reaction runs when the event fires (event-driven scene chains)', abstract: true, parentType: 'pp:Relation' },
    // Structural
    'pp:contains':          { category: 'structural', description: 'Parent-child containment' },
    'pp:maskedBy':          { category: 'structural', description: 'Clipped by mask shape' },
    // Spatial relations
    'pp:orbits':            { category: 'spatial',    behaviorType: 'constraint', mathFunctions: ['parametricCircle', 'sinCos'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:follows':           { category: 'spatial',    behaviorType: 'constraint', description: 'Smooth pursuit with lag — source asymptotically approaches target.', mathFunctions: ['lerp', 'exponentialPursuit'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:attachedTo':        { category: 'spatial',    behaviorType: 'constraint', description: 'Rigid parent-child transform — source moves with target instantly via fixed offset.', mathFunctions: ['rigidOffset'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:maintainsDistance': { category: 'spatial',    behaviorType: 'constraint', mathFunctions: ['euclideanDistance'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:pointsAt':          { category: 'transform',  behaviorType: 'constraint', mathFunctions: ['atan2'], parentType: 'pp:TransformRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:mirrors':           { category: 'transform',  behaviorType: 'constraint', mathFunctions: ['axisReflection'], parentType: 'pp:TransformRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:parallax':          { category: 'spatial',    behaviorType: 'constraint', mathFunctions: ['depthScaledTranslation'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:boundsTo':          { category: 'spatial',    behaviorType: 'constraint', mathFunctions: ['rectClamp'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Animation relations
    'pp:animates':          { category: 'animation',  behaviorType: 'trigger', description: 'Self-animation preset attached to an item (pulse, rotate, bounce, fade, wobble, slide, typewriter).', mathFunctions: ['keyframeLerp'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:growsFrom':         { category: 'animation',  behaviorType: 'trigger', mathFunctions: ['scaleInterpolation'], parentType: 'pp:TransformRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:staggeredWith':     { category: 'animation',  behaviorType: 'trigger', cardinality: 'group', description: 'Stored as pairwise edges with index param to reconstruct group ordering.', mathFunctions: ['delayOffset'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:waveThrough':       { category: 'animation',  behaviorType: 'constraint', cardinality: 'group', description: 'Stored as pairwise edges with index param for phase offset.', mathFunctions: ['phaseOffsetSinusoid'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:morphsTo':          { category: 'animation',  behaviorType: 'trigger', mathFunctions: ['pathPointLerp'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:groupMorphsTo':     { category: 'animation',  behaviorType: 'trigger', description: "Pair-by-index morph between two paper.Groups: source children migrate into target children's positions; Path.Line children deform via segment endpoints; other children translate; excess fade. Generic across any two groups.", mathFunctions: ['pathPointLerp'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:movesAlongPath':    { category: 'procedural', behaviorType: 'procedural', description: 'Self-relation: item position is driven along a custom-drawn path stored in params; named easing curves (linear / easeIn / easeOut / easeInOut / sine / bounce / pingpong).', mathFunctions: ['pathPointLerp'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:circumscribes':     { category: 'animation',  behaviorType: 'trigger', mathFunctions: ['boundingGeometry'], parentType: 'pp:TransformRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:indicates':         { category: 'animation',  behaviorType: 'trigger', description: 'Temporary emphasis effect.', mathFunctions: ['pulseScale'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Procedural relations
    'pp:drivenBy':          { category: 'procedural', behaviorType: 'procedural', mathFunctions: ['linearMap'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:wiggle':            { category: 'procedural', behaviorType: 'procedural', mathFunctions: ['perlinNoise', 'sinOscillation'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:timeExpression':    { category: 'procedural', behaviorType: 'procedural', mathFunctions: ['mathExpression'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:ribbonTrail':       { category: 'animation',  behaviorType: 'constraint', description: "Source path is rebuilt each frame into a smooth (optionally tapered) ribbon trailing target's motion over time. Resets deterministically on rewind.", mathFunctions: ['pathPointLerp'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:pathWave':          { category: 'procedural', behaviorType: 'procedural', description: 'Source path vertices deform smoothly with a pure f(t) sinusoidal wave along x, y, or local segment normal, with optional endpoint pinning.', mathFunctions: ['phaseOffsetSinusoid'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Camera
    'pp:cameraFollows':     { category: 'camera',     behaviorType: 'constraint', mathFunctions: ['exponentialPursuit'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:cameraAnimates':    { category: 'camera',     behaviorType: 'trigger', mathFunctions: ['keyframeLerp'], parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Rigging
    'pp:boneAttached':      { category: 'rigging',    behaviorType: 'constraint', mathFunctions: ['affineTransform', 'deltaRotation'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_rigging' },
    'pp:ikTarget':          { category: 'rigging',    behaviorType: 'constraint', mathFunctions: ['fabrikSolver'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Blending
    'pp:blendReactsTo':     { category: 'blending',   behaviorType: 'procedural', mathFunctions: ['proximityThreshold'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:blendTransition':   { category: 'blending',   behaviorType: 'procedural', mathFunctions: ['timedCycling'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Event-driven scene chains — source is a pp:event, reaction runs on fire
    'pp:onEventFireAfter':    { category: 'event', behaviorType: 'trigger', description: 'On event pulse, schedule a target event pulse after params.delay ms (timeline wall|canvas). The chaining primitive.', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:onEventAddRelation':  { category: 'event', behaviorType: 'trigger', description: 'Meta-relation: on event pulse, add a params.type relation from the target item. The scene mutates itself.', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:onEventRemoveRelation':{ category: 'event', behaviorType: 'trigger', description: 'On event pulse, remove a params.type relation from the target item.', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:onEventSetColor':     { category: 'event', behaviorType: 'trigger', description: 'On event pulse, set the target item fill/stroke to params.color.', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:onEventSetProperty':  { category: 'event', behaviorType: 'trigger', description: 'On event pulse, set target[params.property] = params.value.', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:onEventSetVisibility':{ category: 'event', behaviorType: 'trigger', description: 'On event pulse, show/hide the target item (params.visible).', parentType: 'pp:EventRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Structural layout — a dependent is placed relative to a target's
    // bounds (stacking / adjacency / containment / alignment); re-derived each
    // frame so dragging the target moves the dependent.
    'pp:onTopOf':           { category: 'structural', behaviorType: 'constraint', description: 'Source bottom edge sits on target top edge. Use for stacking (a cocktail on a bar). Params: gap, align (left/center/right), overhang.', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:below':             { category: 'structural', behaviorType: 'constraint', description: 'Source top edge sits on target bottom edge (mirror of on_top_of). Params: gap, align, overhang.', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:beside':            { category: 'structural', behaviorType: 'constraint', description: 'Source is placed to the left or right of the target. Params: side (left/right), gap, align (top/center/bottom).', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:inside':            { category: 'structural', behaviorType: 'constraint', description: 'Source is placed inside the target bounds at a 9-way anchor. Places the item once per frame (contrast bounds_to, which clamps a moving item). Params: anchor, padding.', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:centeredOn':        { category: 'structural', behaviorType: 'constraint', description: 'Source center = target center + offset. Concentric when offset is 0 (use for concentric rings). Params: offsetX, offsetY.', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:alignedWith':       { category: 'structural', behaviorType: 'constraint', description: 'One axis (x or y) of the source center matches the target center; the other axis stays free (partial write). Params: axis (required), offset.', parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Diagram flow
    'pp:DiagramFlowRelation': { category: 'abstract', description: 'Abstract diagram flow relation', abstract: true, parentType: 'pp:Relation' },
    'pp:sequenceFlow':      { category: 'diagram', description: 'Sequence/control flow between shapes', parentType: 'pp:DiagramFlowRelation', bpmnEquivalent: 'bpmn:SequenceFlow' },
    'pp:dataFlow':          { category: 'diagram', description: 'Data flow between shapes', parentType: 'pp:DiagramFlowRelation', bpmnEquivalent: 'bpmn:DataAssociation' },
    'pp:association':       { category: 'diagram', description: 'Association between diagram elements', parentType: 'pp:DiagramFlowRelation', bpmnEquivalent: 'bpmn:Association' },
    'pp:dependency':        { category: 'diagram', description: 'Dependency between diagram elements', parentType: 'pp:DiagramFlowRelation' },
    'pp:connectsTo':        { category: 'diagram', description: 'Generic diagram connection', parentType: 'pp:DiagramFlowRelation' },
    // Geometric construction constraints (Layer 2) — dependent re-derived each frame
    // from anchor item(s); dragging an anchor updates the dependent live (GeoGebra-style).
    'pp:ConstructionRelation': { category: 'abstract', description: 'Abstract geometric construction constraint — dependent re-derived from anchors each frame', abstract: true, parentType: 'pp:SpatialRelation' },
    'pp:isMidpointOf':      { category: 'construction', behaviorType: 'constraint', description: 'Source stays at the midpoint of the target and params.other.', mathFunctions: ['midpoint'], parentType: 'pp:ConstructionRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:liesOnLine':        { category: 'construction', behaviorType: 'constraint', description: 'Source stays on the line target→params.other at fraction params.t.', mathFunctions: ['lerp'], parentType: 'pp:ConstructionRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:isCentroidOf':      { category: 'construction', behaviorType: 'constraint', cardinality: 'group', description: 'Source stays at the centroid of the target and params.others.', mathFunctions: ['centroid'], parentType: 'pp:ConstructionRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:isCircumcenterOf':  { category: 'construction', behaviorType: 'constraint', description: 'Source stays at the circumcenter of target, params.other1, params.other2 (undefined when collinear).', mathFunctions: ['circumcenter'], parentType: 'pp:ConstructionRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:concentricWith':    { category: 'construction', behaviorType: 'constraint', description: "Source stays centered on the target (shared center).", mathFunctions: ['rigidOffset'], parentType: 'pp:ConstructionRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:constructionReveal':{ category: 'construction', behaviorType: 'procedural', description: 'Self-relation: opacity 0→1 starting at params.revealAt over params.fadeIn seconds, driven by the timeline (loop/scrub correct).', mathFunctions: ['timedFade'], parentType: 'pp:ProceduralRelation', mcpToolRef: 'pinepaper_add_relation' },
    // Escape hatch
    'pp:unknownRelation':   { category: 'unknown', behaviorType: null, description: 'Relation type not expressible in current vocabulary.', parentType: 'pp:Relation' },
  
    // `expresses` has a rule and a map entry in the engine but no edge either.
    'pp:expresses': { description: "A facial expression played over the part_of children of a root: blink, smile, surprise. Periodic when given an interval, sustained without one. It resolves its targets by walking part_of from the root, so parts with roles and NO parent are inert — the relation applies to nothing and reports success, which is what makes an unparented pair of eyes look finished while being unable to blink.", category: 'animation', directionality: 'root → its parts', parentType: 'pp:Relation' },
    // These three are mapped in the engine but carry NO edge there — the other
    // direction of the same bug, and the reason FxTool's own reference once
    // listed 73 relations against a map of 80. Written from what each rule
    // actually does, read out of the registry rather than invented.
    'pp:onKeyFire': { description: "A keydown on the source item pulses the target event, when the item has focus or the relation is marked global. The keyboard sibling of pp:onClickFire — { key: 'Enter' } makes Enter activate a button exactly as a click would, which is what WCAG keyboard-operability asks for and what the tablist matcher uses to give any detected tablist arrow-key navigation.", category: 'event', directionality: 'item → event', parentType: 'pp:Relation' },
    'pp:onEventSetPropertyFromTemplate': { description: 'On the event, set a property to a value built from a TEMPLATE rather than a literal — so the written value can quote graph state (a score, a stored datum) instead of being fixed when the relation was authored. The difference between "set the label to 3" and "set the label to whatever the score now is".', category: 'event', directionality: 'event → item', parentType: 'pp:Relation' },
    'pp:partOf': { description: 'Semantic membership with a named role (eye_left, mouth, any custom string), following the parent position with an offset that is computed from where things currently are if not given. structural: true records the membership WITHOUT driving position — the right choice when the parent is already a group that transforms its children, since driving it as well would fight the group.', category: 'structural', directionality: 'part → whole', parentType: 'pp:Relation' },

    // The interactive vocabulary. Each of these is a relation the tool surface
    // accepts; without the edge the validator resolves the name to nothing and
    // drops the row. Descriptions are the engine's.
    'pp:anchoredInWorld': { description: 'A 2D item tracks a point in a 3D world (pp:World3D), projected onto the canvas — labels, markers and callouts that follow a character or a place as the camera moves. Use to caption, annotate or attach UI to 3D content.', category: 'spatial', directionality: 'self-relation: source follows a world coordinate', parentType: 'pp:Relation' },
    'pp:springFollow': { description: 'Source follows target with spring dynamics — it lags behind, overshoots and settles rather than tracking rigidly. Params: stiffness (0-1), damping (0-1, higher settles sooner), mass, maxDisplacement in pixels. Use for secondary motion: hair, tails, cloth, anything that should feel attached rather than welded.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:repels': { description: 'The source moves away from the target when it comes within a repulsion radius, and eases back to where it was when the target leaves. Params: force, maxDistance, minDistance, returnSpeed. Use for crowd avoidance and for things that should react to a cursor without being dragged by it.', category: 'physics', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:attracts': { description: 'The source moves toward the target when it comes within range, stops short of it, and eases back to where it was when the target leaves. Params: force, maxDistance, minDistance, maxSpeed, returnSpeed. The mirror of pp:repels, but not simply a negative force: approaching a target overshoots and oscillates without a speed cap and a stopping distance.', category: 'physics', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:triggersAnimation': { description: 'Source starts the target\'s animation when a condition is met — on complete, on start, at a time, or on each loop, with an optional delay. The declarative form of "and then": it puts sequencing in the graph instead of in a callback nobody can query.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:syncsWith': { description: 'The source\'s animation runs on the target\'s timeline, with a time offset and a speed ratio. What makes two items share a clock rather than merely start together — they stay in step even when the target\'s timing changes.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:tours': { description: 'The item visits a route of waypoints — dwelling at each, moving between them, optionally turning to face the direction of travel. The canvas-general form; pp:geoTours is its globe-aware counterpart.', category: 'animation', directionality: 'source → route', parentType: 'pp:Relation' },
    'pp:syncedToAudio': { description: 'ANNOTATION: this composition is timed to an audio track, carrying the source asset, the detected bpm and the onset times in seconds. The beats live on the EDGE so they survive save/restore and can be queried, rather than in a local variable.', category: 'annotation', directionality: 'self-relation: annotates the item', parentType: 'pp:Relation' },
    'pp:localizesSound': { description: 'A sound pans with an item: the source is the sound, the target the item whose position sets its stereo position (and, with distanceGain, its loudness), in the preview and in exported audio. Params: axis (x|y), spread (0..1), reference (camera|canvas), distanceGain, smoothing (ms).', category: 'audio', directionality: 'target position → source sound pan', parentType: 'pp:Relation' },
    'pp:onClickFire': { description: 'Source item pulses target pp:Event on click. The producer half of the event channel: it names a pp:Event rather than doing anything itself, so any number of reactions can listen to one click without the click knowing about them.', category: 'event', directionality: 'click on source → fire target event', parentType: 'pp:Relation' },
    'pp:onPointerEnterFire': { description: 'Source pulses target pp:Event when pointer enters its bounds.', category: 'event', directionality: 'pointer enter on source → fire target event', parentType: 'pp:Relation' },
    'pp:onPointerExitFire': { description: 'Source pulses target pp:Event when pointer leaves its bounds.', category: 'event', directionality: 'pointer leave on source → fire target event', parentType: 'pp:Relation' },
    'pp:onEventFireIf': { description: 'On a pp:Event pulse, fire another event only if a predicate holds. The one reaction in the family that TESTS graph state instead of mutating it — its predicate is an ExpressionIR program, so the condition is data the graph can carry, not a closure it cannot.', category: 'event', directionality: 'event → event', parentType: 'pp:Relation' },
    'pp:onEventSetActive': { description: 'On pp:Event pulse, activate target in its exclusive_group (clears siblings).', category: 'event', directionality: 'event source → setActive on target (mutex)', parentType: 'pp:Relation' },
    'pp:onEventStepActive': { description: 'On pp:Event pulse, move the active member of an exclusive_group by delta (default +1), wrapping unless wrap is false.', category: 'event', directionality: 'event source → stepActiveInGroup on the group (mutex)', parentType: 'pp:Relation' },
    'pp:onEventSetData': { description: 'On pp:Event pulse, set target.data[property] = value. Writes to the item\'s data rather than its appearance — how a scene keeps state (a score, a mode, a flag) that other relations can then read.', category: 'event', directionality: 'event source → write item.data field on target', parentType: 'pp:Relation' },
    'pp:onEventIncrement': { description: 'On pp:Event pulse, increment target.data[property] by N. Counters and steppers. Increment rather than set, so several sources can advance the same value without knowing its current one.', category: 'event', directionality: 'event source → numeric increment on target.data field', parentType: 'pp:Relation' },
    'pp:onEventToggle': { description: 'On pp:Event pulse, flip target.visible or target.data[property].', category: 'event', directionality: 'event source → boolean flip on target', parentType: 'pp:Relation' },
    'pp:looksAt': { description: "A character's face follows an item or the cursor.", category: 'character', directionality: 'character root → item | cursor', parentType: 'pp:Relation' },
    'pp:reactsTo': { description: 'A character reacts (hop, jolt, shake, nod or an expression) when an event fires or another character acts.', category: 'character', directionality: 'character root → event | character', parentType: 'pp:Relation' },
    'pp:dragToTurn': { description: 'Dragging a character turns its head, springing back.', category: 'character', directionality: 'character root → self', parentType: 'pp:Relation' },
    'pp:onEventPlaySound': { description: 'On pp:Event pulse, play a catalogue sound (effect, drum or instrument) or a defined spec.', category: 'event', directionality: 'event source → sound (no target)', parentType: 'pp:Relation' },
    'pp:onEventStoreSet': { description: 'On a pp:Event pulse, write `key = value` into a pp:Store. The persistent counterpart of pp:onEventSetData, which only reaches item.data and dies with the page.', category: 'event', directionality: 'event → store', parentType: 'pp:Relation' },
    'pp:onEventStoreIncrement': { description: 'On a pp:Event pulse, add N to a stored numeric key, creating it at 0 if absent. Increment rather than set, so several sources can advance one score without any of them knowing its current value.', category: 'event', directionality: 'event → store', parentType: 'pp:Relation' },
    'pp:onEnterSetColor': { description: 'When the pointer ENTERS the item, sets a colour on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onEnterSetProperty': { description: 'When source becomes the active member of its exclusive_group, set target.[property] = value.', category: 'event', directionality: 'source activates → write item.property on target', parentType: 'pp:Relation' },
    'pp:onEnterSetPropertyFromTemplate': { description: 'When the pointer ENTERS the item, sets a property from a template string, interpolating stored values into it on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onEnterSetVisibility': { description: 'When source activates in its group, set target.visible. The enter half of a mutex: it fires when the source BECOMES active in its exclusive group, which is what makes a tab reveal its own panel without every tab knowing about every panel.', category: 'event', directionality: 'source activates → write item.visible on target', parentType: 'pp:Relation' },
    'pp:onEnterSetData': { description: 'When the pointer ENTERS the item, writes a key into item.data on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onEnterIncrement': { description: 'When the pointer ENTERS the item, adds N to a numeric property on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onEnterToggle': { description: 'When the pointer ENTERS the item, flips a boolean property on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onExitSetColor': { description: 'When the pointer LEAVES it, sets a colour on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onExitSetProperty': { description: 'When source stops being the active member of its exclusive_group, set target.[property] = value.', category: 'event', directionality: 'source deactivates → write item.property on target', parentType: 'pp:Relation' },
    'pp:onExitSetPropertyFromTemplate': { description: 'When the pointer LEAVES it, sets a property from a template string, interpolating stored values into it on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onExitSetVisibility': { description: 'When source deactivates in its group, set target.visible. The exit half, firing as the source LOSES active status — what hides the outgoing panel. Without it a tab set reveals panels and never hides them.', category: 'event', directionality: 'source deactivates → write item.visible on target', parentType: 'pp:Relation' },
    'pp:onExitSetData': { description: 'When the pointer LEAVES it, writes a key into item.data on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onExitIncrement': { description: 'When the pointer LEAVES it, adds N to a numeric property on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onExitToggle': { description: 'When the pointer LEAVES it, flips a boolean property on the target. Edge-triggered, so it fires once on the transition rather than every frame the pointer is inside — which is the difference between a hover state and a runaway counter.', category: 'event', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:exclusiveGroup': { description: 'Two items belong to the same exclusive group — at most one is active at a time. Activating one via setActive() deactivates siblings and pulses :enter/:exit events.', category: 'event', directionality: 'mutex co-membership', parentType: 'pp:Relation' },
    'pp:menubarGroup': { description: 'Two items share a menubar group — together they form a horizontal action bar (toolbar / app menu). The A11yShadowTree matcher promotes to role="menubar" + menuitem with horizontal arrow-key nav. Unlike exclusive_group, no item is "active"; clicking a menuitem fires its own on_click_fire reactions.', category: 'event', directionality: 'group co-membership', parentType: 'pp:Relation' },
    'pp:restoresFrom': { description: 'At LOAD, once, before the first frame, set a property on this item from a stored key — with a fallback when the key is absent. The read half of persistence: without it a store is write-only and continuity across sessions, the entire point, does not exist.', category: 'event', directionality: 'item → store', parentType: 'pp:Relation' },
    'pp:attachedToTail': { description: 'A diagram port is bound to an arrow\'s TAIL, so the connector\'s start follows the item as it moves. Half of what makes a flowchart survive being rearranged.', category: 'structural', directionality: 'port → arrow', parentType: 'pp:Relation' },
    'pp:headPointsTo': { description: 'An arrow\'s HEAD is bound to a diagram port, so the connector\'s end follows the item. The counterpart of pp:attachedToTail; together they are why a connector stays connected.', category: 'structural', directionality: 'arrow → port', parentType: 'pp:Relation' },
    'pp:then': { description: 'The target item begins playback when the source item completes, with an optional time offset. Moving or extending the source re-times the target and any downstream sequence chain automatically.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:after': { description: 'The source item begins playback after the target item completes, with an optional time offset. Moving or extending the target re-times the source and any downstream sequence chain automatically.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:onComplete': { description: 'Fires an event pulse or triggers target animation when source completes its track across choreograph, keyframe, morph, or rig tracks.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:atBeat': { description: 'Fires an event pulse or triggers target animation when source reaches a declared musical beat or time along its track clock.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:phaseWave': { description: 'Applies a traveling phase wave (phase = index * delta) across a collection (Group or set of members) on property x, y, rotation, opacity, or scale. Declared once over the set.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:ringForming': { description: 'Assembles collection members into an evenly spaced circular/elliptical ring around a center point or target item over a declared duration.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:flock': { description: 'Simulates deterministic Reynolds boids flocking (separation, alignment, cohesion, target seeking) across members of a collection.', category: 'animation', directionality: 'source → target', parentType: 'pp:Relation' },
    'pp:cameraTracks': { description: 'Camera viewport tracks target item with smooth pursuit, deadzone, composition framing (rule of thirds, lead room) and optional cinematic letterbox framing.', category: 'camera', behaviorType: 'constraint', directionality: 'viewport follows target item', mathFunctions: ['exponentialPursuit'], parentType: 'pp:SpatialRelation', mcpToolRef: 'pinepaper_add_relation' },
    'pp:soundtrackCue': { description: 'Soundtrack cue anchored to an item\'s start, beat, or completion, honoring cue gain, note, and duration.', category: 'audio', behaviorType: 'trigger', directionality: 'source item timing anchors soundtrack cue', parentType: 'pp:AnimationRelation', mcpToolRef: 'pinepaper_add_relation' },
  },

  // --- Mathematical Functions Catalogue ---
  mathFunctions: {
    // Interpolation
    'lerp':                     { category: 'interpolation', formula: 'a + (b-a)*t' },
    'cubicBezier':              { category: 'interpolation', formula: '(1-t)³P₀ + 3(1-t)²tP₁ + 3(1-t)t²P₂ + t³P₃' },
    'catmullRom':               { category: 'interpolation', formula: 'Catmull-Rom spline through control points' },
    // Easing
    'easeIn':                   { category: 'easing', formula: 't²' },
    'easeOut':                  { category: 'easing', formula: '1-(1-t)²' },
    'easeInOut':                { category: 'easing', formula: 't<0.5 ? 2t² : 1-(-2t+2)²/2' },
    'easeInCubic':              { category: 'easing', formula: 't³' },
    'easeOutCubic':             { category: 'easing', formula: '1-(1-t)³' },
    'bounce':                   { category: 'easing', formula: 'Piecewise parabolas' },
    'elastic':                  { category: 'easing', formula: '2^(-10t)·sin((10t-0.75)·c₄)+1' },
    'customCubicBezier':        { category: 'easing', formula: 'cubic-bezier(x1,y1,x2,y2)' },
    // Trigonometric
    'sinOscillation':           { category: 'trigonometric', formula: 'center + amplitude·sin(ω·t + φ)' },
    'sinCos':                   { category: 'trigonometric', formula: 'sin(θ), cos(θ)' },
    'phaseOffsetSinusoid':      { category: 'trigonometric', formula: 'A·sin(ω·t - i·φ)' },
    // Parametric
    'parametricCircle':         { category: 'parametric', formula: 'x=r·cos(θ), y=r·sin(θ)' },
    'parametricEllipse':        { category: 'parametric', formula: 'x=rx·cos(θ), y=ry·sin(θ)' },
    'spiral':                   { category: 'parametric', formula: 'r(θ)=a+bθ' },
    // Spatial
    'euclideanDistance':         { category: 'spatial', formula: '√((x₂-x₁)²+(y₂-y₁)²)' },
    'atan2':                    { category: 'spatial', formula: 'atan2(y₂-y₁, x₂-x₁)' },
    'axisReflection':           { category: 'spatial', formula: 'v-2(v·n̂)n̂' },
    'rigidOffset':              { category: 'spatial', formula: 'target.pos + offset' },
    'rectClamp':                { category: 'spatial', formula: 'clamp(x, min, max)' },
    'depthScaledTranslation':   { category: 'spatial', formula: 'base + scroll·depth' },
    // Transform
    'affineTransform':          { category: 'transform', formula: "x'=ax+cy+e, y'=bx+dy+f" },
    'deltaRotation':            { category: 'transform', formula: 'item.rotate(shortestPathDelta)' },
    // Physics
    'exponentialPursuit':       { category: 'physics', formula: 'pos += (target-pos)·lag' },
    'dampedHarmonicOscillator': { category: 'physics', formula: 'e^(-ζω₀t)(Acos(ωd·t)+Bsin(ωd·t))' },
    'gravity':                  { category: 'physics', formula: 'y += vy·dt + ½g·dt²' },
    // Noise
    'perlinNoise':              { category: 'noise', formula: 'Gradient noise [-1,1]' },
    'fbm':                      { category: 'noise', formula: 'Σ persistence^i · noise(x·lacunarity^i)' },
    // Color
    'colorLerp':                { category: 'color', formula: 'lerp per RGB/HSL channel' },
    'gradientInterpolation':    { category: 'color', formula: 'Stop-wise gradient lerp' },
    // Solver
    'fabrikSolver':             { category: 'solver', formula: 'Forward And Backward Reaching IK' },
    // Mapping / Timing / Animation / Geometry / Path / Expression
    'linearMap':                { category: 'mapping', formula: 'source = target·multiplier + offset' },
    'mathExpression':           { category: 'expression', formula: 'User-defined f(t,v)' },
    'keyframeLerp':             { category: 'interpolation', formula: 'Multi-keyframe piecewise lerp' },
    'scaleInterpolation':       { category: 'interpolation', formula: 'Scale 0→1 with easing' },
    'delayOffset':              { category: 'timing', formula: 'delay = index · stagger' },
    'pulseScale':               { category: 'animation', formula: 'Temporary scale pulse' },
    'boundingGeometry':         { category: 'geometry', formula: 'Bounding box/circle calculation' },
    'midpoint':                 { category: 'geometry', formula: '((Ax+Bx)/2, (Ay+By)/2)' },
    'centroid':                 { category: 'geometry', formula: '(Σx/n, Σy/n)' },
    'circumcenter':             { category: 'geometry', formula: 'Center equidistant from A, B, C (null if collinear)' },
    'timedFade':                { category: 'animation', formula: 'opacity = clamp((t - revealAt)/fadeIn, 0, 1)' },
    'pathPointLerp':            { category: 'interpolation', formula: 'Per-point path interpolation' },
    'proximityThreshold':       { category: 'spatial', formula: 'dist < radius → trigger' },
    'timedCycling':             { category: 'timing', formula: 'mode[floor(t/cycleDur) % n]' },
    'trimPath':                 { category: 'path', formula: 'dashArray/dashOffset trimming' },
    'staggerDelay':             { category: 'timing', formula: 'index × delay' },
    // PineMath
    'expression':               { category: 'expression', formula: 'math.js compiled expression evaluation' },
    'ode':                      { category: 'solver', formula: 'Ordinary Differential Equation numerical integration' },
    'rk4':                      { category: 'solver', formula: 'y(n+1) = y(n) + (k1+2k2+2k3+k4)/6' },
    'dynamicSystem':            { category: 'solver', formula: 'dx/dt = f(x,t,params)' },
    'fft':                      { category: 'signal', formula: 'Cooley-Tukey radix-2 Fast Fourier Transform' },
    'signalProcessing':         { category: 'signal', formula: 'Signal generation, windowing, filtering' },
    'parametricSurface':        { category: 'parametric', formula: 'S(u,v) = (x(u,v), y(u,v), z(u,v))' },
    'projection3d':             { category: 'projection', formula: '2D = 3D × fov/(fov+z)' },
  },

  // --- Design Patterns (structural archetypes) ---
  patterns: {
    'orbitalComposition':    { description: 'Items orbiting a central element', requiredEdges: ['pp:orbits'] },
    'staggeredReveal':       { description: 'Items appearing in sequence', requiredEdges: ['pp:staggeredWith'] },
    'parallaxDepth':         { description: 'Layered depth illusion via differential motion', requiredEdges: ['pp:parallax'] },
    'followChain':           { description: 'Items following each other in chain', requiredEdges: ['pp:follows'] },
    'waveMotion':            { description: 'Wave propagating through items', requiredEdges: ['pp:waveThrough'] },
    'maskReveal':            { description: 'Content revealed through animated mask', nodeTypes: ['pp:MaskedItem'] },
    'skeletalAnimation':     { description: 'Items rigged to bone hierarchy', nodeTypes: ['pp:Skeleton', 'pp:Bone'] },
    'keyframeAnimation':     { description: 'Items animated via keyframe timeline', mathFunctions: ['keyframeLerp'] },
    'proceduralBackground':  { description: 'Algorithmically generated background' },
    'trimPathDraw':          { description: 'Stroke draw-on effect via trim paths', mathFunctions: ['trimPath'] },
    'diagramFlow':           { description: 'Connected flowchart/diagram shapes', nodeTypes: ['pp:DiagramShape', 'pp:Connector'] },
    'geometricConstruction': { description: 'Figure held together by live geometric constraints (midpoint, centroid, circumcenter, …)', requiredEdges: ['pp:isMidpointOf'] },
    'diagramFlowchart':      { description: 'Linear/branching flowchart', nodeTypes: ['pp:FlowchartShape', 'pp:SequenceConnector'], requiredEdges: ['pp:sequenceFlow'] },
    'diagramUML':            { description: 'UML class or use-case diagram', nodeTypes: ['pp:UMLShape'] },
    'diagramNetwork':        { description: 'Network topology diagram', nodeTypes: ['pp:NetworkShape'] },
    'diagramDecisionTree':   { description: 'Decision tree with branching paths', nodeTypes: ['pp:DecisionShape'] },
    'mapVisualization':      { description: 'Geographic data visualization', nodeTypes: ['pp:MapRegion'] },
    'morphTransition':       { description: 'Shape morphing between states', requiredEdges: ['pp:morphsTo'] },
    'collageText':           { description: 'Stylized per-letter text', nodeTypes: ['pp:LetterCollage'] },
    'cameraAnimation':       { description: 'Animated viewport zoom/pan', requiredEdges: ['pp:cameraFollows', 'pp:cameraAnimates'] },
    'proceduralNoise':       { description: 'Noise-driven procedural motion', requiredEdges: ['pp:wiggle'] },
    'expressionDriven':      { description: 'Math expression controlling properties', requiredEdges: ['pp:timeExpression'] },
    'dataVisualization':     { description: 'Chart-based data visualization', nodeTypes: ['pp:DataVizElement'] },
  },

  // --- Generator Types ---
  generators: {
    // Abstract hierarchy parents
    'pp:ProceduralGenerator': { category: 'abstract', description: 'Abstract generator', abstract: true, mathFunctions: [] },
    'pp:ParticleGenerator':   { category: 'abstract', description: 'Particle-based generator', abstract: true, parentType: 'pp:ProceduralGenerator', mathFunctions: [] },
    'pp:FieldGenerator':      { category: 'abstract', description: 'Field-based generator', abstract: true, parentType: 'pp:ProceduralGenerator', mathFunctions: [] },
    'pp:PatternGenerator':    { category: 'abstract', description: 'Pattern-based generator', abstract: true, parentType: 'pp:ProceduralGenerator', mathFunctions: [] },
    'pp:SceneGenerator':      { category: 'abstract', description: 'Scene-based generator', abstract: true, parentType: 'pp:ProceduralGenerator', mathFunctions: [] },
    // Concrete generators
    'drawSunburst':          { category: 'patterns',      mathFunctions: ['sinCos', 'parametricCircle'], parentType: 'pp:PatternGenerator' },
    'drawGrid':              { category: 'patterns',      mathFunctions: ['lerp'], parentType: 'pp:PatternGenerator' },
    'drawWaves':             { category: 'patterns',      mathFunctions: ['sinOscillation'], parentType: 'pp:PatternGenerator' },
    'drawPattern':           { category: 'geometric',     mathFunctions: ['parametricCircle', 'sinCos'], parentType: 'pp:PatternGenerator' },
    'drawSunsetScene':       { category: 'scenes',        mathFunctions: ['lerp', 'colorLerp'], parentType: 'pp:SceneGenerator' },
    'drawStackedCircles':    { category: 'distributions', mathFunctions: ['parametricCircle'], parentType: 'pp:ParticleGenerator' },
    'drawCircuit':           { category: 'tech',          mathFunctions: ['lerp'], parentType: 'pp:PatternGenerator' },
    'drawBokeh':             { category: 'effects',       mathFunctions: ['parametricCircle'], parentType: 'pp:ParticleGenerator' },
    'drawGradientMesh':      { category: 'organic',       mathFunctions: ['perlinNoise'], parentType: 'pp:FieldGenerator' },
    'drawGeometricAbstract': { category: 'geometric',     mathFunctions: ['lerp'], parentType: 'pp:SceneGenerator' },
    'drawWindField':         { category: 'particles',     mathFunctions: ['perlinNoise', 'fbm'], parentType: 'pp:FieldGenerator' },
    'drawFluidFlow':         { category: 'organic',       mathFunctions: ['perlinNoise', 'fbm'], parentType: 'pp:FieldGenerator' },
    'drawOrganicFlow':       { category: 'organic',       mathFunctions: ['sinOscillation', 'perlinNoise'], parentType: 'pp:FieldGenerator' },
    'drawNoiseTexture':      { category: 'textures',      mathFunctions: ['perlinNoise', 'fbm'], parentType: 'pp:PatternGenerator' },
    'drawGlobeWireframe':    { category: 'tech',          mathFunctions: ['sinCos', 'parametricCircle'], parentType: 'pp:SceneGenerator' },
    // PineMath generators
    'pp:MathGenerator':      { category: 'abstract', description: 'Math/science generator', abstract: true, parentType: 'pp:ProceduralGenerator', mathFunctions: [] },
    'drawFunctionPlot':      { category: 'math',          mathFunctions: ['expression', 'keyframeLerp'], parentType: 'pp:MathGenerator' },
    'drawParametricCurve':   { category: 'math',          mathFunctions: ['parametricCircle', 'sinCos'], parentType: 'pp:MathGenerator' },
    'drawSimulation':        { category: 'math',          mathFunctions: ['ode', 'rk4', 'dynamicSystem'], parentType: 'pp:MathGenerator' },
    'drawSpectrumAnalyzer':  { category: 'math',          mathFunctions: ['fft', 'signalProcessing'], parentType: 'pp:MathGenerator' },
    'draw3DSurface':         { category: 'math',          mathFunctions: ['parametricSurface', 'projection3d'], parentType: 'pp:MathGenerator' },
    // S6 seeded procedural generators — OKLCH palettes, curated presets, optional Motion
    'drawTruchet':           { category: 'patterns',      mathFunctions: ['perlinNoise'], parentType: 'pp:PatternGenerator' },
    'drawHalftone':          { category: 'patterns',      mathFunctions: ['perlinNoise', 'sinCos'], parentType: 'pp:PatternGenerator' },
    'drawRibbons':           { category: 'organic',       mathFunctions: ['sinOscillation', 'cubicBezier'], parentType: 'pp:FieldGenerator' },
    // GPU / GLSL math-art generators
    'drawFormulaArt':        { category: 'math',          mathFunctions: ['mathExpression'], parentType: 'pp:MathGenerator' },
    'drawParametricCollection': { category: 'math',       mathFunctions: ['mathExpression', 'parametricCircle'], parentType: 'pp:MathGenerator' },
    'drawShaderArt':         { category: 'math',          mathFunctions: ['mathExpression'], parentType: 'pp:MathGenerator' },
    'drawYeganehMountains':  { category: 'math',          mathFunctions: ['mathExpression'], parentType: 'pp:MathGenerator' },
    // OKLCH seeded backgrounds + 3D parametric curve
    'drawBlobs':             { category: 'organic',       mathFunctions: ['perlinNoise'], parentType: 'pp:FieldGenerator' },
    'drawLowPoly':           { category: 'patterns',      mathFunctions: ['lerp'], parentType: 'pp:PatternGenerator' },
    'drawPeaks':             { category: 'patterns',      mathFunctions: ['lerp'], parentType: 'pp:PatternGenerator' },
    'drawScatter':           { category: 'distributions', mathFunctions: ['parametricCircle'], parentType: 'pp:ParticleGenerator' },
    'drawStackedWaves':      { category: 'patterns',      mathFunctions: ['cubicBezier'], parentType: 'pp:PatternGenerator' },
    'draw3DParametricCurve': { category: 'math',          mathFunctions: ['parametricSurface', 'projection3d'], parentType: 'pp:MathGenerator' },
  },

  // --- Formal Properties ---
  properties: {
    // Spatial
    'pp:x':             { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:y':             { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:width':         { valueType: 'number', unit: 'px', appliesTo: ['pp:Rectangle', 'pp:CanvasElement'] },
    'pp:height':        { valueType: 'number', unit: 'px', appliesTo: ['pp:Rectangle', 'pp:CanvasElement'] },
    'pp:radius':        { valueType: 'number', unit: 'px', appliesTo: ['pp:Circle', 'pp:Star', 'pp:Arc'] },
    'pp:rotation':      { valueType: 'number', unit: 'deg', appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:scale':         { valueType: 'number', unit: null, appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:scaleX':        { valueType: 'number', unit: null, appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:scaleY':        { valueType: 'number', unit: null, appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:opacity':       { valueType: 'number', unit: null, appliesTo: ['pp:CanvasElement'], animatable: true, range: [0, 1] },
    // Color
    'pp:fillColor':     { valueType: 'color', unit: null, appliesTo: ['pp:CanvasShape', 'pp:CanvasText'], animatable: true },
    'pp:strokeColor':   { valueType: 'color', unit: null, appliesTo: ['pp:CanvasShape'], animatable: true },
    'pp:shadowColor':   { valueType: 'color', unit: null, appliesTo: ['pp:CanvasElement'] },
    // Stroke
    'pp:strokeWidth':   { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasShape'], animatable: true },
    'pp:strokeCap':     { valueType: 'enum', values: ['butt', 'round', 'square'], appliesTo: ['pp:CanvasShape'] },
    'pp:strokeJoin':    { valueType: 'enum', values: ['miter', 'round', 'bevel'], appliesTo: ['pp:CanvasShape'] },
    'pp:dashArray':     { valueType: 'array', unit: 'px', appliesTo: ['pp:CanvasShape'] },
    // Shadow
    'pp:shadowBlur':    { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:shadowOffsetX': { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasElement'], animatable: true },
    'pp:shadowOffsetY': { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasElement'], animatable: true },
    // Typography
    'pp:fontSize':      { valueType: 'number', unit: 'px', appliesTo: ['pp:CanvasText'], animatable: true },
    'pp:fontFamily':    { valueType: 'string', unit: null, appliesTo: ['pp:CanvasText'] },
    'pp:fontWeight':    { valueType: 'string', unit: null, appliesTo: ['pp:CanvasText'] },
    'pp:textAlign':     { valueType: 'enum', values: ['left', 'center', 'right'], appliesTo: ['pp:CanvasText'] },
    'pp:content':       { valueType: 'string', unit: null, appliesTo: ['pp:CanvasText'] },
    // Compositing
    'pp:blendMode':     { valueType: 'enum', values: ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion'], appliesTo: ['pp:CanvasElement'] },
    // Diagram
    'pp:routing':         { valueType: 'enum', values: ['direct', 'orthogonal', 'curved'], appliesTo: ['pp:Connector'] },
    'pp:lineStyle':       { valueType: 'enum', values: ['solid', 'dashed', 'dotted'], appliesTo: ['pp:Connector'] },
    'pp:headStyle':       { valueType: 'enum', values: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'], appliesTo: ['pp:Connector'] },
    'pp:tailStyle':       { valueType: 'enum', values: ['classic', 'stealth', 'sharp', 'open', 'diamond', 'circle', 'none'], appliesTo: ['pp:Connector'] },
    'pp:connectorLabel':  { valueType: 'string', unit: null, appliesTo: ['pp:Connector'] },
    'pp:shapeCategory':   { valueType: 'enum', values: ['flowchart', 'uml', 'network', 'basic'], appliesTo: ['pp:DiagramShape'] },
    // Path Geometry
    'pp:closed':        { valueType: 'boolean', unit: null, appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:CompoundPath'], description: 'Whether path forms a closed region.' },
    'pp:curveType':     { valueType: 'enum', values: ['linear', 'cubicBezier', 'quadraticBezier', 'catmullRom', 'arc', 'mixed'], appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:Line', 'pp:Arc'], description: 'Mathematical function family governing segment interpolation.' },
    'pp:segmentCount':  { valueType: 'number', unit: null, appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:CompoundPath'], description: 'Number of anchor points defining the path.' },
    // Trim Path
    'pp:trimStart':     { valueType: 'number', unit: null, appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:CanvasShape'], animatable: true, range: [0, 1] },
    'pp:trimEnd':       { valueType: 'number', unit: null, appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:CanvasShape'], animatable: true, range: [0, 1] },
    'pp:trimOffset':    { valueType: 'number', unit: null, appliesTo: ['pp:Path', 'pp:OpenPath', 'pp:ClosedPath', 'pp:CanvasShape'], animatable: true, range: [0, 1] },
  },

  // --- Value Types ---
  valueTypes: {
    'pp:Point2D':          { anchor: null, description: '2D canvas coordinate {x, y}', fields: ['x', 'y'] },
    'pp:BoundingBox':      { anchor: null, description: '2D bounding rectangle', fields: ['x', 'y', 'width', 'height'] },
    'pp:Canvas':           { anchor: 'schema:Place', description: 'Canvas coordinate space', fields: ['width', 'height', 'backgroundColor'] },
    'pp:Keyframe':         { anchor: null, description: 'Property snapshot at time', fields: ['time', 'properties', 'easing'] },
    'pp:KeyframeAnimation':{ anchor: null, description: 'Ordered keyframes with duration', fields: ['keyframes', 'duration', 'loop'] },
    'pp:LoopAnimation':    { anchor: null, description: 'Continuous frame-based animation preset', fields: ['animationType', 'animationSpeed', 'animationDirection'] },
    'pp:EasingFunction':   { anchor: null, description: 'Interpolation timing curve', fields: ['type', 'params'] },
    'pp:Timeline':         { anchor: null, description: 'Global playback controller', fields: ['duration', 'loop', 'currentTime'] },
    'pp:Viewport':         { anchor: null, description: 'Camera/viewport state', fields: ['zoom', 'center', 'rotation'] },
    'pp:MaskAnimation':    { anchor: null, description: 'Animated mask reveal effect', fields: ['maskType', 'keyframes', 'duration', 'easing'] },
  },
};


// =============================================================================
// TYPE / EDGE MAPPING TABLES
// =============================================================================

/** Maps PinePaper item type strings to pp: vocabulary type keys. */
export const ITEM_TYPE_MAP: Record<string, string> = {
  'text':           'pp:Text',
  'circle':         'pp:Circle',
  'rectangle':      'pp:Rectangle',
  'path':           'pp:Path',
  'open-path':      'pp:OpenPath',
  'closed-path':    'pp:ClosedPath',
  'star':           'pp:Star',
  'triangle':       'pp:Triangle',
  'polygon':        'pp:Polygon',
  'pentagon':       'pp:Polygon',
  'hexagon':        'pp:Polygon',
  'diamond':        'pp:Polygon',
  'arrow':          'pp:ClosedPath',
  'heart':          'pp:ClosedPath',
  // The rest of the engine's shape registry. Bubbles and callouts are closed
  // outlines and are typed as such — FxTool's Vocabulary has no bubble concept
  // to mirror, and inventing one here would put a pp: type in the graph that
  // the engine cannot read back.
  'disk':           'pp:Circle',
  'circle-outline': 'pp:Circle',
  'arrow-right':    'pp:ClosedPath',
  'speech-bubble':         'pp:ClosedPath',
  'speech-bubble-square':  'pp:ClosedPath',
  'speech-bubble-pointed': 'pp:ClosedPath',
  'thought-bubble':        'pp:ClosedPath',
  'double-bubble':         'pp:ClosedPath',
  'quote-bubble':          'pp:ClosedPath',
  'comment-box':           'pp:ClosedPath',
  'callout-box':           'pp:ClosedPath',
  'ellipse':        'pp:Ellipse',
  'line':           'pp:Line',
  'arc':            'pp:Arc',
  'group':          'pp:Group',
  'image':          'pp:Image',
  'raster':         'pp:Image',
  'shader':         'pp:ShaderSurface',
  'field':          'pp:ParametricField',
  'equation':       'pp:Text',
  'compound-path':  'pp:CompoundPath',
  'compoundpath':   'pp:CompoundPath',
  'diagram-shape':  'pp:DiagramShape',
  'connector':      'pp:Connector',
  'unclassified':   'pp:Unclassified',
  // Data visualization
  'barChart':       'pp:BarChart',
  'lineChart':      'pp:LineChart',
  'scatterPlot':    'pp:ScatterPlot',
  'areaChart':      'pp:AreaChart',
};

// THE ENGINE'S VOCABULARY, MERGED OVER THIS PORT. This file is a hand port of
// FxTool's Vocabulary.js, which falls behind the engine as it maps new item
// types (validate_design would then call an uploaded "audio" item an unknown
// type). upstream-vocabulary.ts is regenerated from
// the engine (bun run sync:ontology-vocabulary; checked before publish). Where
// the two disagree the engine wins; a class this port lacks is added; entries
// only this port has are kept.
Object.assign(ITEM_TYPE_MAP, UPSTREAM_ITEM_TYPE_MAP);
for (const [k, t] of Object.entries(UPSTREAM_TYPES)) {
  const prev = PP_VOCABULARY.types[k];
  PP_VOCABULARY.types[k] = {
    ...(prev ?? {}),
    description: prev?.description ?? t.description ?? k,
    ...(t.parentType ? { parentType: t.parentType } : prev?.parentType ? { parentType: prev.parentType } : {}),
    ...(t.anchor !== undefined ? { anchor: t.anchor } : prev?.anchor !== undefined ? { anchor: prev.anchor } : {}),
    ...(t.mcpTool ? { mcpTool: t.mcpTool } : prev?.mcpTool ? { mcpTool: prev.mcpTool } : {}),
  };
}

/** Maps ShapeLibrary shapeType strings to specific pp: diagram shape types. */
export const DIAGRAM_SHAPE_MAP: Record<string, string> = {
  'process':     'pp:ProcessShape',
  'decision':    'pp:DecisionShape',
  'terminal':    'pp:TerminalShape',
  'data':        'pp:DataShape',
  'document':    'pp:DocumentShape',
  'database':    'pp:DatabaseShape',
  'preparation': 'pp:PreparationShape',
  'uml-class':   'pp:UMLClassShape',
  'uml-usecase': 'pp:UMLUseCaseShape',
  'uml-actor':   'pp:UMLActorShape',
  'cloud':       'pp:CloudShape',
  'server':      'pp:ServerShape',
};

/** Maps connector lineStyle strings to specific pp: connector types. */
export const CONNECTOR_STYLE_MAP: Record<string, string> = {
  'solid':  'pp:SequenceConnector',
  'dashed': 'pp:DataConnector',
  'dotted': 'pp:AssociationConnector',
};

/** Maps PinePaper relation type strings to pp: vocabulary edge keys. */
export const RELATION_TYPE_MAP: Record<string, string> = {
  'orbits':             'pp:orbits',
  'follows':            'pp:follows',
  'attached_to':        'pp:attachedTo',
  'maintains_distance': 'pp:maintainsDistance',
  'points_at':          'pp:pointsAt',
  'mirrors':            'pp:mirrors',
  'parallax':           'pp:parallax',
  'bounds_to':          'pp:boundsTo',
  'animates':           'pp:animates',
  'grows_from':         'pp:growsFrom',
  'staggered_with':     'pp:staggeredWith',
  'wave_through':       'pp:waveThrough',
  'morphs_to':          'pp:morphsTo',
  'group_morphs_to':    'pp:groupMorphsTo',
  'moves_along_path':   'pp:movesAlongPath',
  'is_midpoint_of':     'pp:isMidpointOf',
  'lies_on_line':       'pp:liesOnLine',
  'is_centroid_of':     'pp:isCentroidOf',
  'is_circumcenter_of': 'pp:isCircumcenterOf',
  'concentric_with':    'pp:concentricWith',
  'construction_reveal':'pp:constructionReveal',
  'circumscribes':      'pp:circumscribes',
  'indicates':          'pp:indicates',
  'driven_by':          'pp:drivenBy',
  'wiggle':             'pp:wiggle',
  'time_expression':    'pp:timeExpression',
  'ribbon_trail':       'pp:ribbonTrail',
  'path_wave':          'pp:pathWave',
  'on_event_fire_after':      'pp:onEventFireAfter',
  'on_event_add_relation':    'pp:onEventAddRelation',
  'on_event_remove_relation': 'pp:onEventRemoveRelation',
  'on_event_set_color':       'pp:onEventSetColor',
  'on_event_set_property':    'pp:onEventSetProperty',
  'on_event_set_visibility':  'pp:onEventSetVisibility',
  'on_top_of':          'pp:onTopOf',
  'below':              'pp:below',
  'beside':             'pp:beside',
  'inside':             'pp:inside',
  'centered_on':        'pp:centeredOn',
  'aligned_with':       'pp:alignedWith',
  'camera_follows':     'pp:cameraFollows',
  'camera_animates':    'pp:cameraAnimates',
  'bone_attached':      'pp:boneAttached',
  'ik_target':          'pp:ikTarget',
  'blend_reacts_to':    'pp:blendReactsTo',
  'blend_transition':   'pp:blendTransition',
  'unknown':            'pp:unknownRelation',

  'expresses':          'pp:expresses',
  // Every one of these is a relation the tool surface accepts. The map gates isKnownRelationType(), so a name callable but
  // unmapped makes the validator report a valid scene as an unknown relation.
  'anchored_in_world':     'pp:anchoredInWorld',
  'attached_to_tail':      'pp:attachedToTail',
  'connects_to':           'pp:connectsTo',
  'exclusive_group':       'pp:exclusiveGroup',
  'head_points_to':        'pp:headPointsTo',
  'menubar_group':         'pp:menubarGroup',
  'on_click_fire':         'pp:onClickFire',
  'on_enter_increment':    'pp:onEnterIncrement',
  'on_enter_set_color':    'pp:onEnterSetColor',
  'on_enter_set_data':     'pp:onEnterSetData',
  'on_enter_set_property': 'pp:onEnterSetProperty',
  'on_enter_set_property_from_template': 'pp:onEnterSetPropertyFromTemplate',
  'on_enter_set_visibility': 'pp:onEnterSetVisibility',
  'on_enter_toggle':       'pp:onEnterToggle',
  'on_event_fire_if':      'pp:onEventFireIf',
  'on_event_increment':    'pp:onEventIncrement',
  'on_event_set_active':   'pp:onEventSetActive',
  'on_event_step_active':  'pp:onEventStepActive',
  'on_event_set_data':     'pp:onEventSetData',
  'on_event_set_property_from_template': 'pp:onEventSetPropertyFromTemplate',
  'on_event_store_increment': 'pp:onEventStoreIncrement',
  'on_event_store_set':    'pp:onEventStoreSet',
  'on_event_toggle':       'pp:onEventToggle',
  'on_event_play_sound':   'pp:onEventPlaySound',
  'looks_at':              'pp:looksAt',
  'reacts_to':             'pp:reactsTo',
  'drag_to_turn':          'pp:dragToTurn',
  'on_exit_increment':     'pp:onExitIncrement',
  'on_exit_set_color':     'pp:onExitSetColor',
  'on_exit_set_data':      'pp:onExitSetData',
  'on_exit_set_property':  'pp:onExitSetProperty',
  'on_exit_set_property_from_template': 'pp:onExitSetPropertyFromTemplate',
  'on_exit_set_visibility': 'pp:onExitSetVisibility',
  'on_exit_toggle':        'pp:onExitToggle',
  'on_key_fire':           'pp:onKeyFire',
  'on_pointer_enter_fire': 'pp:onPointerEnterFire',
  'on_pointer_exit_fire':  'pp:onPointerExitFire',
  'part_of':               'pp:partOf',
  'repels':                'pp:repels',
  'attracts':              'pp:attracts',
  'restores_from':         'pp:restoresFrom',
  'spring_follow':         'pp:springFollow',
  'synced_to_audio':       'pp:syncedToAudio',
  'localizes_sound':       'pp:localizesSound',
  'syncs_with':            'pp:syncsWith',
  'tours':                 'pp:tours',
  'triggers_animation':    'pp:triggersAnimation',
  'then':                  'pp:then',
  'after':                 'pp:after',
  'on_complete':           'pp:onComplete',
  'at_beat':               'pp:atBeat',
  'phase_wave':            'pp:phaseWave',
  'ring_forming':          'pp:ringForming',
  'flock':                 'pp:flock',
  'camera_tracks':         'pp:cameraTracks',
  'soundtrack_cue':        'pp:soundtrackCue',
};

/** Known easing names that map to math function keys. */
export const EASING_TO_MATH: Record<string, string | null> = {
  'linear':            null,
  'easeIn':            'easeIn',
  'easeOut':           'easeOut',
  'easeInOut':         'easeInOut',
  'easeInCubic':       'easeInCubic',
  'easeOutCubic':      'easeOutCubic',
  'bounce':            'bounce',
  'elastic':           'elastic',
  'customCubicBezier': 'customCubicBezier',
};
