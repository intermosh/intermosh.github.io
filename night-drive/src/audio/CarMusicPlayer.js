function trackUrl(name) {
  if (/^(https?:\/\/|\/|\.\/music\/)/i.test(name)) return name;
  return `./music/${name.replace(/^\.\//, '')}`;
}

export class CarMusicPlayer {
  constructor(config) {
    this.config = config;
    this.tracks = [];
    this.trackNames = [];
    this.hasTracks = false;
    this.currentIndex = 0;
    this.pausedByUser = false;
    this.playing = false;
    this.discovered = false;

    this.audioEl = null;
    this.ctx = null;
    this.sourceNode = null;
    this.filterNode = null;
    this.gainNode = null;
  }

  applyConfig(config) {
    this.config = config;
  }

  async discoverTracks(force = false) {
    if (this.discovered && !force) return this.tracks;
    this.discovered = true;
    const found = [];


    // 1) Inspect HTTP directory listing for ./music/ (works out-of-the-box with python3 -m http.server, nginx, apache)
    try {
      const res = await fetch('./music/', { cache: 'no-store' });
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('json')) {
          const arr = await res.json();
          if (Array.isArray(arr)) {
            for (const item of arr) {
              const s = String(item || '').trim();
              if (/\.mp3(\?.*)?$/i.test(s)) {
                found.push(trackUrl(s));
              }
            }
          }
        } else {
          const html = await res.text();
          const re = /href\s*=\s*["']([^"']+\.mp3(?:\?[^"']*)?)["']/gi;
          let m;
          while ((m = re.exec(html)) !== null) {
            let href = m[1].trim();
            if (!href || href.startsWith('..')) continue;
            if (/^https?:\/\//i.test(href)) {
              found.push(href);
            } else if (href.startsWith('/')) {
              found.push(href);
            } else {
              href = href.replace(/^\.\//, '');
              if (!href.startsWith('music/')) href = `music/${href}`;
              found.push(`./${href}`);
            }
          }
        }
      }
    } catch {
      // Directory listing unavailable
    }

    // 2) Also support static hosts that serve a generic HTML page instead of a directory listing.
    if (found.length === 0) {
      try {
        const res = await fetch('./music/playlist.json', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : Array.isArray(data?.tracks) ? data.tracks : [];
          for (const entry of list) {
            const s = String(entry || '').trim();
            if (/\.mp3(\?.*)?$/i.test(s)) {
              found.push(trackUrl(s));
            }
          }
        }
      } catch {
        // No playlist.json present
      }
    }

    const previousTrack = this.tracks[this.currentIndex];
    const deduped = Array.from(new Set(found));
    const matchingIndex = deduped.indexOf(previousTrack);
    this.currentIndex = matchingIndex >= 0 ? matchingIndex : 0;
    this.tracks = deduped;
    this.trackNames = deduped.map((u) => {
      try {
        const clean = u.split('?')[0].split('/').pop() || u;
        return decodeURIComponent(clean);
      } catch {
        return u;
      }
    });
    this.hasTracks = this.tracks.length > 0;

    if (this.hasTracks && !this.audioEl) {
      this._createElement();
    } else if (this.audioEl) {
      this.audioEl.loop = this.tracks.length === 1;
      if (!this.hasTracks) {
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } else if (matchingIndex < 0) {
        this.audioEl.src = this.tracks[this.currentIndex];
      }
    }
    return this.tracks;
  }

  _createElement() {
    const el = new Audio();
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    el.loop = this.tracks.length === 1;
    el.addEventListener('ended', () => {
      if (this.tracks.length > 1) {
        this.nextTrack();
      }
    });
    el.addEventListener('play', () => {
      this.playing = true;
    });
    el.addEventListener('pause', () => {
      this.playing = false;
    });
    el.src = this.tracks[this.currentIndex];
    this.audioEl = el;
  }

  attachAudioContext(ctx) {
    if (!this.hasTracks || !this.audioEl || !ctx || this.ctx === ctx) return;
    try {
      this.ctx = ctx;
      this.sourceNode = ctx.createMediaElementSource(this.audioEl);
      this.filterNode = ctx.createBiquadFilter();
      this.filterNode.type = 'lowpass';
      this.filterNode.frequency.value = 15500;
      this.filterNode.Q.value = 0.65;

      this.gainNode = ctx.createGain();
      this.gainNode.gain.value = 0.0;

      this.sourceNode.connect(this.filterNode);
      this.filterNode.connect(this.gainNode);
      this.gainNode.connect(ctx.destination);
    } catch {
      // Fallback: play natively via HTMLAudioElement volume if media source cannot bind
      this.sourceNode = null;
    }
  }

  tryStartPlayback() {
    if (!this.hasTracks || !this.audioEl || this.pausedByUser) return;
    if (this.audioEl.paused) {
      const p = this.audioEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  nextTrack() {
    if (!this.hasTracks || !this.audioEl) return;
    this.currentIndex = (this.currentIndex + 1) % this.tracks.length;
    this.audioEl.src = this.tracks[this.currentIndex];
    this.pausedByUser = false;
    const p = this.audioEl.play();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  }

  togglePlayPause() {
    if (!this.hasTracks || !this.audioEl) return;
    if (this.audioEl.paused) {
      this.pausedByUser = false;
      const p = this.audioEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else {
      this.pausedByUser = true;
      this.audioEl.pause();
    }
  }

  update(isWalking, carDistMeters, doorOpenRad = 0, nukeState = null) {
    if (!this.hasTracks || !this.audioEl) return;

    const a = this.config?.audio ?? {};
    const audioEnabled = a.enabled !== false;
    const blackout = nukeState?.blackout ?? 0;
    const ended = Boolean(nukeState?.ended);

    if (!audioEnabled || ended) {
      if (!this.audioEl.paused) this.audioEl.pause();
      return;
    }

    const musicVol = Math.max(0, Math.min(1.5, a.musicVolume ?? 0.72));
    // Car cabin stereo vs distant muffled cabin playback when walking outside
    const distAtten = isWalking ? 1.0 / (1.0 + Math.max(0, carDistMeters) * 0.24) : 1.0;
    const doorLeak = isWalking ? 0.35 + Math.min(0.65, doorOpenRad * 0.75) : 1.0;
    const targetGain = Math.min(1.0, musicVol * 0.42 * distAtten * doorLeak * (1.0 - blackout));
    const targetCutoff = isWalking ? 950 + Math.min(3400, doorOpenRad * 3200) : 15500;

    if (this.ctx && this.gainNode && this.filterNode) {
      const t = this.ctx.currentTime;
      this.audioEl.volume = 1.0;
      this.gainNode.gain.setTargetAtTime(targetGain, t, 0.08);
      this.filterNode.frequency.setTargetAtTime(targetCutoff, t, 0.12);
    } else {
      this.audioEl.volume = Math.max(0, Math.min(1, targetGain));
    }
  }

  getStatus() {
    return {
      hasTracks: this.hasTracks,
      trackCount: this.tracks.length,
      currentTrack: this.hasTracks ? this.trackNames[this.currentIndex] : null,
      playing: this.hasTracks && this.playing && !this.pausedByUser,
    };
  }
}
