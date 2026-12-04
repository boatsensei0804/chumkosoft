import { parentTiles, renderFlexMascots, renderRichMenu } from "./render-line-rich-menu.mjs";

await renderRichMenu("./line-parent-menu.json", "rich-menu-leave.png", parentTiles);
await renderFlexMascots();
