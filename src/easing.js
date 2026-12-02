// Easing functions map normalized time t (0..1) to normalized progress (0..1).
// They are what make motion feel heavy, snappy, or springy instead of robotic.
// Reference: Robert Penner's easing equations, and CSS cubic-bezier().

export const easings = {
  linear: (t) => t,

  // Quadratic: good for gravity. Falling objects ease in, rising objects ease out.
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => 1 - (1 - t) * (1 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),

  // Cubic: a stronger "slow in, slow out" (Disney principle #6).
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),

  // Back: overshoots the target, then settles. Snappy, cartoony.
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },

  // from Robert Penner (piecewise quad function)
  easeOutBounce: (t) => {
    const c1 = 7.5625
    const c2 = 2.75
    if (t < 1/c2) { return c1 * t**2 } 
    if (t < 2/c2) { return c1 * (t - 1.5/c2) ** 2 + 0.75}
    if (t < 2.5/c2) { return c1 * (t - 2.25/c2) ** 2 + 0.9375}
    return c1 * (t - 2.625/c2) ** 2 + 0.984375
  },

  // Hold: stay on the previous value until the next keyframe, then jump.
  // This is how stepped / "pose to pose" previews work.
  hold: () => 0,
};

// Same math as CSS cubic-bezier(x1, y1, x2, y2).
// Solves x(t) = input for t with Newton's method, falling back to bisection.
export function cubicBezier(x1, y1, x2, y2) {
  const bez = (t, p1, p2) => {
    const u = 1 - t;
    return 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t;
  };
  const dBez = (t, p1, p2) => {
    const u = 1 - t;
    return 3 * u * u * p1 + 6 * u * t * (p2 - p1) + 3 * t * t * (1 - p2);
  };

  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;

    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = bez(t, x1, x2) - x;
      if (Math.abs(err) < 1e-6) return bez(t, y1, y2);
      const d = dBez(t, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      t = Math.min(1, Math.max(0, t - err / d));
    }

    let lo = 0;
    let hi = 1;
    t = x;
    for (let i = 0; i < 40; i++) {
      const v = bez(t, x1, x2);
      if (Math.abs(v - x) < 1e-6) break;
      if (v < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return bez(t, y1, y2);
  };
}

// A keyframe's `ease` can be a name ("easeInQuad") or a bezier array [x1, y1, x2, y2].
export function resolveEasing(ease) {
  if (Array.isArray(ease) && ease.length === 4) return cubicBezier(...ease);
  return easings[ease] ?? easings.linear;
}

export const easingNames = Object.keys(easings);
