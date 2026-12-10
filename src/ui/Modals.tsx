import { Camera, Home, Play, RotateCcw, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { CameraMode } from '../game/CameraController';
import { HudSnapshot } from '../game/Game';
import { GraphicsQuality, SaveData } from '../storage/SaveManager';
import { formatOrdinal, formatRaceTime } from './formatTime';

interface PauseModalProps {
  cameraMode: CameraMode;
  saveData: SaveData;
  onResume: () => void;
  onRestart: () => void;
  onToggleCamera: () => void;
  onUpdateSettings: (partial: Partial<SaveData['settings']>) => void;
  onMainMenu: () => void;
}

export function PauseModal({
  cameraMode,
  saveData,
  onResume,
  onRestart,
  onToggleCamera,
  onUpdateSettings,
  onMainMenu,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040711]/80 p-4">
      <div className="w-full max-w-md rounded-2xl border border-cyan-400/25 bg-[#090e1e] p-6 shadow-2xl">
        <h2 className="font-display text-2xl font-bold text-white">Race Paused</h2>
        <p className="mt-1 text-sm text-slate-400">
          Adjust camera, audio, or graphics before resuming.
        </p>

        <div className="mt-5 flex flex-col gap-3">
          <button
            type="button"
            onClick={onResume}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 font-display text-base font-bold text-slate-950 hover:bg-cyan-400"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Resume Race</span>
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onRestart}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900 text-sm font-semibold text-slate-100 hover:border-cyan-400/50"
            >
              <RotateCcw className="h-4 w-4 text-cyan-400" />
              <span>Restart</span>
            </button>

            <button
              type="button"
              onClick={onToggleCamera}
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900 text-sm font-semibold text-slate-100 hover:border-cyan-400/50"
            >
              <Camera className="h-4 w-4 text-cyan-400" />
              <span>{cameraMode === 'chase' ? 'Chase Cam' : 'Cockpit Cam'}</span>
            </button>
          </div>

          <div className="mt-1 rounded-xl border border-white/10 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Volume</span>
              <button
                type="button"
                onClick={() => onUpdateSettings({ muted: !saveData.settings.muted })}
                className="flex items-center gap-1.5 text-cyan-300 hover:text-cyan-200"
              >
                {saveData.settings.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{saveData.settings.muted ? 'Muted' : `${Math.round(saveData.settings.volume * 100)}%`}</span>
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={saveData.settings.volume}
              onChange={(e) => onUpdateSettings({ volume: Number(e.target.value), muted: false })}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>

          <button
            type="button"
            onClick={onMainMenu}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-slate-900/50 text-sm font-semibold text-slate-300 hover:border-rose-400/40 hover:text-white"
          >
            <Home className="h-4 w-4" />
            <span>Exit to Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResultsModalProps {
  hud: HudSnapshot;
  onRaceAgain: () => void;
  onMainMenu: () => void;
}

export function ResultsModal({ hud, onRaceAgain, onMainMenu }: ResultsModalProps) {
  const playerRow = hud.standings.find((s) => s.isPlayer);
  const pos = playerRow?.position ?? hud.position;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040711]/82 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-400/25 bg-[#090e1e] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-cyan-400">Race Complete · Neon Horizon Circuit</p>
            <h2 className="mt-1 font-display text-3xl font-extrabold text-white">
              {pos === 1 ? 'Victory · 1st Place' : `Finished ${formatOrdinal(pos)}`}
            </h2>
          </div>
          <div className="rounded-xl border border-amber-400/30 bg-amber-950/40 px-3.5 py-2 text-right">
            <div className="text-[11px] font-medium text-amber-300">Reward</div>
            <div className="font-display text-lg font-bold text-amber-200 tabular-nums">
              +{hud.coinsEarned} Coins
            </div>
          </div>
        </div>

        {(hud.isNewBestLap || hud.isNewBestRace) && (
          <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <Trophy className="h-4 w-4" />
            <span>
              {hud.isNewBestRace ? 'New Personal Best Race Time' : 'New Personal Best Lap Time'}
            </span>
          </div>
        )}

        <div className="mt-5 overflow-hidden rounded-xl border border-white/10 bg-slate-950/60">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-xs text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5 font-medium">Pos</th>
                <th className="px-3.5 py-2.5 font-medium">Racer</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Best Lap</th>
                <th className="px-3.5 py-2.5 font-medium text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {hud.standings.map((row) => (
                <tr
                  key={row.id}
                  className={row.isPlayer ? 'bg-cyan-500/12 text-white' : 'text-slate-300'}
                >
                  <td className="px-3.5 py-2.5 font-display font-bold tabular-nums">
                    {formatOrdinal(row.position)}
                  </td>
                  <td className="px-3.5 py-2.5 font-medium">
                    <span
                      className="mr-2 inline-block h-2.5 w-2.5 rounded-sm align-middle"
                      style={{ backgroundColor: row.accentHex }}
                    />
                    {row.name}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono-num text-xs">
                    {formatRaceTime(row.bestLapMs)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-mono-num text-xs font-semibold">
                    {formatRaceTime(row.finishTimeMs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onRaceAgain}
            className="flex h-11 items-center justify-center gap-2 rounded-xl bg-cyan-500 font-display text-base font-bold text-slate-950 hover:bg-cyan-400"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Race Again</span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-slate-900 text-sm font-semibold text-slate-100 hover:border-cyan-400/50"
          >
            <Home className="h-4 w-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface SettingsModalProps {
  saveData: SaveData;
  onUpdateSettings: (partial: Partial<SaveData['settings']>) => void;
  onClose: () => void;
}

export function SettingsModal({
  saveData,
  onUpdateSettings,
  onClose,
}: SettingsModalProps) {
  const qualities: GraphicsQuality[] = ['low', 'medium', 'high'];
  const touchModes: Array<{ value: SaveData['settings']['showTouchControls']; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'always', label: 'Always On' },
    { value: 'off', label: 'Off' },
  ];

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040711]/82 p-4">
      <div className="w-full max-w-md rounded-2xl border border-cyan-400/25 bg-[#090e1e] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-white">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-4">
          {/* Graphics Quality */}
          <div>
            <label className="text-xs font-semibold text-slate-300">Graphics Quality</label>
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-slate-950 p-1">
              {qualities.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onUpdateSettings({ graphics: q })}
                  className={`h-9 rounded-lg text-xs font-semibold capitalize transition-colors ${
                    saveData.settings.graphics === q
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Touch Controls */}
          <div>
            <label className="text-xs font-semibold text-slate-300">On-Screen Touch Pedals</label>
            <div className="mt-2 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-slate-950 p-1">
              {touchModes.map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => onUpdateSettings({ showTouchControls: mode.value })}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                    saveData.settings.showTouchControls === mode.value
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          {/* Audio Volume */}
          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Master Volume</span>
              <span className="font-mono-num text-cyan-300">
                {saveData.settings.muted ? 'Muted' : `${Math.round(saveData.settings.volume * 100)}%`}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={saveData.settings.volume}
              onChange={(e) => onUpdateSettings({ volume: Number(e.target.value), muted: false })}
              className="mt-2 w-full accent-cyan-400"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 h-11 w-full rounded-xl bg-cyan-500 font-display text-sm font-bold text-slate-950 hover:bg-cyan-400"
        >
          Save &amp; Close
        </button>
      </div>
    </div>
  );
}

interface RecordsModalProps {
  saveData: SaveData;
  onResetRecords: () => void;
  onClose: () => void;
}

export function RecordsModal({ saveData, onResetRecords, onClose }: RecordsModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#040711]/82 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-cyan-400/25 bg-[#090e1e] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-bold text-white">Local High Scores</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close high scores"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Best Lap</div>
            <div className="mt-1 font-mono-num text-sm font-bold text-cyan-300">
              {formatRaceTime(saveData.bestLapMs)}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Best 3-Lap</div>
            <div className="mt-1 font-mono-num text-sm font-bold text-white">
              {formatRaceTime(saveData.bestRaceMs)}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
            <div className="text-[11px] text-slate-400">Total Coins</div>
            <div className="mt-1 font-display text-sm font-bold text-amber-300 tabular-nums">
              {saveData.coins.toLocaleString()}
            </div>
          </div>
        </div>

        <div className="mt-4 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/60">
          {saveData.records.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">
              Complete a 3-lap race to record your first track time.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs text-slate-400">
                <tr>
                  <th className="px-3.5 py-2 font-medium">#</th>
                  <th className="px-3.5 py-2 font-medium">Finish</th>
                  <th className="px-3.5 py-2 font-medium text-right">Best Lap</th>
                  <th className="px-3.5 py-2 font-medium text-right">Race Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {saveData.records.map((rec, idx) => (
                  <tr key={rec.id} className="text-slate-200">
                    <td className="px-3.5 py-2 font-mono-num text-xs text-slate-400">{idx + 1}</td>
                    <td className="px-3.5 py-2 font-display font-bold">
                      {formatOrdinal(rec.position)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono-num text-xs text-cyan-300">
                      {formatRaceTime(rec.timeMs)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-mono-num text-xs">
                      {formatRaceTime(rec.totalTimeMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetRecords}
            className="h-10 rounded-xl border border-rose-500/30 px-4 text-xs font-semibold text-rose-300 hover:bg-rose-950/40"
          >
            Reset Local Stats
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl bg-cyan-500 px-6 font-display text-sm font-bold text-slate-950 hover:bg-cyan-400"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
