import { randomUUID } from "node:crypto";
import { hashPassword } from "../../security.js";
import { normalizeEmail, nowIso } from "../helpers.js";

export function createPasswordResetsRepository(connection) {
  const selectActiveUserByEmail = connection.prepare(
    `SELECT id, name, email
     FROM users
     WHERE email = ? COLLATE NOCASE AND is_active = 1`,
  );
  const selectValidToken = connection.prepare(
    `SELECT prt.id, prt.user_id, u.email
     FROM password_reset_tokens prt
     INNER JOIN users u ON u.id = prt.user_id
     WHERE prt.token_hash = ?
       AND prt.used_at IS NULL
       AND prt.expires_at > ?
       AND u.is_active = 1`,
  );
  const deleteTokensByUser = connection.prepare(
    "DELETE FROM password_reset_tokens WHERE user_id = ?",
  );
  const insertToken = connection.prepare(
    `INSERT INTO password_reset_tokens
       (id, user_id, token_hash, created_at, expires_at, used_at)
     VALUES (?, ?, ?, ?, ?, NULL)`,
  );

  return {
    createPasswordResetToken({ email, tokenHash, expiresAt }) {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail) {
        return null;
      }

      connection.exec("BEGIN IMMEDIATE;");
      try {
        const user = selectActiveUserByEmail.get(normalizedEmail);
        if (!user) {
          connection.exec("COMMIT;");
          return null;
        }

        deleteTokensByUser.run(user.id);
        insertToken.run(
          randomUUID(),
          user.id,
          tokenHash,
          nowIso(),
          expiresAt,
        );
        connection.exec("COMMIT;");

        return { id: user.id, name: user.name, email: user.email };
      } catch (error) {
        connection.exec("ROLLBACK;");
        throw error;
      }
    },

    async resetPasswordWithToken({ tokenHash, password }) {
      const currentTime = nowIso();
      const validToken = selectValidToken.get(tokenHash, currentTime);
      if (!validToken) {
        return false;
      }

      const passwordHash = await hashPassword(password);
      const resetTime = nowIso();

      connection.exec("BEGIN IMMEDIATE;");
      try {
        const currentToken = selectValidToken.get(tokenHash, resetTime);
        if (!currentToken) {
          connection.exec("ROLLBACK;");
          return false;
        }

        connection
          .prepare(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND is_active = 1",
          )
          .run(passwordHash, resetTime, currentToken.user_id);
        connection
          .prepare(
            "UPDATE password_reset_tokens SET used_at = ? WHERE id = ?",
          )
          .run(resetTime, currentToken.id);
        deleteTokensByUser.run(currentToken.user_id);
        connection
          .prepare("DELETE FROM sessions WHERE user_id = ?")
          .run(currentToken.user_id);

        connection.exec("COMMIT;");
        return { userId: currentToken.user_id, email: currentToken.email };
      } catch (error) {
        connection.exec("ROLLBACK;");
        throw error;
      }
    },

    deletePasswordResetToken(tokenHash) {
      connection
        .prepare("DELETE FROM password_reset_tokens WHERE token_hash = ?")
        .run(tokenHash);
    },
  };
}
