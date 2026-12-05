/** Compares "1.10.2" style versions. Missing parts count as 0; anything after "-" or "+" is ignored. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => v.split(/[-+]/)[0]!.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** True when this app build is older than the server's minimum and must update before continuing. */
export const mustUpdate = (appVersion: string, minAppVersion: string) => compareVersions(appVersion, minAppVersion) < 0;
