// Puts a scripted operator behind one mouse and the Space bar: its moves become real pointer, wheel and key
// events on the page, one hand at a time, as someone without a webcam would play.
window.viaMouse = bot => {
  const { sim, stage, pointer } = tenoh, el = document.getElementById('field'), old = {}; sim.camera = false;
  const at = (x, y) => { const p = stage.project({ x, y, z: pointer.height }), r = el.getBoundingClientRect(); return { clientX: r.left + p.x * r.width / stage.w, clientY: r.top + p.y * r.height / stage.w, bubbles: true, isPrimary: true, pointerType: 'mouse', button: 0 }; };
  let m = at(0, 0); const ev = t => el.dispatchEvent(new PointerEvent(t, m)); ev('pointermove');
  return dt => {
    const c = bot(dt);
    for (const k of ['L', 'R']) {
      const a = c[k], b = old[k] || { x: sim.i[k].x, y: sim.i[k].y, roll: 0, closed: false }; old[k] = { ...a };
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-6 && a.roll === b.roll && a.closed === b.closed) continue;
      if (pointer.active !== k) { el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); ev('pointerup'); ev('pointermove'); }
      const s = pointer.h[k]; for (let i = 0; i < 6 && Math.hypot(a.x - s.x, a.y - s.y) > .002; i++) { m = at(a.x - pointer.off.x, a.y - pointer.off.y); ev('pointermove'); }
      for (let i = 0; i < 20 && Math.abs(a.roll - s.roll) > .002; i++) el.dispatchEvent(new WheelEvent('wheel', { deltaY: Math.max(-60, Math.min(60, (s.roll - a.roll) * 57.3 / .08)), bubbles: true, cancelable: true }));
      if (a.closed && !b.closed) ev('pointerdown'); if (!a.closed && s.closed) { if (!pointer.down) ev('pointerdown'); ev('pointerup'); }
    }
    return { L: pointer.read('L'), R: pointer.read('R') };
  };
};
