import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { ArrowUpRight, CalendarDays, ChevronRight, ClipboardCheck, MessageCircle } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";

const width = 2500;
const rowHeight = 843;
const outputDir = new URL("../public/line/", import.meta.url);
const mascotDir = new URL("../public/mascot/dashboard/", import.meta.url);
const fontDir = new URL("../public/fonts/prompt/", import.meta.url);
const icon = (component, size, color) => renderToStaticMarkup(createElement(component, { size, color, strokeWidth: 1.8 }));

export const teacherTiles = [
  [{ art: "staff", color: "#123B62", label: "#FFFFFF", accent: "#BCE6FF" },
   { art: "attendance", color: "#DFF1E8", label: "#194C41", accent: "#316754" },
   { art: "students", color: "#DCEFFD", label: "#123B62", accent: "#14669C" }],
  [{ icon: ClipboardCheck, color: "#FFFFFF", label: "#123B62", accent: "#15649F" },
   { icon: CalendarDays, color: "#FFFFFF", label: "#123B62", accent: "#15649F" },
   { icon: MessageCircle, color: "#FFFFFF", label: "#123B62", accent: "#15649F" }],
];

export const parentTiles = [[
  { art: "attendance", color: "#DCEFFD", label: "#123B62", accent: "#14669C" },
  { art: "communication", color: "#154E73", label: "#FFFFFF", accent: "#C8EBFC" },
  { art: "students", color: "#E5F4ED", label: "#164C42", accent: "#236653" },
]];

function renderText(value, size, color, weight = "Bold") {
  const escaped = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return sharp({ text: {
    text: `<span foreground="${color}">${escaped}</span>`,
    font: `Prompt ${weight} ${size}`,
    fontfile: fileURLToPath(new URL(`Prompt-${weight}.ttf`, fontDir)),
    rgba: true,
  } }).png().toBuffer({ resolveWithObject: true });
}

export async function renderRichMenu(config, filename, styles) {
  const { rows } = JSON.parse(await readFile(new URL(config, import.meta.url), "utf8"));
  const height = rowHeight * rows.length;
  const shapes = [];
  const layers = [];

  for (const [rowIndex, row] of rows.entries()) {
    for (const [column, button] of row.entries()) {
      const style = styles[rowIndex][column];
      const x = Math.floor(column * width / row.length) + 22;
      const y = rowIndex * rowHeight + 22;
      const w = Math.floor((column + 1) * width / row.length) - x - 22;
      const featured = Boolean(style.art);
      const compactArt = featured && row.length > 2;
      const control = button.path ? ArrowUpRight : ChevronRight;

      shapes.push(`<g transform="translate(${x},${y})">
        <rect width="${w}" height="799" rx="85" fill="${style.color}"/>
        ${compactArt
          ? `<circle cx="${w / 2}" cy="294" r="198" fill="${style.accent}" fill-opacity=".21"/>`
          : featured ? `<circle cx="${w - 238}" cy="339" r="214" fill="${style.accent}" fill-opacity=".21"/>
             <path d="M78 232h100" stroke="${style.accent}" stroke-width="14" stroke-linecap="round"/>`
          : `<rect x="72" y="139" width="173" height="173" rx="60" fill="#E8F4FF"/>
             <g transform="translate(116,183)">${icon(style.icon, 85, style.accent)}</g>`}
        <g transform="translate(${w - 160},641)">${icon(control, 79, style.accent)}</g>
      </g>`);

      const title = await renderText(button.label, compactArt ? 89 : featured ? 101 : 94, style.label);
      const titleLeft = compactArt ? x + Math.round((w - title.info.width) / 2) : x + 76;
      if (title.info.width > w - (featured && !compactArt ? 430 : 152)) throw new Error(`Label does not fit: ${button.label}`);
      layers.push({ input: title.data, left: titleLeft, top: y + (compactArt ? 535 : featured ? 320 : 410) });
      if (button.description) {
        const caption = await renderText(button.description, 52, style.caption, "Regular");
        if (caption.info.width > w - 430) throw new Error(`Description does not fit: ${button.description}`);
        layers.push({ input: caption.data, left: titleLeft, top: y + 479 });
      }
      if (style.art) {
        const artSize = compactArt ? 380 : 430;
        const art = await sharp(fileURLToPath(new URL(`${style.art}.webp`, mascotDir)))
          .resize(artSize, artSize, { fit: "inside" }).toBuffer();
        layers.push({ input: art, left: compactArt ? x + Math.round((w - artSize) / 2) : x + w - 463, top: y + (compactArt ? 104 : 133) });
      }
    }
  }

  const canvas = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="#EAF3FC"/>${shapes.join("")}</svg>`);
  await mkdir(outputDir, { recursive: true });
  await sharp(canvas).composite(layers).png({ palette: true, effort: 10 }).toFile(fileURLToPath(new URL(filename, outputDir)));
}

export async function renderFlexMascots() {
  const poses = ["communication", "staff", "students", "attendance", "learning"];
  await mkdir(outputDir, { recursive: true });
  await Promise.all(poses.map((pose) => sharp(fileURLToPath(new URL(`${pose}.webp`, mascotDir)))
    .resize(216, 216, { fit: "inside", withoutEnlargement: true })
    .png({ palette: true })
    .toFile(fileURLToPath(new URL(`mascot-${pose}.png`, outputDir)))));
}
