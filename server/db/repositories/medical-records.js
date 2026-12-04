import { randomUUID } from "node:crypto";
import { domainError, nowIso } from "../helpers.js";

const TYPES = new Set([
  "evolution",
  "diagnosis",
  "vaccination",
  "prescription",
  "exam",
]);

function mapMedicalRecordRow(row) {
  return {
    id: row.id,
    animalId: row.animal_id,
    animalName: row.animal_name,
    veterinarianId: row.veterinarian_id,
    veterinarianName: row.veterinarian_name,
    appointmentId: row.appointment_id,
    type: row.type,
    title: row.title,
    description: row.description,
    attendedAt: row.attended_at,
    vaccineType: row.vaccine_type ?? null,
    nextDoseAt: row.next_dose_at ?? null,
    createdAt: row.created_at,
  };
}

function normalizeDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== value
    ? null
    : value;
}

export function createMedicalRecordsRepository(connection) {
  const selectMedicalRecordById = connection.prepare(
    `SELECT mr.*,
            a.name AS animal_name,
            u.name AS veterinarian_name
     FROM medical_records mr
     INNER JOIN animals a ON a.id = mr.animal_id
     INNER JOIN users u ON u.id = mr.veterinarian_id
     WHERE mr.id = ?`,
  );
  const selectAnimal = connection.prepare(
    `SELECT a.id, t.is_active AS tutor_is_active
     FROM animals a
     INNER JOIN tutors t ON t.id = a.tutor_id
     WHERE a.id = ?`,
  );
  const selectVeterinarian = connection.prepare(
    `SELECT u.id
     FROM users u
     INNER JOIN user_roles ur ON ur.user_id = u.id
     INNER JOIN roles r ON r.id = ur.role_id
     WHERE u.id = ? AND u.is_active = 1 AND r.slug = 'veterinario'`,
  );
  const selectAppointment = connection.prepare(
    `SELECT animal_id, veterinarian_id
     FROM appointments
     WHERE id = ?`,
  );

  function getMedicalRecordById(id) {
    const row = selectMedicalRecordById.get(id);
    return row ? mapMedicalRecordRow(row) : null;
  }

  return {
    listMedicalRecordsByAnimal(animalId) {
      const normalizedAnimalId =
        typeof animalId === "string" ? animalId.trim() : "";
      if (!normalizedAnimalId) {
        throw domainError(
          "INVALID_ANIMAL_ID",
          "Identificador do animal inválido.",
        );
      }

      const animal = selectAnimal.get(normalizedAnimalId);
      if (!animal) {
        throw domainError("ANIMAL_NOT_FOUND", "Animal não encontrado.");
      }

      return connection
        .prepare(
          `SELECT mr.*,
                  a.name AS animal_name,
                  u.name AS veterinarian_name
           FROM medical_records mr
           INNER JOIN animals a ON a.id = mr.animal_id
           INNER JOIN users u ON u.id = mr.veterinarian_id
           WHERE mr.animal_id = ?
           ORDER BY mr.attended_at DESC, mr.created_at DESC, mr.id DESC`,
        )
        .all(normalizedAnimalId)
        .map(mapMedicalRecordRow);
    },

    createMedicalRecord({
      animalId,
      veterinarianId,
      appointmentId = null,
      type,
      title,
      description,
      attendedAt,
      vaccineType = null,
      nextDoseAt = null,
    } = {}) {
      const normalizedAnimalId =
        typeof animalId === "string" ? animalId.trim() : "";
      if (!normalizedAnimalId) {
        throw domainError(
          "INVALID_ANIMAL_ID",
          "Identificador do animal inválido.",
        );
      }

      const animal = selectAnimal.get(normalizedAnimalId);
      if (!animal) {
        throw domainError("ANIMAL_NOT_FOUND", "Animal não encontrado.");
      }

      if (!animal.tutor_is_active) {
        throw domainError(
          "TUTOR_INACTIVE",
          "Não é possível adicionar registros clínicos para um pet cujo tutor está inativo.",
        );
      }

      const normalizedVeterinarianId =
        typeof veterinarianId === "string" ? veterinarianId.trim() : "";
      if (!normalizedVeterinarianId) {
        throw domainError(
          "INVALID_VETERINARIAN_ID",
          "Identificador do veterinário inválido.",
        );
      }

      if (!selectVeterinarian.get(normalizedVeterinarianId)) {
        throw domainError(
          "VETERINARIAN_NOT_FOUND",
          "Veterinário não encontrado ou inativo.",
        );
      }

      if (!TYPES.has(type)) {
        throw domainError(
          "INVALID_MEDICAL_RECORD_TYPE",
          "Tipo de registro clínico inválido.",
        );
      }

      const normalizedTitle =
        typeof title === "string" ? title.trim() : "";
      if (normalizedTitle.length < 1 || normalizedTitle.length > 160) {
        throw domainError(
          "INVALID_MEDICAL_RECORD_TITLE",
          "O título deve ter entre 1 e 160 caracteres.",
        );
      }

      const normalizedDescription =
        typeof description === "string" ? description.trim() : "";
      if (!normalizedDescription) {
        throw domainError(
          "INVALID_MEDICAL_RECORD_DESCRIPTION",
          "A descrição do registro clínico é obrigatória.",
        );
      }

      if (typeof attendedAt !== "string" || !attendedAt.trim()) {
        throw domainError(
          "INVALID_MEDICAL_RECORD_DATE",
          "Informe a data e o horário do atendimento.",
        );
      }

      const attendedDate = new Date(attendedAt);
      if (Number.isNaN(attendedDate.getTime())) {
        throw domainError(
          "INVALID_MEDICAL_RECORD_DATE",
          "A data e o horário do atendimento são inválidos.",
        );
      }

      const hasVaccineDetails =
        (vaccineType !== null && vaccineType !== undefined) ||
        (nextDoseAt !== null && nextDoseAt !== undefined);
      let normalizedVaccineType = null;
      let normalizedNextDoseAt = null;

      if (hasVaccineDetails) {
        if (type !== "vaccination") {
          throw domainError(
            "INVALID_VACCINATION_DETAILS",
            "Os dados de vacina só podem ser informados em registros de vacinação.",
          );
        }

        normalizedVaccineType =
          typeof vaccineType === "string" ? vaccineType.trim() : "";
        if (
          normalizedVaccineType.length < 1 ||
          normalizedVaccineType.length > 120
        ) {
          throw domainError(
            "INVALID_VACCINE_TYPE",
            "Informe um tipo de vacina com até 120 caracteres.",
          );
        }

        normalizedNextDoseAt = normalizeDateOnly(nextDoseAt);
        if (!normalizedNextDoseAt) {
          throw domainError(
            "INVALID_NEXT_DOSE_DATE",
            "Informe uma data válida para a próxima dose.",
          );
        }

        if (normalizedNextDoseAt < attendedDate.toISOString().slice(0, 10)) {
          throw domainError(
            "INVALID_NEXT_DOSE_DATE",
            "A previsão da próxima dose não pode ser anterior à data de aplicação.",
          );
        }
      }

      if (
        appointmentId !== null &&
        appointmentId !== undefined &&
        typeof appointmentId !== "string"
      ) {
        throw domainError(
          "INVALID_APPOINTMENT_ID",
          "Identificador do agendamento inválido.",
        );
      }

      const normalizedAppointmentId =
        typeof appointmentId === "string" ? appointmentId.trim() || null : null;

      if (normalizedAppointmentId) {
        const appointment = selectAppointment.get(normalizedAppointmentId);
        if (!appointment) {
          throw domainError(
            "APPOINTMENT_NOT_FOUND",
            "Agendamento não encontrado.",
          );
        }

        if (
          appointment.animal_id !== normalizedAnimalId ||
          appointment.veterinarian_id !== normalizedVeterinarianId
        ) {
          throw domainError(
            "APPOINTMENT_MISMATCH",
            "O agendamento não corresponde ao pet e veterinário informados.",
          );
        }
      }

      const id = randomUUID();
      const createdAt = nowIso();

      connection
        .prepare(
          `INSERT INTO medical_records
             (id, animal_id, veterinarian_id, appointment_id, type, title,
              description, attended_at, vaccine_type, next_dose_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          normalizedAnimalId,
          normalizedVeterinarianId,
          normalizedAppointmentId,
          type,
          normalizedTitle,
          normalizedDescription,
          attendedDate.toISOString(),
          normalizedVaccineType,
          normalizedNextDoseAt,
          createdAt,
        );

      return getMedicalRecordById(id);
    },
  };
}
