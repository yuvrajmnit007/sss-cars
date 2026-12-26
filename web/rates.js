// Fixed local windows in IST, with rolling hour and 24-hour alternatives.
export function estimate(car, start, end) {
  const hour = 3600000,
    offset = 19800000;
  const first = +new Date(start),
    last = +new Date(end);
  if (!(first < last) || last - first > 90 * 24 * hour) return null;
  const best = new Map();
  // Reachable times lie on the pickup's minute grid or a tariff boundary.
  const times = new Set();
  for (const origin of [
    first,
    Math.ceil((first + offset) / hour) * hour - offset,
  ]) {
    for (let t = origin; t < last; t += hour) times.add(t);
  }
  for (const t of [...times].sort((a, b) => b - a)) {
    const local = t + offset,
      h = new Date(local).getUTCHours();
    const day = h >= 8 && h < 20;
    const boundary =
      Math.floor(local / hour) * hour +
      ((day ? 20 : h < 8 ? 8 : 32) - h) * hour -
      offset;
    const choices = [
      ["24 hours", car.price, t + 24 * hour],
      [day ? "Day" : "Night", day ? car.daytime : car.nightly, boundary],
      ["Hour", car.hourly, t + hour],
    ];
    for (const [label, rate, next] of choices) {
      const cost = rate + (next >= last ? 0 : best.get(next).cost);
      if (!best.has(t) || best.get(t).cost > cost)
        best.set(t, { cost, label, rate, next });
    }
  }
  const parts = {};
  for (let t = first; t < last;) {
    const { label, rate, next } = best.get(t);
    parts[label] ??= { label, rate, count: 0 };
    parts[label].count++;
    t = next;
  }
  return { total: best.get(first).cost, parts: Object.values(parts) };
}
