import { Room, Client } from "colyseus";
import { Schema, type, MapSchema } from "@colyseus/schema";

// Single player state
export class Player extends Schema {
  @type("string") id: string = "";
  @type("string") username: string = "";
  @type("number") x: number = 0;
  @type("number") y: number = 0;
  @type("number") z: number = 0;
  @type("string") avatarStyle: string = "male";
  @type("string") status: string = "online";
}

// World state — holds all players
export class WorldState extends Schema {
  @type({ map: Player }) players = new MapSchema<Player>();
}

export class WorldRoom extends Room<WorldState> {
  onCreate() {
    this.setState(new WorldState());
    console.log("🌍 World room created");

    // Listen for player movement
    this.onMessage("move", (client, data) => {
      const player = this.state.players.get(client.sessionId);
      if (player) {
        player.x = data.x;
        player.y = data.y;
        player.z = data.z;
      }
    });

    // Listen for chat messages
    this.onMessage("chat", (client, data) => {
      const player = this.state.players.get(client.sessionId);
      if (!player) return;

      // Broadcast to nearby players only
      this.clients.forEach((otherClient) => {
        const otherPlayer = this.state.players.get(otherClient.sessionId);
        if (!otherPlayer) return;

        const distance = Math.sqrt(
          Math.pow(player.x - otherPlayer.x, 2) +
            Math.pow(player.z - otherPlayer.z, 2),
        );

        // Only send if within 10 units radius
        if (distance <= 10) {
          otherClient.send("chat", {
            from: player.username,
            message: data.message,
          });
        }
      });
    });
  }

  onJoin(client: Client, options: any) {
    const player = new Player();
    player.id = client.sessionId;
    player.username = options.username || "Anonymous";
    player.x = Math.random() * 10;
    player.y = 0;
    player.z = Math.random() * 10;
    player.avatarStyle = options.avatarStyle || "male";

    this.state.players.set(client.sessionId, player);
    console.log(`✅ ${player.username} joined the world`);
  }

  onLeave(client: Client) {
    this.state.players.delete(client.sessionId);
    console.log(`❌ ${client.sessionId} left the world`);
  }
}
