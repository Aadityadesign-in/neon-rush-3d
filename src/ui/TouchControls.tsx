import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Zap } from 'lucide-react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { TouchInputFlags } from '../game/Controls';

interface TouchControlsProps {
  onFlagChange: (key: keyof TouchInputFlags, active: boolean) => void;
}

interface PedalButtonProps {
  flag: keyof TouchInputFlags;
  label: string;
  className: string;
  children: ReactNode;
  onFlagChange: (key: keyof TouchInputFlags, active: boolean) => void;
}

function TouchPadButton({
  flag,
  label,
  className,
  children,
  onFlagChange,
}: PedalButtonProps) {
  const handleDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    onFlagChange(flag, true);
  };

  const handleUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    onFlagChange(flag, false);
  };

  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onContextMenu={(e) => e.preventDefault()}
      className={`pointer-events-auto flex touch-none items-center justify-center rounded-2xl border select-none transition-transform active:scale-95 ${className}`}
    >
      {children}
    </button>
  );
}

export function TouchControls({ onFlagChange }: TouchControlsProps) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 sm:p-6">
      {/* Left Side: Steering Controls */}
      <div className="flex items-center gap-3">
        <TouchPadButton
          flag="left"
          label="Steer Left"
          onFlagChange={onFlagChange}
          className="h-16 w-16 border-cyan-400/35 bg-[#070b18]/80 text-cyan-200 active:bg-cyan-500/30 sm:h-18 sm:w-18"
        >
          <ArrowLeft className="h-7 w-7" />
        </TouchPadButton>

        <TouchPadButton
          flag="right"
          label="Steer Right"
          onFlagChange={onFlagChange}
          className="h-16 w-16 border-cyan-400/35 bg-[#070b18]/80 text-cyan-200 active:bg-cyan-500/30 sm:h-18 sm:w-18"
        >
          <ArrowRight className="h-7 w-7" />
        </TouchPadButton>
      </div>

      {/* Right Side: Brake, Nitro, Accelerate */}
      <div className="flex items-end gap-2.5 sm:gap-3">
        <TouchPadButton
          flag="brake"
          label="Brake or Reverse"
          onFlagChange={onFlagChange}
          className="h-14 w-14 border-rose-400/40 bg-[#070b18]/80 text-rose-300 active:bg-rose-500/30 sm:h-16 sm:w-16"
        >
          <ArrowDown className="h-6 w-6" />
        </TouchPadButton>

        <TouchPadButton
          flag="nitro"
          label="Nitro Boost"
          onFlagChange={onFlagChange}
          className="h-14 w-14 border-amber-400/45 bg-[#070b18]/80 text-amber-300 active:bg-amber-500/30 sm:h-16 sm:w-16"
        >
          <Zap className="h-6 w-6" />
        </TouchPadButton>

        <TouchPadButton
          flag="gas"
          label="Accelerate"
          onFlagChange={onFlagChange}
          className="h-20 w-16 border-emerald-400/45 bg-emerald-950/75 text-emerald-300 active:bg-emerald-500/35 sm:h-22 sm:w-18"
        >
          <ArrowUp className="h-8 w-8" />
        </TouchPadButton>
      </div>
    </div>
  );
}
