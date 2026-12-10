export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface LapRecord {
  id: string;
  timeMs: number;
  position: number;
  totalTimeMs: number;
  dateIso: string;
}

export interface SaveData {
  coins: number;
  racesCompleted: number;
  racesWon: number;
  bestLapMs: number | null;
  bestRaceMs: number | null;
  records: LapRecord[];
  settings: {
    graphics: GraphicsQuality;
    volume: number;
    muted: boolean;
    showTouchControls: 'auto' | 'always' | 'off';
  };
}

const STORAGE_KEY = 'neon_rush_3d_save_v1';

const DEFAULT_SAVE: SaveData = {
  coins: 0,
  racesCompleted: 0,
  racesWon: 0,
  bestLapMs: null,
  bestRaceMs: null,
  records: [],
  settings: {
    graphics: 'high',
    volume: 0.7,
    muted: false,
    showTouchControls: 'auto',
  },
};

export class SaveManager {
  private data: SaveData;

  constructor() {
    this.data = this.load();
  }

  private load(): SaveData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_SAVE);
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        ...DEFAULT_SAVE,
        ...parsed,
        records: Array.isArray(parsed.records) ? parsed.records.slice(0, 10) : [],
        settings: {
          ...DEFAULT_SAVE.settings,
          ...(parsed.settings ?? {}),
        },
      };
    } catch {
      return structuredClone(DEFAULT_SAVE);
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors in restricted environments
    }
  }

  public getData(): SaveData {
    return this.data;
  }

  public updateSettings(partial: Partial<SaveData['settings']>): SaveData {
    this.data.settings = {
      ...this.data.settings,
      ...partial,
    };
    this.persist();
    return this.data;
  }

  public recordRaceResult(params: {
    position: number;
    totalTimeMs: number;
    bestLapMs: number | null;
    coinsEarned: number;
  }): { isNewBestLap: boolean; isNewBestRace: boolean; data: SaveData } {
    const { position, totalTimeMs, bestLapMs, coinsEarned } = params;
    this.data.coins += coinsEarned;
    this.data.racesCompleted += 1;
    if (position === 1) {
      this.data.racesWon += 1;
    }

    let isNewBestLap = false;
    if (bestLapMs !== null && (this.data.bestLapMs === null || bestLapMs < this.data.bestLapMs)) {
      this.data.bestLapMs = bestLapMs;
      isNewBestLap = true;
    }

    let isNewBestRace = false;
    if (this.data.bestRaceMs === null || totalTimeMs < this.data.bestRaceMs) {
      this.data.bestRaceMs = totalTimeMs;
      isNewBestRace = true;
    }

    this.data.records.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timeMs: bestLapMs ?? totalTimeMs,
      position,
      totalTimeMs,
      dateIso: new Date().toISOString(),
    });
    this.data.records = this.data.records
      .sort((a, b) => a.totalTimeMs - b.totalTimeMs)
      .slice(0, 8);

    this.persist();
    return { isNewBestLap, isNewBestRace, data: this.data };
  }

  public resetProgress(): SaveData {
    const settings = { ...this.data.settings };
    this.data = {
      ...structuredClone(DEFAULT_SAVE),
      settings,
    };
    this.persist();
    return this.data;
  }
}
