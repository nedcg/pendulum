import type { CannonChargeSnapshot, CannonChargeTier, WorldEvent } from '../game/types';

function resolveAudioContextCtor(): typeof AudioContext | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  if (typeof globalThis.AudioContext === 'function') {
    return globalThis.AudioContext;
  }
  return null;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private overloadHumOscA: OscillatorNode | null = null;
  private overloadHumOscB: OscillatorNode | null = null;
  private overloadHumFilter: BiquadFilterNode | null = null;
  private overloadHumGain: GainNode | null = null;
  private wasOverloadFull = false;

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopOverloadHum(true);
      this.wasOverloadFull = false;
    }
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.muted) {
      this.stopOverloadHum(true);
      this.wasOverloadFull = false;
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  syncCannonChargeSound(cannonCharge: CannonChargeSnapshot, active: boolean): void {
    const shouldHum =
      active &&
      !this.muted &&
      (cannonCharge.tier === 'overload' ||
        (cannonCharge.canOverload && cannonCharge.overloadRatio > 0));

    if (!shouldHum) {
      this.stopOverloadHum();
      this.wasOverloadFull = false;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      this.stopOverloadHum(true);
      return;
    }

    const now = ctx.currentTime;
    const ratio =
      cannonCharge.tier === 'overload'
        ? 1
        : Math.max(0, Math.min(1, cannonCharge.overloadRatio));
    const freqA = 95 + 145 * ratio;
    const freqB = 190 + 290 * ratio;
    const cutoff = 340 + 1560 * ratio;
    const gainTarget = 0.045 + 0.05 * ratio;

    if (
      !this.overloadHumOscA ||
      !this.overloadHumOscB ||
      !this.overloadHumFilter ||
      !this.overloadHumGain
    ) {
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      oscA.type = 'sawtooth';
      oscA.frequency.setValueAtTime(freqA, now);

      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(freqB, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);
      filter.Q.setValueAtTime(3.2, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.setTargetAtTime(gainTarget, now, 0.035);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      oscA.start(now);
      oscB.start(now);

      this.overloadHumOscA = oscA;
      this.overloadHumOscB = oscB;
      this.overloadHumFilter = filter;
      this.overloadHumGain = gain;
    } else {
      this.overloadHumOscA.frequency.setTargetAtTime(freqA, now, 0.035);
      this.overloadHumOscB.frequency.setTargetAtTime(freqB, now, 0.035);
      this.overloadHumFilter.frequency.setTargetAtTime(cutoff, now, 0.035);
      this.overloadHumGain.gain.setTargetAtTime(gainTarget, now, 0.035);
    }

    if (cannonCharge.tier === 'overload' && !this.wasOverloadFull) {
      this.playOverloadReadyChime(ctx);
      this.wasOverloadFull = true;
    } else if (cannonCharge.tier !== 'overload') {
      this.wasOverloadFull = false;
    }
  }

  playEvents(events: readonly WorldEvent[]): void {
    if (this.muted || events.length === 0) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    for (const event of events) {
      switch (event.kind) {
        case 'hookLaunched':
          this.playHookLaunched(ctx);
          break;
        case 'hookAnchored':
          this.playHookAnchored(ctx);
          break;
        case 'hookReleased':
          this.playHookReleased(ctx);
          break;
        case 'hookSevered':
          this.playHookSevered(ctx);
          break;
        case 'hookRepaired':
          this.playHookRepaired(ctx);
          break;
        case 'projectilesCancelled':
          this.playProjectilesCancelled(ctx);
          break;
        case 'asteroidDisturbed':
          this.playAsteroidDisturbed(ctx);
          break;
        case 'cannonFired':
          this.playCannonFired(ctx, event.chargeTier);
          break;
        case 'asteroidHit':
          if (event.deflected) {
            this.playRicochet(ctx);
          } else {
            this.playAsteroidHit(ctx);
          }
          break;
        case 'asteroidShattered':
          this.playAsteroidShattered(ctx);
          break;
        case 'enemyFired':
          this.playEnemyFired(ctx);
          break;
        case 'enemyHit':
          if (event.deflected) {
            this.playRicochet(ctx);
          } else {
            this.playEnemyHit(ctx);
          }
          break;
        case 'enemyDestroyed':
          this.playEnemyDestroyed(ctx);
          break;
        case 'shieldActivated':
          this.playShieldActivated(ctx);
          break;
        case 'shieldBlocked':
          this.playShieldBlocked(ctx);
          break;
        case 'shieldBroken':
          this.playShieldBroken(ctx);
          break;
        case 'robotDamaged':
          this.playRobotDamaged(ctx);
          break;
        case 'robotHealed':
          this.playRobotHealed(ctx);
          break;
        case 'bossEncountered':
          this.playBossEncountered(ctx);
          break;
        case 'bossHit':
          this.playBossHit(ctx);
          break;
        case 'bossDestroyed':
          this.playBossDestroyed(ctx);
          break;
        case 'bossFinalDetonation':
          this.playBossFinalDetonation(ctx);
          break;
        case 'propulsionStarted':
          this.playPropulsionConvert(ctx);
          break;
        case 'propulsionIgnited':
          this.playPropulsionThruster(ctx);
          break;
        case 'stageCleared':
          this.playStageCleared(ctx);
          break;
        case 'robotDied':
          this.playRobotDied(ctx, event.reason.kind === 'hullDestroyed');
          break;
        case 'robotBraked':
          this.playRobotBraked(ctx);
          break;
        case 'enemyDisabled':
          if (event.resisted) {
            this.playRicochet(ctx);
          } else {
            this.playEnemyDisabled(ctx);
          }
          break;
        case 'walkModeEntered':
          this.playWalkModeEntered(ctx);
          break;
        case 'walkModeExited':
          this.playWalkModeExited(ctx);
          break;
        case 'overloadExplosion':
          this.playOverloadExplosion(ctx);
          break;
        default: {
          const _exhaustive: never = event;
          void _exhaustive;
        }
      }
    }
  }

  destroy(): void {
    this.stopOverloadHum(true);
    this.wasOverloadFull = false;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }

  private stopOverloadHum(immediate = false): void {
    const oscA = this.overloadHumOscA;
    const oscB = this.overloadHumOscB;
    const filter = this.overloadHumFilter;
    const gain = this.overloadHumGain;

    this.overloadHumOscA = null;
    this.overloadHumOscB = null;
    this.overloadHumFilter = null;
    this.overloadHumGain = null;

    if (!oscA && !oscB && !filter && !gain) {
      return;
    }

    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    const stopAt = immediate ? now : now + 0.055;

    if (gain && ctx) {
      try {
        gain.gain.cancelScheduledValues(now);
        if (immediate) {
          gain.gain.setValueAtTime(0, now);
        } else {
          gain.gain.setTargetAtTime(0.0001, now, 0.015);
        }
      } catch {
        // Ignore teardown races on closed contexts.
      }
    }

    for (const osc of [oscA, oscB]) {
      if (!osc) {
        continue;
      }
      try {
        osc.stop(stopAt);
      } catch {
        // Ignore oscillators already stopped.
      }
    }
  }

  private playOverloadReadyChime(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const harmonics: readonly [number, number, OscillatorType, number][] = [
      [880, 1320, 'triangle', 0.085],
      [1760, 2640, 'sine', 0.055],
    ];
    for (const [startFreq, endFreq, type, peak] of harmonics) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.09);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.055,
      peakGain: 0.07,
      filterType: 'highpass',
      startFreq: 2800,
      endFreq: 1600,
    });
  }

  playCannonMorphDeploy(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;

    const latch = ctx.createOscillator();
    const latchGain = ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(920, now);
    latch.frequency.exponentialRampToValueAtTime(540, now + 0.045);

    latchGain.gain.setValueAtTime(0.08, now);
    latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    latch.connect(latchGain);
    latchGain.connect(ctx.destination);
    latch.start(now);
    latch.stop(now + 0.055);

    const servo = ctx.createOscillator();
    const servoFilter = ctx.createBiquadFilter();
    const servoGain = ctx.createGain();
    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(185, now + 0.02);
    servo.frequency.exponentialRampToValueAtTime(440, now + 0.24);

    servoFilter.type = 'bandpass';
    servoFilter.frequency.setValueAtTime(720, now + 0.02);
    servoFilter.frequency.exponentialRampToValueAtTime(1480, now + 0.24);
    servoFilter.Q.setValueAtTime(2.4, now + 0.02);

    servoGain.gain.setValueAtTime(0.001, now + 0.02);
    servoGain.gain.linearRampToValueAtTime(0.1, now + 0.055);
    servoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    servo.connect(servoFilter);
    servoFilter.connect(servoGain);
    servoGain.connect(ctx.destination);
    servo.start(now + 0.02);
    servo.stop(now + 0.27);

    this.playNoiseBurst(ctx, {
      startTime: now + 0.015,
      durationSec: 0.14,
      peakGain: 0.07,
      filterType: 'bandpass',
      startFreq: 1300,
      endFreq: 2100,
    });
  }

  playCannonMorphLock(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;

    const clunk = ctx.createOscillator();
    const clunkGain = ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(220, now);
    clunk.frequency.exponentialRampToValueAtTime(74, now + 0.095);

    clunkGain.gain.setValueAtTime(0.16, now);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.105);

    clunk.connect(clunkGain);
    clunkGain.connect(ctx.destination);
    clunk.start(now);
    clunk.stop(now + 0.115);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.045,
      peakGain: 0.11,
      filterType: 'bandpass',
      startFreq: 2200,
      endFreq: 880,
    });

    const chimeNotes: readonly [number, number, number][] = [
      [660, 880, 0.06],
      [1320, 1320, 0.035],
    ];
    for (const [startFreq, endFreq, peak] of chimeNotes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now + 0.025);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.16);

      gain.gain.setValueAtTime(0.001, now + 0.025);
      gain.gain.linearRampToValueAtTime(peak, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + 0.025);
      osc.stop(now + 0.19);
    }
  }

  playCannonMorphRetract(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') {
      return;
    }

    const now = ctx.currentTime;

    const servo = ctx.createOscillator();
    const servoFilter = ctx.createBiquadFilter();
    const servoGain = ctx.createGain();
    servo.type = 'triangle';
    servo.frequency.setValueAtTime(410, now);
    servo.frequency.exponentialRampToValueAtTime(175, now + 0.18);

    servoFilter.type = 'bandpass';
    servoFilter.frequency.setValueAtTime(1200, now);
    servoFilter.frequency.exponentialRampToValueAtTime(520, now + 0.18);
    servoFilter.Q.setValueAtTime(1.8, now);

    servoGain.gain.setValueAtTime(0.001, now);
    servoGain.gain.linearRampToValueAtTime(0.075, now + 0.02);
    servoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    servo.connect(servoFilter);
    servoFilter.connect(servoGain);
    servoGain.connect(ctx.destination);
    servo.start(now);
    servo.stop(now + 0.2);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.11,
      peakGain: 0.055,
      filterType: 'bandpass',
      startFreq: 1650,
      endFreq: 720,
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    try {
      this.ctx = new Ctor();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.6);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      channel[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playHookLaunched(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.085);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  private playHookAnchored(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const partials: readonly [number, number, OscillatorType][] = [
      [520, 0.12, 'square'],
      [785, 0.08, 'triangle'],
    ];
    for (const [freq, peak, type] of partials) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.11);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.setValueAtTime(2.5, now);

      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    }

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.045,
      peakGain: 0.09,
      filterType: 'highpass',
      startFreq: 1800,
      endFreq: 900,
    });
  }

  private playHookReleased(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playHookSevered(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.Q.setValueAtTime(3.2, now);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.07,
      peakGain: 0.15,
      filterType: 'highpass',
      startFreq: 2600,
      endFreq: 1200,
    });
  }

  private playHookRepaired(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const notes: readonly number[] = [660, 990];
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      if (freq === undefined) {
        continue;
      }
      const start = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.1, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  private playProjectilesCancelled(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.075);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.065,
      peakGain: 0.11,
      filterType: 'bandpass',
      startFreq: 2200,
      endFreq: 850,
    });
  }

  private playAsteroidDisturbed(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const tones: readonly [number, number][] = [
      [340, 440],
      [480, 660],
    ];
    for (let i = 0; i < tones.length; i++) {
      const tone = tones[i];
      if (!tone) {
        continue;
      }
      const [startFreq, endFreq] = tone;
      const start = now + i * 0.095;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(startFreq, start);
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + 0.085);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, start);
      filter.Q.setValueAtTime(2.0, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.13, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.09);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.095);
    }
  }

  private playCannonFired(ctx: AudioContext, chargeTier: CannonChargeTier): void {
    const now = ctx.currentTime;

    const isOverload = chargeTier === 'overload';
    const isCharged = chargeTier === 'charged';
    const isCharging = chargeTier === 'charging';

    const bassStartFreq = isOverload ? 135 : isCharged ? 155 : isCharging ? 165 : 175;
    const bassEndFreq = isOverload ? 28 : isCharged ? 36 : 44;
    const bassDuration = isOverload ? 0.34 : isCharged ? 0.23 : 0.17;
    const bassPeak = isOverload ? 0.34 : isCharged ? 0.29 : isCharging ? 0.26 : 0.24;

    const bass = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(bassStartFreq, now);
    bass.frequency.exponentialRampToValueAtTime(bassEndFreq, now + bassDuration);

    bassGain.gain.setValueAtTime(bassPeak, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + bassDuration + 0.015);

    bass.connect(bassGain);
    bassGain.connect(ctx.destination);
    bass.start(now);
    bass.stop(now + bassDuration + 0.025);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: isOverload ? 0.26 : isCharged ? 0.19 : 0.15,
      peakGain: isOverload ? 0.25 : isCharged ? 0.22 : 0.18,
      filterType: 'lowpass',
      startFreq: isOverload ? 1800 : isCharged ? 1400 : 1100,
      endFreq: isOverload ? 140 : 180,
    });

    if (isCharged || isOverload) {
      const sweep = ctx.createOscillator();
      const sweepGain = ctx.createGain();
      sweep.type = isOverload ? 'sawtooth' : 'triangle';
      sweep.frequency.setValueAtTime(isOverload ? 1480 : 880, now);
      sweep.frequency.exponentialRampToValueAtTime(
        isOverload ? 190 : 260,
        now + (isOverload ? 0.28 : 0.16),
      );

      sweepGain.gain.setValueAtTime(isOverload ? 0.14 : 0.09, now);
      sweepGain.gain.exponentialRampToValueAtTime(0.001, now + (isOverload ? 0.3 : 0.17));

      sweep.connect(sweepGain);
      sweepGain.connect(ctx.destination);
      sweep.start(now);
      sweep.stop(now + (isOverload ? 0.31 : 0.18));
    }

    if (isOverload) {
      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(620, now);
      shimmer.frequency.exponentialRampToValueAtTime(1960, now + 0.12);
      shimmer.frequency.exponentialRampToValueAtTime(420, now + 0.32);

      shimmerGain.gain.setValueAtTime(0.11, now);
      shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.33);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(ctx.destination);
      shimmer.start(now);
      shimmer.stop(now + 0.34);
    }
  }

  private playAsteroidHit(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.09);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.075,
      peakGain: 0.09,
      filterType: 'bandpass',
      startFreq: 650,
      endFreq: 260,
    });
  }

  private playAsteroidShattered(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.24);

    subGain.gain.setValueAtTime(0.16, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.26);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.28,
      peakGain: 0.2,
      filterType: 'lowpass',
      startFreq: 950,
      endFreq: 140,
    });

    this.playNoiseBurst(ctx, {
      startTime: now + 0.015,
      durationSec: 0.12,
      peakGain: 0.12,
      filterType: 'highpass',
      startFreq: 2200,
      endFreq: 1100,
    });
  }

  private playRicochet(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(820, now + 0.11);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playEnemyFired(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(820, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.12);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private playEnemyHit(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(150, now + 0.08);

    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  private playEnemyDestroyed(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.24);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.22,
      peakGain: 0.18,
      filterType: 'lowpass',
      startFreq: 1300,
      endFreq: 160,
    });
  }

  private playRobotDamaged(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(130, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.18);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.11,
      peakGain: 0.14,
      filterType: 'bandpass',
      startFreq: 480,
      endFreq: 140,
    });
  }

  private playRobotHealed(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const notes: readonly number[] = [587.33, 880];
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      if (freq === undefined) {
        continue;
      }
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.08, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.22);
    }
  }

  private playShieldActivated(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const partials: readonly [OscillatorType, number, number, number][] = [
      ['sine', 480, 740, 0.11],
      ['triangle', 720, 1110, 0.06],
    ];
    for (const [type, startFreq, endFreq, peak] of partials) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.16);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  }

  private playShieldBlocked(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const tones: readonly [OscillatorType, number, number, number, number][] = [
      ['triangle', 1320, 620, 0.13, 0.14],
      ['sine', 1940, 1280, 0.09, 0.1],
    ];
    for (const [type, startFreq, endFreq, peak, dur] of tones) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + dur);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.Q.setValueAtTime(2.4, now);

      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.01);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.06,
      peakGain: 0.08,
      filterType: 'highpass',
      startFreq: 2800,
      endFreq: 1400,
    });
  }

  private playShieldBroken(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.34);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.34);

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.2,
      peakGain: 0.14,
      filterType: 'bandpass',
      startFreq: 2100,
      endFreq: 480,
    });
  }

  private playBossEncountered(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const tones: readonly {
      readonly start: number;
      readonly dur: number;
      readonly freqStart: number;
      readonly freqEnd: number;
      readonly peak: number;
    }[] = [
      { start: 0, dur: 0.48, freqStart: 122, freqEnd: 112, peak: 0.22 },
      { start: 0.44, dur: 0.68, freqStart: 92, freqEnd: 74, peak: 0.26 },
    ];

    for (const tone of tones) {
      const start = now + tone.start;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(640, start);
      filter.frequency.exponentialRampToValueAtTime(240, start + tone.dur);
      filter.Q.setValueAtTime(3.2, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(tone.peak, start + 0.06);
      gain.gain.setValueAtTime(tone.peak * 0.88, start + tone.dur * 0.7);
      gain.gain.exponentialRampToValueAtTime(0.001, start + tone.dur);

      filter.connect(gain);
      gain.connect(ctx.destination);

      const hornPartials: readonly [OscillatorType, number][] = [
        ['sawtooth', 1],
        ['sawtooth', 1.008],
        ['triangle', 0.5],
      ];
      for (const [type, mult] of hornPartials) {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(tone.freqStart * mult, start);
        osc.frequency.exponentialRampToValueAtTime(tone.freqEnd * mult, start + tone.dur);
        osc.connect(filter);
        osc.start(start);
        osc.stop(start + tone.dur + 0.03);
      }
    }

    this.playNoiseBurst(ctx, {
      startTime: now + 0.04,
      durationSec: 0.35,
      peakGain: 0.08,
      filterType: 'bandpass',
      startFreq: 420,
      endFreq: 180,
    });
  }

  private playBossHit(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(165, now);
    thud.frequency.exponentialRampToValueAtTime(48, now + 0.14);

    thudGain.gain.setValueAtTime(0.22, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.16);

    const clang = ctx.createOscillator();
    const clangFilter = ctx.createBiquadFilter();
    const clangGain = ctx.createGain();
    clang.type = 'square';
    clang.frequency.setValueAtTime(460, now);
    clang.frequency.exponentialRampToValueAtTime(210, now + 0.11);

    clangFilter.type = 'bandpass';
    clangFilter.frequency.setValueAtTime(1100, now);
    clangFilter.Q.setValueAtTime(3.0, now);

    clangGain.gain.setValueAtTime(0.11, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    clang.connect(clangFilter);
    clangFilter.connect(clangGain);
    clangGain.connect(ctx.destination);
    clang.start(now);
    clang.stop(now + 0.13);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.08,
      peakGain: 0.12,
      filterType: 'bandpass',
      startFreq: 950,
      endFreq: 320,
    });
  }

  private playBossDestroyed(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.85);

    subGain.gain.setValueAtTime(0.32, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.92);

    const burstOffsets: readonly [number, number, number][] = [
      [0, 0.42, 0.24],
      [0.14, 0.36, 0.2],
      [0.32, 0.52, 0.26],
      [0.54, 0.45, 0.18],
    ];
    for (const [offset, dur, peak] of burstOffsets) {
      this.playNoiseBurst(ctx, {
        startTime: now + offset,
        durationSec: dur,
        peakGain: peak,
        filterType: 'lowpass',
        startFreq: 1450 - offset * 900,
        endFreq: 110,
      });

      const metal = ctx.createOscillator();
      const metalGain = ctx.createGain();
      metal.type = 'sawtooth';
      metal.frequency.setValueAtTime(240 - offset * 140, now + offset);
      metal.frequency.exponentialRampToValueAtTime(38, now + offset + dur * 0.8);

      metalGain.gain.setValueAtTime(0.14, now + offset);
      metalGain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur * 0.85);

      metal.connect(metalGain);
      metalGain.connect(ctx.destination);
      metal.start(now + offset);
      metal.stop(now + offset + dur * 0.9);
    }
  }

  private playBossFinalDetonation(ctx: AudioContext): void {
    const now = ctx.currentTime;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(19, now + 1.25);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.38, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.3);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 1.32);

    const rumble = ctx.createOscillator();
    const rumbleFilter = ctx.createBiquadFilter();
    const rumbleGain = ctx.createGain();
    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(140, now);
    rumble.frequency.exponentialRampToValueAtTime(28, now + 1.05);

    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.setValueAtTime(620, now);
    rumbleFilter.frequency.exponentialRampToValueAtTime(95, now + 1.05);

    rumbleGain.gain.setValueAtTime(0.22, now);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);

    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(ctx.destination);
    rumble.start(now);
    rumble.stop(now + 1.12);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 1.15,
      peakGain: 0.34,
      filterType: 'lowpass',
      startFreq: 1900,
      endFreq: 85,
    });

    this.playNoiseBurst(ctx, {
      startTime: now + 0.03,
      durationSec: 0.8,
      peakGain: 0.22,
      filterType: 'bandpass',
      startFreq: 1100,
      endFreq: 180,
    });

    const crackles: readonly [number, number, number][] = [
      [0.05, 0.24, 0.16],
      [0.2, 0.28, 0.14],
      [0.42, 0.32, 0.12],
    ];
    for (const [offset, dur, peak] of crackles) {
      this.playNoiseBurst(ctx, {
        startTime: now + offset,
        durationSec: dur,
        peakGain: peak,
        filterType: 'highpass',
        startFreq: 2600 - offset * 1200,
        endFreq: 750,
      });
    }
  }

  private playPropulsionConvert(ctx: AudioContext): void {
    const now = ctx.currentTime;

    // Smooth low mechanical turret-rotation servo whir
    const servo = ctx.createOscillator();
    const servoFilter = ctx.createBiquadFilter();
    const servoGain = ctx.createGain();
    servo.type = 'sawtooth';
    servo.frequency.setValueAtTime(128, now + 0.02);
    servo.frequency.linearRampToValueAtTime(168, now + 0.36);
    servo.frequency.exponentialRampToValueAtTime(98, now + 0.72);

    servoFilter.type = 'lowpass';
    servoFilter.frequency.setValueAtTime(420, now + 0.02);
    servoFilter.frequency.linearRampToValueAtTime(620, now + 0.38);
    servoFilter.frequency.exponentialRampToValueAtTime(260, now + 0.72);

    servoGain.gain.setValueAtTime(0.001, now + 0.02);
    servoGain.gain.linearRampToValueAtTime(0.11, now + 0.09);
    servoGain.gain.setValueAtTime(0.1, now + 0.58);
    servoGain.gain.exponentialRampToValueAtTime(0.001, now + 0.74);

    servo.connect(servoFilter);
    servoFilter.connect(servoGain);
    servoGain.connect(ctx.destination);
    servo.start(now + 0.02);
    servo.stop(now + 0.76);

    // 4 crisp metallic gear-ratchet clicks as the cannon rotates backward
    const ratchets: readonly [number, number, number][] = [
      [0.08, 620, 290],
      [0.24, 680, 320],
      [0.4, 740, 350],
      [0.56, 800, 380],
    ];
    for (const [offset, startFreq, endFreq] of ratchets) {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(startFreq, start);
      osc.frequency.exponentialRampToValueAtTime(endFreq, start + 0.045);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1500, start);
      filter.Q.setValueAtTime(3.0, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.09, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.065);

      this.playNoiseBurst(ctx, {
        startTime: start,
        durationSec: 0.032,
        peakGain: 0.075,
        filterType: 'bandpass',
        startFreq: 2100,
        endFreq: 900,
      });
    }

    // Solid hydraulic lock-clunk at ~0.72s as the cannon locks rear-facing
    const lockTime = now + 0.72;
    const clunk = ctx.createOscillator();
    const clunkGain = ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(210, lockTime);
    clunk.frequency.exponentialRampToValueAtTime(52, lockTime + 0.14);

    clunkGain.gain.setValueAtTime(0.24, lockTime);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, lockTime + 0.16);

    clunk.connect(clunkGain);
    clunkGain.connect(ctx.destination);
    clunk.start(lockTime);
    clunk.stop(lockTime + 0.17);

    this.playNoiseBurst(ctx, {
      startTime: lockTime,
      durationSec: 0.09,
      peakGain: 0.15,
      filterType: 'lowpass',
      startFreq: 1300,
      endFreq: 220,
    });
  }

  private playPropulsionThruster(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const duration = 2.35;

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.28, now + 0.02);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.34);

    if (this.noiseBuffer) {
      const jetSource = ctx.createBufferSource();
      jetSource.buffer = this.noiseBuffer;

      const bandpass = ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.Q.setValueAtTime(1.1, now);
      bandpass.frequency.setValueAtTime(220, now);
      bandpass.frequency.exponentialRampToValueAtTime(1350, now + duration * 0.78);
      bandpass.frequency.exponentialRampToValueAtTime(700, now + duration);

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(520, now);
      lowpass.frequency.exponentialRampToValueAtTime(2600, now + duration * 0.72);
      lowpass.frequency.exponentialRampToValueAtTime(950, now + duration);

      const jetGain = ctx.createGain();
      jetGain.gain.setValueAtTime(0.001, now);
      jetGain.gain.linearRampToValueAtTime(0.22, now + 0.09);
      jetGain.gain.setValueAtTime(0.22, now + duration * 0.68);
      jetGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      jetSource.connect(bandpass);
      bandpass.connect(lowpass);
      lowpass.connect(jetGain);
      jetGain.connect(ctx.destination);
      jetSource.start(now);
      jetSource.stop(now + duration + 0.02);
    }

    const turbineFilter = ctx.createBiquadFilter();
    turbineFilter.type = 'lowpass';
    turbineFilter.frequency.setValueAtTime(850, now);
    turbineFilter.frequency.exponentialRampToValueAtTime(2600, now + duration * 0.75);
    turbineFilter.frequency.exponentialRampToValueAtTime(1100, now + duration);

    const turbineGain = ctx.createGain();
    turbineGain.gain.setValueAtTime(0.001, now);
    turbineGain.gain.linearRampToValueAtTime(0.11, now + 0.14);
    turbineGain.gain.setValueAtTime(0.11, now + duration * 0.68);
    turbineGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    turbineFilter.connect(turbineGain);
    turbineGain.connect(ctx.destination);

    const harmonics: readonly [OscillatorType, number, number][] = [
      ['sawtooth', 105, 320],
      ['triangle', 210, 640],
    ];
    for (const [type, startFreq, endFreq] of harmonics) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.85);
      osc.connect(turbineFilter);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }
  }

  private playStageCleared(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const notes: readonly number[] = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      if (freq === undefined) {
        continue;
      }
      const start = now + i * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    }
  }

  private playRobotDied(ctx: AudioContext, isHullDestroyed: boolean): void {
    const now = ctx.currentTime;

    if (isHullDestroyed) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(145, now);
      sub.frequency.exponentialRampToValueAtTime(26, now + 0.65);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.34, now + 0.015);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);

      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.7);

      const rupture = ctx.createOscillator();
      const ruptureFilter = ctx.createBiquadFilter();
      const ruptureGain = ctx.createGain();
      rupture.type = 'sawtooth';
      rupture.frequency.setValueAtTime(420, now);
      rupture.frequency.exponentialRampToValueAtTime(58, now + 0.34);

      ruptureFilter.type = 'bandpass';
      ruptureFilter.frequency.setValueAtTime(1250, now);
      ruptureFilter.frequency.exponentialRampToValueAtTime(240, now + 0.34);
      ruptureFilter.Q.setValueAtTime(2.2, now);

      ruptureGain.gain.setValueAtTime(0.2, now);
      ruptureGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      rupture.connect(ruptureFilter);
      ruptureFilter.connect(ruptureGain);
      ruptureGain.connect(ctx.destination);
      rupture.start(now);
      rupture.stop(now + 0.38);

      this.playNoiseBurst(ctx, {
        startTime: now,
        durationSec: 0.62,
        peakGain: 0.28,
        filterType: 'lowpass',
        startFreq: 1650,
        endFreq: 110,
      });

      this.playNoiseBurst(ctx, {
        startTime: now + 0.02,
        durationSec: 0.24,
        peakGain: 0.16,
        filterType: 'highpass',
        startFreq: 2500,
        endFreq: 800,
      });
      return;
    }

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.setValueAtTime(210, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.42);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.42);

    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  private playRobotBraked(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.14);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.14,
      peakGain: 0.14,
      filterType: 'bandpass',
      startFreq: 1900,
      endFreq: 420,
    });
  }

  private playEnemyDisabled(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
    osc.frequency.setValueAtTime(1120, now + 0.06);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.18);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1750, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.15, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.11,
      peakGain: 0.12,
      filterType: 'highpass',
      startFreq: 2400,
      endFreq: 1100,
    });
  }

  private playWalkModeEntered(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(185, now);
    thud.frequency.exponentialRampToValueAtTime(64, now + 0.11);

    thudGain.gain.setValueAtTime(0.18, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.13);

    const clink = ctx.createOscillator();
    const clinkGain = ctx.createGain();
    clink.type = 'square';
    clink.frequency.setValueAtTime(760, now + 0.02);
    clink.frequency.exponentialRampToValueAtTime(420, now + 0.08);

    clinkGain.gain.setValueAtTime(0.07, now + 0.02);
    clinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    clink.connect(clinkGain);
    clinkGain.connect(ctx.destination);
    clink.start(now + 0.02);
    clink.stop(now + 0.095);
  }

  private playWalkModeExited(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.08);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.08,
      peakGain: 0.08,
      filterType: 'bandpass',
      startFreq: 1400,
      endFreq: 680,
    });
  }

  private playOverloadExplosion(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.45);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.32, now + 0.015);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.5);

    const shimmer = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmer.type = 'sawtooth';
    shimmer.frequency.setValueAtTime(540, now);
    shimmer.frequency.exponentialRampToValueAtTime(92, now + 0.34);

    shimmerGain.gain.setValueAtTime(0.14, now);
    shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    shimmer.connect(shimmerGain);
    shimmerGain.connect(ctx.destination);
    shimmer.start(now);
    shimmer.stop(now + 0.38);

    this.playNoiseBurst(ctx, {
      startTime: now,
      durationSec: 0.42,
      peakGain: 0.24,
      filterType: 'lowpass',
      startFreq: 1750,
      endFreq: 120,
    });
  }

  private playNoiseBurst(
    ctx: AudioContext,
    options: {
      readonly startTime: number;
      readonly durationSec: number;
      readonly peakGain: number;
      readonly filterType: BiquadFilterType;
      readonly startFreq: number;
      readonly endFreq: number;
    },
  ): void {
    if (!this.noiseBuffer) {
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = options.filterType;
    filter.frequency.setValueAtTime(options.startFreq, options.startTime);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, options.endFreq),
      options.startTime + options.durationSec,
    );

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(options.peakGain, options.startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, options.startTime + options.durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start(options.startTime);
    source.stop(options.startTime + options.durationSec + 0.01);
  }
}
