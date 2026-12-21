// Builds dist/Curves.html: src/page.html with the bundled src/ui.ts inlined at <!--APP-->.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const result = await build({
  entryPoints: ["src/ui.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  write: false,
  minify: false,
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync("src/page.html", "utf8");
if (!html.includes("<!--APP-->")) throw new Error("src/page.html has no <!--APP--> marker");
mkdirSync("dist", { recursive: true });
writeFileSync("dist/Curves.html", html.replace("<!--APP-->", () => `<script>\n${js}\n</script>`));
console.log("dist/Curves.html written");
