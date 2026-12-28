// A small savings app to film. It keeps things in three places on purpose, because a retake has to bring back all three:
// the balance in SQLite, today's rate only in this process's memory, and the goal only in the browser until it is sent.
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";

export function startApp({ port = 8080, file = "savings.db" } = {}) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS account (name TEXT NOT NULL, goal TEXT);
           CREATE TABLE IF NOT EXISTS deposit (id INTEGER PRIMARY KEY, amount INTEGER NOT NULL)`);
  let rate; // never written down: a restart, or a copy of the database alone, loses it

  const state = () => {
    const account = db.prepare("SELECT name, goal FROM account").get();
    const { balance, deposits } = db.prepare("SELECT coalesce(sum(amount), 0) AS balance, count(*) AS deposits FROM deposit").get();
    return { name: account?.name ?? null, goal: account?.goal ?? null, rate: rate ?? null, balance, deposits };
  };

  const actions = {
    "/api/open": ({ name }) => {
      if (!name?.trim()) return "Type your name first.";
      if (state().name) return "This account is already open.";
      db.prepare("INSERT INTO account (name) VALUES (?)").run(name.trim());
      rate = (randomInt(300, 700) / 100).toFixed(2);
    },
    "/api/deposit": ({ amount }) => {
      if (!Number.isInteger(amount) || amount <= 0) return "Type a whole amount.";
      db.prepare("INSERT INTO deposit (amount) VALUES (?)").run(amount);
    },
    "/api/goal": ({ goal }) => {
      if (!goal?.trim()) return "Type a goal first.";
      if (state().balance < 100) return "Save at least 100 before you set a goal.";
      db.prepare("UPDATE account SET goal = ?").run(goal.trim());
    },
  };

  const page = readFileSync(new URL("./page.html", import.meta.url));
  const server = createServer(async (request, response) => {
    const json = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (request.method === "GET" && request.url === "/") return response.writeHead(200, { "content-type": "text/html" }).end(page);
    if (request.method === "GET" && request.url === "/api/state") return json(200, state());
    const action = request.method === "POST" && actions[request.url];
    if (!action) return json(404, { problem: "Nothing here." });
    try {
      let body = "";
      for await (const part of request) body += part;
      const problem = action(JSON.parse(body));
      return problem ? json(409, { problem }) : json(200, state());
    } catch {
      return json(400, { problem: "That request could not be read." });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () =>
      resolve({ port: server.address().port, close: () => new Promise((done) => { server.close(() => { db.close(); done(); }); server.closeAllConnections(); }) }));
  });
}

if (import.meta.main) {
  const { port } = await startApp({ port: Number(process.env.PORT ?? 8080), file: process.env.DB ?? "savings.db" });
  console.log(`the savings app is on http://127.0.0.1:${port}`);
}
