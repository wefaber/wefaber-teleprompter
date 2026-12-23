/** Arma la página del iPhone en dist-phone/, que sirve src-tauri/src/phone.rs. */

const root = `${import.meta.dir}/../`;

const result = await Bun.build({
  entrypoints: [`${root}phone/main.ts`],
  outdir: `${root}dist-phone`,
  naming: "app.js",
  target: "browser",
  minify: true,
});
if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}
const phoneCss = await Bun.file(`${root}phone/phone.css`).text();
const phoneHtml = (await Bun.file(`${root}phone/index.html`).text()).replace(
  "/* __PHONE_CSS__ */",
  () => phoneCss,
);
await Bun.write(`${root}dist-phone/index.html`, phoneHtml);
console.log("dist-phone listo");
