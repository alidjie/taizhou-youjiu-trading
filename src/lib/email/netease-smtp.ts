import tls, { TLSSocket } from "node:tls";
import { createDecipheriv, randomBytes } from "node:crypto";

type MailCredentials = { email: string; password: string };

function decryptCredentials(value: string): MailCredentials {
  const [version, ivText, tagText, encryptedText] = value.split(".");
  if (version !== "v1" || !ivText || !tagText || !encryptedText) throw new Error("邮箱凭据格式无效，请重新绑定邮箱。");
  const rawKey = process.env.CRM_EMAIL_CREDENTIALS_ENCRYPTION_KEY || "";
  const key = /^[a-f0-9]{64}$/i.test(rawKey) ? Buffer.from(rawKey, "hex") : Buffer.from(rawKey, "base64");
  if (key.length !== 32) throw new Error("邮件凭据解密密钥未正确配置。");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  const clear = Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]);
  return JSON.parse(clear.toString("utf8")) as MailCredentials;
}

function openTls(host: string, port: number): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
    const timer = setTimeout(() => { socket.destroy(); reject(new Error("网易SMTP连接超时。")); }, 12000);
    socket.once("secureConnect", () => { clearTimeout(timer); resolve(socket); });
    socket.once("error", error => { clearTimeout(timer); reject(error); });
  });
}

function readResponse(socket: TLSSocket, timeoutMs = 12000): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    const cleanup = () => { clearTimeout(timer); socket.off("data", onData); socket.off("error", onError); socket.off("end", onEnd); };
    const onData = (chunk: Buffer) => {
      data += chunk.toString("utf8");
      if (data.length > 32768) { cleanup(); reject(new Error("网易SMTP响应超出限制。")); return; }
      const lines = data.split(/\r?\n/).filter(Boolean);
      const last = lines[lines.length - 1] || "";
      if (/^\d{3} /.test(last)) { cleanup(); resolve(data); }
    };
    const onError = () => { cleanup(); reject(new Error("网易SMTP连接中断。")); };
    const onEnd = () => { cleanup(); reject(new Error("网易SMTP提前关闭连接。")); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("等待网易SMTP响应超时。")); }, timeoutMs);
    socket.on("data", onData); socket.once("error", onError); socket.once("end", onEnd);
  });
}

function expectCode(response: string, codes: number[], label: string) {
  const match = response.match(/(?:^|\r?\n)(\d{3})[ -]/m);
  const code = match ? Number(match[1]) : 0;
  if (!codes.includes(code)) throw new Error(label + "（SMTP " + (code || "未知") + "）");
}

function encodeHeader(value: string) {
  return "=?UTF-8?B?" + Buffer.from(value, "utf8").toString("base64") + "?=";
}

export async function sendNetEaseEmail(input: {
  encryptedCredentials: string; smtpHost: string; smtpPort: number;
  to: string; subject: string; html: string;
}) {
  const credentials = decryptCredentials(input.encryptedCredentials);
  if (!/^[^@\s]+@[^@\s]+$/.test(input.to) || /[\r\n]/.test(input.to)) throw new Error("收件邮箱格式无效。");
  if (/[\r\n]/.test(input.subject)) throw new Error("邮件主题格式无效。");
  const socket = await openTls(input.smtpHost, input.smtpPort);
  try {
    expectCode(await readResponse(socket), [220], "网易SMTP服务未就绪");
    socket.write("EHLO crm.almcp.com\r\n");
    const hello = await readResponse(socket);
    expectCode(hello, [250], "网易SMTP EHLO协商失败");
    if (/AUTH[^\r\n]*PLAIN/i.test(hello)) {
      socket.write("AUTH PLAIN " + Buffer.from("\0" + credentials.email + "\0" + credentials.password).toString("base64") + "\r\n");
      expectCode(await readResponse(socket), [235], "网易邮箱SMTP身份验证失败");
    } else if (/AUTH[^\r\n]*LOGIN/i.test(hello)) {
      socket.write("AUTH LOGIN\r\n"); expectCode(await readResponse(socket), [334], "SMTP LOGIN认证协商失败");
      socket.write(Buffer.from(credentials.email).toString("base64") + "\r\n"); expectCode(await readResponse(socket), [334], "SMTP用户名认证失败");
      socket.write(Buffer.from(credentials.password).toString("base64") + "\r\n"); expectCode(await readResponse(socket), [235], "网易邮箱SMTP身份验证失败");
    } else throw new Error("网易SMTP服务器未提供支持的认证方式。");
    socket.write("MAIL FROM:<" + credentials.email + ">\r\n");
    expectCode(await readResponse(socket), [250], "网易SMTP拒绝发件地址");
    socket.write("RCPT TO:<" + input.to + ">\r\n");
    expectCode(await readResponse(socket), [250, 251], "网易SMTP拒绝收件地址");
    socket.write("DATA\r\n");
    expectCode(await readResponse(socket), [354], "网易SMTP未接受邮件内容");
    const messageId = "<" + randomBytes(16).toString("hex") + "@almcp.com>";
    const htmlBase64 = Buffer.from(input.html, "utf8").toString("base64").replace(/.{1,76}/g, "$&\r\n");
    const mime = [
      "From: " + credentials.email,
      "To: " + input.to,
      "Subject: " + encodeHeader(input.subject),
      "Date: " + new Date().toUTCString(),
      "Message-ID: " + messageId,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      htmlBase64.replace(/\r\n$/, "")
    ].join("\r\n");
    socket.write(mime + "\r\n.\r\n");
    expectCode(await readResponse(socket), [250], "网易SMTP未确认接收邮件");
    socket.write("QUIT\r\n");
    return { messageId };
  } finally {
    socket.destroy();
  }
}
