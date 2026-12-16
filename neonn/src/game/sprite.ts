import type { HeroId } from './data';

export type Facing = 'up' | 'down' | 'left' | 'right';

const cell = 64;
const rows: Record<HeroId, number> = {
  ninja: 0, cat: 1, firefox: 2, robot: 3, shadow: 4,
  bunny: 5, valkyrie: 6, ronin: 7, capymelon: 8,
};

export const runnerSheet = new Image();
runnerSheet.src = '/images/runners.png';

// Columns: standing, blink, side, back, then four strides each for down, right, up.
// Left reuses the right-facing art reflected around the tile center.
export function pose(facing: Facing, stride: number | null, blink = false) {
  if (stride === null) {
    if (facing === 'down') return blink ? 1 : 0;
    return facing === 'up' ? 3 : 2;
  }
  const start = facing === 'down' ? 4 : facing === 'up' ? 12 : 8;
  return start + Math.floor(stride) % 4;
}

export function drawRunner(
  ctx: CanvasRenderingContext2D, id: HeroId, x: number, y: number,
  size: number, facing: Facing, frame: number,
) {
  if (!runnerSheet.naturalWidth) return;
  ctx.save();
  ctx.translate(x, y);
  if (facing === 'left') ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = size < cell;
  if (size < cell) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(runnerSheet, frame * cell, rows[id] * cell, cell, cell, -size / 2, -size / 2, size, size);
  ctx.restore();
}