// The page on this computer, without virtax, for working on the page itself: node test/page-here.mjs
import { fileURLToPath } from "node:url";
import { serve } from "../studio/server.mjs";
import { address } from "../sample/scenes.mjs";
import { StartAgain } from "./start-again.mjs";

const pickup = await serve({ machines: new StartAgain(), url: address, dir: fileURLToPath(new URL("../out/page", import.meta.url)), port: Number(process.env.PORT ?? 8090) });
console.log(`Pickup is at http://127.0.0.1:${pickup.port}`);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => pickup.close().then(() => process.exit(0)));
await pickup.ready;
