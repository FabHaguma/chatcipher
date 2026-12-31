/**
 * Chat Cipher — the wheel
 *
 * Draws the machine's real wiring as coloured threads. The outer letters are the
 * plain alphabet; every ring adds a band the threads pass through; where a
 * thread ends is the letter it becomes. A thread keeps the colour of the letter
 * it started from, so the same colour means the same letter, before and after.
 */
(function (root) {
  "use strict";

  const { ALPHABET, RINGS } = root.ChatCipher;

  const SLOT = (Math.PI * 2) / 26; // one letter's share of the circle
  const FONT = '"Atkinson Hyperlegible Mono", monospace';

  // Every letter has five threads side by side. The middle one is the letter
  // being typed now, the others are what the next four letters would do. In a
  // Shift ring they run together; in Vigenère and Enigma they spread out.
  const AHEAD = [3, 1, 0, 2, 4];
  const MIDDLE = 2;
  const THREADS = 26 * AHEAD.length;

  const DOTS = 12; // per thread, for a message sealed with a passphrase

  const wrap = (n) => ((n % 26) + 26) % 26;
  const nearest = (n) => wrap(n + 13) - 13; // the shorter way round
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

  /* ── Colours ─────────────────────────────────────────────────── */

  /** A is turquoise; every next letter is one step further round the colour circle. */
  const hueOf = (letter) => 207.5 - (letter * 360) / 26;

  function ink(letter, alpha = 1, lift = 0) {
    const hue = hueOf(letter);
    // Yellow needs more light than blue to look equally clean.
    const light = 0.78 + 0.05 * Math.cos(((hue - 100) * Math.PI) / 180) + lift;
    return `oklch(${light.toFixed(3)} 0.135 ${hue.toFixed(1)} / ${alpha.toFixed(3)})`;
  }

  /** Drawing pixels per CSS pixel. More than two looks no sharper here, only slower. */
  const pixels = () => Math.min(2, devicePixelRatio || 1);

  /** Repeatable random numbers, so the dust only moves when the message changes. */
  function randomFrom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ── Bands: one per ring ─────────────────────────────────────── */

  function makeBand(id, type) {
    return { id, type, size: 0, leaving: false, twist: new Float32Array(THREADS), goal: new Float32Array(THREADS) };
  }

  /**
   * Work out how far each thread turns inside each band, and return the letter
   * every thread ends on. `rings` come from the page, outermost first.
   */
  function aim(bands, rings) {
    const ends = Array.from({ length: THREADS }, (_, t) => Math.floor(t / AHEAD.length));
    bands.forEach((band, b) => {
      const { key, wiringFor } = rings[b];
      band.key = key;
      if (!wiringFor) return band.goal.fill(0);
      const wirings = AHEAD.map(wiringFor);
      for (let t = 0; t < THREADS; t++) {
        const to = wirings[t % AHEAD.length][ends[t]];
        band.goal[t] = RINGS[band.type].winds ? wrap(to - ends[t]) : nearest(to - ends[t]);
        ends[t] = to;
      }
    });
    return ends;
  }

  /* ── Drawing ─────────────────────────────────────────────────── */

  function layout(size, bare) {
    const outer = size / 2;
    const rim = bare ? 3 : clamp(outer * 0.14, 27, 38);
    const hub = bare ? outer * 0.2 : clamp(outer * 0.235, 42, 72);
    const label = bare ? 0 : clamp(outer * 0.095, 20, 27);
    return { center: outer, outer, rim, hub, label, from: outer - rim - 6, to: hub + label + 5 };
  }

  /**
   * scene: { bands, ends, sealed (0–1), dust, spot, glow (0–1), bare }
   * `bare` leaves out letters, pins and two threads in five, for small pictures.
   */
  function paint(ctx, size, scene) {
    const { center, outer, rim, hub, label, from, to } = layout(size, scene.bare);
    const { bands, ends, sealed, dust, spot, glow, bare } = scene;
    const coarse = devicePixelRatio < 1.5; // thin lines look dimmer on ordinary screens
    const line = bare ? 1.15 : clamp(size / 400, 0.95, 1.5) + (coarse ? 0.2 : 0);

    const weights = bands.map((band) => band.size);
    if (sealed > 0) weights.push(1.25 * sealed);
    const share = (from - to) / Math.max(weights.reduce((a, b) => a + b, 0), 0.001);

    const point = (slot, radius) => {
      const angle = slot * SLOT - Math.PI / 2;
      return [center + Math.cos(angle) * radius, center + Math.sin(angle) * radius];
    };
    const dot = (slot, radius, r) => {
      const [x, y] = point(slot, radius);
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    };

    /** Draw one thread and return the slot where it leaves the last ring. */
    function thread(t) {
      let slot = Math.floor(t / AHEAD.length) + ((t % AHEAD.length) - MIDDLE) / AHEAD.length;
      let radius = from;
      ctx.beginPath();
      ctx.moveTo(...point(slot, radius));
      if (!weights.length) ctx.lineTo(...point(slot, to));
      for (const band of bands) {
        const depth = band.size * share;
        const twist = band.twist[t];
        if (RINGS[band.type].order) {
          // Letters move but do not change: a zigzag that comes back to where it started.
          const peaks = Math.max(1, band.key - 1);
          for (let i = 1; i <= peaks * 2; i++) {
            ctx.lineTo(...point(slot + (i % 2 ? 1.15 * Math.min(1, 3 / peaks) : 0), radius - (depth * i) / (peaks * 2)));
          }
        } else {
          const steps = 8 + Math.ceil(Math.abs(twist) * 1.7);
          for (let i = 1; i <= steps; i++) {
            const s = i / steps;
            ctx.lineTo(...point(slot + twist * s * s * (3 - 2 * s), radius - depth * s));
          }
        }
        slot += twist;
        radius -= depth;
      }
      ctx.stroke();
      return slot;
    }

    ctx.clearRect(0, 0, size, size);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    /* Threads: everything first, then the letter in the spotlight on top. */

    const middleOf = (letter) => letter * AHEAD.length + MIDDLE;
    const together = AHEAD.every((_, s) => ends[spot * AHEAD.length + s] === ends[middleOf(spot)]);
    const lit = (t) => (together ? Math.floor(t / AHEAD.length) === spot : t === middleOf(spot));
    const landing = new Float32Array(THREADS);

    ctx.lineWidth = line;
    for (let t = 0; t < THREADS; t++) {
      if (bare && Math.abs((t % AHEAD.length) - MIDDLE) > 1) continue;
      const letter = t / AHEAD.length - MIDDLE / AHEAD.length;
      ctx.strokeStyle = ink(letter, 0.95 - 0.7 * glow);
      landing[t] = thread(t);
    }
    if (!bare) {
      ctx.lineWidth = line * (1.9 + 0.5 * glow);
      ctx.strokeStyle = ink(spot, 1, 0.07);
      for (let t = 0; t < THREADS; t++) if (lit(t)) thread(t);
    }

    /* Dust: past the last ring, a sealed message has no letters left to follow. */

    if (sealed > 0) {
      const depth = 1.25 * sealed * share;
      const r = bare ? 0.8 : line * 1.15;
      for (let letter = 0; letter < 26; letter++) {
        ctx.fillStyle = ink(letter, sealed * (1 - 0.35 * glow));
        ctx.beginPath();
        for (let t = letter * AHEAD.length; t < (letter + 1) * AHEAD.length; t++) {
          for (let d = 0; d < DOTS; d++) {
            const i = (t * DOTS + d) * 2;
            const along = clamp((d + dust[i + 1]) / DOTS, 0, 1);
            dot(landing[t] + dust[i] * 13 * along ** 1.2, to + depth * (1 - along), r * (1.15 - 0.4 * along));
          }
        }
        ctx.fill();
      }
    }
    if (bare) return;

    /* Pins, letters and the two markers. */

    ctx.fillStyle = "rgb(255 255 255 / 0.8)";
    ctx.beginPath();
    for (let i = 0; i < 26; i++) dot(i, from, line * 1.5);
    let radius = from;
    for (const band of bands) {
      radius -= band.size * share;
      if (radius > to + 2 || sealed > 0.5) for (let i = 0; i < 26; i++) dot(i, radius, line * 1.2);
    }
    ctx.fill();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    function letterAt(letter, slot, distance, fontSize, colour, marked) {
      const [x, y] = point(slot, distance);
      if (marked) {
        ctx.fillStyle = colour;
        ctx.beginPath();
        ctx.arc(x, y, fontSize * 0.76, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = marked ? "#0a0d0c" : colour;
      ctx.font = `700 ${fontSize}px ${FONT}`;
      ctx.fillText(ALPHABET[letter], x, y + fontSize * 0.06);
    }

    const big = Math.round(clamp(outer * 0.074, 14, 20));
    for (let i = 0; i < 26; i++) letterAt(i, i, outer - rim / 2 - 1, big, ink(i, 1, 0.04), i === spot);

    if (sealed < 0.97) {
      const small = Math.round(clamp(outer * 0.062, 14, 17));
      const line = hub + label / 2;
      ctx.globalAlpha = 1 - sealed;
      for (let i = 0; i < 26; i++) {
        if (i !== spot) letterAt(ends[middleOf(i)], ends[middleOf(i)], line, small, ink(i, 1 - 0.55 * glow, 0.04), false);
      }
      // The marked letter sits on the end of its thread, clear of its neighbours.
      letterAt(ends[middleOf(spot)], ends[middleOf(spot)], line + small * 1.1, small, ink(spot, 1, 0.04), true);
      ctx.globalAlpha = 1;
    }
  }

  /* ── The live wheel ──────────────────────────────────────────── */

  /**
   * canvas        where to draw
   * hub           { from, to }: the elements in the middle showing "H → K"
   * onTurn(id, key)  the person turned a Shift ring by hand
   */
  function createWheel({ canvas, hub, onTurn }) {
    const ctx = canvas.getContext("2d");
    const calm = matchMedia("(prefers-reduced-motion: reduce)");

    let bands = [];
    let ends = Array.from({ length: THREADS }, (_, t) => Math.floor(t / AHEAD.length));
    let sealed = 0;
    let sealedGoal = 0;
    let seed = null;
    const dust = new Float32Array(THREADS * DOTS * 2);
    const dustGoal = new Float32Array(THREADS * DOTS * 2);

    let spot = 0; // the letter being shown; A when nothing is happening
    let glow = 0;
    let glowGoal = 0;
    let glowTimer = 0;
    let drag = null;

    let size = 0;
    let running = false;
    let last = 0;
    let pace = 280; // unhurried for the first drawing, quick to answer after that
    setTimeout(() => (pace = 85), 1500);

    /* Each frame moves everything a fraction of the way to where it should be. */

    function frame(now) {
      const ease = calm.matches ? 1 : 1 - Math.exp(-Math.min(50, now - last) / pace);
      last = now;
      let moving = false;
      const toward = (value, goal, near) => {
        if (Math.abs(goal - value) <= near) return goal;
        moving = true;
        return value + (goal - value) * ease;
      };

      for (const band of bands) {
        band.size = toward(band.size, band.leaving ? 0 : 1, 0.004);
        for (let t = 0; t < THREADS; t++) band.twist[t] = toward(band.twist[t], band.goal[t], 0.004);
      }
      bands = bands.filter((band) => !band.leaving || band.size > 0.02);
      sealed = toward(sealed, sealedGoal, 0.004);
      glow = toward(glow, glowGoal, 0.01);
      if (sealed > 0) for (let i = 0; i < dust.length; i++) dust[i] = toward(dust[i], dustGoal[i], 0.01);

      draw();
      if (moving) requestAnimationFrame(frame);
      else running = false;
    }

    function wake() {
      if (running || !size) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    }

    function draw() {
      const scale = canvas.width / size;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      paint(ctx, size, { bands, ends, sealed, dust, spot, glow });
    }

    function showHub() {
      const end = ends[spot * AHEAD.length + MIDDLE];
      hub.from.textContent = ALPHABET[spot];
      hub.to.textContent = sealedGoal ? "" : ALPHABET[end];
      hub.from.style.color = hub.to.style.color = ink(spot, 1, 0.08);
    }

    /**
     * rings: [{ id, type, key, wiringFor }] outermost first
     * seal:  null, or a number that changes whenever the sealed message does
     */
    function show(rings, seal) {
      const old = new Map(bands.map((band) => [band.id, band]));
      const next = rings.map((ring) => {
        const band = old.get(ring.id) || makeBand(ring.id, ring.type);
        old.delete(ring.id);
        band.leaving = false;
        return band;
      });
      ends = aim(next, rings);
      if (drag) next.find((band) => band.id === drag.id)?.goal.fill(drag.turned);
      for (const band of old.values()) {
        band.leaving = true;
        band.goal.fill(0);
        next.splice(Math.min(bands.indexOf(band), next.length), 0, band);
      }
      bands = next;

      sealedGoal = seal === null ? 0 : 1;
      if (seal !== null && seal !== seed) {
        const random = randomFrom(seal);
        for (let i = 0; i < dustGoal.length; i += 2) {
          dustGoal[i] = random() * 2 - 1;
          dustGoal[i + 1] = random();
        }
        seed = seal;
      }
      showHub();
      wake();
    }

    /** Light up one letter's thread for a moment, or for as long as `time` is 0. */
    function spotlight(letter, time) {
      clearTimeout(glowTimer);
      if (letter === null) {
        glowGoal = 0;
        glowTimer = setTimeout(() => { spot = 0; showHub(); wake(); }, calm.matches ? 0 : 260);
      } else {
        spot = letter;
        glowGoal = 1;
        if (time) glowTimer = setTimeout(() => spotlight(null), time);
      }
      showHub();
      wake();
    }

    /* ── Turning it by hand ────────────────────────────────────── */

    function where(event) {
      const box = canvas.getBoundingClientRect();
      const x = event.clientX - box.left - box.width / 2;
      const y = event.clientY - box.top - box.height / 2;
      return { radius: Math.hypot(x, y), slot: wrap(Math.atan2(x, -y) / SLOT) };
    }

    /** The Shift ring under the finger, or the first one anywhere on the wheel. */
    function ringToTurn(radius) {
      const { from, to } = layout(size);
      const turnable = bands.filter((band) => band.type === "shift" && !band.leaving);
      const total = bands.reduce((sum, band) => sum + band.size, 1.25 * sealed);
      let edge = from;
      for (const band of bands) {
        const inside = edge - (band.size * (from - to)) / total;
        if (turnable.includes(band) && radius <= edge && radius >= inside) return band;
        edge = inside;
      }
      return turnable[0];
    }

    canvas.addEventListener("pointerdown", (event) => {
      const { radius, slot } = where(event);
      if (radius > size / 2 || event.button) return;
      const band = ringToTurn(radius);
      if (band) {
        drag = { id: band.id, slot, turned: band.key };
        canvas.setPointerCapture(event.pointerId);
        canvas.classList.add("is-turning");
        spotlight(null);
      } else {
        spotlight(Math.round(slot) % 26, 1600);
      }
    });

    canvas.addEventListener("pointermove", (event) => {
      const { radius, slot } = where(event);
      if (drag) {
        drag.turned = wrap(drag.turned + nearest(slot - drag.slot));
        drag.slot = slot;
        // A shift of 0 would change nothing, so the wheel skips over it.
        const key = Math.round(drag.turned) % 26 || (drag.turned > 13 ? 25 : 1);
        onTurn(drag.id, key);
        bands.find((band) => band.id === drag.id)?.goal.fill(drag.turned);
        wake();
      } else if (event.pointerType === "mouse") {
        const { hub: middle } = layout(size);
        canvas.classList.toggle("can-turn", radius < size / 2 && Boolean(ringToTurn(radius)));
        if (radius < size / 2 && radius > middle) spotlight(Math.round(slot) % 26, 0);
        else if (glowGoal) spotlight(null);
      }
    });

    function letGo() {
      if (!drag) return;
      const band = bands.find(({ id }) => id === drag.id);
      drag = null;
      canvas.classList.remove("is-turning");
      band?.goal.fill(band.key); // settle on the nearest letter
      wake();
    }
    canvas.addEventListener("pointerup", letGo);
    canvas.addEventListener("pointercancel", letGo);
    canvas.addEventListener("pointerleave", () => { if (!drag && glowGoal) spotlight(null); });

    /* ── Size and font ─────────────────────────────────────────── */

    new ResizeObserver(() => {
      size = canvas.clientWidth;
      canvas.width = canvas.height = Math.round(size * pixels());
      if (size) draw();
      wake();
    }).observe(canvas);
    document.fonts?.load(`700 16px ${FONT}`).then(() => size && draw(), () => {});

    return { show, spotlight };
  }

  /* ── Small still pictures, for the list of rings ─────────────── */

  function drawStill(canvas, ring, size) {
    const scale = pixels();
    canvas.width = canvas.height = size * scale;
    const band = makeBand(0, ring.type);
    const kind = RINGS[ring.type];
    const ends = aim([band], [{ key: ring.key, wiringFor: kind.wiring ? kind.wiring(ring) : null }]);
    band.size = 1;
    band.twist.set(band.goal);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paint(ctx, size, { bands: [band], ends, sealed: 0, spot: 0, glow: 0, bare: true });
  }

  Object.assign(root.ChatCipher, { createWheel, drawStill, hueOf });
})(globalThis);
