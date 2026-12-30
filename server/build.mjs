import { cpSync, readFileSync, writeFileSync } from "node:fs";
cpSync("docs", "dist", { recursive: true });
for (let file of ["index", "app"]) {
  const path = "dist/" + file + ".html";
  let html = readFileSync(path, "utf8").replace(/<html\b/, '<html data-cloud="on"');
  if (file === "index") html = html.replace("</body>", '<script src="./google.js"></script></body>');
  writeFileSync(path, html);
}
cpSync("server/google.js", "dist/google.js");
