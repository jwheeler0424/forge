export interface ResourceSnapshot {
  heapUsedBytes: number;
  rssBytes: number;
}

export class ResourceBudget {
  snapshot(): ResourceSnapshot {
    const usage = process.memoryUsage();
    return { heapUsedBytes: usage.heapUsed, rssBytes: usage.rss };
  }

  assertHeapGrowthBelow(before: ResourceSnapshot, limitBytes: number): void {
    const after = this.snapshot();
    if (after.heapUsedBytes - before.heapUsedBytes > limitBytes) {
      throw new Error(
        `Heap growth exceeded resource budget: ${after.heapUsedBytes - before.heapUsedBytes} bytes > ${limitBytes} bytes`,
      );
    }
  }
}
