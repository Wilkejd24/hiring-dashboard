import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const platformOnly = {
  paths: [
    { name: "pg", message: "Reach the database through src/platform/db.ts (AD-11)." },
    { name: "resend", message: "Send email through src/platform/email.ts (AD-11)." },
  ],
  patterns: [
    { group: ["drizzle-orm/node-postgres", "drizzle-orm/node-postgres/*"], message: "Reach the database through src/platform/db.ts (AD-11)." },
  ],
};

// Pages reach data only through the data access layer (AD-4).
const pagesThroughAccess = {
  ...platformOnly,
  paths: [
    ...platformOnly.paths,
    { name: "@/src/platform/db", message: "Pages reach data through src/access/ or src/identity/ (AD-4)." },
    { name: "@/src/core/schema", message: "Pages reach data through src/access/ or src/identity/ (AD-4)." },
  ],
};

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "_bmad/**", "_bmad-output/**", "next-env.d.ts", "cloudflare-env.d.ts", "playwright-report/**", "test-results/**"],
  },
  {
    files: ["app/**", "src/**", "middleware.ts"],
    ignores: ["src/platform/**"],
    rules: { "no-restricted-imports": ["error", platformOnly] },
  },
  {
    files: ["app/**"],
    rules: { "no-restricted-imports": ["error", pagesThroughAccess] },
  },
];

export default config;
