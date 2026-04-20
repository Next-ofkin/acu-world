import http from "http";
import express from "express";
import { Server } from "colyseus";
import { monitor } from "@colyseus/monitor";
import { WorldRoom } from "./rooms/WorldRoom";

const port = 2567;
const app = express();

app.use(express.json());
app.use("/colyseus", monitor());

const server = http.createServer(app);
const gameServer = new Server({ server });

gameServer.define("world_room", WorldRoom);

gameServer.listen(port).then(() => {
  console.log(`🚀 ACU Server running on http://localhost:${port}`);
  console.log(`📊 Monitor: http://localhost:${port}/colyseus`);
});
