export class BenchmarkRecorder {
  private readonly records = new Map<string, number[]>();

  record(name: string, durationMs: number): void {
    const values = this.records.get(name) ?? [];
    values.push(durationMs);
    this.records.set(name, [...values]);
  }

  median(name: string): number | undefined {
    const values = [...(this.records.get(name) ?? [])].sort((left, right) => left - right);
    if (values.length === 0) return undefined;
    const middle = Math.floor(values.length / 2);
    if (values.length % 2 === 1) return values[middle];
    return ((values[middle - 1] ?? 0) + (values[middle] ?? 0)) / 2;
  }

  report(): Record<string, number | undefined> {
    const report: Record<string, number | undefined> = {};
    for (const name of this.records.keys()) report[name] = this.median(name);
    return report;
  }
}
