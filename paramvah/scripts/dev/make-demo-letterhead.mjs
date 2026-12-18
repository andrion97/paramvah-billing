// Generates public/demo/northwind-letterhead.pdf — a fictional sample letterhead for the public demo.
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { writeFileSync } from "node:fs";
const W = 595.28, H = 841.89;
const navy = rgb(0.118, 0.165, 0.227), blue = rgb(0.122, 0.306, 0.612), grey = rgb(0.42, 0.42, 0.46), light = rgb(0.93, 0.95, 0.98);
const doc = await PDFDocument.create();
const page = doc.addPage([W, H]);
const bold = await doc.embedFont(StandardFonts.HelveticaBold);
const reg = await doc.embedFont(StandardFonts.Helvetica);
// top band
page.drawRectangle({ x: 0, y: H - 14, width: W, height: 14, color: navy });
page.drawRectangle({ x: 0, y: H - 14, width: 220, height: 14, color: blue });
// logo mark
page.drawRectangle({ x: 45, y: H - 92, width: 50, height: 50, color: blue });
page.drawText("NB", { x: 55, y: H - 76, size: 22, font: bold, color: rgb(1, 1, 1) });
page.drawText("NORTHWIND", { x: 108, y: H - 66, size: 22, font: bold, color: navy });
page.drawText("B U I L D E R S", { x: 109, y: H - 84, size: 9.5, font: bold, color: blue });
// contact block
const lines = ["42, Lakeview Road, Indiranagar", "Bengaluru 560038, Karnataka", "+91 98765 43210  ·  hello@northwind.example", "northwind.example"];
lines.forEach((t, i) => page.drawText(t, { x: W - 45 - reg.widthOfTextAtSize(t, 8.5), y: H - 50 - i * 12.5, size: 8.5, font: reg, color: grey }));
const g = "GSTIN: 29AAACN1234F1ZT";
page.drawRectangle({ x: W - 45 - bold.widthOfTextAtSize(g, 8.5) - 12, y: H - 116, width: bold.widthOfTextAtSize(g, 8.5) + 12, height: 15, color: blue });
page.drawText(g, { x: W - 45 - bold.widthOfTextAtSize(g, 8.5) - 6, y: H - 111.5, size: 8.5, font: bold, color: rgb(1, 1, 1) });
page.drawLine({ start: { x: 45, y: H - 128 }, end: { x: W - 45, y: H - 128 }, thickness: 0.8, color: navy });
// watermark
page.drawText("NB", { x: W / 2 - 95, y: H / 2 - 60, size: 160, font: bold, color: light });
// footer
page.drawRectangle({ x: 0, y: 0, width: W, height: 26, color: navy });
page.drawRectangle({ x: W - 200, y: 0, width: 200, height: 26, color: blue });
page.drawText("Sample letterhead for the demo · Northwind Builders is a fictional business", { x: 45, y: 10, size: 7.5, font: reg, color: rgb(0.85, 0.87, 0.92) });
page.drawText("SAMPLE", { x: W - 120, y: 9, size: 10, font: bold, color: rgb(1, 1, 1) });
doc.setTitle("Northwind Builders – sample letterhead");
writeFileSync("public/demo/northwind-letterhead.pdf", await doc.save());
console.log("ok");
