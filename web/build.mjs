/**
 * Build web/index.html from web/dashboard.html.
 *
 * dashboard.html is the artifact-ready page: it starts with <title>/<meta>/<style>
 * and contains no document wrapper because the artifact publisher supplies the
 * head and body. A browser needs the wrapper, so this script adds doctype,
 * charset and viewport metadata and writes the hostable index.html.
 *
 * Run from anywhere:  node web/build.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";

const sourceUrl = new URL("./dashboard.html", import.meta.url);
const targetUrl = new URL("./index.html", import.meta.url);

const source = readFileSync(sourceUrl, "utf8");
const styleEnd = source.indexOf("</style>");
if (styleEnd === -1) {
  throw new Error("dashboard.html has no closing </style> tag");
}

const cut = styleEnd + "</style>".length;
const head = source.slice(0, cut);
const body = source.slice(cut);

const document = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${head}
</head>
<body>${body}</body>
</html>
`;

writeFileSync(targetUrl, document);
console.log(`Wrote ${targetUrl.pathname}`);
