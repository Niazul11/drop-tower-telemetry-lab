export type Shape = 'frame' | 'column' | 'wide';

/** Only the look of the tower. The rails, the fins and the physics are the same for all three. */
export const SHAPES: Record<Shape, string> = { frame: 'Steel frame', column: 'Round column', wide: 'Wide base' };
export const SHAPE_IDS = Object.keys(SHAPES) as Shape[];
