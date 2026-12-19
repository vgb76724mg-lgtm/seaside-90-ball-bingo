// Animated bingo ball drum (canvas): a spinning brass cage with tumbling numbered balls.
export const ballColour = n => ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#00acc1", "#1e88e5", "#8e24aa", "#d81b60", "#6d4c41"][n >= 90 ? 8 : Math.floor(n / 10)];
export class Drum {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext("2d"); this.rot = 0; this.spin = 0.012; this.boost = 0;
    this.balls = []; this.remaining = Array.from({ length: 90 }, (_, i) => i + 1);
    this.resetBalls(); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  setCalled(called) {
    const set = new Set(called); this.remaining = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !set.has(n)); this.resetBalls();
  }
  resetBalls() {
    const pick = this.remaining.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(22, this.remaining.length));
    this.balls = pick.map(n => ({ n, a: Math.random() * Math.PI * 2, r: 0.3 + Math.random() * 0.55, v: 0.6 + Math.random() * 0.8, ph: Math.random() * 6 }));
  }
  kick() { this.boost = 1; }
  loop(t) {
    const { c, g } = this, dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.44;
    this.boost *= 0.985; const sp = this.spin + this.boost * 0.06; this.rot += sp;
    // stand
    g.fillStyle = "#7a4b16"; g.fillRect(cx - R * 0.08, cy + R * 0.9, R * 0.16, R * 0.12);
    // glass
    const grd = g.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.1, cx, cy, R);
    grd.addColorStop(0, "rgba(255,255,255,0.28)"); grd.addColorStop(1, "rgba(120,200,255,0.10)");
    g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    // balls tumble: carried up by the spin, falling back under gravity
    const br = R * 0.13;
    for (const b of this.balls) {
      b.a += sp * b.v * 1.4 + Math.sin(t / 400 + b.ph) * 0.01;
      const fall = Math.sin(b.a) > 0.2 ? 0.02 : -0.004;
      b.r = Math.min(0.82, Math.max(0.2, b.r + fall * (0.5 + this.boost)));
      if (b.r >= 0.82 && Math.random() < 0.02) b.r = 0.4;
      const x = cx + Math.cos(b.a) * R * b.r, y = cy + Math.sin(b.a) * R * b.r;
      ball(g, x, y, br, b.n);
    }
    // brass cage spokes + rim
    g.save(); g.translate(cx, cy); g.rotate(this.rot);
    g.strokeStyle = "#e0b44a"; g.lineWidth = Math.max(2, R * 0.025);
    for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, 0); g.lineTo(R, 0); g.stroke(); }
    g.restore();
    g.lineWidth = Math.max(4, R * 0.06); g.strokeStyle = "#c99a2e"; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#ffd76a"; g.beginPath(); g.arc(cx, cy, R * 0.07, 0, Math.PI * 2); g.fill();
    requestAnimationFrame(this.loop);
  }
}
export function ball(g, x, y, r, n) {
  const grd = g.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  grd.addColorStop(0, "#fff"); grd.addColorStop(0.35, ballColour(n)); grd.addColorStop(1, "#222");
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, r * 0.55, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#111"; g.font = "bold " + Math.round(r * 0.7) + "px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(n), x, y + r * 0.04);
}
