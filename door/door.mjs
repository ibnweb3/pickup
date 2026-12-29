// Pickup's host service: the one place a filmed machine can reach, for it has no way out. An app that drives machines of its
// own asks for them here. The door learns from the worker which machine is calling, and passes the question to the studio,
// which waits at the same door with the key.
import { createServer } from "node:http";
import { hostServiceRuntime } from "virtax";

const runtime = await hostServiceRuntime();
const { KEY } = process.env;
const asked = []; // questions nobody has fetched yet
const open = new Map(); // question number to the machine's waiting response
let fetching; // the studio's waiting response
let count = 0;

const pass = () => {
  if (!fetching || !asked.length) return;
  fetching.end(JSON.stringify(asked.shift()));
  fetching = undefined;
};
const body = async (request) => { let text = ""; for await (const part of request) text += part; return text; };

createServer(async (request, response) => {
  try {
    const machine = await runtime.whoIs(request.socket.remoteAddress.replace(/^::ffff:/, ""));
    if (machine) {
      const question = { number: ++count, machine: machine.id, ask: await body(request) };
      open.set(question.number, response);
      response.on("close", () => open.delete(question.number));
      asked.push(question);
      return pass();
    }
    if (!KEY || request.headers.authorization !== `Bearer ${KEY}`) return response.writeHead(403).end();
    if (request.method === "POST") {
      const { number, answer } = JSON.parse(await body(request));
      open.get(number)?.end(answer);
      return response.end();
    }
    fetching?.writeHead(204).end();
    fetching = response;
    response.on("close", () => { if (fetching === response) fetching = undefined; });
    pass();
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  }
}).listen(8080, runtime.listen, () => console.log(`the door is at ${runtime.listen}`));
