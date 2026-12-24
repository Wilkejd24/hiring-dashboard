// pdf.js draws a PDF receipt's pages in the browser (story 21.2). It is served as static files, loaded only on the
// page that shows a PDF, so it never enters the Worker's server code. Run before `dev` and `build`.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/pdfjs", { recursive: true });
for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) copyFileSync(`node_modules/pdfjs-dist/legacy/build/${file}`, `public/pdfjs/${file}`);

// sql.js opens the old receipt app's database in the browser, on the page that moves it (story 21.6). Served the same way.
mkdirSync("public/sqljs", { recursive: true });
for (const file of ["sql-wasm.js", "sql-wasm.wasm"]) copyFileSync(`node_modules/sql.js/dist/${file}`, `public/sqljs/${file}`);
