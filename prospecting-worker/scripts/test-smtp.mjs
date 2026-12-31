import net from "node:net";
import { buildRfc5322, sendSmtpMail, smtpError } from "../src/smtp.js";
import { startLocalSmtp } from "./local-smtp-server.mjs";

function nodeConnect({ hostname, port }) {
  const socket = net.connect({ host: hostname, port });
  const opened = new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("error", reject);
  });
  return {
    opened,
    readable: new ReadableStream({
      start(controller) {
        socket.on("data", (chunk) => controller.enqueue(new Uint8Array(chunk)));
        socket.on("end", () => controller.close());
        socket.on("error", (err) => controller.error(err));
      },
    }),
    writable: new WritableStream({
      write(chunk) {
        return new Promise((resolve, reject) => {
          socket.write(Buffer.from(chunk), (err) => (err ? reject(err) : resolve()));
        });
      },
      close() {
        socket.end();
      },
    }),
    close() {
      socket.end();
    },
  };
}

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const built = buildRfc5322({
  fromEmail: "hello@causq.com",
  fromName: "CausQ",
  toEmail: "prospect@example.com",
  toName: "Prospect",
  subject: "Test",
  text: "Hello\n.starts with a dot",
  html: "<p>Hello</p>",
  unsubscribeUrl: "https://causq.com/api/prospecting/unsubscribe?token=abc",
});
assert(built.raw.includes("From: \"CausQ\" <hello@causq.com>"), "From header");
assert(built.raw.includes("Reply-To: hello@causq.com"), "Reply-To");
assert(built.raw.includes("List-Unsubscribe:"), "List-Unsubscribe");
assert(built.raw.includes("mailto:hello@causq.com?subject=unsubscribe"), "mailto unsubscribe");
assert(built.messageId.endsWith("@causq.com>"), "Message-ID domain");
assert(built.raw.includes("multipart/alternative"), "HTML alternative");

const { server, received } = await startLocalSmtp({ port: 2525 });
try {
  const result = await sendSmtpMail(
    {
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "2525",
      SMTP_SECURE: "off",
      SMTP_USER: "hello@causq.com",
      SMTP_PASSWORD: "test-app-password",
      FROM_EMAIL: "hello@causq.com",
    },
    {
      fromEmail: "hello@causq.com",
      toEmail: "prospect@example.com",
      raw: built.raw,
      messageId: built.messageId,
    },
    nodeConnect
  );
  assert(result.ok && !result.mocked, "send succeeded");
  assert(received.length === 1, "server received one message");
  assert(received[0].includes("..starts with a dot") || received[0].includes(".starts with a dot"), "dot stuffing handled");
  assert(received[0].includes("Subject: Test"), "subject delivered");

  let authFailed = false;
  try {
    await sendSmtpMail(
      {
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: "2525",
        SMTP_SECURE: "off",
        SMTP_USER: "hello@causq.com",
        SMTP_PASSWORD: "wrong",
      },
      { fromEmail: "hello@causq.com", toEmail: "prospect@example.com", raw: built.raw },
      nodeConnect
    );
  } catch (err) {
    authFailed = err.kind === "auth_failed" || /auth_failed/.test(err.message);
  }
  assert(authFailed, "wrong password surfaces auth_failed");

  const mocked = await sendSmtpMail({}, { fromEmail: "hello@causq.com", toEmail: "x@y.z", raw: built.raw }, nodeConnect);
  assert(mocked.mocked, "missing password mocks send");

  const classified = smtpError({ code: 550, text: "550 SMTP access disabled for this plan" }, "MAIL FROM");
  assert(classified.kind === "smtp_access_denied", "plan/SMTP access error classified");

  console.log("SMTP local tests passed");
} finally {
  server.close();
}
