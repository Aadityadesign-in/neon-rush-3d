export interface ControlInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  handbrake: boolean;
  nitro: boolean;
}

export interface TouchInputFlags {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  nitro: boolean;
}

export class Controls {
  private readonly heldKeys = new Set<string>();
  private readonly touchFlags: TouchInputFlags = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    nitro: false,
  };

  private justPressedCamera = false;
  private justPressedPause = false;
  private justPressedEnter = false;
  private smoothSteer = 0;

  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  constructor() {
    this.onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
    this.onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
    this.onBlurBound = () => this.clearAll();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onBlurBound);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      e.preventDefault();
    }

    if (!e.repeat) {
      if (code === 'KeyC') this.justPressedCamera = true;
      if (code === 'Escape') this.justPressedPause = true;
      if (code === 'Enter') this.justPressedEnter = true;
    }

    this.heldKeys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.code);
  }

  public clearAll(): void {
    this.heldKeys.clear();
    this.touchFlags.left = false;
    this.touchFlags.right = false;
    this.touchFlags.gas = false;
    this.touchFlags.brake = false;
    this.touchFlags.nitro = false;
  }

  public setTouchFlag(key: keyof TouchInputFlags, active: boolean): void {
    this.touchFlags[key] = active;
  }

  public triggerCameraToggle(): void {
    this.justPressedCamera = true;
  }

  public triggerPauseToggle(): void {
    this.justPressedPause = true;
  }

  public consumeCameraToggle(): boolean {
    const val = this.justPressedCamera;
    this.justPressedCamera = false;
    return val;
  }

  public consumePauseToggle(): boolean {
    const val = this.justPressedPause;
    this.justPressedPause = false;
    return val;
  }

  public consumeEnter(): boolean {
    const val = this.justPressedEnter;
    this.justPressedEnter = false;
    return val;
  }

  public sample(dt: number): ControlInputState {
    const gasKey = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const brakeKey = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const leftKey = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');
    const rightKey = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');
    const handbrakeKey = this.heldKeys.has('Space');
    const nitroKey =
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      this.heldKeys.has('KeyN');

    const throttle = gasKey || this.touchFlags.gas ? 1 : 0;
    const brake = brakeKey || this.touchFlags.brake ? 1 : 0;

    // +1 = left turn (counter-clockwise yaw), -1 = right turn
    const targetSteer =
      (leftKey || this.touchFlags.left ? 1 : 0) -
      (rightKey || this.touchFlags.right ? 1 : 0);

    const steerRate = targetSteer !== 0 ? 9.5 : 13.0;
    const alpha = 1 - Math.exp(-steerRate * dt);
    this.smoothSteer += (targetSteer - this.smoothSteer) * alpha;
    if (Math.abs(this.smoothSteer) < 0.005 && targetSteer === 0) {
      this.smoothSteer = 0;
    }

    return {
      throttle,
      brake,
      steer: this.smoothSteer,
      handbrake: handbrakeKey,
      nitro: nitroKey || this.touchFlags.nitro,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onBlurBound);
  }
}
