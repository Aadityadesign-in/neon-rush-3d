import { Play, Settings, Trophy, Volume2, VolumeX } from 'lucide-react';
import { SaveData } from '../storage/SaveManager';
import { formatRaceTime } from './formatTime';

interface MenuOverlayProps {
  saveData: SaveData;
  onStartRace: () => void;
  onOpenRecords: () => void;
  onOpenSettings: () => void;
  onToggleMute: () => void;
}

export function MenuOverlay({
  saveData,
  onStartRace,
  onOpenRecords,
  onOpenSettings,
  onToggleMute,
}: MenuOverlayProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-5 sm:p-8 lg:p-12">
      {/* Top Bar: Minimal Brand Stats + Sound Toggle */}
      <div className="flex items-start justify-between gap-4">
        <div className="pointer-events-auto flex flex-col gap-1">
          <div className="flex items-center gap-3 text-xs font-medium text-slate-300 tabular-nums">
            <span>Coins: {saveData.coins.toLocaleString()}</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Wins: {saveData.racesWon}/{saveData.racesCompleted}</span>
            {saveData.bestLapMs !== null && (
              <>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="text-cyan-300 font-mono-num">
                  Best Lap {formatRaceTime(saveData.bestLapMs)}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={saveData.settings.muted ? 'Unmute audio' : 'Mute audio'}
          className="pointer-events-auto flex h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-cyan-400/25 bg-[#070b18]/85 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          {saveData.settings.muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-400" />}
          <span className="hidden sm:inline whitespace-nowrap">
            {saveData.settings.muted ? 'Muted' : 'Audio On'}
          </span>
        </button>
      </div>

      {/* Left-Anchored Hero Title & Action Stack over Live 3D Showcase */}
      <div className="my-auto max-w-md">
        <div className="pointer-events-auto rounded-2xl border border-cyan-400/20 bg-[#070b18]/82 p-6 sm:p-8">
          {/* Bespoke Inline SVG Title Lockup */}
          <svg
            viewBox="0 0 360 74"
            className="mb-3 h-14 w-auto sm:h-16"
            role="img"
            aria-label="NEON RUSH 3D"
          >
            <defs>
              <linearGradient id="neonRushGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="55%" stopColor="#38bdf8" />
                <stop offset="100%" stopColor="#a855f7" />
              </linearGradient>
            </defs>
            <path d="M4 12 L24 12 L16 20 L4 20 Z" fill="#22d3ee" />
            <path d="M28 12 L42 12 L34 20 L20 20 Z" fill="#a855f7" />
            <text
              x="4"
              y="52"
              fill="#f8fafc"
              fontFamily="Oxanium, sans-serif"
              fontWeight="800"
              fontSize="38"
              letterSpacing="2"
            >
              NEON RUSH
            </text>
            <text
              x="252"
              y="52"
              fill="url(#neonRushGrad)"
              fontFamily="Oxanium, sans-serif"
              fontWeight="800"
              fontSize="38"
              letterSpacing="1"
            >
              3D
            </text>
            <rect x="4" y="62" width="180" height="3" rx="1.5" fill="url(#neonRushGrad)" />
          </svg>

          <p className="mb-6 text-sm leading-relaxed text-slate-300">
            Neon Horizon Circuit · 3 Laps · 4 Racers · Cockpit &amp; Chase Cameras
          </p>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={onStartRace}
              className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-cyan-500 px-6 font-display text-base font-bold tracking-wide text-slate-950 transition-transform duration-150 hover:bg-cyan-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 whitespace-nowrap"
            >
              <Play className="h-5 w-5 fill-current" />
              <span>Play Offline Race</span>
            </button>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={onOpenRecords}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900/80 px-4 text-sm font-semibold text-slate-100 transition-colors hover:border-cyan-400/50 hover:bg-slate-800/90 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap"
              >
                <Trophy className="h-4 w-4 text-amber-400" />
                <span>High Scores</span>
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900/80 px-4 text-sm font-semibold text-slate-100 transition-colors hover:border-cyan-400/50 hover:bg-slate-800/90 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap"
              >
                <Settings className="h-4 w-4 text-cyan-400" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Flat Control Hint Footer */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <p className="rounded-lg border border-white/10 bg-[#070b18]/80 px-3.5 py-2">
          WASD / Arrows Drive · Space Drift · Shift Nitro · C Camera · Esc Pause
        </p>
      </div>
    </div>
  );
}
