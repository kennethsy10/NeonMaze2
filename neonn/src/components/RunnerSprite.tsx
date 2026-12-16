import { useEffect, useRef } from 'react';
import type { HeroId } from '../game/data';
import { drawRunner, pose, runnerSheet, type Facing } from '../game/sprite';

interface Props {
  id: HeroId;
  facing?: Facing;
  motion?: 'idle' | 'run' | 'still';
  className?: string;
}

export default function RunnerSprite({ id, facing = 'down', motion = 'still', className = '' }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let timer: number | undefined;
    let frame = 0;
    const paint = () => {
      const column = pose(facing, motion === 'run' ? frame : null, frame % 2 === 1);
      ctx.clearRect(0, 0, 64, 64);
      drawRunner(ctx, id, 32, 32, 64, facing, column);
      if (motion === 'still' || reduce || (motion === 'idle' && facing !== 'down')) return;
      frame++;
      const interval = motion === 'run' ? 115 : column === 0 ? 4200 : 120;
      timer = window.setTimeout(paint, interval);
    };
    if (runnerSheet.complete) paint();
    else runnerSheet.addEventListener('load', paint, { once: true });
    return () => {
      runnerSheet.removeEventListener('load', paint);
      window.clearTimeout(timer);
    };
  }, [facing, id, motion]);
  return <canvas ref={canvas} className={`runner-sprite ${className}`} aria-hidden="true" width={64} height={64} data-runner={id} />;
}