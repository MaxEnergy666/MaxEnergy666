export const SKY_HEIGHT = 520;
export const BOWL_Y = 455;
export const BOWL_HALF = 31;
export const STAR_RADIUS = 18;
export const MISS_LIMIT = 5;
export const FUSE_SECONDS = .86;

export const PHASES = [
  { at: 0, name: '微风', hint: '' },
  { at: 13, name: '乱流', hint: '留意斜飞的陨石' },
  { at: 23, name: '警戒', hint: '炸弹引爆前，离开条纹区域' },
  { at: 42, name: '风暴', hint: '快陨石会沿斜线飞来' }
];

const START_Y = -24;
const BOMB_Y = BOWL_Y - 9;
const BOWL_TOP = BOWL_Y - 7;
const BOWL_BOTTOM = BOWL_Y + 18;
const SWARM_PATTERN = ['diagonal', 'meteor', 'diagonal', 'fast', 'meteor', 'fast'];

export function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function mix(a, b, ratio) {
  return a + (b - a) * ratio;
}

export function phaseAt(elapsed) {
  for (let index = PHASES.length - 1; index > 0; index--) {
    if (elapsed >= PHASES[index].at) return index;
  }
  return 0;
}

function touchesBowl(object, bowlX) {
  const nearestX = clamp(object.x, bowlX - BOWL_HALF, bowlX + BOWL_HALF);
  const nearestY = clamp(object.y, BOWL_TOP, BOWL_BOTTOM);
  return Math.hypot(object.x - nearestX, object.y - nearestY) < object.radius;
}

export class StarCatcher {
  constructor(width, random = Math.random) {
    this.width = width;
    this.random = random;
    this.reset();
  }

  reset() {
    this.x = this.width / 2;
    this.target = null;
    this.elapsed = 0;
    this.caught = 0;
    this.missed = 0;
    this.reason = '';
    this.objects = [];
    this.effects = [];
    this.lastStarX = this.x;
    this.nextStar = 1.33;
    this.nextMeteor = 3.2;
    this.nextBomb = PHASES[2].at + .28;
    this.wave = 0;
    this.spawnStar(this.x);
  }

  get score() { return this.caught * 10; }
  get pace() { return Math.min(this.elapsed / 72, 1); }
  get bombRadius() { return clamp(this.width * .133, 59, 130); }

  resize(width) {
    const ratio = width / this.width;
    this.width = width;
    this.x = this.limitX(this.x * ratio);
    this.lastStarX *= ratio;
    if (this.target !== null) this.target = this.limitX(this.target * ratio);
    for (const object of this.objects) {
      object.x *= ratio;
      object.landX *= ratio;
      object.vx *= ratio;
    }
    for (const effect of this.effects) effect.x *= ratio;
  }

  limitX(x) {
    return clamp(x, BOWL_HALF + 8, this.width - BOWL_HALF - 8);
  }

  aim(x) {
    this.target = this.limitX(x);
  }

  nearestUsableLane(preferred, usable) {
    const distance = this.width / 16;
    if (usable(preferred)) return preferred;
    for (let step = 1; step <= 16; step++) {
      const left = this.limitX(preferred - step * distance);
      const right = this.limitX(preferred + step * distance);
      if (usable(left)) return left;
      if (usable(right)) return right;
    }
    return null;
  }

  conflicts(starX, starAt, hazardX, hazardAt, kind, hazardRadius) {
    const window = kind === 'bomb' ? .45 : .37;
    return Math.abs(starAt - hazardAt) < window
      && Math.abs(starX - hazardX) < hazardRadius + BOWL_HALF + 9;
  }

  spawnStar(firstLane) {
    const vy = mix(216, 435, this.pace);
    const hitAt = this.elapsed + (BOWL_Y - START_Y) / vy;
    let x = firstLane;
    if (x === undefined) {
      const direction = this.random() < .5 ? -1 : 1;
      const gap = this.width * mix(.16, .40, this.random());
      const proposed = this.lastStarX + direction * gap;
      const distant = this.limitX(proposed);
      const preferred = Math.abs(distant - this.lastStarX) > this.width * .13
        ? distant : this.limitX(this.lastStarX - direction * gap);
      const safe = lane => this.objects.every(hazard => {
        if (hazard.kind === 'star') return true;
        const radius = hazard.kind === 'bomb' ? this.bombRadius : hazard.radius;
        return !this.conflicts(lane, hitAt, hazard.landX, hazard.hitAt, hazard.kind, radius);
      });
      x = this.nearestUsableLane(preferred, lane => (
        Math.abs(lane - this.lastStarX) >= this.width * .12
        && Math.abs(lane - this.lastStarX) <= this.width * .51 && safe(lane)
      )) ?? this.nearestUsableLane(preferred, safe) ?? preferred;
    }
    this.lastStarX = x;
    this.objects.push({ kind: 'star', x, landX: x, y: START_Y, vx: 0, vy, hitAt,
      radius: STAR_RADIUS, tilt: (this.random() - .5) * .65 });
  }

  spawnHazard(kind) {
    const bomb = kind === 'bomb';
    const fast = kind === 'fast';
    const vy = bomb ? mix(312, 420, this.pace)
      : mix(235, 575, this.pace) * (fast ? 1.26 : 1);
    const flight = ((bomb ? BOMB_Y : BOWL_Y) - START_Y) / vy;
    const hitAt = this.elapsed + flight + (bomb ? FUSE_SECONDS : 0);
    const radius = bomb ? this.bombRadius : fast ? 16 : 19;
    const aimed = this.elapsed >= PHASES[1].at && this.random() < mix(.29, .68, this.pace);
    const proposed = aimed ? this.x + (this.random() - .5) * this.width * .24
      : this.random() * this.width;
    const safe = lane => this.objects.every(star => star.kind !== 'star'
      || !this.conflicts(star.x, star.hitAt, lane, hitAt, kind, radius));
    const landX = this.nearestUsableLane(this.limitX(proposed), safe);
    if (landX === null) return;

    let startX = landX;
    if (kind === 'diagonal' || (fast && phaseAt(this.elapsed) === PHASES.length - 1)) {
      const offset = this.width * mix(.25, .42, this.random());
      const fromLeft = landX - offset;
      const fromRight = landX + offset;
      if (fromRight > this.width - 24 || (fromLeft >= 24 && this.random() < .5)) {
        startX = fromLeft;
      } else {
        startX = fromRight;
      }
    }

    this.objects.push({ kind, x: startX, landX, y: START_Y, vx: (landX - startX) / flight,
      vy, hitAt, radius: bomb ? 17 : radius, tilt: this.random() * Math.PI, fuse: null });
  }

  updateSpawns() {
    if (this.elapsed >= this.nextStar) {
      this.spawnStar();
      this.nextStar = this.elapsed + mix(1.33, .85, this.pace);
    }
    if (this.elapsed >= this.nextMeteor) {
      const early = this.elapsed < PHASES[1].at;
      this.spawnHazard(early ? 'meteor' : SWARM_PATTERN[this.wave++ % SWARM_PATTERN.length]);
      this.nextMeteor = this.elapsed + mix(2.34, .59, this.pace);
    }
    if (this.elapsed >= this.nextBomb) {
      this.spawnHazard('bomb');
      this.nextBomb = this.elapsed + mix(5.15, 3.05, this.pace);
    }
  }

  advanceBomb(object) {
    if (object.y < BOMB_Y) return;
    object.y = BOMB_Y;
    if (object.fuse === null) object.fuse = object.hitAt;
    if (this.elapsed < object.fuse) return;
    object.spent = true;
    this.effects.push({ kind: 'blast', x: object.x, y: BOMB_Y, at: this.elapsed });
    if (Math.abs(object.x - this.x) < this.bombRadius + BOWL_HALF) this.reason = 'blast';
  }

  advanceStar(object) {
    if (touchesBowl(object, this.x)) {
      object.spent = true;
      this.caught++;
      this.effects.push({ kind: 'catch', x: this.x, y: BOWL_Y - 18, at: this.elapsed });
    } else if (object.y - object.radius > BOWL_BOTTOM) {
      object.spent = true;
      this.missed++;
      this.effects.push({ kind: 'miss', x: object.x, y: BOWL_Y + 5, at: this.elapsed });
      if (this.missed === MISS_LIMIT) this.reason = 'miss';
    }
  }

  advance(dt, direction) {
    if (this.reason) return;
    this.elapsed += dt;
    if (direction) {
      this.target = null;
      this.x = this.limitX(this.x + direction * dt * this.width * 1.05);
    } else if (this.target !== null) {
      const reach = dt * this.width * 1.72;
      this.x += clamp(this.target - this.x, -reach, reach);
    }

    for (const object of this.objects) {
      if (object.fuse === null || object.kind !== 'bomb') {
        object.x += object.vx * dt;
        object.y += object.vy * dt;
      }
      if (object.kind === 'star') this.advanceStar(object);
      else if (object.kind === 'bomb') this.advanceBomb(object);
      else if (touchesBowl(object, this.x)) this.reason = 'meteor';
      if (this.reason) break;
    }

    this.objects = this.objects.filter(object => !object.spent && object.y < SKY_HEIGHT + 35);
    this.effects = this.effects.filter(effect => this.elapsed - effect.at < .64);
    if (!this.reason) this.updateSpawns();
  }

  step(delta, direction = 0) {
    // Keep fast collisions consistent even when a display skips a frame.
    let remaining = Math.min(delta, .075);
    while (remaining > 0 && !this.reason) {
      const dt = Math.min(remaining, 1 / 120);
      this.advance(dt, direction);
      remaining -= dt;
    }
  }
}
