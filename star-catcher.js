import { BOWL_Y, FUSE_SECONDS, MISS_LIMIT, PHASES, SKY_HEIGHT, StarCatcher, clamp, phaseAt } from './star-catcher-rules.js';

const arena = document.querySelector('#arena');
const canvas = document.querySelector('#game');
const context = canvas.getContext('2d');
const score = document.querySelector('#score');
const bestScore = document.querySelector('#best');
const phase = document.querySelector('#phase');
const notice = document.querySelector('#phase-notice');
const misses = document.querySelector('#misses');
const missCount = document.querySelector('#miss-count');
const panel = document.querySelector('#panel');
const panelTitle = document.querySelector('#panel-title');
const panelCopy = document.querySelector('#panel-copy');
const startButton = document.querySelector('#start');
const startLabel = document.querySelector('#start-label');
const pauseButton = document.querySelector('#pause');
const announcement = document.querySelector('#announcement');

const ink = '#292e24';
const cream = '#fff2cd';
const gold = '#ffcb57';
const copper = '#9b3925';
const floorY = BOWL_Y + 32;
const storageKey = 'max-star-catcher-best';
const endTitles = { miss: `漏接了 ${MISS_LIMIT} 颗星星`, meteor: '被陨石击中了', blast: '被炸弹的冲击波波及' };
const leftKeys = ['arrowleft', 'a'];
const rightKeys = ['arrowright', 'd'];
const pressed = new Set();
const game = new StarCatcher(canvas.width);

let mode = 'ready';
let best = 0;
let lastFrame = null;
let frameId = 0;
let currentPhase = -1;

try { best = Math.max(0, Math.floor(Number(localStorage.getItem(storageKey))) || 0); } catch {}

function showPanel(title, description, label) {
  panelTitle.textContent = title;
  panelCopy.textContent = description;
  startLabel.textContent = label;
  panel.hidden = false;
}

function start() {
  if (mode === 'playing') return;
  if (mode !== 'paused') game.reset();
  mode = 'playing';
  panel.hidden = true;
  pauseButton.hidden = false;
  pressed.clear();
  announcement.textContent = '';
  renderHud();
  paint();
  arena.focus({ preventScroll: true });
  lastFrame = null;
  frameId = requestAnimationFrame(frame);
}

function pause({ restoreFocus = true } = {}) {
  if (mode !== 'playing') return;
  mode = 'paused';
  cancelAnimationFrame(frameId);
  pressed.clear();
  game.target = null;
  notice.hidden = true;
  pauseButton.hidden = true;
  showPanel('暂时休息', '进度已保留，准备好就继续。', '继续游戏');
  if (restoreFocus) startButton.focus({ preventScroll: true });
}

function finish() {
  mode = 'ended';
  const record = game.score > best;
  if (record) {
    best = game.score;
    try { localStorage.setItem(storageKey, String(best)); } catch {}
  }
  notice.hidden = true;
  pauseButton.hidden = true;
  const duration = Math.floor(game.elapsed);
  const minutes = Math.floor(duration / 60);
  const seconds = duration % 60;
  const time = minutes ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`;
  const summary = `接住 ${game.caught} 颗，撑了 ${time}。${record ? '刷新了最高分！' : ''}`;
  showPanel(endTitles[game.reason], summary, '再玩一次');
  announcement.textContent = `${endTitles[game.reason]}。${summary}`;
  startButton.focus({ preventScroll: true });
}

function writeText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function renderHud() {
  writeText(score, String(game.score).padStart(3, '0'));
  writeText(bestScore, String(best).padStart(3, '0'));
  writeText(missCount, `${game.missed} / ${MISS_LIMIT}`);
  const urgent = String(game.missed >= MISS_LIMIT - 1);
  if (misses.dataset.urgent !== urgent) misses.dataset.urgent = urgent;

  const level = phaseAt(game.elapsed);
  const conditions = PHASES[level];
  if (level !== currentPhase) {
    currentPhase = level;
    phase.dataset.level = level;
    phase.textContent = conditions.name;
    notice.textContent = conditions.hint;
    if (level > 0) announcement.textContent = conditions.hint;
  }
  const showHint = mode === 'playing' && level > 0 && game.elapsed - conditions.at < 3.4;
  if (notice.hidden === showHint) notice.hidden = !showHint;
}

function polygon(points, fill, edge, weight = 3) {
  context.beginPath();
  context.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) context.lineTo(x, y);
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  if (edge) {
    context.lineWidth = weight;
    context.lineJoin = 'round';
    context.strokeStyle = edge;
    context.stroke();
  }
}

function ellipse(x, y, rx, ry, fill, edge) {
  context.beginPath();
  context.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
  if (edge) {
    context.strokeStyle = edge;
    context.lineWidth = 2.5;
    context.stroke();
  }
}

function drawFloor() {
  context.fillStyle = ink;
  context.fillRect(0, floorY, game.width, SKY_HEIGHT - floorY);
  context.fillStyle = '#d1ae6d';
  context.fillRect(0, floorY + 2, game.width, 2);
  for (let x = 14; x < game.width; x += 24) {
    context.fillRect(x, floorY + 11, 1, (x - 14) % 120 === 0 ? 10 : 4);
  }
}

function drawBowl(x) {
  context.save();
  context.translate(x, BOWL_Y);
  ellipse(0, 27, 38, 4, '#321e1c4d');
  context.beginPath();
  context.moveTo(-34, 0);
  context.lineTo(-27, 13);
  context.quadraticCurveTo(-22, 23, -10, 23);
  context.lineTo(10, 23);
  context.quadraticCurveTo(22, 23, 27, 13);
  context.lineTo(34, 0);
  context.closePath();
  context.fillStyle = '#bc4e31';
  context.strokeStyle = ink;
  context.lineWidth = 3;
  context.fill();
  context.stroke();
  context.fillStyle = gold;
  context.fillRect(-10, 13, 20, 3);
  ellipse(0, -1, 34, 8, cream, ink);
  ellipse(0, -1, 26, 4, '#48523c');
  context.restore();
}

function drawStar(x, y, radius, angle) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  const points = Array.from({ length: 10 }, (_, index) => {
    const theta = index * Math.PI / 5 - Math.PI / 2;
    const distance = index % 2 ? radius * .49 : radius;
    return [Math.cos(theta) * distance, Math.sin(theta) * distance];
  });
  polygon(points, gold, ink);
  polygon([[-3, -2], [0, -radius * .54], [3, -2], [0, 4]], cream);
  context.restore();
}

function drawMeteor(object) {
  const fast = object.kind === 'fast';
  const trail = fast ? 61 : 34;
  context.save();
  context.translate(object.x, object.y);
  context.rotate(-Math.atan2(object.vx, object.vy));
  context.lineCap = 'round';
  context.strokeStyle = fast ? copper : '#a15a35';
  context.lineWidth = fast ? 4.5 : 3.2;
  context.beginPath();
  context.moveTo(2, -16);
  context.lineTo(2, -trail);
  context.moveTo(12, -16);
  context.lineTo(12, -trail * .68);
  context.stroke();
  context.rotate(object.tilt);
  const scale = object.radius / 19;
  context.scale(scale, scale);
  polygon([[-17, -8], [-9, -18], [7, -17], [17, -7], [18, 5], [6, 18], [-10, 15], [-18, 5]],
    fast ? '#b54b33' : '#654235', ink);
  polygon([[-10, -8], [-1, -12], [7, -8], [2, -1], [-7, 1]], fast ? '#f59961' : '#bb7952');
  context.restore();
}

function drawBomb(object) {
  context.save();
  context.translate(object.x, object.y);
  ellipse(0, 1, 16, 16, ink, ink);
  ellipse(0, 1, 9.5, 9.5, '#ab482e', cream);
  ellipse(0, 1, 3, 3, gold);
  context.strokeStyle = ink;
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(2, -13);
  context.quadraticCurveTo(3, -24, 11, -23);
  context.stroke();
  ellipse(12, -24, 3.8, 3.8, gold, copper);
  context.restore();
}

function drawBombZone(object) {
  const left = object.landX - game.bombRadius;
  const width = game.bombRadius * 2;
  const top = floorY - 15;
  const progress = object.fuse === null ? 0
    : clamp(1 - (object.fuse - game.elapsed) / FUSE_SECONDS, 0, 1);
  context.save();
  context.fillStyle = '#fbe5b9';
  context.fillRect(left, top, width, 15);
  context.beginPath();
  context.rect(left, top, width, 15);
  context.clip();
  context.strokeStyle = '#a6412b';
  context.lineWidth = 3;
  for (let x = left - 12; x < left + width + 15; x += 14) {
    context.beginPath();
    context.moveTo(x, top + 15);
    context.lineTo(x + 13, top);
    context.stroke();
  }
  context.fillStyle = copper;
  context.fillRect(left, top + 10, width * progress, 5);
  context.restore();
  context.strokeStyle = copper;
  context.lineWidth = 2;
  context.strokeRect(left, top, width, 15);
}

function drawEffect(effect) {
  const lifetime = clamp((game.elapsed - effect.at) / .64, 0, 1);
  context.save();
  context.globalAlpha = 1 - lifetime;
  if (effect.kind === 'blast') {
    const radius = game.bombRadius;
    ellipse(effect.x, effect.y + 13, radius, 34 + 12 * lifetime, '#e986547b', copper);
    ellipse(effect.x, effect.y + 13, radius * .69, 24 + 6 * lifetime, '#ffd47ad0', copper);
  } else {
    context.fillStyle = effect.kind === 'catch' ? ink : copper;
    context.textAlign = 'center';
    context.font = '800 20px system-ui, sans-serif';
    context.fillText(effect.kind === 'catch' ? '+10' : '漏接', effect.x, effect.y - lifetime * 35 - 8);
  }
  context.restore();
}

function paint() {
  context.clearRect(0, 0, game.width, SKY_HEIGHT);
  drawFloor();
  if (mode === 'ready') {
    const tall = game.width < 630;
    drawStar(game.width * (tall ? .24 : .65), tall ? 349 : 157, 24, .12);
    drawStar(game.width * (tall ? .54 : .77), tall ? 391 : 261, 16, -.17);
    drawMeteor({ x: game.width * .84, y: tall ? 370 : 116, vx: -255, vy: 405,
      kind: 'fast', tilt: .4, radius: 22 });
    drawBomb({ x: game.width * (tall ? .77 : .87), y: tall ? 430 : 331 });
    drawBowl(game.width * (tall ? .50 : .70));
    return;
  }

  for (const object of game.objects) {
    if (object.kind === 'bomb') drawBombZone(object);
  }
  for (const object of game.objects) {
    if (object.kind === 'star') drawStar(object.x, object.y, object.radius, object.tilt);
    else if (object.kind === 'bomb') drawBomb(object);
    else drawMeteor(object);
  }
  drawBowl(game.x);
  for (const effect of game.effects) drawEffect(effect);
}

function frame(timestamp) {
  if (mode !== 'playing') return;
  const direction = Number(rightKeys.some(key => pressed.has(key)))
    - Number(leftKeys.some(key => pressed.has(key)));
  if (lastFrame !== null) game.step((timestamp - lastFrame) / 1000, direction);
  lastFrame = timestamp;
  if (game.reason) finish();
  renderHud();
  paint();
  if (mode === 'playing') frameId = requestAnimationFrame(frame);
}

function resize() {
  const { width, height } = canvas.getBoundingClientRect();
  if (!width || !height) return;
  const density = Math.min(window.devicePixelRatio || 1, 2);
  game.resize(SKY_HEIGHT * width / height);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  context.setTransform(canvas.width / game.width, 0, 0, canvas.height / SKY_HEIGHT, 0, 0);
  paint();
}

function movePointer(event) {
  if (mode !== 'playing' || !event.isPrimary) return;
  const bounds = canvas.getBoundingClientRect();
  game.aim((event.clientX - bounds.left) * game.width / bounds.width);
}

startButton.addEventListener('click', start);
pauseButton.addEventListener('click', () => pause());
canvas.addEventListener('pointerdown', event => {
  if (mode !== 'playing' || !event.isPrimary) return;
  if (event.pointerType !== 'mouse') canvas.setPointerCapture(event.pointerId);
  movePointer(event);
});
canvas.addEventListener('pointermove', movePointer);
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey) return;
  const key = event.key.toLowerCase();
  if (mode === 'playing' && (leftKeys.includes(key) || rightKeys.includes(key))) {
    event.preventDefault();
    pressed.add(key);
  }
  if (event.repeat) return;
  if ((key === 'escape' || key === 'p') && mode === 'playing') {
    event.preventDefault();
    pause();
  }
  if (key === ' ' && mode !== 'playing' && !event.target.closest('button, a')) {
    event.preventDefault();
    start();
  }
});
document.addEventListener('keyup', event => pressed.delete(event.key.toLowerCase()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause({ restoreFocus: false });
});
window.addEventListener('blur', () => pressed.clear());
new ResizeObserver(resize).observe(arena);
resize();
renderHud();
