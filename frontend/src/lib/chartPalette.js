/**
 * Chart colour, validated rather than chosen by eye.
 *
 * These four were run through the data-viz palette validator against this
 * app's chart surface (white cards) and pass all six checks in light mode:
 *
 *   lightness band   all inside L 0.43-0.77
 *   chroma floor     all >= 0.1 (none read as grey)
 *   CVD separation   worst adjacent pair dE 11.3 (deutan)
 *   normal vision    worst adjacent pair dE 19.9
 *   contrast         all >= 3:1 against the surface
 *
 * The order is fixed. Assign slot 0 to the first series, slot 1 to the second,
 * and so on - never cycle, never reassign on filter. A 5th series folds into
 * "Other" or becomes a small multiple instead.
 *
 * The portal is light-only by design (there is no dark theme), so these are
 * validated against the light surface only. Adding a dark theme means
 * re-stepping them against the dark surface, not flipping them.
 */
export const CATEGORICAL = ['#1d4ed8', '#b06d07', '#0d9488', '#be123c'];

/**
 * Fixed colours for the measures this app plots, so a given quantity is the
 * same colour on every screen that shows it. Colour follows the entity, never
 * its position in a list.
 */
export const SERIES = {
    revenue: '#b06d07',
    energy: '#0d9488',
    sessions: '#1d4ed8',
    requests: '#1d4ed8',
    errors: '#be123c'
};

/** Status colours, reserved - never reused as "series 5". */
export const STATUS = {
    good: '#418a20',
    warning: '#b45309',
    serious: '#c2410c',
    critical: '#be123c'
};

/** Single-hue sequential ramp, light to dark, for magnitude. */
export const SEQUENTIAL = ['#dbeafe', '#bfdbfe', '#93c5fd', '#60a5fa', '#3b82f6', '#2563eb', '#1d4ed8'];

/** Recessive chrome, so the data is the only thing with weight. */
export const CHROME = {
    grid: '#eceff3',
    axis: '#c3ccd7',
    label: '#6b7990',
    surface: '#ffffff'
};
