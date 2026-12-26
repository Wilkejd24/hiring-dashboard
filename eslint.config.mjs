import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const AI_MESSAGE = "Call the Claude API through src/platform/ai.ts (AD-32).";
const anthropicOnly = {
  paths: [{ name: "@anthropic-ai/sdk", message: AI_MESSAGE }],
  patterns: [{ group: ["@anthropic-ai/sdk/*"], message: AI_MESSAGE }],
};

const platformOnly = {
  paths: [
    { name: "pg", message: "Reach the database through src/platform/db.ts (AD-11)." },
    { name: "resend", message: "Send email through src/platform/email.ts (AD-11)." },
    ...anthropicOnly.paths,
  ],
  patterns: [
    ...anthropicOnly.patterns,
    { group: ["drizzle-orm/node-postgres", "drizzle-orm/node-postgres/*"], message: "Reach the database through src/platform/db.ts (AD-11)." },
  ],
};

const PAGES_MESSAGE = "Pages reach data through src/access/ or src/identity/ (AD-4).";

// Pages reach data only through the data access layer (AD-4), by alias or relative path.
const pagesThroughAccess = {
  paths: [...platformOnly.paths, { name: "next/link", message: "Use app/ui/link.tsx: it prefetches only on hover or touch." }],
  patterns: [
    ...platformOnly.patterns,
    { regex: "(^|/)src/platform/db(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/core/(schema|portal-schema)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/hiring/schema(/.*|\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/comms/schema(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/time-off/(schema|queries)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/receipts/(schema|[a-z-]+-schema|accounts|rates|settings)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)src/core/audit(\\.ts)?$", message: "Audit events are written by src/access/ (AD-4)." },
  ],
};

// Dependencies point down (spine): pages -> Access -> Identity, Hiring -> Core -> Platform.
// Core, Identity, Hiring and Platform never import the data access layer.
const ACCESS_MESSAGE =
  "Dependencies point down: src/access/ composes domain modules; they never import it. Expose an operation that takes a transaction instead.";
const notAccess = [
  { group: ["@/src/access", "@/src/access/*"], message: ACCESS_MESSAGE },
  { regex: "^(\\.\\.?/)+(src/)?access(/.*)?$", message: ACCESS_MESSAGE },
];

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "_bmad/**", "_bmad-output/**", "next-env.d.ts", "cloudflare-env.d.ts", "playwright-report/**", "test-results/**", "public/pdfjs/**", "public/sqljs/**"],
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
  {
    // The one module that imports next/link.
    files: ["app/ui/link.tsx"],
    rules: { "no-restricted-imports": ["error", platformOnly] },
  },
  {
    files: ["src/core/**", "src/identity/**", "src/hiring/**", "src/comms/**", "src/records/**", "src/receipts/**", "src/time-off/**"],
    rules: { "no-restricted-imports": ["error", { ...platformOnly, patterns: [...platformOnly.patterns, ...notAccess] }] },
  },
  {
    files: ["src/platform/**"],
    rules: { "no-restricted-imports": ["error", { paths: anthropicOnly.paths, patterns: [...anthropicOnly.patterns, ...notAccess] }] },
  },
  {
    // AD-32: the one module that imports the Anthropic SDK.
    files: ["src/platform/ai.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: notAccess }] },
  },
];

export default config;
