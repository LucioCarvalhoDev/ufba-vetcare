import type {
  AppointmentStatus,
  AppointmentType,
} from "../types/appointments";

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: "Agendada",
  in_progress: "Iniciada",
  unavailable: "Indisponível",
  completed: "Concluída",
  cancelled: "Cancelada",
};

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  consultation: "Consulta",
  surgery: "Operação",
  vaccination: "Vacinação",
};

export const APPOINTMENT_STATUS_ORDER: AppointmentStatus[] = [
  "scheduled",
  "in_progress",
  "unavailable",
  "completed",
  "cancelled",
];
