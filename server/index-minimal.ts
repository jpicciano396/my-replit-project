import http    from "http";
import express from "express";
import mount   from "./routes-minimal";

const app    = express();
const server = http.createServer(app);

mount(app, server);

const PORT = parseInt(process.env.PORT || '5000', 10);
server.listen({
  port: PORT,
  host: "0.0.0.0",
}, () => console.log(`HTTP ➜ :${PORT}   WS ➜ ws://localhost:${PORT}/ws`));