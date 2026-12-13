// Live shape panel definitions. Keys and labels match the shape
// definition files in packages/effects/data/shapes exactly, so the
// panel edits the same properties the outline builder reads.
const SHAPES = {
  'motioncraft.shape.arc-segment': {
    title: "Arc Segment",
    settings: [
      { kind: "numeric", key: "startingPoint", label: "Starting Point", value: 0, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
      { kind: "numeric", key: "endingPoint", label: "Ending Point", value: 90, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "toggle", key: "closeOutline", label: "Close Outline", value: false },
    ],
  },
  'motioncraft.shape.arrow-shape': {
    title: "Arrow Shape",
    settings: [
      { kind: "vector2", key: "startingPoint", label: "Starting Point", value: [0.0, 0.0] },
      { kind: "vector2", key: "endingPoint", label: "Ending Point", value: [250.0, -250.0] },
      { kind: "numeric", key: "tailThickness", label: "Tail Thickness", value: 40, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "arrowheadWidth", label: "Arrowhead Width", value: 120, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "arrowheadLength", label: "Arrowhead Length", value: 130, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.speech-callout': {
    title: "Speech Callout",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [100.0, 100.0], valueKind: 'dimensions' },
      { kind: "vector2", key: "tailLength", label: "Tail Length", value: [-50.0, 150.0] },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 25, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "tailThickness", label: "Tail Thickness", value: 40, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.circle': {
    title: "Circle",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [100.0, 100.0], valueKind: 'dimensions' },
    ],
  },
  'motioncraft.shape.line': {
    title: "Line",
    settings: [
      { kind: "vector2", key: "pointNumber1", label: "Point Number 1", value: [-100.0, 100.0] },
      { kind: "vector2", key: "pointNumber2", label: "Point Number 2", value: [100.0, -100.0] },
    ],
  },
  'motioncraft.shape.crescent-moon': {
    title: "Crescent Moon",
    settings: [
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "shiftAmount", label: "Shift Amount", value: 250, minimum: 0, maximum: 1000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.multi-petal': {
    title: "Multi Petal",
    settings: [
      { kind: "range", key: "pointCount", label: "Point Count", value: 5, minimum: 3, maximum: 32, increment: 1, unit: 'px' },
      { kind: "numeric", key: "outerRadialReach", label: "Outer Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "innerRadialReach", label: "Inner Radial Reach", value: 50, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "tiltAngle", label: "Tilt Angle", value: 0, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
    ],
  },
  'motioncraft.shape.pentagon': {
    title: "Pentagon",
    settings: [
      { kind: "vector2", key: "pointNumber1", label: "Point Number 1", value: [-100.0, -100.0] },
      { kind: "vector2", key: "pointNumber2", label: "Point Number 2", value: [0.0, -100.0] },
      { kind: "vector2", key: "pointNumber3", label: "Point Number 3", value: [0.0, 0.0] },
      { kind: "vector2", key: "pointNumber4", label: "Point Number 4", value: [100.0, 100.0] },
      { kind: "vector2", key: "pointNumber5", label: "Point Number 5", value: [-100.0, 100.0] },
      { kind: "toggle", key: "closeOutline", label: "Close Outline", value: true },
    ],
  },
  'motioncraft.shape.pie-slice': {
    title: "Pie Slice",
    settings: [
      { kind: "numeric", key: "startingPoint", label: "Starting Point", value: 45, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
      { kind: "numeric", key: "endingPoint", label: "Ending Point", value: 90, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.plus-sign': {
    title: "Plus Sign",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [100.0, 100.0], valueKind: 'dimensions' },
      { kind: "numeric", key: "horizontalSize", label: "Horizontal Size", value: 50, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.polygon': {
    title: "Polygon",
    settings: [
      { kind: "range", key: "sideCount", label: "Side Count", value: 6, minimum: 3, maximum: 32, increment: 1, unit: 'px' },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "tiltAngle", label: "Tilt Angle", value: 0, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
    ],
  },
  'motioncraft.shape.quadrilateral': {
    title: "Quadrilateral",
    settings: [
      { kind: "vector2", key: "pointNumber1", label: "Point Number 1", value: [-100.0, -100.0] },
      { kind: "vector2", key: "pointNumber2", label: "Point Number 2", value: [50.0, -100.0] },
      { kind: "vector2", key: "pointNumber3", label: "Point Number 3", value: [100.0, 100.0] },
      { kind: "vector2", key: "pointNumber4", label: "Point Number 4", value: [-100.0, 100.0] },
      { kind: "toggle", key: "closeOutline", label: "Close Outline", value: true },
    ],
  },
  'motioncraft.shape.rectangle': {
    title: "Rectangle",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [100.0, 100.0], valueKind: 'dimensions' },
    ],
  },
  'motioncraft.shape.rounded-rectangle': {
    title: "Rounded Rectangle",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [100.0, 100.0], valueKind: 'dimensions' },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 25, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.stamp-edge': {
    title: "Stamp Edge",
    settings: [
      { kind: "vector2", key: "dimensions", label: "Dimensions", value: [150.0, 150.0], valueKind: 'dimensions' },
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 5, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "perforationDimensions", label: "Perforation Dimensions", value: 40, minimum: 0, maximum: 500, increment: 1, unit: 'px' },
      { kind: "numeric", key: "gapSize", label: "Gap Size", value: 20, minimum: 0, maximum: 500, increment: 1, unit: 'px' },
    ],
  },
  'motioncraft.shape.star': {
    title: "Star",
    settings: [
      { kind: "range", key: "pointCount", label: "Point Count", value: 5, minimum: 3, maximum: 32, increment: 1, unit: 'px' },
      { kind: "numeric", key: "outerRadialReach", label: "Outer Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "innerRadialReach", label: "Inner Radial Reach", value: 50, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "tiltAngle", label: "Tilt Angle", value: 0, minimum: -3600, maximum: 3600, increment: 1, degrees: true, unit: '°' },
    ],
  },
  'motioncraft.shape.teardrop': {
    title: "Teardrop",
    settings: [
      { kind: "numeric", key: "radialReach", label: "Radial Reach", value: 100, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "tailLength", label: "Tail Length", value: 200, minimum: 0, maximum: 5000, increment: 1, unit: 'px' },
      { kind: "numeric", key: "squeezeAmount", label: "Squeeze Amount", value: 2.5, minimum: 1, maximum: 10, increment: 0.01, unit: 'px' },
      { kind: "numeric", key: "horizontalSize", label: "Horizontal Size", value: 0, minimum: 0, maximum: 100, increment: 0.1, unit: 'px' },
    ],
  },
  'motioncraft.shape.triangle': {
    title: "Triangle",
    settings: [
      { kind: "vector2", key: "pointNumber1", label: "Point Number 1", value: [-100.0, 100.0] },
      { kind: "vector2", key: "pointNumber2", label: "Point Number 2", value: [0.0, -100.0] },
      { kind: "vector2", key: "pointNumber3", label: "Point Number 3", value: [100.0, 100.0] },
      { kind: "toggle", key: "closeOutline", label: "Close Outline", value: true },
    ],
  },
  'motioncraft.shape.thick-line': {
    title: "Thick Line",
    settings: [
      { kind: "vector2", key: "startingPoint", label: "Starting Point", value: [0.0, 0.0] },
      { kind: "vector2", key: "endingPoint", label: "Ending Point", value: [250.0, -250.0] },
      { kind: "numeric", key: "horizontalSize", label: "Horizontal Size", value: 40, minimum: 0, maximum: 2000, increment: 1, unit: 'px' },
    ],
  },
};

export function shapeDefinition(layer) {
  if (!layer) return SHAPES['motioncraft.shape.rectangle'];
  return SHAPES[layer.shapeType] || SHAPES['motioncraft.shape.rectangle'];
}
