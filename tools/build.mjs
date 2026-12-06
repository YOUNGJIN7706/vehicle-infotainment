import { build, context } from "esbuild";
import Vue from "unplugin-vue/esbuild";
import { copyFile, constants, rm } from "node:fs/promises";

const watch = process.argv.includes("--watch");
const webOnly = watch || process.argv.includes("--web");
try { await copyFile("scripts/firebase.config.default.js", "scripts/firebase.config.js", constants.COPYFILE_EXCL); }
catch (error) { if (error.code !== "EEXIST") throw error; }

// PJT5 F508: the whole IVI UI is one Vue app made of .vue single-file components.
// One bundle shares Vue, Pinia and the Firebase SDK; Firebase-only stores stay in lazy chunks.
const web = {
    entryPoints: { main: "src/main.js" },
    outdir: "assets/generated", chunkNames: "[name]-[hash]",
    bundle: true, splitting: true, format: "esm", target: "es2022", minify: !watch, sourcemap: watch,
    plugins: [Vue({
        // Asset paths stay relative to index.html (served as-is, not bundled).
        template: { transformAssetUrls: { tags: {} }, compilerOptions: { isCustomElement: (tag) => tag === "model-viewer" } },
    })],
    define: {
        __VUE_OPTIONS_API__: "false",
        __VUE_PROD_DEVTOOLS__: "false",
        __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
        "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production"),
    },
    logLevel: "warning",
};

await rm("assets/generated", { recursive: true, force: true });
if (watch) {
    const ctx = await context(web);
    await ctx.watch();
    console.log("Watching src/ → assets/generated (Ctrl+C to stop).");
} else {
    await build(web);
    if (!webOnly) {
        await build({
            entryPoints: ["functions/index.mjs"], outfile: "functions/dist/index.cjs",
            bundle: true, platform: "node", target: "node22", format: "cjs", packages: "external",
        });
    }
    console.log(webOnly ? "Built the Vue IVI app." : "Built the Vue IVI app and Firebase Functions.");
}
