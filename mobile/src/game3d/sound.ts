// O'yin ovozlari. Fayl yo'q: hammasi WebAudio bilan shu yerda hosil qilinadi (litsenziya muammosi bo'lmaydi).

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private crowd!: GainNode;
  private noise!: AudioBuffer;
  private mood = 0;
  private boost = 0;
  private on: boolean;
  private idle = false;
  private lastKick = 0;

  constructor(on: boolean) {
    this.on = on;
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      const limit = ctx.createDynamicsCompressor();
      this.master.connect(limit).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // muxlislar guvillashi: ikki polosa shovqin, sekin to'lqinlanadi
      this.crowd = ctx.createGain();
      this.crowd.gain.value = 0.05;
      this.crowd.connect(this.master);
      for (const [freq, q, vol, wave] of [[420, 0.6, 1, 0.13], [950, 0.9, 0.5, 0.21]]) {
        const src = ctx.createBufferSource();
        src.buffer = this.noise;
        src.loop = true;
        src.playbackRate.value = 0.8 + wave;
        const band = ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = freq;
        band.Q.value = q;
        const g = ctx.createGain();
        g.gain.value = vol;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = wave;
        const depth = ctx.createGain();
        depth.gain.value = vol * 0.3;
        lfo.connect(depth).connect(g.gain);
        src.connect(band).connect(g).connect(this.crowd);
        src.start();
        lfo.start();
      }
      this.apply();
    } catch {
      this.ctx = null; // ovozsiz ham o'yin ishlayveradi
    }
  }

  /** Brauzer ovozni faqat barmoq tekkanidan keyin yoqishi mumkin. */
  unlock() {
    if (this.ctx?.state === 'suspended' && this.on && !this.idle) this.ctx.resume().catch(() => {});
  }

  set(on: boolean) {
    this.on = on;
    this.apply();
  }

  /** Pauza yoki ilova yashiringan: hammasi jim. */
  quiet(idle: boolean) {
    if (this.idle === idle) return;
    this.idle = idle;
    this.apply();
  }

  private apply() {
    const c = this.ctx;
    if (!c) return;
    const play = this.on && !this.idle;
    this.master.gain.setTargetAtTime(play ? 0.9 : 0, c.currentTime, 0.05);
    if (play) this.unlock();
  }

  /** danger 0..1: to'p darvozaga qancha yaqin. */
  crowdAt(danger: number, dt: number) {
    if (!this.ctx) return;
    this.boost = Math.max(0, this.boost - dt * 0.22);
    this.mood += (danger - this.mood) * (1 - Math.exp(-1.2 * dt));
    this.crowd.gain.setTargetAtTime(0.06 + this.mood * 0.12 + this.boost * 0.5, this.ctx.currentTime, 0.12);
  }

  /** Muxlislar reaksiyasi: gol 1, xavfli vaziyat 0.4. */
  roar(v: number) {
    this.boost = Math.max(this.boost, v);
  }

  private burst(freq: number, q: number, vol: number, len: number, delay = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 3, len);
  }

  private tone(type: OscillatorType, from: number, to: number, vol: number, len: number, delay = 0) {
    const c = this.ctx!;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + len);
  }

  /** speed: to'p tezligi, m/s. */
  kick(speed: number) {
    if (!this.ctx || this.ctx.currentTime - this.lastKick < 0.05) return;
    this.lastKick = this.ctx.currentTime;
    const v = Math.min(1, 0.25 + speed / 32);
    this.tone('sine', 190, 55, v * 0.8, 0.11);
    this.burst(1700, 0.7, v * 0.5, 0.04);
  }

  post() {
    if (!this.ctx) return;
    for (const f of [820, 1290, 2110]) this.tone('sine', f, f * 0.99, 0.22, 0.55);
  }

  save() {
    if (!this.ctx) return;
    this.tone('sine', 140, 60, 0.6, 0.1);
    this.burst(900, 0.8, 0.5, 0.08);
  }

  net() {
    if (this.ctx) this.burst(3200, 0.6, 0.35, 0.3);
  }

  /** Hushtak: har bir uzunlik (soniya) alohida puflash. */
  whistle(...blows: number[]) {
    const c = this.ctx;
    if (!c) return;
    let t = c.currentTime + 0.02;
    for (const len of blows) {
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.13, t + 0.02);
      g.gain.setValueAtTime(0.13, t + len - 0.04);
      g.gain.linearRampToValueAtTime(0, t + len);
      g.connect(this.master);
      const trill = c.createOscillator();
      trill.type = 'square';
      trill.frequency.value = 38;
      const depth = c.createGain();
      depth.gain.value = 130;
      trill.connect(depth);
      for (const f of [2850, 3080]) {
        const o = c.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        depth.connect(o.frequency);
        o.connect(g);
        o.start(t);
        o.stop(t + len);
      }
      trill.start(t);
      trill.stop(t + len);
      t += len + 0.12;
    }
  }

  dispose() {
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
