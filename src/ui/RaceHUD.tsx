import { Camera, Pause, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot } from '../game/Game';
import { formatOrdinal, formatRaceTime } from './formatTime';

interface RaceHUDProps {
  hud: HudSnapshot;
  muted: boolean;
  showTouchControls: boolean;
  onToggleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
}

export function RaceHUD({
  hud,
  muted,
  showTouchControls,
  onToggleCamera,
  onToggleMute,
  onPause,
}: RaceHUDProps) {
  const trackPathPoints = hud.trackOutline
    .map((p) => `${(p.x * 84 + 8).toFixed(1)},${(p.z * 84 + 8).toFixed(1)}`)
    .join(' ');

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Strip */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Position, Lap, Checkpoints */}
        <div className="flex items-center gap-3 rounded-xl border border-cyan-400/20 bg-[#070b18]/82 px-3.5 py-2 sm:px-4 sm:py-2.5">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Pos</span>
            <span className="font-display text-xl font-bold leading-tight text-cyan-300 tabular-nums sm:text-2xl">
              {formatOrdinal(hud.position)}
              <span className="text-sm font-medium text-slate-400">/{hud.totalRacers}</span>
            </span>
          </div>

          <div className="h-8 w-px bg-white/10" />

          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Lap</span>
            <span className="font-display text-xl font-bold leading-tight text-white tabular-nums sm:text-2xl">
              {hud.lap}
              <span className="text-sm font-medium text-slate-400">/{hud.totalLaps}</span>
            </span>
          </div>

          <div className="hidden h-8 w-px bg-white/10 sm:block" />

          <div className="hidden flex-col sm:flex">
            <span className="text-[11px] font-medium text-slate-400">Gates</span>
            <span className="font-mono-num text-sm font-bold text-slate-200">
              {hud.checkpointsPassed}/{hud.checkpointCount}
            </span>
          </div>
        </div>

        {/* Top-Right: Timers & Quick Action Buttons */}
        <div className="flex items-start gap-2 sm:gap-3">
          <div className="hidden rounded-xl border border-white/10 bg-[#070b18]/82 px-3.5 py-2 text-right sm:block">
            <div className="flex items-center justify-end gap-3 text-xs text-slate-400">
              <span>Race</span>
              <span className="font-mono-num text-sm font-bold text-white">
                {formatRaceTime(hud.raceTimeMs)}
              </span>
            </div>
            <div className="mt-0.5 flex items-center justify-end gap-3 text-xs text-slate-400">
              <span>Best</span>
              <span className="font-mono-num text-xs font-semibold text-cyan-300">
                {formatRaceTime(hud.bestLapMs)}
              </span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCamera}
              title="Switch Camera (C)"
              aria-label="Switch Camera"
              className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#070b18]/85 px-3 text-xs font-semibold text-slate-100 transition-colors hover:border-cyan-400/50 hover:text-cyan-300 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap"
            >
              <Camera className="h-4 w-4 text-cyan-400" />
              <span className="hidden md:inline">
                {hud.cameraMode === 'chase' ? 'Chase' : 'Cockpit'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Unmute Audio' : 'Mute Audio'}
              aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#070b18]/85 text-slate-100 transition-colors hover:border-cyan-400/50 focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-400" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              title="Pause Game (Esc)"
              aria-label="Pause Game"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-[#070b18]/85 text-slate-100 transition-colors hover:border-cyan-400/50 focus-visible:outline-2 focus-visible:outline-cyan-400"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Center Banners: Countdown / GO / Wrong Way */}
      <div className="flex flex-col items-center justify-center gap-2">
        {hud.screen === 'countdown' && hud.countdownValue > 0 && (
          <div className="rounded-2xl border border-cyan-400/35 bg-[#070b18]/85 px-10 py-4 text-center">
            <div className="font-display text-6xl font-extrabold text-cyan-300 tabular-nums sm:text-7xl">
              {hud.countdownValue}
            </div>
          </div>
        )}

        {hud.showGoBanner && hud.screen === 'racing' && (
          <div className="rounded-2xl border border-emerald-400/40 bg-[#070b18]/85 px-10 py-3 text-center">
            <div className="font-display text-5xl font-extrabold tracking-wider text-emerald-400 sm:text-6xl">
              GO!
            </div>
          </div>
        )}

        {hud.wrongWay && hud.screen === 'racing' && (
          <div className="rounded-xl border border-rose-500/60 bg-rose-950/90 px-5 py-2 text-center">
            <span className="font-display text-lg font-bold tracking-wide text-rose-200">
              Wrong Way — Turn Around
            </span>
          </div>
        )}
      </div>

      {/* Bottom Perimeter Strip */}
      <div
        className={`flex items-end justify-between gap-3 ${
          showTouchControls ? 'mb-36 sm:mb-40' : ''
        }`}
      >
        {/* Bottom-Left: Compact Mini-Map Track Radar */}
        <div className="hidden rounded-xl border border-white/12 bg-[#070b18]/82 p-2.5 sm:block">
          <svg viewBox="0 0 100 100" className="h-24 w-24" aria-label="Track mini-map">
            {trackPathPoints && (
              <polygon
                points={trackPathPoints}
                fill="none"
                stroke="rgba(148, 163, 184, 0.35)"
                strokeWidth="4.5"
                strokeLinejoin="round"
              />
            )}
            {hud.miniMapDots.map((dot) => (
              <circle
                key={dot.id}
                cx={dot.x * 84 + 8}
                cy={dot.z * 84 + 8}
                r={dot.isPlayer ? 4.2 : 3}
                fill={dot.color}
                stroke="#070b18"
                strokeWidth="1"
              />
            ))}
          </svg>
        </div>

        {/* Mobile Timer Fallback */}
        <div className="rounded-xl border border-white/10 bg-[#070b18]/82 px-3 py-2 sm:hidden">
          <div className="font-mono-num text-xs font-bold text-white">
            {formatRaceTime(hud.raceTimeMs)}
          </div>
        </div>

        {/* Bottom-Right: Digital Speedometer & Nitro Gauge */}
        <div className="ml-auto flex items-center gap-3.5 rounded-xl border border-cyan-400/25 bg-[#070b18]/84 px-4 py-2.5 sm:px-5 sm:py-3">
          <div className="flex flex-col items-end">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-3xl font-extrabold leading-none text-white tabular-nums sm:text-4xl">
                {hud.speedKmh}
              </span>
              <span className="text-xs font-semibold text-cyan-400">KM/H</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-400">
                Nitro {Math.round(hud.nitro)}%
              </span>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-800 sm:w-28">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    hud.isNitroActive ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.nitro))}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex h-11 w-11 flex-col items-center justify-center rounded-lg border border-white/10 bg-slate-900/90">
            <span className="text-[10px] font-medium text-slate-400">Gear</span>
            <span className="font-display text-lg font-bold leading-none text-cyan-300 tabular-nums">
              {hud.gear}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
