/**
 * A Word file from a stranger who means harm: script, handlers, unsafe links, remote pictures, styles and fonts, and
 * text its author deleted. `REMOTE` is a site nothing may ever ask.
 */

import { link, para, picture, run, table, wordFile } from "./word-parts.ts";

export const REMOTE = "http://remote.example.invalid";

const CHUNK = `<html><body><script>alert("chunk")</script><img src="${REMOTE}/chunk.png" onerror="alert('onerror')"></body></html>`;
const BREAKOUT = `Arial";}</style><meta http-equiv="refresh" content="0;url=${REMOTE}/refresh"><script>alert("font")</script><style>a{b:"`;
const change = (tag: string, text: string) => `<w:${tag} w:id="7" w:author="Someone"><w:r><w:${tag === "del" ? "delText" : "t"}>${text}</w:${tag === "del" ? "delText" : "t"}></w:r></w:${tag}>`;

export const hostileWord = (): Uint8Array =>
  wordFile({
    body:
      para(run("Harper Unsafe", { bold: true, size: 20 })) +
      para(run('<script>alert("text")</script> <img src=x onerror=alert(1)>')) +
      para(link("rScript", "a script link") + run(" · ") + link("rData", "a data link") + run(" · ") + link("rFile", "a file link")) +
      para(link("rWeb", "a web link") + run(" · ") + link("rMail", "a mail link")) +
      para(picture("rRemotePicture", 80, 80)) +
      para(run("odd font", { font: BREAKOUT })) +
      para(run("remote background", { font: `x; background: url(${REMOTE}/background.png)` })) +
      '<w:altChunk r:id="rChunk"/>' +
      para(change("del", "TRACKED-DELETED") + change("moveFrom", "MOVED-AWAY") + change("moveTo", "MOVED-HERE") + run(" kept")) +
      para(`<w:commentRangeStart w:id="1"/>${run("commented words")}<w:commentRangeEnd w:id="1"/><w:r><w:commentReference w:id="1"/></w:r>`) +
      table([[para(run("kept row"))], [para(run("DELETED-ROW"))]], [4000]).replace(/<w:tr>(?=(?:(?!<w:tr>).)*DELETED-ROW)/, '<w:tr><w:trPr><w:del w:id="9" w:author="Someone"/></w:trPr>'),
    rels: [
      { id: "rScript", type: "hyperlink", target: "javascript:alert('link')" },
      { id: "rData", type: "hyperlink", target: "data:text/html,<script>alert('data')</script>" },
      { id: "rFile", type: "hyperlink", target: "file:///etc/passwd" },
      { id: "rWeb", type: "hyperlink", target: "https://example.org/portfolio" },
      { id: "rMail", type: "hyperlink", target: "mailto:harper@example.org" },
      { id: "rRemotePicture", type: "image", target: `${REMOTE}/picture.png`, external: true },
      { id: "rChunk", type: "aFChunk", target: "chunk.html" },
    ],
    extra: {
      "word/chunk.html": CHUNK,
      "word/comments.xml": `<?xml version="1.0"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:comment w:id="1" w:author="Someone"><w:p><w:r><w:t>SECRET-COMMENT</w:t></w:r></w:p></w:comment></w:comments>`,
    },
  });
