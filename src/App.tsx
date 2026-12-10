import { useEffect, useRef, useState } from 'react';
import { TouchInputFlags } from './game/Controls';
import { Game, HudSnapshot } from './game/Game';
import { SaveData } from './storage/SaveManager';
import { MenuOverlay } from './ui/MenuOverlay';
import { PauseModal, RecordsModal, ResultsModal, SettingsModal } from './ui/Modals';
import { RaceHUD } from './ui/RaceHUD';
import { TouchControls } from './ui/TouchControls';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [saveData, setSaveData] = useState<SaveData | null>(null);
  const [menuModal, setMenuModal] = useState<'none' | 'records' | 'settings'>('none');
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchDevice);

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = () => setIsTouchDevice(detectTouchDevice());
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    let instance: Game | null = null;
    instance = new Game(mountEl, (snapshot) => {
      setHud(snapshot);
      if (instance && (snapshot.screen === 'finished' || snapshot.screen === 'menu')) {
        setSaveData({ ...instance.saveManager.getData() });
      }
    });
    gameRef.current = instance;
    setSaveData({ ...instance.saveManager.getData() });

    return () => {
      instance?.dispose();
      gameRef.current = null;
    };
  }, []);

  const handleStartRace = () => {
    setMenuModal('none');
    gameRef.current?.startRace();
  };

  const handleToggleMute = () => {
    const game = gameRef.current;
    if (!game) return;
    const current = game.saveManager.getData();
    const updated = game.updateSettings({ muted: !current.settings.muted });
    setSaveData({ ...updated });
  };

  const handleUpdateSettings = (partial: Partial<SaveData['settings']>) => {
    const game = gameRef.current;
    if (!game) return;
    const updated = game.updateSettings(partial);
    setSaveData({ ...updated });
  };

  const handleResetRecords = () => {
    const game = gameRef.current;
    if (!game) return;
    const updated = game.saveManager.resetProgress();
    setSaveData({ ...updated });
  };

  const handleTouchFlag = (key: keyof TouchInputFlags, active: boolean) => {
    gameRef.current?.setTouchFlag(key, active);
  };

  const touchMode = saveData?.settings.showTouchControls ?? 'auto';
  const showTouchControls =
    touchMode === 'always' || (touchMode === 'auto' && isTouchDevice);

  const isPlaying = hud?.screen === 'countdown' || hud?.screen === 'racing';

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#060812]">
      {/* Isolated WebGL Canvas Container */}
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      {hud?.contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060812]/95 p-6 text-center">
          <div className="max-w-sm rounded-2xl border border-rose-500/30 bg-[#090e1e] p-6">
            <h2 className="font-display text-xl font-bold text-white">Graphics Context Paused</h2>
            <p className="mt-2 text-sm text-slate-300">
              WebGL context was interrupted by your browser. Reload or switch back to resume racing.
            </p>
          </div>
        </div>
      )}

      {/* Main Menu Overlay */}
      {hud && saveData && hud.screen === 'menu' && (
        <MenuOverlay
          saveData={saveData}
          onStartRace={handleStartRace}
          onOpenRecords={() => {
            gameRef.current?.audio.playMenuClick();
            setMenuModal('records');
          }}
          onOpenSettings={() => {
            gameRef.current?.audio.playMenuClick();
            setMenuModal('settings');
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Gameplay HUD */}
      {hud && saveData && isPlaying && (
        <>
          <RaceHUD
            hud={hud}
            muted={saveData.settings.muted}
            showTouchControls={showTouchControls}
            onToggleCamera={() => gameRef.current?.toggleCamera()}
            onToggleMute={handleToggleMute}
            onPause={() => gameRef.current?.pauseRace()}
          />
          {showTouchControls && <TouchControls onFlagChange={handleTouchFlag} />}
        </>
      )}

      {/* Pause Modal */}
      {hud && saveData && hud.screen === 'paused' && (
        <PauseModal
          cameraMode={hud.cameraMode}
          saveData={saveData}
          onResume={() => gameRef.current?.resumeRace()}
          onRestart={handleStartRace}
          onToggleCamera={() => gameRef.current?.toggleCamera()}
          onUpdateSettings={handleUpdateSettings}
          onMainMenu={() => gameRef.current?.returnToMenu()}
        />
      )}

      {/* Race Results Modal */}
      {hud && hud.screen === 'finished' && (
        <ResultsModal
          hud={hud}
          onRaceAgain={handleStartRace}
          onMainMenu={() => gameRef.current?.returnToMenu()}
        />
      )}

      {/* Menu Modals: High Scores & Settings */}
      {saveData && menuModal === 'records' && (
        <RecordsModal
          saveData={saveData}
          onResetRecords={handleResetRecords}
          onClose={() => setMenuModal('none')}
        />
      )}

      {saveData && menuModal === 'settings' && (
        <SettingsModal
          saveData={saveData}
          onUpdateSettings={handleUpdateSettings}
          onClose={() => setMenuModal('none')}
        />
      )}
    </div>
  );
}
