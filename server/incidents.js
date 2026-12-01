import { hasPermission } from "./permissions.js";

export const INCIDENT_CATEGORIES = ["system", "access", "data", "other"];
export const INCIDENT_PRIORITIES = ["low", "medium", "high"];
export const INCIDENT_STATUSES = ["open", "in_progress", "resolved"];

/**
 * Validação do payload de abertura de incidente.
 *
 * @param {Record<string, unknown>} body
 * @param {Function} HttpError
 */
export function parseIncidentInput(body, HttpError) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description =
    typeof body.description === "string" ? body.description.trim() : "";
  const category = body.category;
  const priority = body.priority;

  if (title.length < 3 || title.length > 120) {
    throw new HttpError(
      400,
      "invalid_title",
      "O título deve ter entre 3 e 120 caracteres.",
    );
  }

  if (description.length < 10 || description.length > 2000) {
    throw new HttpError(
      400,
      "invalid_description",
      "A descrição deve ter entre 10 e 2000 caracteres.",
    );
  }

  if (!INCIDENT_CATEGORIES.includes(category)) {
    throw new HttpError(400, "invalid_category", "Categoria inválida.");
  }

  if (!INCIDENT_PRIORITIES.includes(priority)) {
    throw new HttpError(400, "invalid_priority", "Prioridade inválida.");
  }

  return { title, description, category, priority };
}

/**
 * Incidentes: qualquer usuário autenticado abre e acompanha os seus;
 * quem tem `incidents.manage` (administrador) vê todos e altera o andamento.
 */
export function createIncidentsRouter({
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

  function audit(req, authUser, action, resource, metadata) {
    database.recordAudit({
      userId: authUser.id,
      actorEmail: authUser.email,
      action,
      resource,
      result: "success",
      ipAddress: getClientIp(req),
      userAgent: getUserAgent(req),
      metadata,
    });
  }

  return async function handleIncidents(req, res, pathname) {
    if (pathname === "/api/incidents") {
      if (req.method === "GET") {
        const authUser = requirePermission(req, res, "incidents.create");
        const canManage = hasPermission(authUser, "incidents.manage");
        const url = new URL(req.url ?? "/", "http://localhost");
        const status = url.searchParams.get("status") ?? "";

        if (status && !INCIDENT_STATUSES.includes(status)) {
          throw new HttpError(400, "invalid_status", "Situação inválida.");
        }

        return sendJson(res, 200, {
          incidents: database.listIncidents({
            createdBy: canManage ? undefined : authUser.id,
            status: status || undefined,
          }),
          canManage,
        });
      }

      if (req.method === "POST") {
        assertSameOrigin(req);

        const authUser = requirePermission(req, res, "incidents.create");
        const input = parseIncidentInput(await readJsonBody(req), HttpError);
        const incident = database.createIncident({
          ...input,
          createdBy: authUser.id,
        });

        audit(req, authUser, "incidents.create", incident.id, {
          category: input.category,
          priority: input.priority,
        });

        return sendJson(res, 201, { incident });
      }

      throw new HttpError(405, "method_not_allowed", "Método não permitido.");
    }

    const match = pathname.match(/^\/api\/incidents\/([^/]+)$/);

    if (match) {
      if (req.method !== "PATCH") {
        throw new HttpError(405, "method_not_allowed", "Método não permitido.");
      }

      assertSameOrigin(req);

      const authUser = requirePermission(req, res, "incidents.manage");
      let incidentId;

      try {
        incidentId = decodeURIComponent(match[1]);
      } catch {
        throw new HttpError(
          400,
          "invalid_incident_id",
          "Identificador inválido.",
        );
      }

      const body = await readJsonBody(req);

      if (!INCIDENT_STATUSES.includes(body.status)) {
        throw new HttpError(400, "invalid_status", "Situação inválida.");
      }

      const resolutionNote =
        typeof body.resolutionNote === "string"
          ? body.resolutionNote.trim()
          : "";

      if (resolutionNote.length > 2000) {
        throw new HttpError(
          400,
          "invalid_resolution_note",
          "A observação deve ter no máximo 2000 caracteres.",
        );
      }

      let incident;

      try {
        incident = database.updateIncidentStatus(incidentId, {
          status: body.status,
          resolutionNote: resolutionNote || null,
          updatedBy: authUser.id,
        });
      } catch (error) {
        if (error.code === "INCIDENT_NOT_FOUND") {
          throw new HttpError(404, "incident_not_found", error.message);
        }

        throw error;
      }

      audit(req, authUser, "incidents.update_status", incident.id, {
        status: incident.status,
      });

      return sendJson(res, 200, { incident });
    }

    throw new HttpError(404, "not_found", "Recurso não encontrado.");
  };
}
