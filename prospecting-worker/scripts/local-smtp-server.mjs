import net from "node:net";

export function startLocalSmtp({ port = 2525, user = "hello@causq.com", pass = "test-app-password", failAuth = false } = {}) {
  const received = [];
  const server = net.createServer((socket) => {
    let buffer = "";
    let dataMode = false;
    let data = "";
    let authed = false;
    let awaiting = null;
    socket.write("220 local.test ESMTP\r\n");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      while (buffer.includes("\n")) {
        const idx = buffer.indexOf("\n");
        const line = buffer.slice(0, idx).replace(/\r$/, "");
        buffer = buffer.slice(idx + 1);
        if (dataMode) {
          if (line === ".") {
            received.push(data);
            dataMode = false;
            data = "";
            socket.write("250 queued\r\n");
          } else {
            data += `${line.startsWith("..") ? line.slice(1) : line}\n`;
          }
          continue;
        }
        const upper = line.toUpperCase();
        if (awaiting === "user") {
          awaiting = "pass";
          socket.write("334 UGFzc3dvcmQ6\r\n");
          continue;
        }
        if (awaiting === "pass") {
          awaiting = null;
          const password = Buffer.from(line, "base64").toString("utf8");
          if (!failAuth && password === pass) {
            authed = true;
            socket.write("235 authenticated\r\n");
          } else {
            socket.write("535 Authentication Failed\r\n");
          }
          continue;
        }
        if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
          socket.write("250-local.test greets you\r\n250-AUTH LOGIN\r\n250 OK\r\n");
        } else if (upper === "AUTH LOGIN") {
          awaiting = "user";
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (upper.startsWith("MAIL FROM:")) {
          socket.write(authed ? "250 OK\r\n" : "530 auth required\r\n");
        } else if (upper.startsWith("RCPT TO:")) {
          socket.write("250 OK\r\n");
        } else if (upper === "DATA") {
          dataMode = true;
          socket.write("354 end with .\r\n");
        } else if (upper === "QUIT") {
          socket.write("221 bye\r\n");
          socket.end();
        } else {
          socket.write("250 OK\r\n");
        }
      }
    });
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve({ server, received }));
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.SMTP_PORT || 2525);
  startLocalSmtp({ port }).then(() => {
    console.log(`local SMTP listening on 127.0.0.1:${port}`);
  });
}
