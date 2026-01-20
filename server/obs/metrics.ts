export interface CounterOptions {
  name: string;
  description?: string;
}

class Counter {
  private value = 0;

  constructor(public readonly options: CounterOptions) {}

  inc(by = 1) {
    this.value += by;
  }

  get() {
    return this.value;
  }
}

const counters = new Map<string, Counter>();

export const getCounter = (name: string, description?: string): Counter => {
  if (counters.has(name)) {
    return counters.get(name)!;
  }
  const counter = new Counter({ name, description });
  counters.set(name, counter);
  return counter;
};

export const getMetricsSnapshot = () =>
  Array.from(counters.values()).map((counter) => ({
    name: counter.options.name,
    value: counter.get(),
    description: counter.options.description ?? null,
  }));
