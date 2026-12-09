import { startServer } from "../src/server.mjs";

const port = Number(process.env.PORT ?? 4173);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("PORT must be an integer between 0 and 65535.");

const server = await startServer({ demo: true, port });
const address = server.address();
console.log(`Open http://127.0.0.1:${address.port} and choose “Open sample workspace”.`);
console.log("The sample project is synthetic and is stored in a local Relate workspace.");

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
