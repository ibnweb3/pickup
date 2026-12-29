// Pickup on virtax: node studio/main.mjs
//   VIRTAX_API, VIRTAX_API_KEY  the cluster (see cluster/up)
//   MACHINE_IMAGE               a machine with your app and a browser in it (see machine/Dockerfile)
//   APP_URL                     where the app answers inside that machine
import { serve } from "./server.mjs";
import { VirtaxMachines } from "./virtax.mjs";

const { MACHINE_IMAGE: image, IMAGE_USER: username, IMAGE_PASSWORD: password, APP_URL: url = "http://127.0.0.1:8080/", OUT: dir = "out", PORT: port } = process.env;
if (!image) throw new Error("MACHINE_IMAGE is not set");
const machines = await VirtaxMachines.open({ project: `page-${Date.now()}`, image, credentials: password && { username, password } });
const pickup = await serve({ machines, url, dir, port: port && Number(port) });
console.log(`Pickup is at http://127.0.0.1:${pickup.port}`);
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => pickup.close().then(() => process.exit(0)));
await pickup.ready;
