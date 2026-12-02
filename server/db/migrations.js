import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const migrationsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "migrations",
);

export function runMigrations(connection) {
  const files = readdirSync(migrationsDir)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();
  let current = Number(
    connection.prepare("PRAGMA user_version").get().user_version,
  );
  const foreignKeysEnabled =
    Number(connection.prepare("PRAGMA foreign_keys").get().foreign_keys) === 1;

  if (foreignKeysEnabled) {
    connection.exec("PRAGMA foreign_keys = OFF;");
  }

  try {
    for (const file of files) {
      const version = Number.parseInt(file.split("_")[0], 10);

      if (!Number.isInteger(version) || version <= current) {
        continue;
      }

      connection.exec("BEGIN IMMEDIATE;");

      try {
        connection.exec(readFileSync(join(migrationsDir, file), "utf8"));

        const violations = connection
          .prepare("PRAGMA foreign_key_check")
          .all();

        if (violations.length > 0) {
          throw new Error(
            `A migração ${file} deixou chaves estrangeiras inválidas.`,
          );
        }

        connection.exec(`PRAGMA user_version = ${version};`);
        connection.exec("COMMIT;");
        current = version;
      } catch (error) {
        connection.exec("ROLLBACK;");
        throw error;
      }
    }
  } finally {
    if (foreignKeysEnabled) {
      connection.exec("PRAGMA foreign_keys = ON;");
    }
  }

  return current;
}
