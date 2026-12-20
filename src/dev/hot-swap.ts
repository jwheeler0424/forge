interface Generation<T> {
  value: T;
  activeAcquisitions: number;
}

export class HotSwapRegistry<T> {
  private readonly generations = new Map<string, Generation<T>>();
  private readonly retained = new Map<string, Generation<T>[]>();

  activate(id: string, value: T): T {
    const current = this.generations.get(id);
    const next: Generation<T> = { value, activeAcquisitions: 0 };

    if (current) {
      const retained = this.retained.get(id) ?? [];
      retained.push(current);
      this.retained.set(id, retained);
    }

    this.generations.set(id, next);
    return value;
  }

  acquire(id: string): T | undefined {
    const generation = this.generations.get(id);
    if (!generation) return undefined;
    generation.activeAcquisitions += 1;
    return generation.value;
  }

  release(id: string, value: T | undefined): void {
    if (value === undefined) return;
    const retained = this.retained.get(id);
    if (!retained) return;

    for (const generation of retained) {
      if (generation.value === value) {
        generation.activeAcquisitions = Math.max(0, generation.activeAcquisitions - 1);
      }
    }

    this.retained.set(
      id,
      retained.filter((generation) => generation.activeAcquisitions > 0),
    );
  }

  current(id: string): T | undefined {
    return this.generations.get(id)?.value;
  }

  oldGenerationCount(id: string): number {
    return this.retained.get(id)?.length ?? 0;
  }
}
