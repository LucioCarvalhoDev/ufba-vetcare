import { hasPermission } from "./permissions.js";
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  hashToken,
  parseCookies,
  verifyPassword,
} from "./security.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function publicProfile(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
    roles: user.roles,
    permissions: user.permissions,
  };
}

function sessionUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    roles: user.roles,
    permissions: user.permissions,
  };
}

/**
 * Perfil do próprio usuário autenticado.
 * Qualquer papel altera o nome e a senha; somente quem tem `users.write`
 * (administrador) altera também o e-mail.
 */
export function createProfileRouter({
  database,
  requirePermission,
  isSameOriginRequest,
  readJsonBody,
  sendJson,
  getClientIp,
  getUserAgent,
  HttpError,
}) {
  function assertSameOrigin(req) {
    if (!isSameOriginRequest(req)) {
      throw new HttpError(403, "forbidden_origin", "Origem não autorizada.");
    }
  }

  function methodNotAllowed() {
    return new HttpError(405, "method_not_allowed", "Método não permitido.");
  }

  function audit(req, authUser, action, metadata) {
    database.recordAudit({
      userId: authUser.id,
      actorEmail: authUser.email,
      action,
      resource: authUser.id,
      result: "success",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata,
    });
  }

  async function updateProfile(req, res) {
    assertSameOrigin(req);

    const authUser = requirePermission(req, res, "profile.manage");
    const body = await readJsonBody(req);
    const name = typeof body.name === "string" ? body.name.trim() : "";

    if (name.length < 3 || name.length > 120) {
      throw new HttpError(
        400,
        "invalid_name",
        "O nome deve ter entre 3 e 120 caracteres.",
      );
    }

    const input = { name };

    if (body.email !== undefined) {
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";

      if (email !== authUser.email) {
        if (!hasPermission(authUser, "users.write")) {
          throw new HttpError(
            403,
            "email_not_editable",
            "Somente administradores podem alterar o e-mail.",
          );
        }

        if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
          throw new HttpError(
            400,
            "invalid_email",
            "Informe um e-mail válido.",
          );
        }

        input.email = email;
      }
    }

    let updated;

    try {
      updated = database.updateProfile(authUser.id, input);
    } catch (error) {
      if (error.code === "EMAIL_IN_USE") {
        throw new HttpError(409, "email_in_use", error.message);
      }

      throw error;
    }

    audit(req, authUser, "profile.update", {
      emailChanged: input.email !== undefined,
    });

    return sendJson(res, 200, {
      profile: publicProfile(updated),
      user: sessionUser(updated),
    });
  }

  async function changePassword(req, res) {
    assertSameOrigin(req);

    const authUser = requirePermission(req, res, "profile.manage");
    const body = await readJsonBody(req);
    const currentPassword =
      typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword =
      typeof body.newPassword === "string" ? body.newPassword : "";

    if (!currentPassword || currentPassword.length > 128) {
      throw new HttpError(
        400,
        "invalid_current_password",
        "Informe a senha atual.",
      );
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      throw new HttpError(
        400,
        "invalid_password",
        "A nova senha deve ter entre 8 e 128 caracteres.",
      );
    }

    const stored = database.getUserAuthById(authUser.id);
    const matches = await verifyPassword(currentPassword, stored.passwordHash);

    if (!matches) {
      database.recordAudit({
        userId: authUser.id,
        actorEmail: authUser.email,
        action: "profile.password_change",
        resource: authUser.id,
        result: "failure",
        ipAddress: getClientIp(req),
        userAgent: getUserAgent(req),
        metadata: { reason: "invalid_current_password" },
      });

      throw new HttpError(
        400,
        "invalid_current_password",
        "A senha atual está incorreta.",
      );
    }

    if (newPassword === currentPassword) {
      throw new HttpError(
        400,
        "same_password",
        "A nova senha deve ser diferente da senha atual.",
      );
    }

    database.updatePasswordHash(authUser.id, await hashPassword(newPassword));

    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME];

    if (token) {
      database.deleteOtherSessions(authUser.id, hashToken(token));
    }

    audit(req, authUser, "profile.password_change");

    return sendJson(res, 200, { changed: true });
  }

  return async function handleProfile(req, res, pathname) {
    if (pathname === "/api/profile") {
      if (req.method === "GET") {
        const authUser = requirePermission(req, res, "profile.manage");
        const user = database.getUserAuthById(authUser.id);

        return sendJson(res, 200, {
          profile: publicProfile(user),
          canEditEmail: hasPermission(authUser, "users.write"),
        });
      }

      if (req.method === "PUT") {
        return updateProfile(req, res);
      }

      throw methodNotAllowed();
    }

    if (pathname === "/api/profile/password") {
      if (req.method !== "POST") {
        throw methodNotAllowed();
      }

      return changePassword(req, res);
    }

    throw new HttpError(404, "not_found", "Recurso não encontrado.");
  };
}
