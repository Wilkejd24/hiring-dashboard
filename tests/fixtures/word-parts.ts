/**
 * The parts of a Word file as Word writes them, for the made-up resumes of the Word preview tests: paragraphs, lists,
 * tables, links, pictures, columns and text boxes. Pure: no Node APIs.
 */

import { buildZip } from "./docx.ts";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const NAMESPACES = [
  `xmlns:w="${W}"`,
  `xmlns:r="${R}"`,
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"',
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
  'xmlns:v="urn:schemas-microsoft-com:vml"',
].join(" ");
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export const escapeXml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type Look = { bold?: boolean; size?: number; color?: string; font?: string };

export function run(text: string, look: Look = {}): string {
  const props = [
    look.font ? `<w:rFonts w:ascii="${escapeXml(look.font)}" w:hAnsi="${escapeXml(look.font)}"/>` : "",
    look.bold ? "<w:b/>" : "",
    look.color ? `<w:color w:val="${look.color}"/>` : "",
    look.size ? `<w:sz w:val="${look.size * 2}"/>` : "",
  ].join("");
  const parts = text.split("\t").map((t) => `<w:t xml:space="preserve">${escapeXml(t)}</w:t>`);
  return `<w:r><w:rPr>${props}</w:rPr>${parts.join("<w:tab/>")}</w:r>`;
}

type Paragraph = { style?: string; list?: boolean; align?: "center" | "right"; rightTab?: number };

export function para(content: string, p: Paragraph = {}): string {
  const props = [
    p.style ? `<w:pStyle w:val="${p.style}"/>` : "",
    p.list ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : "",
    p.rightTab ? `<w:tabs><w:tab w:val="right" w:pos="${p.rightTab}"/></w:tabs>` : "",
    p.align ? `<w:jc w:val="${p.align}"/>` : "",
  ].join("");
  return `<w:p><w:pPr>${props}</w:pPr>${content}</w:p>`;
}

export const heading = (text: string) => para(run(text), { style: "Heading1" });
export const bullet = (text: string) => para(run(text), { list: true });
export const link = (id: string, text: string) => `<w:hyperlink r:id="${id}">${run(text, { color: "1155CC" })}</w:hyperlink>`;

export function table(rows: string[][], widths: number[], borders = true): string {
  const edge = borders ? '<w:top w:val="single" w:sz="4" w:color="999999"/><w:left w:val="single" w:sz="4" w:color="999999"/><w:bottom w:val="single" w:sz="4" w:color="999999"/><w:right w:val="single" w:sz="4" w:color="999999"/><w:insideH w:val="single" w:sz="4" w:color="999999"/><w:insideV w:val="single" w:sz="4" w:color="999999"/>' : "";
  const grid = widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  const body = rows
    .map((cells) => `<w:tr>${cells.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/></w:tcPr>${c || para("")}</w:tc>`).join("")}</w:tr>`)
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${body}</w:tbl>`;
}

const EMU = 9525; // per screen pixel
const graphic = (uri: string, data: string) => `<a:graphic><a:graphicData uri="${uri}">${data}</a:graphicData></a:graphic>`;

export function picture(id: string, width: number, height: number): string {
  const size = `cx="${width * EMU}" cy="${height * EMU}"`;
  const pic = `<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="photo"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"/></pic:spPr></pic:pic>`;
  return `<w:r><w:drawing><wp:inline><wp:extent ${size}/><wp:docPr id="1" name="photo"/>${graphic("http://schemas.openxmlformats.org/drawingml/2006/picture", pic)}</wp:inline></w:drawing></w:r>`;
}

/** A floating text box, as Word saves one: the drawing, with the old VML shape as its fallback. */
export function textBox(content: string, x: number, y: number, width: number, height: number): string {
  const size = `cx="${width * EMU}" cy="${height * EMU}"`;
  const shape = `<wps:wsp><wps:cNvSpPr txBox="1"/><wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"/></wps:spPr><wps:txbx><w:txbxContent>${content}</w:txbxContent></wps:txbx><wps:bodyPr/></wps:wsp>`;
  const drawing = `<w:drawing><wp:anchor behindDoc="0" simplePos="0" relativeHeight="1" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>${x * EMU}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>${y * EMU}</wp:posOffset></wp:positionV><wp:extent ${size}/><wp:wrapNone/><wp:docPr id="2" name="box"/>${graphic("http://schemas.microsoft.com/office/word/2010/wordprocessingShape", shape)}</wp:anchor></w:drawing>`;
  const fallback = `<w:pict><v:shape style="position:absolute;margin-left:${x * 0.75}pt;margin-top:${y * 0.75}pt;width:${width * 0.75}pt;height:${height * 0.75}pt"><v:textbox><w:txbxContent>${content}</w:txbxContent></v:textbox></v:shape></w:pict>`;
  return `<w:r><mc:AlternateContent><mc:Choice Requires="wps">${drawing}</mc:Choice><mc:Fallback>${fallback}</mc:Fallback></mc:AlternateContent></w:r>`;
}

/** A section break after this paragraph: everything before it runs in `count` columns. */
export const columns = (count: number) => `<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/>${PAGE}<w:cols w:num="${count}" w:space="500"/></w:sectPr></w:pPr></w:p>`;

const PAGE = '<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/>';

export type Rel = { id: string; type: "hyperlink" | "image" | "aFChunk"; target: string; external?: boolean };

export type WordFile = {
  body: string;
  rels?: Rel[];
  media?: Record<string, Uint8Array>;
  font?: string;
  /** The last section's columns. */
  cols?: number;
  extra?: Record<string, string>;
};

const style = (id: string, name: string, run: string, para = "") =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${para}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;

export function wordFile({ body, rels = [], media = {}, font = "Calibri", cols = 1, extra = {} }: WordFile): Uint8Array {
  const types = ["xml:application/xml", "rels:application/vnd.openxmlformats-package.relationships+xml", "png:image/png"]
    .map((t) => `<Default Extension="${t.split(":")[0]}" ContentType="${t.split(":")[1]}"/>`)
    .join("");
  const part = (name: string, kind: string) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml"/>`;
  const rel = (r: Rel) => `<Relationship Id="${r.id}" Type="${R}/${r.type}" Target="${escapeXml(r.target)}"${r.external || r.type === "hyperlink" ? ' TargetMode="External"' : ""}/>`;
  const relationships = (list: string) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`;
  const own = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
  return buildZip({
    "[Content_Types].xml": `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${types}${part("document", "document.main")}${part("styles", "styles")}${part("numbering", "numbering")}</Types>`,
    "_rels/.rels": relationships(own("rId1", "officeDocument", "word/document.xml")),
    "word/_rels/document.xml.rels": relationships(own("rStyles", "styles", "styles.xml") + own("rNumbering", "numbering", "numbering.xml") + rels.map(rel).join("")),
    "word/document.xml": `${HEAD}<w:document ${NAMESPACES}><w:body>${body}<w:sectPr>${cols > 1 ? '<w:type w:val="continuous"/>' : ""}${PAGE}<w:cols w:num="${cols}" w:space="500"/></w:sectPr></w:body></w:document>`,
    "word/styles.xml": `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${escapeXml(font)}" w:hAnsi="${escapeXml(font)}"/><w:sz w:val="21"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="252" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Title", "Title", '<w:b/><w:color w:val="1F3864"/><w:sz w:val="48"/>', '<w:spacing w:after="40"/>')}${style("Heading1", "heading 1", '<w:b/><w:color w:val="1F3864"/><w:sz w:val="26"/>', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:color="1F3864" w:space="1"/></w:pBdr><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="0"/>')}</w:styles>`,
    "word/numbering.xml": `${HEAD}<w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="270"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
    ...Object.fromEntries(Object.entries(media).map(([name, bytes]) => [`word/media/${name}`, bytes])),
    ...extra,
  });
}
