import { defineConfig, type Options } from "tsup";

const shared: Options = {
  format: ["esm"],
  dts: true,
  sourcemap: true,
  target: "es2022",
  outDir: "dist",
  external: ["react", "react-dom", "zod", "drizzle-orm"],
};

/**
 * The React build imports core from the package's own `./core` entry rather
 * than bundling a second copy of it.
 */
const coreAsPackage = {
  name: "core-as-package",
  setup(build: { onResolve: (options: { filter: RegExp }, callback: () => { path: string; external: boolean }) => void }) {
    build.onResolve({ filter: /^\.\.\/core(\/.*)?$/ }, () => ({
      path: "@wmgx/data-table/core",
      external: true,
    }));
  },
};

export default defineConfig([
  // Runs anywhere: the query contract, planning and in-memory filtering.
  {
    ...shared,
    entry: {
      "core/index": "src/core/index.ts",
      "server/prisma": "src/server/prisma.ts",
      "server/drizzle": "src/server/drizzle.ts",
    },
    clean: true,
  },
  // The React table. Marked as client code for React Server Components.
  {
    ...shared,
    entry: { "react/index": "src/react/index.ts" },
    banner: { js: '"use client";' },
    esbuildPlugins: [coreAsPackage],
  },
]);
