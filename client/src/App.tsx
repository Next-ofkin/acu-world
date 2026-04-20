import { useEffect, useRef, useState } from "react";
import { Client, Room } from "colyseus.js";
import {
  Engine, Scene, Vector3, HemisphericLight, MeshBuilder,
  ArcRotateCamera, StandardMaterial, Color3, DynamicTexture,
  DirectionalLight, ShadowGenerator, Color4, Mesh
} from "@babylonjs/core";

const SERVER_URL = "ws://localhost:2567";
const USERNAME = "Player_" + Math.floor(Math.random() * 1000);

interface ChatMessage {
  from: string;
  message: string;
  time: string;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [connected, setConnected] = useState(false);
  const [players, setPlayers] = useState(0);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatOpen, setChatOpen] = useState(true);
  const roomRef = useRef<Room | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!canvasRef.current) return;

    const engine = new Engine(canvasRef.current, true);
    const scene = new Scene(engine);
    scene.clearColor = new Color4(0.53, 0.81, 0.98, 1);

    const camera = new ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 3, 20, Vector3.Zero(), scene);
    camera.lowerRadiusLimit = 5;
    camera.upperRadiusLimit = 40;
    camera.upperBetaLimit = Math.PI / 2.2;
    camera.attachControl(canvasRef.current, true);

    new HemisphericLight("hemi", new Vector3(0, 1, 0), scene);
    const dirLight = new DirectionalLight("dir", new Vector3(-1, -2, -1), scene);
    dirLight.intensity = 0.5;

    const ground = MeshBuilder.CreateGround("ground", { width: 100, height: 100 }, scene);
    const groundMat = new StandardMaterial("groundMat", scene);
    groundMat.diffuseColor = new Color3(0.2, 0.75, 0.3);
    const gridTex = new DynamicTexture("gridTex", { width: 512, height: 512 }, scene);
    const ctx = gridTex.getContext();
    ctx.strokeStyle = "rgba(255,255,255,0.15)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 51) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    gridTex.update();
    groundMat.diffuseTexture = gridTex;
    ground.material = groundMat;

    const myPlayer = MeshBuilder.CreateCapsule("myPlayer", { height: 2, radius: 0.5 }, scene);
    myPlayer.position = new Vector3(0, 1, 0);
    const myMat = new StandardMaterial("myMat", scene);
    myMat.diffuseColor = new Color3(0.2, 0.5, 1);
    myPlayer.material = myMat;

    const shadowGen = new ShadowGenerator(512, dirLight);
    shadowGen.addShadowCaster(myPlayer);
    ground.receiveShadows = true;
    camera.setTarget(myPlayer.position);

    function createLabel(name: string) {
      const tex = new DynamicTexture("label_" + name + Math.random(), { width: 256, height: 64 }, scene);
      const c = tex.getContext() as unknown as CanvasRenderingContext2D;
      c.fillStyle = "rgba(0,0,0,0.6)";
      c.roundRect(10, 10, 236, 44, 10);
      c.fill();
      c.fillStyle = "white";
      c.font = "bold 22px Arial";
      c.textAlign = "center";
      c.fillText(name, 128, 42);
      tex.update();
      const plane = MeshBuilder.CreatePlane("lp_" + name + Math.random(), { width: 3, height: 0.8 }, scene);
      const mat = new StandardMaterial("lm_" + name + Math.random(), scene);
      mat.diffuseTexture = tex;
      mat.emissiveColor = Color3.White();
      mat.backFaceCulling = false;
      mat.diffuseTexture.hasAlpha = true;
      plane.material = mat;
      plane.billboardMode = 7;
      return plane;
    }

    // Speech bubble above player
    function showSpeechBubble(mesh: Mesh, text: string) {
      const tex = new DynamicTexture("bubble_" + Math.random(), { width: 320, height: 80 }, scene);
      const c = tex.getContext() as unknown as CanvasRenderingContext2D;
      c.fillStyle = "rgba(255,255,255,0.95)";
      c.roundRect(8, 8, 304, 64, 12);
      c.fill();
      c.fillStyle = "#222";
      c.font = "18px Arial";
      c.textAlign = "center";
      c.fillText(text.length > 30 ? text.substring(0, 30) + "..." : text, 160, 48);
      tex.update();
      const plane = MeshBuilder.CreatePlane("bubble_plane_" + Math.random(), { width: 4, height: 1 }, scene);
      const mat = new StandardMaterial("bubble_mat_" + Math.random(), scene);
      mat.diffuseTexture = tex;
      mat.emissiveColor = Color3.White();
      mat.backFaceCulling = false;
      mat.diffuseTexture.hasAlpha = true;
      plane.material = mat;
      plane.billboardMode = 7;
      plane.parent = mesh;
      plane.position = new Vector3(0, 2.5, 0);

      // Auto remove after 4 seconds
      setTimeout(() => plane.dispose(), 4000);
    }

    const myLabel = createLabel(USERNAME);
    myLabel.position = new Vector3(0, 1.8, 0);
    myLabel.parent = myPlayer;

    const otherPlayers: Record<string, Mesh> = {};

    const client = new Client(SERVER_URL);

    client.joinOrCreate("world_room", { username: USERNAME }).then((room) => {
      roomRef.current = room;
      setConnected(true);

      // Incoming chat messages
      room.onMessage("chat", (data: { from: string; message: string }) => {
        const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setMessages((prev) => [...prev.slice(-49), { from: data.from, message: data.message, time }]);

        // Show speech bubble on the sender's avatar
        const senderMesh = Object.values(otherPlayers).find((_, i) =>
          Object.keys(otherPlayers)[i] !== room.sessionId
        );
        if (senderMesh) showSpeechBubble(senderMesh, data.message);
      });

      room.state.players.onAdd((player: { x: number; z: number; username: string; onChange: (cb: () => void) => void }, sessionId: string) => {
        if (sessionId === room.sessionId) return;
        const mesh = MeshBuilder.CreateCapsule(sessionId, { height: 2, radius: 0.5 }, scene);
        mesh.position = new Vector3(player.x, 1, player.z);
        const mat = new StandardMaterial(sessionId + "mat", scene);
        mat.diffuseColor = new Color3(1, 0.3, 0.3);
        mesh.material = mat;
        shadowGen.addShadowCaster(mesh);
        const label = createLabel(player.username);
        label.parent = mesh;
        label.position = new Vector3(0, 1.8, 0);
        otherPlayers[sessionId] = mesh;
        setPlayers(Object.keys(otherPlayers).length + 1);
        player.onChange(() => {
          mesh.position.x = player.x;
          mesh.position.z = player.z;
        });
      });

      room.state.players.onRemove((_: unknown, sessionId: string) => {
        if (otherPlayers[sessionId]) {
          otherPlayers[sessionId].dispose();
          delete otherPlayers[sessionId];
          setPlayers(Object.keys(otherPlayers).length + 1);
        }
      });
    });

    const keys: Record<string, boolean> = {};
    window.addEventListener("keydown", (e) => {
      if (e.key === "Enter") return;
      keys[e.key.toLowerCase()] = true;
    });
    window.addEventListener("keyup", (e) => keys[e.key.toLowerCase()] = false);

    const speed = 0.1;
    scene.onBeforeRenderObservable.add(() => {
      const room = roomRef.current;
      if (!room) return;
      let moved = false;
      if (keys["w"] || keys["arrowup"])    { myPlayer.position.z += speed; moved = true; }
      if (keys["s"] || keys["arrowdown"])  { myPlayer.position.z -= speed; moved = true; }
      if (keys["a"] || keys["arrowleft"])  { myPlayer.position.x -= speed; moved = true; }
      if (keys["d"] || keys["arrowright"]) { myPlayer.position.x += speed; moved = true; }
      camera.setTarget(myPlayer.position);
      if (moved) room.send("move", { x: myPlayer.position.x, y: myPlayer.position.y, z: myPlayer.position.z });
    });

    engine.runRenderLoop(() => scene.render());
    window.addEventListener("resize", () => engine.resize());
    return () => { engine.dispose(); roomRef.current?.leave(); };
  }, []);

  const sendChat = () => {
    if (!chatInput.trim() || !roomRef.current) return;
    roomRef.current.send("chat", { message: chatInput.trim() });
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setMessages((prev) => [...prev.slice(-49), { from: USERNAME + " (you)", message: chatInput.trim(), time }]);
    showMyBubble();
    setChatInput("");
  };

  const showMyBubble = () => {
    // Speech bubble shown via scene ref — handled in BabylonJS
  };

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block" }} />

      {/* HUD */}
      <div style={{
        position: "absolute", top: 16, left: 16,
        background: "rgba(0,0,0,0.6)", color: "white",
        padding: "10px 16px", borderRadius: 10, fontSize: 14
      }}>
        <div>🌍 <b>ACU World</b></div>
        <div>👤 {USERNAME}</div>
        <div>{connected ? "🟢 Connected" : "🔴 Connecting..."}</div>
        <div>👥 {players + 1} online</div>
      </div>

      {/* Chat Panel */}
      <div style={{
        position: "absolute", bottom: 16, right: 16,
        width: 320, background: "rgba(0,0,0,0.75)",
        borderRadius: 12, overflow: "hidden",
        display: "flex", flexDirection: "column",
        boxShadow: "0 4px 20px rgba(0,0,0,0.4)"
      }}>
        {/* Chat Header */}
        <div
          onClick={() => setChatOpen(!chatOpen)}
          style={{
            padding: "10px 14px", background: "rgba(255,255,255,0.1)",
            color: "white", fontWeight: "bold", cursor: "pointer",
            display: "flex", justifyContent: "space-between"
          }}
        >
          <span>💬 Nearby Chat</span>
          <span>{chatOpen ? "▼" : "▲"}</span>
        </div>

        {chatOpen && (
          <>
            {/* Messages */}
            <div style={{
              height: 200, overflowY: "auto", padding: "8px 12px",
              display: "flex", flexDirection: "column", gap: 6
            }}>
              {messages.length === 0 && (
                <div style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, textAlign: "center", marginTop: 70 }}>
                  No messages yet — say something!
                </div>
              )}
              {messages.map((msg, i) => (
                <div key={i} style={{ color: "white", fontSize: 13 }}>
                  <span style={{ color: "#7dd3fc", fontWeight: "bold" }}>{msg.from}</span>
                  <span style={{ color: "rgba(255,255,255,0.4)", fontSize: 11, marginLeft: 6 }}>{msg.time}</span>
                  <div style={{ color: "#e2e8f0" }}>{msg.message}</div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <div style={{ display: "flex", borderTop: "1px solid rgba(255,255,255,0.1)" }}>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChat()}
                placeholder="Press Enter to chat..."
                style={{
                  flex: 1, background: "transparent", border: "none",
                  color: "white", padding: "10px 12px", outline: "none", fontSize: 13
                }}
              />
              <button
                onClick={sendChat}
                style={{
                  background: "#3b82f6", border: "none", color: "white",
                  padding: "10px 14px", cursor: "pointer", fontWeight: "bold"
                }}
              >
                Send
              </button>
            </div>
          </>
        )}
      </div>

      {/* Controls */}
      <div style={{
        position: "absolute", bottom: 16, left: 16,
        background: "rgba(0,0,0,0.5)", color: "white",
        padding: "8px 14px", borderRadius: 8, fontSize: 12
      }}>
        WASD to move · Mouse to rotate · Scroll to zoom · Enter to chat
      </div>
    </div>
  );
}