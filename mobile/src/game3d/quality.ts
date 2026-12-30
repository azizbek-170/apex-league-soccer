// Avtomatik sifat: telefon ulgurmasa pasayadi, bo'shasa ehtiyotkor ko'tariladi. Three.js'ga bog'liq emas, shuning uchun sinaladi.

/** Sifat pog'onalari: 0 = eng yengil. blob: soya o'rniga oddiy dog', fans: hajmli muxlislar. */
export const TIERS = [
  { ratio: 0.85, shadows: false, fans: false },
  { ratio: 1, shadows: true, fans: false },
  { ratio: 1.15, shadows: true, fans: true },
  { ratio: 1.35, shadows: true, fans: true },
  { ratio: 1.8, shadows: true, fans: true },
] as const;

/** 30 FPS rejimida bir kadr vaqti. */
export const HALF_MS = 1000 / 30;

export class Quality {
  tier = 3;
  /** true: 30 FPS ga bog'langan. Notekis 40 FPS dan silliqroq ko'rinadi va telefon kamroq qiziydi. */
  half = false;
  private slow = 0;
  private fast = 0;
  /** Oshirishdan oldin kutiladigan soniyalar: har tushishda uzayadi, sifat sakrab turmaydi. */
  private wait = 12;
  /** Yuklanish paytidagi qotishlar sifatga ta'sir qilmasin. */
  private warm = 4;
  private fixed = false;
  /** 30 FPS da kutiladigan soniyalar: keyin 60 qayta sinaladi. Har muvaffaqiyatsiz sinovda uzayadi. */
  private rest = 25;
  private halfFor = 0;

  /** Foydalanuvchi tanlovi: 0 avtomatik, 1 yengil (30 FPS, batareyani tejaydi), 2 yuqori. */
  choose(g: 0 | 1 | 2) {
    this.fixed = g > 0;
    this.half = g === 1;
    if (g) this.tier = g === 1 ? 2 : TIERS.length - 1;
  }

  /** Har soniyada bir marta: o'rtacha kadr oralig'i va shundan haqiqiy ish vaqti. true: sifat o'zgardi. */
  second(avgMs: number, workMs: number) {
    if (this.fixed) return false;
    if (this.warm > 0) {
      this.warm--;
      return false;
    }
    const limit = this.half ? 42 : 24;
    if (avgMs > limit) {
      this.fast = 0;
      if (++this.slow < 2) return false;
      if (this.tier > 0) return this.set(this.tier - 1);
      if (this.half || this.slow < 5) return false;
      // eng yengilida ham 60 ga yetmadi: 30 FPS, lekin soya va tiniqlik qaytadi
      this.half = true;
      this.halfFor = 0;
      return this.set(2);
    }
    if (this.half) {
      this.slow = 0;
      if (++this.halfFor < this.rest || workMs > 11) return false;
      this.half = false;
      this.rest = Math.min(240, this.rest * 2.5);
      return this.set(1);
    }
    if (avgMs < 19 && workMs < 10) {
      this.slow = 0;
      if (++this.fast >= this.wait && this.tier < TIERS.length - 1) return this.set(this.tier + 1);
    } else {
      this.slow = 0;
      this.fast = Math.max(0, this.fast - 2);
    }
    return false;
  }

  private set(t: number) {
    if (t < this.tier) this.wait = Math.min(120, this.wait * 2.5);
    this.tier = t;
    this.slow = this.fast = 0;
    return true;
  }
}
