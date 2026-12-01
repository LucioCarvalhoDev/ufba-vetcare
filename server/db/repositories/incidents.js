import { randomUUID } from "node:crypto";
import { domainError, nowIso } from "../helpers.js";

const SELECT_INCIDENTS = `
  SELECT i.*,
         creator.name AS creator_name,
         creator.email AS creator_email,
         resolver.name AS resolver_name
  FROM incidents i
  LEFT JOIN users creator ON creator.id = i.created_by
  LEFT JOIN users resolver ON resolver.id = i.resolved_by`;

function mapIncidentRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    resolutionNote: row.resolution_note,
    createdBy: row.created_by,
    createdByName: row.creator_name,
    createdByEmail: row.creator_email,
    resolvedByName: row.resolver_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };
}

export function createIncidentsRepository(connection) {
  const selectIncidentById = connection.prepare(
    `${SELECT_INCIDENTS} WHERE i.id = ?`,
  );
  const insertIncident = connection.prepare(
    `INSERT INTO incidents
       (id, title, description, category, priority, status, created_by,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
  );

  return {
    listIncidents({ createdBy, status } = {}) {
      const conditions = [];
      const parameters = [];

      if (createdBy) {
        conditions.push("i.created_by = ?");
        parameters.push(createdBy);
      }

      if (status) {
        conditions.push("i.status = ?");
        parameters.push(status);
      }

      const where = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

      return connection
        .prepare(
          `${SELECT_INCIDENTS} ${where}
           ORDER BY i.created_at DESC, i.id ASC`,
        )
        .all(...parameters)
        .map(mapIncidentRow);
    },

    getIncident(id) {
      const row = selectIncidentById.get(id);
      return row ? mapIncidentRow(row) : null;
    },

    createIncident({ title, description, category, priority, createdBy }) {
      const id = randomUUID();
      const timestamp = nowIso();

      insertIncident.run(
        id,
        title,
        description,
        category,
        priority,
        createdBy,
        timestamp,
        timestamp,
      );

      return mapIncidentRow(selectIncidentById.get(id));
    },

    updateIncidentStatus(id, { status, resolutionNote, updatedBy }) {
      if (!selectIncidentById.get(id)) {
        throw domainError("INCIDENT_NOT_FOUND", "Incidente não encontrado.");
      }

      const timestamp = nowIso();
      const isResolved = status === "resolved";

      connection
        .prepare(
          `UPDATE incidents
           SET status = ?, resolution_note = ?, resolved_by = ?,
               resolved_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          status,
          resolutionNote ?? null,
          isResolved ? updatedBy : null,
          isResolved ? timestamp : null,
          timestamp,
          id,
        );

      return mapIncidentRow(selectIncidentById.get(id));
    },
  };
}
