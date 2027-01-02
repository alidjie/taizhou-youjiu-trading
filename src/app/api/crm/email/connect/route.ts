import { randomBytes, createCipheriv } from "node:crypto";
import tls, { TLSSocket } from "node:tls";
import { NextRequest, NextResponse } from "next/server";
import { serviceFetch, verifyCrmActor } from "@/lib/track-order/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type MailProtocol = "imap" | "pop3";
type ProbeResult = { protocol: MailProtocol; host: string; port: number };

function encryptCredentials(email: string, password: string) {
  const rawKey = process.env.CRM_EMAIL_CREDENTIALS_ENCRYPTION_KEY || "";
  let key: Buffer;
  try {
    key = /^[a-f0-9]{64}$/i.test(rawKey) ? Buffer.from(rawKey, "hex") : Buffer.from(rawKey, "base64");
  } catch {
    throw new Error("CRM_EMAIL_CREDENTIALS_ENCRYPTION_KEY must be a 32-byte base64 or 64-character hex key.");
  }
  if (key.length !== 32) throw new Error("CRM_EMAIL_CREDENTIALS_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ email, password }), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

function openTls(host: string, port: number): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error("连接超时"));
    }, 10000);
    socket.once("secureConnect", () => { clearTimeout(timer); resolve(socket); });
    socket.once("error", error => { clearTimeout(timer); reject(error); });
  });
}

function readUntil(socket: TLSSocket, pattern: RegExp, timeoutMs = 9000): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    const cleanup = () => {
      clearTimeout(timer);
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("end", onEnd);
    };
    const onData = (chunk: Buffer) => {
      data += chunk.toString("utf8");
      if (pattern.test(data)) { cleanup(); resolve(data); }
      else if (data.length > 32768) { cleanup(); reject(new Error("邮件服务器响应超出限制")); }
    };
    const onError = () => { cleanup(); reject(new Error("邮件服务器连接中断")); };
    const onEnd = () => { cleanup(); reject(new Error("邮件服务器提前关闭连接")); };
    const timer = setTimeout(() => { cleanup(); reject(new Error("等待邮件服务器响应超时")); }, timeoutMs);
    socket.on("data", onData);
    socket.once("error", onError);
    socket.once("end", onEnd);
  });
}

async function smtpVerify(email: string, password: string) {
  const host = "smtp.ym.163.com";
  let lastError: Error = new Error("SMTP连接失败");
  for (const port of [465, 994]) {
    let socket: TLSSocket | null = null;
    try {
      socket = await openTls(host, port);
      const greeting = await readUntil(socket, /\r?\n$/);
      if (!/^220[ -]/m.test(greeting)) throw new Error("SMTP服务未返回有效欢迎响应");
      socket.write("EHLO crm.almcp.com\r\n");
      const hello = await readUntil(socket, /250 [^\r\n]*\r?\n$/m);
      if (!/^250[ -]/m.test(hello)) throw new Error("SMTP EHLO协商失败");
      if (/AUTH[^\r\n]*PLAIN/i.test(hello)) {
        socket.write("AUTH PLAIN " + Buffer.from("\0" + email + "\0" + password).toString("base64") + "\r\n");
        const auth = await readUntil(socket, /\d{3}[ -][^\r\n]*\r?\n$/m);
        if (!/^235[ -]/m.test(auth)) throw new Error("SMTP账号授权失败，请检查客户端授权码及SMTP权限");
      } else if (/AUTH[^\r\n]*LOGIN/i.test(hello)) {
        socket.write("AUTH LOGIN\r\n");
        const userPrompt = await readUntil(socket, /334[^\r\n]*\r?\n$/m);
        if (!/^334/m.test(userPrompt)) throw new Error("SMTP LOGIN认证协商失败");
        socket.write(Buffer.from(email).toString("base64") + "\r\n");
        await readUntil(socket, /334[^\r\n]*\r?\n$/m);
        socket.write(Buffer.from(password).toString("base64") + "\r\n");
        const auth = await readUntil(socket, /\d{3}[ -][^\r\n]*\r?\n$/m);
        if (!/^235[ -]/m.test(auth)) throw new Error("SMTP账号授权失败，请检查客户端授权码及SMTP权限");
      } else {
        throw new Error("SMTP服务器未提供支持的客户端认证方式");
      }
      socket.write("QUIT\r\n");
      return { host, port };
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("SMTP连接失败");
    } finally {
      socket?.destroy();
    }
  }
  throw lastError;
}
async function imapVerify(email: string, password: string): Promise<ProbeResult> {
  const host = "imap.ym.163.com";
  const port = 993;
  const socket = await openTls(host, port);
  const quote = (value: string) => '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  try {
    const greeting = await readUntil(socket, /\r?\n$/);
    if (!/^\* OK/m.test(greeting)) throw new Error("IMAP服务未返回有效欢迎响应");
    socket.write("a001 CAPABILITY\r\n");
    const capability = await readUntil(socket, /a001 (OK|NO|BAD)[^\r\n]*\r?\n/i);
    if (/a001 (NO|BAD)/i.test(capability)) throw new Error("IMAP能力协商失败");
    socket.write("a002 LOGIN " + quote(email) + " " + quote(password) + "\r\n");
    const login = await readUntil(socket, /a002 (OK|NO|BAD)[^\r\n]*\r?\n/i);
    if (!/a002 OK/i.test(login)) throw new Error("IMAP账号授权失败，请检查客户端授权码及IMAP权限");
    socket.write("a003 SELECT INBOX\r\n");
    const selected = await readUntil(socket, /a003 (OK|NO|BAD)[^\r\n]*\r?\n/i);
    if (!/a003 OK/i.test(selected)) throw new Error("IMAP登录成功，但无法读取收件箱");
    socket.write("a004 LOGOUT\r\n");
    return { protocol: "imap", host, port };
  } finally {
    socket.destroy();
  }
}

async function pop3Verify(email: string, password: string): Promise<ProbeResult> {
  const host = "pop.ym.163.com";
  const port = 995;
  const socket = await openTls(host, port);
  try {
    const greeting = await readUntil(socket, /\r?\n$/);
    if (!/^\+OK/i.test(greeting)) throw new Error("POP3服务未返回有效欢迎响应");
    socket.write("USER " + email + "\r\n");
    const user = await readUntil(socket, /\r?\n$/);
    if (!/^\+OK/i.test(user)) throw new Error("POP3账号验证失败");
    socket.write("PASS " + password.replace(/[\r\n]/g, "") + "\r\n");
    const pass = await readUntil(socket, /\r?\n$/);
    if (!/^\+OK/i.test(pass)) throw new Error("POP3授权失败，请检查客户端授权码及POP3权限");
    socket.write("QUIT\r\n");
    return { protocol: "pop3", host, port };
  } finally {
    socket.destroy();
  }
}


export async function GET(request: NextRequest) {
  try {
    const actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以查看邮箱连接状态。" }, { status: 403 });
    const rows = await serviceFetch<Array<{ email_address: string; inbound_protocol: string; inbound_host: string; inbound_port: number; outbound_host: string; outbound_port: number; connection_status: string; last_verified_at: string | null; last_error: string | null }>>(
      "crm_email_accounts?select=email_address,inbound_protocol,inbound_host,inbound_port,outbound_host,outbound_port,connection_status,last_verified_at,last_error&provider=eq.netease_free&order=updated_at.desc&limit=1"
    );
    return NextResponse.json({ ok: true, account: rows[0] || null });
  } catch {
    return NextResponse.json({ ok: false, error: "登录状态无效。" }, { status: 401 });
  }
}

export async function POST(request: NextRequest) {
  let actor: Awaited<ReturnType<typeof verifyCrmActor>>;
  try {
    actor = await verifyCrmActor(request);
    if (actor.role !== "admin") return NextResponse.json({ ok: false, error: "仅管理员可以绑定企业邮箱。" }, { status: 403 });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown";
    console.error("NetEase mailbox actor verification failed:", reason);
    if (reason === "Forbidden") return NextResponse.json({ ok: false, error: "当前CRM账号有效，但用户资料未激活或不具备管理员权限。请检查CRM用户权限配置。" }, { status: 403 });
    if (reason === "Unauthorized") return NextResponse.json({ ok: false, error: "CRM登录令牌无效或已过期。请退出CRM后重新登录，再尝试绑定邮箱。" }, { status: 401 });
    if (reason.includes("server credentials") || reason.includes("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ ok: false, error: "CRM服务端Supabase密钥未正确配置，请检查Vercel Production环境变量。" }, { status: 503 });
    if (reason.includes("Supabase request failed")) return NextResponse.json({ ok: false, error: "CRM服务端权限校验数据库请求失败，请检查SUPABASE_SERVICE_ROLE_KEY是否有效。" }, { status: 503 });
    return NextResponse.json({ ok: false, error: "CRM身份验证失败：" + reason.slice(0, 180) }, { status: 500 });
  }

  try {
    const body = await request.json() as { email?: string; password?: string };
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 6 || password.length > 512) {
      return NextResponse.json({ ok: false, error: "请输入有效邮箱地址和客户端授权码。" }, { status: 400 });
    }

    // SMTP authentication is verified without issuing MAIL FROM, RCPT TO or DATA.
    const smtp = await smtpVerify(email, password);
    let inbound: ProbeResult;
    let imapFailure = "";
    try {
      inbound = await imapVerify(email, password);
    } catch (error) {
      imapFailure = error instanceof Error ? error.message : "IMAP连接失败";
      inbound = await pop3Verify(email, password);
    }

    const encrypted = encryptCredentials(email, password);
    const rows = await serviceFetch<Array<{ id: string; email_address: string; inbound_protocol: string; connection_status: string; last_verified_at: string }>>(
      "crm_email_accounts?on_conflict=provider,email_address",
      {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=representation" },
        body: JSON.stringify({
          provider: "netease_free", email_address: email,
          inbound_protocol: inbound.protocol, inbound_host: inbound.host, inbound_port: inbound.port,
          outbound_host: smtp.host, outbound_port: smtp.port,
          encrypted_credentials: encrypted, credential_key_version: 1,
          connection_status: "verified", last_verified_at: new Date().toISOString(),
          last_error: null, updated_at: new Date().toISOString(), created_by: actor.user_id
        })
      }
    );
    if (!rows[0]) throw new Error("邮箱验证通过，但账号配置保存失败。");

    return NextResponse.json({
      ok: true,
      message: "邮箱账号授权验证通过。未发送邮件、未读取邮件正文、未同步历史邮件。",
      account: { email_address: email, inbound_protocol: inbound.protocol, inbound_host: inbound.host, inbound_port: inbound.port, outbound_host: smtp.host, outbound_port: smtp.port, connection_status: "verified", last_verified_at: rows[0].last_verified_at },
      imap_fallback_reason: inbound.protocol === "pop3" ? imapFailure : null,
      next_step: "等待下一阶段实施收件同步。"
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "邮箱连接验证失败";
    console.error("NetEase mailbox verification failed:", message);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
