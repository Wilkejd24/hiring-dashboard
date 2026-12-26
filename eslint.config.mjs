import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const AI_MESSAGE = "Call the Claude API through data/platform/ai.ts (AD-32).";
const anthropicOnly = {
  paths: [{ name: "@anthropic-ai/sdk", message: AI_MESSAGE }],
  patterns: [{ group: ["@anthropic-ai/sdk/*"], message: AI_MESSAGE }],
};

const platformOnly = {
  paths: [
    { name: "pg", message: "Reach the database through data/platform/db.ts (AD-11)." },
    { name: "resend", message: "Send email through data/platform/email.ts (AD-11)." },
    ...anthropicOnly.paths,
  ],
  patterns: [
    ...anthropicOnly.patterns,
    { group: ["drizzle-orm/node-postgres", "drizzle-orm/node-postgres/*"], message: "Reach the database through data/platform/db.ts (AD-11)." },
  ],
};

const PAGES_MESSAGE = "Pages reach data through data/access/ or data/identity/ (AD-4).";

// Pages reach data only through the data access layer (AD-4), by alias or relative path.
const pagesThroughAccess = {
  paths: [...platformOnly.paths, { name: "next/link", message: "Use components/controls/link.tsx: it prefetches only on hover or touch." }],
  patterns: [
    ...platformOnly.patterns,
    { regex: "(^|/)data/platform/db(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/core/(schema|portal-schema)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/hiring/schema(/.*|\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/comms/schema(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/communications/([a-z-]+-)?schema(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/time-off/(schema|queries)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/receipts/(schema|[a-z-]+-schema|accounts|rates|settings)(\\.ts)?$", message: PAGES_MESSAGE },
    { regex: "(^|/)data/core/audit(\\.ts)?$", message: "Audit events are written by data/access/ (AD-4)." },
  ],
};

// Dependencies point down (spine): pages -> Access -> Identity, Hiring -> Core -> Platform.
// Core, Identity, Hiring and Platform never import the data access layer.
const ACCESS_MESSAGE =
  "Dependencies point down: data/access/ composes domain modules; they never import it. Expose an operation that takes a transaction instead.";
const notAccess = [
  { group: ["@/data/access", "@/data/access/*"], message: ACCESS_MESSAGE },
  { regex: "^(\\.\\.?/)+(data/)?access(/.*)?$", message: ACCESS_MESSAGE },
];

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "_bmad/**", ".claude/**", "_bmad-output/**", "next-env.d.ts", "cloudflare-env.d.ts", "playwright-report/**", "test-results/**", "public/pdfjs/**", "public/sqljs/**"],
  },
  {
    files: ["app/**", "components/**", "data/**", "middleware.ts"],
    ignores: ["data/platform/**"],
    rules: { "no-restricted-imports": ["error", platformOnly] },
  },
  {
    files: ["app/**", "components/**"],
    rules: { "no-restricted-imports": ["error", pagesThroughAccess] },
  },
  {
    // The one module that imports next/link.
    files: ["components/controls/link.tsx"],
    rules: { "no-restricted-imports": ["error", platformOnly] },
  },
  {
    files: ["data/core/**", "data/identity/**", "data/hiring/**", "data/comms/**", "data/records/**", "data/receipts/**", "data/time-off/**"],
    rules: { "no-restricted-imports": ["error", { ...platformOnly, patterns: [...platformOnly.patterns, ...notAccess] }] },
  },
  {
    files: ["data/platform/**"],
    rules: { "no-restricted-imports": ["error", { paths: anthropicOnly.paths, patterns: [...anthropicOnly.patterns, ...notAccess] }] },
  },
  {
    // AD-32: the one module that imports the Anthropic SDK.
    files: ["data/platform/ai.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: notAccess }] },
  },
];

export default config;
