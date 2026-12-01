import { randomBytes } from "node:crypto";
import { assertPasswordStrength, hashToken } from "./security.js";

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const REQUEST_LIMIT = 5;
const CONFIRM_LIMIT = 10;
const RESET_MESSAGE =
  "Se houver uma conta ativa com esse e-mail, enviaremos um link para redefinir a senha.";

function isValidEmail(email) {
  return (
    email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function getPublicOrigin(value) {
  if (typeof value !== "string" || !value.trim()) {
    return null;
  }

  try {
    const url = new URL(value);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (url.protocol === "http:" &&
        !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

function readRetryAfter(attempts, key, limit) {
  const entry = attempts.get(key);
  if (!entry || entry.resetAt <= Date.now()) {
    attempts.delete(key);
    return 0;
  }

  if (entry.count < limit) {
    return 0;
  }

  return Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000));
}

function recordAttempt(attempts, key) {
  const now = Date.now();

  if (attempts.size >= 500) {
    for (const [attemptKey, entry] of attempts) {
      if (entry.resetAt <= now) {
        attempts.delete(attemptKey);
      }
    }
  }

  const current = attempts.get(key);

  if (!current || current.resetAt <= now) {
    attempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  current.count += 1;
}

/**
 * @param {{
 *   database: object,
 *   sendPasswordResetEmail?: (message: { email: string, name: string, resetUrl: string }) => Promise<void>,
 *   publicBaseUrl?: string,
 *   isSameOriginRequest: Function,
 *   readJsonBody: Function,
 *   sendJson: Function,
 *   getClientIp: Function,
 *   getUserAgent: Function,
 *   HttpError: Function,
 * }} context
 */
export function createPasswordResetsRouter({
  database,
  sendPasswordResetEmail,
  publicBaseUrl,
  isSameOriginRequest,
  readJsonBody,
  sendJson,
  getClientIp,
  getUserAgent,
  HttpError,
}) {
  const requestAttempts = new Map();
  const confirmAttempts = new Map();
  const publicOrigin = getPublicOrigin(publicBaseUrl);

  function checkRequestLimit(req, res, attempts, limit) {
    const key = getClientIp(req);
    const retryAfter = readRetryAfter(attempts, key, limit);
    if (retryAfter > 0) {
      res.setHeader("Retry-After", String(retryAfter));
      throw new HttpError(
        429,
        "too_many_requests",
        "Muitas tentativas. Tente novamente mais tarde.",
      );
    }

    recordAttempt(attempts, key);
  }

  return async function handlePasswordResets(req, res, pathname) {
    if (
      pathname !== "/api/auth/password-reset/request" &&
      pathname !== "/api/auth/password-reset/confirm"
    ) {
      throw new HttpError(404, "not_found", "Rota não encontrada.");
    }

    if (req.method !== "POST") {
      throw new HttpError(
        405,
        "method_not_allowed",
        "Método não permitido.",
      );
    }

    if (!isSameOriginRequest(req)) {
      throw new HttpError(403, "forbidden_origin", "Origem não autorizada.");
    }

    if (pathname.endsWith("/request")) {
      if (!sendPasswordResetEmail || !publicOrigin) {
        throw new HttpError(
          503,
          "password_reset_unavailable",
          "A recuperação de senha está temporariamente indisponível.",
        );
      }

      checkRequestLimit(req, res, requestAttempts, REQUEST_LIMIT);
      const body = await readJsonBody(req);
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

      if (!isValidEmail(email)) {
        return sendJson(res, 202, { message: RESET_MESSAGE });
      }

      const token = randomBytes(32).toString("base64url");
      const tokenHash = hashToken(token);
      const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
      const user = database.createPasswordResetToken({
        email,
        tokenHash,
        expiresAt,
      });

      if (user) {
        const resetUrl = new URL("/", publicOrigin);
        resetUrl.hash = new URLSearchParams({ reset_token: token }).toString();

        try {
          await sendPasswordResetEmail({
            email: user.email,
            name: user.name,
            resetUrl: resetUrl.toString(),
          });
        } catch (error) {
          database.deletePasswordResetToken(tokenHash);
          console.error(
            "[auth] Falha ao enviar e-mail de redefinição de senha.",
            typeof error?.status === "number"
              ? `Resend HTTP ${error.status}.`
              : "Falha de comunicação com o provedor de e-mail.",
          );
        }
      }

      return sendJson(res, 202, { message: RESET_MESSAGE });
    }

    checkRequestLimit(req, res, confirmAttempts, CONFIRM_LIMIT);
    const body = await readJsonBody(req);
    const token = typeof body.token === "string" ? body.token : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new HttpError(
        400,
        "invalid_reset_token",
        "O link de redefinição é inválido ou expirou.",
      );
    }

    try {
      assertPasswordStrength(password);
    } catch (error) {
      throw new HttpError(
        400,
        "invalid_password",
        error instanceof Error ? error.message : "Senha inválida.",
      );
    }

    const resetUser = await database.resetPasswordWithToken({
      tokenHash: hashToken(token),
      password,
    });

    if (!resetUser) {
      throw new HttpError(
        400,
        "invalid_reset_token",
        "O link de redefinição é inválido ou expirou.",
      );
    }

    database.recordAudit({
      userId: resetUser.userId,
      actorEmail: resetUser.email,
      action: "auth.password_reset",
      resource: resetUser.userId,
      result: "success",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
    });

    return sendJson(res, 200, {
      message: "Senha redefinida com sucesso. Entre com sua nova senha.",
    });
  };
}
