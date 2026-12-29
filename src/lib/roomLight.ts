/**
 * The lit sign is the night room's only lamp (owner, 2026-12-29): two still
 * layers over the wall, centred on the sign, fading roughly with the square of
 * the distance and reaching zero at the edge of their reach.
 */
export const ROOM_LIGHT_LAYERS = [
  // Brightens what is already there (wall grain and leaves).
  { name: 'dodge', colour: '150, 90, 42', peak: .85, half: .55, reach: 2.2 },
  // The warm spill close to the plate.
  { name: 'spill', colour: '255, 126, 30', peak: .17, half: .36, reach: 1.05 },
] as const;

const STOPS = 12;

/** `half` and `reach` are multiples of the sign's width. */
export function roomLightGradient(layer: (typeof ROOM_LIGHT_LAYERS)[number], x: number, y: number, width: number) {
  const reach = layer.reach * width;
  const stops = Array.from({ length: STOPS + 1 }, (_, index) => {
    const distance = index / STOPS * reach;
    const alpha = layer.peak * (1 - (index / STOPS) ** 2) / (1 + (distance / (layer.half * width)) ** 2);
    return `rgba(${layer.colour}, ${alpha.toFixed(3)}) ${Math.round(distance)}px`;
  });
  return `radial-gradient(circle at ${Math.round(x)}px ${Math.round(y)}px, ${stops.join(', ')})`;
}
