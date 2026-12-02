import { randomUUID } from "node:crypto";
import {
  domainError,
  escapeLike,
  nowIso,
  optionalText,
} from "../helpers.js";
import { withTransaction } from "../transactions.js";

const TYPES = new Set(["consultation", "surgery", "vaccination"]);
const STATUSES = new Set([
  "scheduled",
  "in_progress",
  "unavailable",
  "completed",
  "cancelled",
]);
const LIFECYCLE_STATUSES = new Set([
  "in_progress",
  "unavailable",
  "completed",
]);
const STATUS_TRANSITIONS = new Map([
  ["scheduled", new Set(["in_progress", "unavailable"])],
  ["in_progress", new Set(["completed"])],
  ["unavailable", new Set()],
  ["completed", new Set()],
  ["cancelled", new Set()],
]);
const STATUS_LABELS = {
  scheduled: "Agendada",
  in_progress: "Iniciada",
  unavailable: "Indisponível",
  completed: "Concluída",
  cancelled: "Cancelada",
};

function mapAppointmentRow(row) {
  return {
    id: row.id,
    animalId: row.animal_id,
    animalName: row.animal_name,
    animalSpecies: row.animal_species,
    tutorId: row.tutor_id,
    tutorName: row.tutor_name,
    veterinarianId: row.veterinarian_id,
    veterinarianName: row.veterinarian_name,
    type: row.type,
    scheduledAt: row.scheduled_at,
    endsAt: row.ends_at,
    durationMinutes: row.duration_minutes,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeSchedule(scheduledAt, durationMinutes) {
  const start = new Date(scheduledAt);
  const duration = Number(durationMinutes);

  if (Number.isNaN(start.getTime())) {
    throw domainError("INVALID_SCHEDULE", "Data e horário inválidos.");
  }

  if (!Number.isInteger(duration) || duration < 15 || duration > 480) {
    throw domainError(
      "INVALID_DURATION",
      "A duração deve estar entre 15 e 480 minutos.",
    );
  }

  return {
    scheduledAt: start.toISOString(),
    durationMinutes: duration,
    endsAt: new Date(start.getTime() + duration * 60_000).toISOString(),
  };
}

function notificationContent(eventType, appointment, statusLabel = "") {
  const eventTitles = {
    appointment_created: "Novo agendamento",
    appointment_updated: "Agendamento alterado",
    appointment_cancelled: "Agendamento cancelado",
  };
  const appointmentTypes = {
    consultation: "consulta",
    surgery: "operação",
    vaccination: "vacinação",
  };

  return {
    title: `${eventTitles[eventType]}: ${appointment.animal_name}`,
    description:
      `${appointmentTypes[appointment.type]} para ${appointment.animal_name} ` +
      `com ${appointment.veterinarian_name}, tutor ${appointment.tutor_name}, ` +
      `em ${appointment.scheduled_at}.` +
      (statusLabel ? ` Situação: ${statusLabel}.` : ""),
  };
}

export function createAppointmentsRepository(connection) {
  const selectAppointmentById = connection.prepare(
    `SELECT ap.*,
            a.name AS animal_name,
            a.species AS animal_species,
            t.id AS tutor_id,
            t.name AS tutor_name,
            u.name AS veterinarian_name
     FROM appointments ap
     INNER JOIN animals a ON a.id = ap.animal_id
     INNER JOIN tutors t ON t.id = a.tutor_id
     INNER JOIN users u ON u.id = ap.veterinarian_id
     WHERE ap.id = ?`,
  );
  const selectAnimal = connection.prepare(
    `SELECT a.id, t.is_active AS tutor_is_active
     FROM animals a
     INNER JOIN tutors t ON t.id = a.tutor_id
     WHERE a.id = ? AND a.is_active = 1`,
  );
  const selectVeterinarian = connection.prepare(
    `SELECT u.id, u.name, u.email
     FROM users u
     INNER JOIN user_roles ur ON ur.user_id = u.id
     INNER JOIN roles r ON r.id = ur.role_id
     WHERE u.id = ? AND u.is_active = 1 AND r.slug = 'veterinario'`,
  );
  const selectConflict = connection.prepare(
    `SELECT id
     FROM appointments
     WHERE veterinarian_id = ?
       AND status != 'cancelled'
       AND id != ?
       AND scheduled_at < ?
       AND ends_at > ?
     LIMIT 1`,
  );
  const selectNotificationRecipients = connection.prepare(
    `SELECT DISTINCT u.id
     FROM users u
     INNER JOIN user_roles ur ON ur.user_id = u.id
     INNER JOIN role_permissions rp ON rp.role_id = ur.role_id
     INNER JOIN permissions p ON p.id = rp.permission_id
     WHERE u.is_active = 1 AND p.code = ?`,
  );
  const insertNotification = connection.prepare(
    `INSERT INTO notifications
       (id, user_id, event_type, appointment_id, title, description,
        created_at, read_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
  );

  function getAppointmentById(id) {
    const row = selectAppointmentById.get(id);
    return row ? mapAppointmentRow(row) : null;
  }

  function assertReferences(
    animalId,
    veterinarianId,
    { allowInactiveTutor = false } = {},
  ) {
    const animal = selectAnimal.get(animalId);
    if (!animal) {
      throw domainError("ANIMAL_NOT_FOUND", "Animal não encontrado.");
    }

    if (!animal.tutor_is_active && !allowInactiveTutor) {
      throw domainError(
        "TUTOR_INACTIVE",
        "Não é possível agendar atendimento para um pet cujo tutor está inativo.",
      );
    }

    if (!selectVeterinarian.get(veterinarianId)) {
      throw domainError(
        "VETERINARIAN_NOT_FOUND",
        "Veterinário não encontrado ou inativo.",
      );
    }
  }

  function assertNoConflict({
    id = "",
    veterinarianId,
    scheduledAt,
    endsAt,
    status,
  }) {
    if (status === "cancelled") {
      return;
    }

    if (
      selectConflict.get(veterinarianId, id, endsAt, scheduledAt)
    ) {
      throw domainError(
        "APPOINTMENT_CONFLICT",
        "Já existe um agendamento para este veterinário nesse horário.",
      );
    }
  }

  function notifyAppointment(
    eventType,
    appointment,
    createdAt,
    statusLabel = "",
  ) {
    const content = notificationContent(
      eventType,
      appointment,
      statusLabel,
    );

    for (const recipient of selectNotificationRecipients.all(
      "notifications.manage",
    )) {
      insertNotification.run(
        randomUUID(),
        recipient.id,
        eventType,
        appointment.id,
        content.title,
        content.description,
        createdAt,
      );
    }
  }

  return {
    listVeterinarians() {
      return connection
        .prepare(
          `SELECT DISTINCT u.id, u.name, u.email
           FROM users u
           INNER JOIN user_roles ur ON ur.user_id = u.id
           INNER JOIN roles r ON r.id = ur.role_id
           WHERE u.is_active = 1 AND r.slug = 'veterinario'
           ORDER BY u.name COLLATE NOCASE ASC`,
        )
        .all();
    },

    listAppointments({ q = "", type = "", status = "", veterinarianId = "" } = {}) {
      const conditions = [];
      const parameters = [];
      const search = String(q ?? "").trim();

      if (search) {
        const term = `%${escapeLike(search)}%`;
        conditions.push(
          `(a.name LIKE ? ESCAPE '\\' OR t.name LIKE ? ESCAPE '\\')`,
        );
        parameters.push(term, term);
      }

      if (type) {
        conditions.push("ap.type = ?");
        parameters.push(type);
      }

      if (status) {
        conditions.push("ap.status = ?");
        parameters.push(status);
      }

      if (veterinarianId) {
        conditions.push("ap.veterinarian_id = ?");
        parameters.push(veterinarianId);
      }

      const where = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";
      const rows = connection
        .prepare(
          `SELECT ap.*,
                  a.name AS animal_name,
                  a.species AS animal_species,
                  t.id AS tutor_id,
                  t.name AS tutor_name,
                  u.name AS veterinarian_name
           FROM appointments ap
           INNER JOIN animals a ON a.id = ap.animal_id
           INNER JOIN tutors t ON t.id = a.tutor_id
           INNER JOIN users u ON u.id = ap.veterinarian_id
           ${where}
           ORDER BY ap.scheduled_at ASC`,
        )
        .all(...parameters);

      return rows.map(mapAppointmentRow);
    },

    getAppointmentById,

    createAppointment({
      animalId,
      veterinarianId,
      type,
      scheduledAt,
      durationMinutes,
      notes = null,
      createdBy = null,
    }) {
      if (!TYPES.has(type)) {
        throw domainError("INVALID_TYPE", "Tipo de agendamento inválido.");
      }

      assertReferences(animalId, veterinarianId);
      const schedule = normalizeSchedule(scheduledAt, durationMinutes);
      const id = randomUUID();
      const timestamp = nowIso();

      withTransaction(connection, () => {
        assertNoConflict({
          veterinarianId,
          scheduledAt: schedule.scheduledAt,
          endsAt: schedule.endsAt,
          status: "scheduled",
        });

        connection
          .prepare(
            `INSERT INTO appointments
               (id, animal_id, veterinarian_id, type, scheduled_at, ends_at,
                duration_minutes, status, notes, created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?)`,
          )
          .run(
            id,
            animalId,
            veterinarianId,
            type,
            schedule.scheduledAt,
            schedule.endsAt,
            schedule.durationMinutes,
            optionalText(notes),
            createdBy,
            timestamp,
            timestamp,
          );

        notifyAppointment(
          "appointment_created",
          selectAppointmentById.get(id),
          timestamp,
        );
      });

      return getAppointmentById(id);
    },

    updateAppointment(
      id,
      {
        animalId,
        veterinarianId,
        type,
        scheduledAt,
        durationMinutes,
        status = "scheduled",
        notes = null,
      },
    ) {
      const existing = selectAppointmentById.get(id);

      if (!existing) {
        throw domainError("APPOINTMENT_NOT_FOUND", "Agendamento não encontrado.");
      }

      if (!TYPES.has(type)) {
        throw domainError("INVALID_TYPE", "Tipo de agendamento inválido.");
      }

      if (!STATUSES.has(status)) {
        throw domainError("INVALID_STATUS", "Situação do agendamento inválida.");
      }

      assertReferences(animalId, veterinarianId, {
        allowInactiveTutor: existing.animal_id === animalId,
      });
      const schedule = normalizeSchedule(scheduledAt, durationMinutes);
      const normalizedNotes = optionalText(notes);
      const timestamp = nowIso();

      withTransaction(connection, () => {
        const current = selectAppointmentById.get(id);

        if (!current) {
          throw domainError(
            "APPOINTMENT_NOT_FOUND",
            "Agendamento não encontrado.",
          );
        }

        const hasEffectiveChanges =
          current.animal_id !== animalId ||
          current.veterinarian_id !== veterinarianId ||
          current.type !== type ||
          current.scheduled_at !== schedule.scheduledAt ||
          Number(current.duration_minutes) !== schedule.durationMinutes ||
          current.status !== status ||
          current.notes !== normalizedNotes;

        assertNoConflict({
          id,
          veterinarianId,
          scheduledAt: schedule.scheduledAt,
          endsAt: schedule.endsAt,
          status,
        });

        connection
          .prepare(
            `UPDATE appointments
             SET animal_id = ?, veterinarian_id = ?, type = ?, scheduled_at = ?,
                 ends_at = ?, duration_minutes = ?, status = ?, notes = ?, updated_at = ?
             WHERE id = ?`,
          )
          .run(
            animalId,
            veterinarianId,
            type,
            schedule.scheduledAt,
            schedule.endsAt,
            schedule.durationMinutes,
            status,
            normalizedNotes,
            timestamp,
            id,
          );

        if (hasEffectiveChanges) {
          const eventType =
            status === "cancelled" && current.status !== "cancelled"
              ? "appointment_cancelled"
              : "appointment_updated";
          notifyAppointment(
            eventType,
            selectAppointmentById.get(id),
            timestamp,
          );
        }
      });

      return getAppointmentById(id);
    },

    updateAppointmentStatus(
      id,
      status,
      { actorId = null, isAdmin = false } = {},
    ) {
      const normalizedStatus =
        typeof status === "string" ? status.trim() : "";

      if (!LIFECYCLE_STATUSES.has(normalizedStatus)) {
        throw domainError(
          "INVALID_STATUS",
          "Situação inválida para o ciclo de vida da consulta.",
        );
      }

      const existing = selectAppointmentById.get(id);

      if (!existing) {
        throw domainError(
          "APPOINTMENT_NOT_FOUND",
          "Agendamento não encontrado.",
        );
      }

      if (!isAdmin && existing.veterinarian_id !== actorId) {
        throw domainError(
          "FORBIDDEN_APPOINTMENT_TRANSITION",
          "Somente o veterinário responsável pode alterar a situação desta consulta.",
        );
      }

      if (existing.status === normalizedStatus) {
        return getAppointmentById(id);
      }

      const allowed = STATUS_TRANSITIONS.get(existing.status) ?? new Set();

      if (!allowed.has(normalizedStatus)) {
        throw domainError(
          "INVALID_STATUS_TRANSITION",
          `Não é possível alterar a situação de "${STATUS_LABELS[existing.status]}" para "${STATUS_LABELS[normalizedStatus]}".`,
        );
      }

      const timestamp = nowIso();

      withTransaction(connection, () => {
        const current = selectAppointmentById.get(id);

        if (!current) {
          throw domainError(
            "APPOINTMENT_NOT_FOUND",
            "Agendamento não encontrado.",
          );
        }

        if (!isAdmin && current.veterinarian_id !== actorId) {
          throw domainError(
            "FORBIDDEN_APPOINTMENT_TRANSITION",
            "Somente o veterinário responsável pode alterar a situação desta consulta.",
          );
        }

        if (current.status === normalizedStatus) {
          return;
        }

        const currentAllowed =
          STATUS_TRANSITIONS.get(current.status) ?? new Set();

        if (!currentAllowed.has(normalizedStatus)) {
          throw domainError(
            "INVALID_STATUS_TRANSITION",
            `Não é possível alterar a situação de "${STATUS_LABELS[current.status]}" para "${STATUS_LABELS[normalizedStatus]}".`,
          );
        }

        connection
          .prepare(
            "UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?",
          )
          .run(normalizedStatus, timestamp, id);

        notifyAppointment(
          "appointment_updated",
          selectAppointmentById.get(id),
          timestamp,
          STATUS_LABELS[normalizedStatus],
        );
      });

      return getAppointmentById(id);
    },

    cancelAppointment(id) {
      const existing = selectAppointmentById.get(id);

      if (!existing) {
        throw domainError("APPOINTMENT_NOT_FOUND", "Agendamento não encontrado.");
      }

      const timestamp = nowIso();

      withTransaction(connection, () => {
        const current = selectAppointmentById.get(id);

        if (!current) {
          throw domainError("APPOINTMENT_NOT_FOUND", "Agendamento não encontrado.");
        }

        connection
          .prepare(
            "UPDATE appointments SET status = 'cancelled', updated_at = ? WHERE id = ?",
          )
          .run(timestamp, id);

        if (current.status !== "cancelled") {
          notifyAppointment(
            "appointment_cancelled",
            selectAppointmentById.get(id),
            timestamp,
          );
        }
      });

      return getAppointmentById(id);
    },
  };
}
