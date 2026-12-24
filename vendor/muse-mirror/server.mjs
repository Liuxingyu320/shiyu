import { createHash, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket, WebSocketServer } from "ws";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const MAX_FRAME_BYTES = 12 * 1024 * 1024;
const SESSION_PATTERN = /^[A-Za-z0-9_-]{4,64}$/;

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function hashSecret(secret) {
  return createHash("sha256").update(secret).digest();
}

function secretsMatch(expected, candidate) {
  const actual = hashSecret(candidate);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function sendJson(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(payload));
  }
}

function parseHello(data) {
  let payload;
  try {
    payload = JSON.parse(data.toString());
  } catch {
    throw new Error("The first message must be valid JSON.");
  }

  if (payload.type !== "hello" || !["device", "viewer"].includes(payload.role)) {
    throw new Error("A device or viewer hello message is required.");
  }
  if (!SESSION_PATTERN.test(payload.sessionId ?? "")) {
    throw new Error("Session IDs must be 4-64 letters, numbers, underscores, or dashes.");
  }
  if (typeof payload.secret !== "string" || payload.secret.length < 16) {
    throw new Error("Session secrets must contain at least 16 characters.");
  }
  return payload;
}

function serveStatic(request, response) {
  const rawPath = new URL(request.url, "http://localhost").pathname;
  const requestedPath = rawPath === "/" ? "/index.html" : rawPath;
  const safePath = normalize(requestedPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const absolutePath = join(ROOT, safePath);

  if (!absolutePath.startsWith(ROOT) || !existsSync(absolutePath) || statSync(absolutePath).isDirectory()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "cache-control": "no-store",
    "content-security-policy": "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' blob:; style-src 'self'",
    "content-type": MIME_TYPES[extname(absolutePath)] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
  });
  createReadStream(absolutePath).pipe(response);
}

export function createMirrorServer() {
  const sessions = new Map();
  const server = createHttpServer(serveStatic);
  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES });

  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    if (pathname !== "/ws") {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (webSocket) => {
      sockets.emit("connection", webSocket, request);
    });
  });

  sockets.on("connection", (socket) => {
    socket.isAlive = true;
    socket.context = null;
    socket.on("pong", () => {
      socket.isAlive = true;
    });
    socket.on("error", (error) => {
      console.error(`WebSocket error: ${error.message}`);
    });

    const helloTimer = setTimeout(() => {
      sendJson(socket, { type: "error", message: "Connection hello timed out." });
      socket.close(1008, "Hello timeout");
    }, 5_000);

    socket.on("message", (data, isBinary) => {
      if (!socket.context) {
        if (isBinary) {
          socket.close(1008, "Hello required");
          return;
        }
        try {
          const hello = parseHello(data);
          clearTimeout(helloTimer);
          const existing = sessions.get(hello.sessionId);

          if (hello.role === "device") {
            if (existing?.secretHash && !secretsMatch(existing.secretHash, hello.secret)) {
              sendJson(socket, { type: "error", message: "That session ID is already protected by another secret." });
              socket.close(1008, "Authentication failed");
              return;
            }
            if (existing?.device?.readyState === WebSocket.OPEN) {
              sendJson(existing.device, { type: "status", message: "A newer device connection replaced this one." });
              existing.device.close(1000, "Replaced");
            }
            const session = existing ?? { viewers: new Set() };
            session.secretHash = hashSecret(hello.secret);
            session.device = socket;
            session.deviceName = String(hello.deviceName ?? "Android device").slice(0, 80);
            sessions.set(hello.sessionId, session);
            socket.context = { role: "device", sessionId: hello.sessionId };
            sendJson(socket, { type: "hello-ack", role: "device" });
            for (const viewer of session.viewers) {
              sendJson(viewer, { type: "device-status", online: true, deviceName: session.deviceName });
            }
            return;
          }

          const viewerSession = existing ?? {
            viewers: new Set(),
            secretHash: hashSecret(hello.secret),
            device: null,
            deviceName: null,
          };
          if (existing?.secretHash && !secretsMatch(existing.secretHash, hello.secret)) {
            sendJson(socket, { type: "error", message: "Unknown session or incorrect secret." });
            socket.close(1008, "Authentication failed");
            return;
          }
          if (!existing) sessions.set(hello.sessionId, viewerSession);
          viewerSession.viewers.add(socket);
          socket.context = { role: "viewer", sessionId: hello.sessionId };
          sendJson(socket, {
            type: "hello-ack",
            role: "viewer",
            online: viewerSession.device?.readyState === WebSocket.OPEN,
            deviceName: viewerSession.deviceName,
          });
        } catch (error) {
          clearTimeout(helloTimer);
          sendJson(socket, { type: "error", message: error.message });
          socket.close(1008, "Invalid hello");
        }
        return;
      }

      const session = sessions.get(socket.context.sessionId);
      if (!session) return;

      if (socket.context.role === "device") {
        if (isBinary) {
          for (const viewer of session.viewers) {
            if (viewer.readyState === WebSocket.OPEN) viewer.send(data, { binary: true });
          }
        } else {
          try {
            const message = JSON.parse(data.toString());
            if (!["status", "control-blocked", "error"].includes(message.type)) return;
            for (const viewer of session.viewers) sendJson(viewer, message);
          } catch {
            sendJson(socket, { type: "error", message: "Invalid device status message." });
          }
        }
        return;
      }

      if (isBinary) {
        sendJson(socket, { type: "error", message: "Viewers cannot send binary messages." });
        return;
      }
      let command;
      try {
        command = JSON.parse(data.toString());
      } catch {
        sendJson(socket, { type: "error", message: "Invalid viewer command." });
        return;
      }
      const validTap = command.type === "tap"
        && Number.isFinite(command.x) && command.x >= 0 && command.x <= 1
        && Number.isFinite(command.y) && command.y >= 0 && command.y <= 1;
      const validSwipe = command.type === "swipe"
        && [command.x1, command.y1, command.x2, command.y2].every(
          (value) => Number.isFinite(value) && value >= 0 && value <= 1,
        )
        && Number.isFinite(command.duration) && command.duration >= 50 && command.duration <= 5_000;
      const validText = command.type === "text"
        && typeof command.text === "string" && command.text.length > 0 && command.text.length <= 500;
      const validGlobalAction = command.type === "global-action"
        && ["back", "home", "recents"].includes(command.action);
      if (!validTap && !validSwipe && !validText && !validGlobalAction) {
        sendJson(socket, { type: "error", message: "Unsupported viewer command." });
        return;
      }
      if (session.device?.readyState === WebSocket.OPEN) {
        session.device.send(JSON.stringify(command));
      } else {
        sendJson(socket, { type: "device-status", online: false });
      }
    });

    socket.on("close", () => {
      clearTimeout(helloTimer);
      if (!socket.context) return;
      const session = sessions.get(socket.context.sessionId);
      if (!session) return;
      if (socket.context.role === "viewer") {
        session.viewers.delete(socket);
      } else if (session.device === socket) {
        session.device = null;
        for (const viewer of session.viewers) sendJson(viewer, { type: "device-status", online: false });
      }
      if (!session.device && session.viewers.size === 0) sessions.delete(socket.context.sessionId);
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, 30_000);
  heartbeat.unref();

  server.on("close", () => {
    clearInterval(heartbeat);
    sockets.close();
  });

  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number.parseInt(process.env.PORT ?? "8787", 10);
  const host = process.env.HOST ?? "127.0.0.1";
  const server = createMirrorServer();
  server.listen(port, host, () => {
    console.log(`Muse Mirror relay listening on http://${host}:${port}`);
  });
}
