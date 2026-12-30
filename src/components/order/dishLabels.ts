/**
 * Where the names of an opened dish go: in one column down each side of the stage, on the plain
 * surface, each tied to its part by a thin line. Pure arithmetic; `DishStage` puts it on screen.
 */
export interface LabelAnchor {
  /** Centre of the part and half its width, in stage CSS pixels. */
  x: number;
  y: number;
  half: number;
}

export interface LabelSize { width: number; height: number }

export interface LabelPlace {
  left: number;
  top: number;
  side: -1 | 1;
  /** The line from the name to its part. */
  line: readonly (readonly [number, number])[];
}

const EDGE = 6;
const GAP = 3;

export function placeLabels(anchors: readonly LabelAnchor[], sizes: readonly LabelSize[], width: number, height: number): LabelPlace[] {
  const middle = width / 2;
  const sides = new Array<-1 | 1>(anchors.length);
  const count = { [-1]: 0, [1]: 0 };
  const take = (index: number, side: -1 | 1) => { sides[index] = side; count[side] += 1; };
  anchors.forEach(({ x }, index) => { if (Math.abs(x - middle) > 8) take(index, x < middle ? -1 : 1); });
  // A part in the middle is named on the side with fewer names.
  anchors.forEach((_, index) => { if (!sides[index]) take(index, count[-1] <= count[1] ? -1 : 1); });

  const tops = new Array<number>(anchors.length);
  for (const side of [-1, 1]) {
    const column = anchors.map((_, index) => index).filter(index => sides[index] === side).sort((a, b) => anchors[a].y - anchors[b].y);
    let floor = EDGE;
    for (const index of column) {
      tops[index] = Math.max(floor, anchors[index].y - sizes[index].height / 2);
      floor = tops[index] + sizes[index].height + GAP;
    }
    let ceiling = height - EDGE;
    for (let at = column.length - 1; at >= 0; at -= 1) {
      const index = column[at];
      tops[index] = Math.max(EDGE, Math.min(tops[index], ceiling - sizes[index].height));
      ceiling = tops[index] - GAP;
    }
  }

  return anchors.map((anchor, index) => {
    const side = sides[index];
    const size = sizes[index];
    const left = side < 0 ? EDGE : width - EDGE - size.width;
    const startX = side < 0 ? left + size.width + 4 : left - 4;
    const startY = tops[index] + size.height / 2;
    // The line stops just inside the part's near edge; a name already over its part needs none.
    const endX = anchor.x + side * anchor.half * 0.6;
    const reach = (endX - startX) * -side;
    const line = reach <= 2 ? [] : [[startX, startY], [startX + (endX - startX) * 0.4, startY], [endX, anchor.y]] as const;
    return { left, top: tops[index], side, line };
  });
}

/** Gives a name its size: it wraps at `room`, then hugs its longest line so that its leader starts at the words. */
export function fitName(element: HTMLElement, room: number): LabelSize {
  element.style.width = '';
  element.style.maxWidth = `${room}px`;
  const range = document.createRange();
  range.selectNodeContents(element);
  const lines = Array.from(range.getClientRects?.() ?? [], rect => rect.width);
  if (lines.length > 1) element.style.width = `${Math.ceil(Math.max(...lines))}px`;
  return { width: element.offsetWidth, height: element.offsetHeight };
}

/** The lines and the dot each ends in, drawn over the dish. */
export function drawLeaders(context: CanvasRenderingContext2D, places: readonly LabelPlace[], colour: string, opacities: readonly number[], ratio: number) {
  context.save();
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.strokeStyle = context.fillStyle = colour;
  context.lineWidth = 1;
  context.lineJoin = 'round';
  for (const [index, { line }] of places.entries()) {
    if (!line.length || opacities[index] <= 0.004) continue;
    context.globalAlpha = opacities[index] * 0.55;
    context.beginPath();
    line.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.stroke();
    const [x, y] = line[line.length - 1];
    context.beginPath();
    context.arc(x, y, 1.8, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}
