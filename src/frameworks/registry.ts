export interface FrameworkDescriptor {
  name: string;
  ecosystems: readonly string[];
  routing: "filesystem" | "config" | "compiled";
  rsc: boolean;
  ssr: boolean;
}

const descriptors: readonly FrameworkDescriptor[] = [
  {
    name: "vite",
    ecosystems: ["react", "vue", "svelte", "solid", "preact"],
    routing: "config",
    rsc: false,
    ssr: true,
  },
  { name: "tanstack-router", ecosystems: ["react"], routing: "config", rsc: false, ssr: true },
  { name: "tanstack-start", ecosystems: ["react"], routing: "filesystem", rsc: true, ssr: true },
  { name: "react-router", ecosystems: ["react"], routing: "filesystem", rsc: false, ssr: true },
  { name: "waku", ecosystems: ["react"], routing: "filesystem", rsc: true, ssr: true },
  { name: "nextjs", ecosystems: ["react"], routing: "filesystem", rsc: true, ssr: true },
  { name: "vue", ecosystems: ["vue"], routing: "config", rsc: false, ssr: true },
  { name: "nuxt", ecosystems: ["vue"], routing: "filesystem", rsc: false, ssr: true },
  { name: "svelte", ecosystems: ["svelte"], routing: "config", rsc: false, ssr: true },
  { name: "sveltekit", ecosystems: ["svelte"], routing: "filesystem", rsc: false, ssr: true },
  { name: "solid", ecosystems: ["solid"], routing: "config", rsc: false, ssr: true },
  { name: "solid-start", ecosystems: ["solid"], routing: "filesystem", rsc: true, ssr: true },
  {
    name: "astro",
    ecosystems: ["astro", "react", "vue", "svelte", "solid"],
    routing: "filesystem",
    rsc: false,
    ssr: true,
  },
  { name: "remix", ecosystems: ["react"], routing: "filesystem", rsc: false, ssr: true },
  { name: "angular", ecosystems: ["angular"], routing: "config", rsc: false, ssr: true },
  { name: "qwik", ecosystems: ["qwik"], routing: "config", rsc: false, ssr: true },
  { name: "qwik-city", ecosystems: ["qwik"], routing: "filesystem", rsc: false, ssr: true },
  { name: "preact", ecosystems: ["preact"], routing: "config", rsc: false, ssr: true },
  { name: "lit", ecosystems: ["lit"], routing: "config", rsc: false, ssr: false },
];

export class FrameworkRegistry {
  private readonly descriptors = new Map(
    descriptors.map((descriptor) => [descriptor.name, descriptor]),
  );

  has(name: string): boolean {
    return this.descriptors.has(name);
  }

  get(name: string): FrameworkDescriptor | undefined {
    return this.descriptors.get(name);
  }

  names(): string[] {
    return [...this.descriptors.keys()];
  }
}
