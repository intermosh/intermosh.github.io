export class AmbientAudio {
  constructor(config) {
    this.config = config;
    this.ctx = null;
    this.initialized = false;
    this.masterGain = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.roadGain = null;
    this.roadFilter = null;
    this.rainGain = null;
    this.nukeNoiseGain = null;
    this.nukeFilter = null;
    this.nukeSubOsc = null;
    this.nukeSubGain = null;
    this._nukeImpactTriggered = false;
  }

  applyConfig(config) {
    this.config = config;
    if (!this.initialized || !this.ctx) return;
    const a = config?.audio ?? {};
    const t = this.ctx.currentTime;
    const targetMaster = a.enabled === false ? 0 : (a.masterVolume ?? 0.08);
    this.masterGain.gain.setTargetAtTime(targetMaster, t, 0.08);
  }

  unlock() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      const a = this.config?.audio ?? {};
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = a.enabled === false ? 0 : (a.masterVolume ?? 0.08);
      this.masterGain.connect(this.ctx.destination);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'triangle';
      this.engineOsc.frequency.value = 65;

      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 180;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.25;

      this.engineOsc.connect(engineFilter);
      engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc.start();

      // Road/wind pink-filtered noise
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'bandpass';
      this.roadFilter.frequency.value = 260;
      this.roadFilter.Q.value = 0.7;

      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.value = 0.15;

      noiseSrc.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);
      noiseSrc.start();

      // Rain patter on windshield & roof
      const rainBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const rData = rainBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        rData[i] = (Math.random() * 2 - 1) * (Math.random() > 0.88 ? 1.0 : 0.35);
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = rainBuf;
      rainSrc.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1650;
      rainFilter.Q.value = 0.45;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0;

      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();

      // Grass / poppy field rustle when walking off-road through tall stalks
      const grassFilter = this.ctx.createBiquadFilter();
      grassFilter.type = 'highpass';
      grassFilter.frequency.value = 2100;
      this.grassGain = this.ctx.createGain();
      this.grassGain.gain.value = 0.0;
      rainSrc.connect(grassFilter);
      grassFilter.connect(this.grassGain);
      this.grassGain.connect(this.masterGain);

      // Nuclear shockwave rumble & sub-bass pressure chain
      const nukeNoiseSrc = this.ctx.createBufferSource();
      nukeNoiseSrc.buffer = noiseBuf;
      nukeNoiseSrc.loop = true;

      this.nukeFilter = this.ctx.createBiquadFilter();
      this.nukeFilter.type = 'lowpass';
      this.nukeFilter.frequency.value = 140;
      this.nukeFilter.Q.value = 1.2;

      this.nukeNoiseGain = this.ctx.createGain();
      this.nukeNoiseGain.gain.value = 0.0;

      nukeNoiseSrc.connect(this.nukeFilter);
      this.nukeFilter.connect(this.nukeNoiseGain);
      this.nukeNoiseGain.connect(this.masterGain);
      nukeNoiseSrc.start();

      this.nukeSubOsc = this.ctx.createOscillator();
      this.nukeSubOsc.type = 'sine';
      this.nukeSubOsc.frequency.value = 36;
      this.nukeSubGain = this.ctx.createGain();
      this.nukeSubGain.gain.value = 0.0;
      this.nukeSubOsc.connect(this.nukeSubGain);
      this.nukeSubGain.connect(this.masterGain);
      this.nukeSubOsc.start();

      // Shared white noise buffer for thunder cracks, gunshots, and vocal breathiness
      const wBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 4, this.ctx.sampleRate);
      const wData = wBuf.getChannelData(0);
      for (let i = 0; i < wData.length; i++) wData[i] = Math.random() * 2 - 1;
      this._thunderNoiseBuf = wBuf;

      this.initialized = true;
    } catch {
      // Audio unavailable
    }
  }

  triggerThunder(distanceMeters = 380, thunderVol = 1.0) {
    if (!this.initialized || !this.ctx || !this._thunderNoiseBuf) return;
    const a = this.config?.audio ?? {};
    if (a.enabled === false) return;

    const delay = Math.max(0.22, Math.min(2.1, distanceMeters / 343));
    const t = this.ctx.currentTime + delay;
    const vol = Math.max(0, Math.min(2.2, thunderVol)) * (1.15 - Math.min(0.65, distanceMeters / 1200));

    // Rolling thunder rumble (deep modulated low-pass noise)
    const src = this.ctx.createBufferSource();
    src.buffer = this._thunderNoiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(distanceMeters < 260 ? 780 : 320, t);
    lp.frequency.exponentialRampToValueAtTime(58, t + 3.4);
    lp.Q.value = 1.4;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(1.45 * vol, t + 0.08);
    g.gain.setValueAtTime(1.15 * vol, t + 0.35);
    g.gain.linearRampToValueAtTime(0.75 * vol, t + 0.85);
    g.gain.linearRampToValueAtTime(0.92 * vol, t + 1.25); // secondary thunder echo
    g.gain.exponentialRampToValueAtTime(0.002, t + 3.9);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 4.1);

    // Sub-bass pressure thump
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(68, t);
    sub.frequency.exponentialRampToValueAtTime(26, t + 1.9);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.001, t);
    sg.gain.linearRampToValueAtTime(0.85 * vol, t + 0.04);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
    sub.connect(sg);
    sg.connect(this.masterGain);
    sub.start(t);
    sub.stop(t + 2.2);
  }

  playTrafficHorn(distMeters = 0) {
    if (!this.initialized || !this.ctx || this.config?.audio?.enabled === false) return;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    const volume = 0.23 / (1 + Math.max(0, distMeters) * 0.06);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.025);
    gain.gain.setValueAtTime(volume, t + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    gain.connect(this.masterGain);
    for (const frequency of [370, 466]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth'; osc.frequency.value = frequency;
      osc.connect(gain); osc.start(t); osc.stop(t + 0.3);
    }
  }

  playNpcApproval(pitchScale = 1.0, distMeters = 3.0) {
    if (!this.initialized || !this.ctx) return;
    const a = this.config?.audio ?? {};
    if (a.enabled === false) return;
    const nv = a.npcVoiceVolume ?? 0.95;
    const atten = 1.0 / (1.0 + Math.max(0, distMeters) * 0.18);
    const amp = 0.68 * nv * atten;
    const t = this.ctx.currentTime;

    // Warm two-syllable friendly human vocal formant greeting ("Mm-hmm!")
    const baseF = 148 * pitchScale;
    const syllables = [
      { start: 0.0, dur: 0.14, f0: baseF, f1: baseF * 1.12, fForm: 540 },
      { start: 0.17, dur: 0.24, f0: baseF * 1.08, f1: baseF * 1.34, fForm: 680 },
    ];
    for (const s of syllables) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f0, t + s.start);
      osc.frequency.linearRampToValueAtTime(s.f1, t + s.start + s.dur);

      const formant1 = this.ctx.createBiquadFilter();
      formant1.type = 'bandpass';
      formant1.frequency.setValueAtTime(s.fForm, t + s.start);
      formant1.Q.value = 3.2;

      const warmth = this.ctx.createBiquadFilter();
      warmth.type = 'lowpass';
      warmth.frequency.value = 1450;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + s.start);
      g.gain.linearRampToValueAtTime(amp, t + s.start + 0.028);
      g.gain.exponentialRampToValueAtTime(0.002, t + s.start + s.dur);

      osc.connect(formant1);
      formant1.connect(warmth);
      warmth.connect(g);
      g.connect(this.masterGain);
      osc.start(t + s.start);
      osc.stop(t + s.start + s.dur + 0.03);
    }
  }

  playNpcHostile(pitchScale = 1.0, distMeters = 5.0) {
    if (!this.initialized || !this.ctx) return;
    const a = this.config?.audio ?? {};
    if (a.enabled === false) return;
    const nv = a.npcVoiceVolume ?? 0.95;
    const atten = 1.0 / (1.0 + Math.max(0, distMeters) * 0.14);
    const amp = 0.85 * nv * atten;
    const t = this.ctx.currentTime;

    // Tense sharp vocal warning shout ("Hey! Back off!")
    const baseF = 185 * pitchScale;
    const shouts = [
      { start: 0.0, dur: 0.18, f0: baseF * 1.18, f1: baseF * 0.88, fForm: 860 },
      { start: 0.22, dur: 0.22, f0: baseF * 1.12, f1: baseF * 0.78, fForm: 740 },
    ];
    for (const s of shouts) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f0, t + s.start);
      osc.frequency.exponentialRampToValueAtTime(s.f1, t + s.start + s.dur);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = s.fForm;
      bp.Q.value = 2.6;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + s.start);
      g.gain.linearRampToValueAtTime(amp, t + s.start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.002, t + s.start + s.dur);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      osc.start(t + s.start);
      osc.stop(t + s.start + s.dur + 0.03);
    }
  }

  playSidearmShot() {
    if (!this.initialized || !this.ctx || !this._thunderNoiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._thunderNoiseBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(280, t + 0.34);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(1.15, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.002, t + 0.38);

    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.42);
  }

  update(speedMph, rpm, rainAmount = 0, isWalking = false, carDistMeters = 0, inMeadow = false, walkMoving = false, nukeState = null) {
    if (!this.initialized || !this.ctx) return;
    const a = this.config?.audio ?? {};
    const nCfg = this.config?.nuke ?? {};
    const t = this.ctx.currentTime;
    const blackout = nukeState?.blackout ?? 0;
    const endedFade = nukeState?.ended ? 0 : Math.max(0, 1.0 - blackout * 0.95);
    const targetMaster = a.enabled === false ? 0 : (a.masterVolume ?? 0.08) * endedFade;
    this.masterGain.gain.setTargetAtTime(targetMaster, t, 0.08);

    const engVol = a.engineVolume ?? 1.0;
    const wndVol = a.windVolume ?? 1.0;
    const rainVol = a.rainVolume ?? 0.9;

    const engDistAtten = isWalking ? 1.0 / (1.0 + Math.max(0, carDistMeters) * 0.14) : 1.0;
    const engFreq = 42 + (rpm / 6500) * 95;
    this.engineOsc.frequency.setTargetAtTime(engFreq, t, 0.06);
    this.engineGain.gain.setTargetAtTime(
      (0.18 + Math.min(0.25, speedMph / 320)) * engVol * engDistAtten * (1.0 - blackout),
      t,
      0.08
    );

    const roadNorm = Math.min(1, speedMph / 95);
    const windOpenMult = isWalking ? 0.45 : 1.0;
    this.roadFilter.frequency.setTargetAtTime(160 + roadNorm * 340, t, 0.1);
    this.roadGain.gain.setTargetAtTime((0.06 + roadNorm * 0.28) * wndVol * windOpenMult * (1.0 - blackout), t, 0.1);

    if (this.rainGain) {
      const outdoorRainBoost = isWalking ? 1.35 : 1.0;
      this.rainGain.gain.setTargetAtTime(
        Math.min(0.75, rainAmount * 0.32 * rainVol * outdoorRainBoost) * (1.0 - blackout),
        t,
        0.12
      );
    }

    if (this.grassGain) {
      const rustle = isWalking && inMeadow && walkMoving ? 0.11 * wndVol : 0.0;
      this.grassGain.gain.setTargetAtTime(rustle * (1.0 - blackout), t, 0.09);
    }

    if (this.nukeNoiseGain && this.nukeSubGain) {
      const nAudioOn = nCfg.audioEnabled !== false && nukeState?.enabled;
      if (!nAudioOn || nukeState.phase === 'idle' || nukeState.phase === 'countdown') {
        this._nukeImpactTriggered = false;
        this.nukeNoiseGain.gain.setTargetAtTime(0.0, t, 0.08);
        this.nukeSubGain.gain.setTargetAtTime(0.0, t, 0.08);
      } else {
        const blast = nukeState.blastWind ?? 0.0;
        const approach = nukeState.shockwaveDistToPlayer < 260 && nukeState.shockwaveDistToPlayer > 0
          ? (1.0 - nukeState.shockwaveDistToPlayer / 260) * 0.35
          : 0.0;
        if (nukeState.phase === 'impact' && !this._nukeImpactTriggered) {
          this._nukeImpactTriggered = true;
          this.nukeSubOsc.frequency.cancelScheduledValues(t);
          this.nukeSubOsc.frequency.setValueAtTime(72, t);
          this.nukeSubOsc.frequency.exponentialRampToValueAtTime(22, t + 2.6);
        }
        const roar = Math.min(2.4, (blast * 1.9 + approach)) * (1.0 - blackout * 0.85);
        this.nukeFilter.frequency.setTargetAtTime(110 + blast * 320, t, 0.08);
        this.nukeNoiseGain.gain.setTargetAtTime(roar * 1.4, t, 0.05);
        this.nukeSubGain.gain.setTargetAtTime(Math.min(1.6, blast * 1.55) * (1.0 - blackout * 0.85), t, 0.05);
      }
    }
  }
}
