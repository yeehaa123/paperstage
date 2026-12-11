/**
 * One ink: the stages that print every picture in a single ink. The
 * stylesheet does it live with a filter; whoever serves the pictures can do
 * it once instead, pixel by pixel with `inkPixel`, and render with `inked`
 * so the live filter is dropped. The two give the same picture.
 */

type Rgba = [number, number, number, number];

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const byte = (value: number): number => Math.round(clamp(value) * 255);

/** noir: `grayscale(1) contrast(1.25) brightness(0.92)`, as its stylesheet filters it. */
function noir(r: number, g: number, b: number, a: number): Rgba {
  const gray = clamp(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const value = byte(clamp((gray - 0.5) * 1.25 + 0.5) * 0.92);
  return [value, value, value, Math.round(a * 255)];
}

/** cyanotype: the sun print, light exposed as white and dark left clear. */
function cyanotype(r: number, g: number, b: number, a: number): Rgba {
  const lit = (channel: number): number => clamp(channel * 2.2);
  const exposed = 0.2125 * lit(r) + 0.7154 * lit(g) + 0.0721 * lit(b);
  return [255, 255, 255, byte(exposed * a)];
}

const INKS: Readonly<Record<string, (r: number, g: number, b: number, a: number) => Rgba>> = {
  noir,
  cyanotype,
};

/**
 * One pixel (0 to 255 each) as a one-ink stage prints it, or undefined for a
 * stage that keeps its pictures' own colors.
 */
export function inkPixel(stage: string, r: number, g: number, b: number, a: number): Rgba | undefined {
  const ink = INKS[stage];
  return ink ? ink(r / 255, g / 255, b / 255, a / 255) : undefined;
}

/** The paper a one-ink stage's flat art is printed on, where clear shows it. */
const PAPER: Readonly<Record<string, readonly [number, number, number]>> = {
  noir: [0x17, 0x16, 0x1a],
  cyanotype: [0x1c, 0x4a, 0x86],
};

const hex = (value: number): string => value.toString(16).padStart(2, "0");

/**
 * An SVG's colors as a one-ink stage prints them, each solid fill laid on
 * its paper so shapes stay whole where they overlap.
 */
export function inkSvg(svg: string, stage: string): string {
  const paper = PAPER[stage];
  if (!paper) return svg;
  return svg.replace(/#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})\b/gi, (color, r: string, g: string, b: string) => {
    const inked = inkPixel(stage, parseInt(r, 16), parseInt(g, 16), parseInt(b, 16), 255);
    if (!inked) return color;
    const alpha = inked[3] / 255;
    return `#${inked
      .slice(0, 3)
      .map((channel, i) => hex(Math.round(channel * alpha + (paper[i] ?? 0) * (1 - alpha))))
      .join("")}`;
  });
}
