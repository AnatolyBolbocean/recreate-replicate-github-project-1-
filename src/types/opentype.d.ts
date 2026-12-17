declare module 'opentype.js' {
  export interface Glyph {
    index: number;
    name: string;
    unicode: number;
    unicodes: number[];
    advanceWidth: number;
    path: Path;
    getPath(x?: number, y?: number, fontSize?: number, options?: any): Path;
  }

  export interface PathCommand {
    type: 'M' | 'L' | 'C' | 'Q' | 'Z';
    x?: number;
    y?: number;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
  }

  export class Path {
    commands: PathCommand[];
    fill: string | null;
    stroke: string | null;
    strokeWidth: number;
    constructor();
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    curveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void;
    quadTo(x1: number, y1: number, x: number, y: number): void;
    close(): void;
    extend(path: Path | PathCommand[]): void;
    getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
    draw(ctx: CanvasRenderingContext2D): void;
  }

  export class Font {
    familyName: string;
    styleName: string;
    unitsPerEm: number;
    ascender: number;
    descender: number;
    constructor(options: any);
    getGlyph(codepoint: number): Glyph;
    stringToGlyphs(s: string): Glyph[];
    getPath(text: string, x: number, y: number, fontSize: number, options?: any): Path;
    charToGlyph(c: string): Glyph;
  }

  export function load(url: string, callback?: (err: any, font: Font) => void): Promise<Font>;
  export function parse(buffer: ArrayBuffer): Font;
}
