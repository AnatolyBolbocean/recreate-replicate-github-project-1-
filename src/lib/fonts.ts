import * as opentype from 'opentype.js';

export interface FontOption {
  id: string;
  label: string;
  url: string;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'ptsans',
    label: 'PT Sans',
    url: '/fonts/pt-sans.ttf',
  },
  {
    id: 'roboto',
    label: 'Roboto',
    url: '/fonts/roboto.ttf',
  },
  {
    id: 'montserrat',
    label: 'Montserrat',
    url: '/fonts/montserrat.ttf',
  },
  {
    id: 'pacifico',
    label: 'Pacifico',
    url: '/fonts/pacifico.ttf',
  },
];

const fontCache = new Map<string, opentype.Font>();

export async function loadFont(fontId: string): Promise<opentype.Font> {
  if (fontCache.has(fontId)) {
    return fontCache.get(fontId)!;
  }
  const opt = FONT_OPTIONS.find(f => f.id === fontId) ?? FONT_OPTIONS[0];
  const response = await fetch(opt.url);
  if (!response.ok) throw new Error(`Не удалось загрузить шрифт ${opt.label}`);
  const font = opentype.parse(await response.arrayBuffer());
  fontCache.set(fontId, font);
  return font;
}

export interface ContourPoint {
  x: number;
  y: number;
}

export interface TextContours {
  contours: ContourPoint[][];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/**
 * Extract contour points from the text, laid out on a horizontal line.
 * Returns contours in target coordinate system (y-up, mm),
 * with horizontal positions laid out in sequence (caller translates to center).
 */
export function getTextContours(
  font: opentype.Font,
  text: string,
  letterHeightMm: number,
  spacingMm: number,
): TextContours {
  const allContours: ContourPoint[][] = [];
  let cursorX = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  // Read characters individually to avoid unsupported shaping tables in some variable fonts.
  const glyphs = Array.from(text, character => font.charToGlyph(character));
  let sampleTop = Infinity;
  let sampleBottom = -Infinity;
  for (const glyph of glyphs) {
    const box = glyph.getPath(0, 0, 1000).getBoundingBox();
    if (Number.isFinite(box.y1) && Number.isFinite(box.y2)) {
      sampleTop = Math.min(sampleTop, box.y1);
      sampleBottom = Math.max(sampleBottom, box.y2);
    }
  }
  const sampleHeight = sampleBottom - sampleTop;
  const fontSize = sampleHeight > 0 ? letterHeightMm * 1000 / sampleHeight : letterHeightMm;
  const scale = fontSize / font.unitsPerEm;
  for (const glyph of glyphs) {
    if (!glyph) {
      continue;
    }

    const glyphPath = glyph.getPath(cursorX, 0, fontSize);

    let currentContour: ContourPoint[] = [];
    const pushContour = () => {
      if (currentContour.length > 2) {
        // Close the contour
        const first = currentContour[0];
        const last = currentContour[currentContour.length - 1];
        if (Math.hypot(first.x - last.x, first.y - last.y) > 0.01) {
          currentContour.push({ x: first.x, y: first.y });
        }
        allContours.push(currentContour);
      }
      currentContour = [];
    };

    for (const cmd of glyphPath.commands) {
      if (cmd.type === 'M') {
        pushContour();
        currentContour.push({ x: cmd.x!, y: cmd.y! });
      } else if (cmd.type === 'L') {
        currentContour.push({ x: cmd.x!, y: cmd.y! });
      } else if (cmd.type === 'C') {
        // Flatten cubic Bezier into line segments
        const p0 = currentContour.length > 0 ? currentContour[currentContour.length - 1] : { x: cmd.x1!, y: cmd.y1! };
        addCubicSegments(
          p0,
          { x: cmd.x1!, y: cmd.y1! },
          { x: cmd.x2!, y: cmd.y2! },
          { x: cmd.x!, y: cmd.y! },
          currentContour,
        );
      } else if (cmd.type === 'Q') {
        const p0 = currentContour.length > 0 ? currentContour[currentContour.length - 1] : { x: cmd.x1!, y: cmd.y1! };
        addQuadSegments(
          p0,
          { x: cmd.x1!, y: cmd.y1! },
          { x: cmd.x!, y: cmd.y! },
          currentContour,
        );
      } else if (cmd.type === 'Z') {
        pushContour();
      }
    }
    pushContour();

    cursorX += glyph.advanceWidth * scale + spacingMm;
  }

  // OpenType paths are in screen coordinates, but the wall uses Y-up.
  for (const contour of allContours) {
    for (const pt of contour) {
      pt.y = -pt.y;
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
  }

  if (!isFinite(minX)) {
    minX = minY = maxX = maxY = 0;
  }

  return { contours: allContours, bounds: { minX, minY, maxX, maxY } };
}

function addQuadSegments(
  p0: ContourPoint,
  p1: ContourPoint,
  p2: ContourPoint,
  out: ContourPoint[],
) {
  // Recursive subdivision with tolerance (mm)
  const tol = 0.3;
  const subdivide = (a: ContourPoint, b: ContourPoint, c: ContourPoint, depth: number) => {
    if (depth > 6) {
      out.push(c);
      return;
    }
    const abx = (a.x + b.x) / 2, aby = (a.y + b.y) / 2;
    const bcx = (b.x + c.x) / 2, bcy = (b.y + c.y) / 2;
    const mx = (abx + bcx) / 2, my = (aby + bcy) / 2;
    // deviation from straight line a->c: distance of midpoint of b from line a-c? actually check ctrl point
    const dx = c.x - a.x;
    const dy = c.y - a.y;
    const len = Math.hypot(dx, dy);
    const dist = len > 0 ? Math.abs(dy * b.x - dx * b.y + c.x * a.y - c.y * a.x) / len : 0;
    if (dist < tol) {
      out.push(c);
      return;
    }
    subdivide(a, { x: abx, y: aby }, { x: mx, y: my }, depth + 1);
    subdivide({ x: mx, y: my }, { x: bcx, y: bcy }, c, depth + 1);
  };
  subdivide(p0, p1, p2, 0);
}

function addCubicSegments(
  p0: ContourPoint,
  p1: ContourPoint,
  p2: ContourPoint,
  p3: ContourPoint,
  out: ContourPoint[],
) {
  const tol = 0.3;
  const subdivide = (a: ContourPoint, b: ContourPoint, c: ContourPoint, d: ContourPoint, depth: number) => {
    if (depth > 6) {
      out.push(d);
      return;
    }
    const abx = (a.x + b.x) / 2, aby = (a.y + b.y) / 2;
    const bcx = (b.x + c.x) / 2, bcy = (b.y + c.y) / 2;
    const cdx = (c.x + d.x) / 2, cdy = (c.y + d.y) / 2;
    const abcx = (abx + bcx) / 2, abcy = (aby + bcy) / 2;
    const bcdx = (bcx + cdx) / 2, bcdy = (bcy + cdy) / 2;
    const mx = (abcx + bcdx) / 2, my = (abcy + bcdy) / 2;
    // rough error check
    const dx = d.x - a.x;
    const dy = d.y - a.y;
    const len = Math.hypot(dx, dy);
    let dist = 0;
    if (len > 0) {
      const d1 = Math.abs(dy * b.x - dx * b.y + d.x * a.y - d.y * a.x) / len;
      const d2 = Math.abs(dy * c.x - dx * c.y + d.x * a.y - d.y * a.x) / len;
      dist = Math.max(d1, d2);
    }
    if (dist < tol) {
      out.push(d);
      return;
    }
    subdivide(a, { x: abx, y: aby }, { x: abcx, y: abcy }, { x: mx, y: my }, depth + 1);
    subdivide({ x: mx, y: my }, { x: bcdx, y: bcdy }, { x: cdx, y: cdy }, d, depth + 1);
  };
  subdivide(p0, p1, p2, p3, 0);
}
