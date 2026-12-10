import { TrackQueryResult } from './Track';

export interface RacerEntry {
  id: string;
  name: string;
  isPlayer: boolean;
  accentHex: string;
  lap: number; // 1..totalLaps
  nextCheckpoint: number; // 0..checkpointCount-1
  checkpointsPassedInLap: number;
  lastProgress: number;
  totalProgress: number; // lap + progress
  lapStartTimeMs: number;
  bestLapMs: number | null;
  lastLapMs: number | null;
  finished: boolean;
  finishTimeMs: number | null;
  wrongWay: boolean;
}

export interface RaceStandingsRow {
  id: string;
  name: string;
  isPlayer: boolean;
  accentHex: string;
  position: number;
  lap: number;
  bestLapMs: number | null;
  finishTimeMs: number;
  finished: boolean;
}

export class RaceManager {
  public readonly totalLaps: number;
  public readonly checkpointCount: number;
  public racers: RacerEntry[] = [];
  public raceElapsedMs = 0;
  public countdownSeconds = 3;
  public countdownBeepStep = 4;
  public phase: 'countdown' | 'racing' | 'finished' = 'countdown';

  constructor(totalLaps = 3, checkpointCount = 4) {
    this.totalLaps = totalLaps;
    this.checkpointCount = checkpointCount;
  }

  public initRacers(
    specs: Array<{ id: string; name: string; isPlayer: boolean; accentHex: string; startProgress: number }>,
  ): void {
    this.raceElapsedMs = 0;
    this.countdownSeconds = 3.2;
    this.countdownBeepStep = 4;
    this.phase = 'countdown';

    this.racers = specs.map((s) => ({
      id: s.id,
      name: s.name,
      isPlayer: s.isPlayer,
      accentHex: s.accentHex,
      lap: 1,
      nextCheckpoint: 0,
      checkpointsPassedInLap: 0,
      lastProgress: s.startProgress,
      totalProgress: s.startProgress > 0.5 ? s.startProgress - 1 : s.startProgress,
      lapStartTimeMs: 0,
      bestLapMs: null,
      lastLapMs: null,
      finished: false,
      finishTimeMs: null,
      wrongWay: false,
    }));
  }

  public updateCountdown(dt: number): { beep?: 'countdown' | 'go'; startedNow: boolean } {
    if (this.phase !== 'countdown') return { startedNow: false };
    this.countdownSeconds -= dt;

    const ceilSec = Math.ceil(this.countdownSeconds);
    let beep: 'countdown' | 'go' | undefined;
    if (ceilSec < this.countdownBeepStep && ceilSec >= 1) {
      this.countdownBeepStep = ceilSec;
      beep = 'countdown';
    }

    if (this.countdownSeconds <= 0) {
      this.phase = 'racing';
      this.countdownSeconds = 0;
      return { beep: 'go', startedNow: true };
    }

    return { beep, startedNow: false };
  }

  public updateRacerProgress(
    racerId: string,
    query: TrackQueryResult,
    carForwardX: number,
    carForwardZ: number,
    checkpointProgresses: number[],
    dt: number,
  ): { checkpointReached: boolean; lapCompleted: boolean; playerFinished: boolean } {
    const racer = this.racers.find((r) => r.id === racerId);
    if (!racer || racer.finished) {
      return { checkpointReached: false, lapCompleted: false, playerFinished: false };
    }

    if (this.phase === 'racing') {
      // Only increment global race clock once per frame externally; handled in stepClock
    }

    // Wrong-way check
    const dot = carForwardX * query.tangent.x + carForwardZ * query.tangent.z;
    racer.wrongWay = dot < -0.35;

    const prevP = racer.lastProgress;
    const currP = query.progress;
    let deltaP = currP - prevP;
    if (deltaP < -0.5) deltaP += 1;
    if (deltaP > 0.5) deltaP -= 1;

    racer.lastProgress = currP;

    let checkpointReached = false;
    let lapCompleted = false;
    let playerFinished = false;

    // Sequential checkpoint detection
    if (racer.nextCheckpoint < this.checkpointCount) {
      const targetP = checkpointProgresses[racer.nextCheckpoint];
      // Passed target checkpoint forward
      const crossed =
        (prevP <= targetP && currP >= targetP && deltaP >= 0) ||
        (Math.abs(currP - targetP) < 0.035 && deltaP >= 0);

      if (crossed) {
        racer.nextCheckpoint += 1;
        racer.checkpointsPassedInLap += 1;
        checkpointReached = true;
      }
    }

    // Start/Finish line crossing (wrap from >0.85 to <0.15)
    const crossedFinish = prevP > 0.85 && currP < 0.15 && deltaP > 0;
    if (crossedFinish && racer.checkpointsPassedInLap >= this.checkpointCount) {
      const lapTime = this.raceElapsedMs - racer.lapStartTimeMs;
      racer.lastLapMs = lapTime;
      if (racer.bestLapMs === null || lapTime < racer.bestLapMs) {
        racer.bestLapMs = lapTime;
      }
      racer.lapStartTimeMs = this.raceElapsedMs;
      racer.nextCheckpoint = 0;
      racer.checkpointsPassedInLap = 0;
      lapCompleted = true;

      if (racer.lap >= this.totalLaps) {
        racer.finished = true;
        racer.finishTimeMs = this.raceElapsedMs;
        racer.totalProgress = this.totalLaps + 1;
        if (racer.isPlayer) {
          this.phase = 'finished';
          playerFinished = true;
        }
      } else {
        racer.lap += 1;
      }
    }

    if (!racer.finished) {
      // Handle sitting slightly behind start line on Lap 1
      const adjustedCurr =
        racer.lap === 1 && racer.checkpointsPassedInLap === 0 && currP > 0.85
          ? currP - 1
          : currP;
      racer.totalProgress = (racer.lap - 1) + adjustedCurr;
    }

    void dt;
    return { checkpointReached, lapCompleted, playerFinished };
  }

  public stepClock(dt: number): void {
    if (this.phase === 'racing') {
      this.raceElapsedMs += dt * 1000;
    }
  }

  public getSortedStandings(): RaceStandingsRow[] {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTimeMs ?? 0) - (b.finishTimeMs ?? 0);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    return sorted.map((r, idx) => {
      // Estimate finish time for unfinished AI when race ends
      const remainingLaps = Math.max(0.02, this.totalLaps - r.totalProgress);
      const estFinishMs =
        r.finishTimeMs ?? Math.round(this.raceElapsedMs + remainingLaps * 28500);
      return {
        id: r.id,
        name: r.name,
        isPlayer: r.isPlayer,
        accentHex: r.accentHex,
        position: idx + 1,
        lap: Math.min(r.lap, this.totalLaps),
        bestLapMs: r.bestLapMs,
        finishTimeMs: estFinishMs,
        finished: r.finished,
      };
    });
  }

  public getPlayerEntry(): RacerEntry | undefined {
    return this.racers.find((r) => r.isPlayer);
  }

  public calculateCoinsReward(position: number): number {
    switch (position) {
      case 1:
        return 250;
      case 2:
        return 150;
      case 3:
        return 100;
      default:
        return 60;
    }
  }
}
