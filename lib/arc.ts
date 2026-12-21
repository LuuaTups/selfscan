/** SVG path for a gauge arc that starts bottom-left (135°) and sweeps clockwise. */
export function arcPath(cx: number, cy: number, r: number, sweepDeg: number) {
  const s = Math.max(0.01, Math.min(270, sweepDeg));
  const p = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M ${p(135)} A ${r} ${r} 0 ${s > 180 ? 1 : 0} 1 ${p(135 + s)}`;
}
