import { useEffect, useState } from "react";
import {
  fetchAppointment,
  updateAppointmentStatus,
} from "../lib/api";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_LABELS,
} from "../lib/appointment-labels";
import {
  formatDate,
  formatDateTime,
  formatTime,
  getInitials,
} from "../lib/format";
import { Link } from "../lib/navigation";
import type { AuthUser } from "../types/auth";
import type {
  Appointment,
  AppointmentLifecycleStatus,
  AppointmentStatus,
} from "../types/appointments";
import "./UsersPage.css";
import "./AppointmentsPage.css";
import "./AppointmentDetailPage.css";

type AppointmentDetailPageProps = {
  user: AuthUser;
  appointmentId: string;
};

const STATUS_HINTS: Record<AppointmentStatus, string> = {
  scheduled:
    "A consulta foi agendada pela recepção e aguarda o início do atendimento.",
  in_progress:
    "A consulta está em andamento. Conclua quando o atendimento terminar.",
  unavailable:
    "O veterinário marcou este horário como indisponível. O horário permanece reservado na agenda e a recepção deve remarcar ou cancelar.",
  completed: "Atendimento concluído.",
  cancelled: "Consulta cancelada pela recepção.",
};

function isAdministrator(user: AuthUser) {
  return user.roles.some((role) => role.slug === "administrador");
}

function isVeterinarian(user: AuthUser) {
  return user.roles.some((role) => role.slug === "veterinario");
}

export default function AppointmentDetailPage({
  user,
  appointmentId,
}: AppointmentDetailPageProps) {
  const canRead = user.permissions.includes("appointments.read");
  const backTo = isVeterinarian(user) ? "/minha-agenda" : "/agenda";
  const backLabel = isVeterinarian(user) ? "Minha Agenda" : "a agenda";

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pendingStatus, setPendingStatus] =
    useState<AppointmentLifecycleStatus | null>(null);

  useEffect(() => {
    if (!canRead) {
      setIsLoading(false);
      return;
    }

    let isActive = true;
    setIsLoading(true);
    setLoadError(null);

    fetchAppointment(appointmentId)
      .then((data) => {
        if (isActive) {
          setAppointment(data);
        }
      })
      .catch((error) => {
        if (isActive) {
          setLoadError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar a consulta.",
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [appointmentId, canRead]);

  if (!canRead) {
    return (
      <div className="appointment-detail">
        <Link className="back-link" to={backTo}>
          ← Voltar para {backLabel}
        </Link>
        <div className="users-error" role="alert">
          Você não tem permissão para consultar a agenda.
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="appointment-detail">
        <Link className="back-link" to={backTo}>
          ← Voltar para {backLabel}
        </Link>
        <section className="appointment-detail__card">
          <div className="users-state" role="status">
            <strong>Carregando consulta...</strong>
          </div>
        </section>
      </div>
    );
  }

  if (loadError || !appointment) {
    return (
      <div className="appointment-detail">
        <Link className="back-link" to={backTo}>
          ← Voltar para {backLabel}
        </Link>
        <div className="users-error" role="alert">
          {loadError ?? "Consulta não encontrada."}
        </div>
      </div>
    );
  }

  const canManage =
    appointment.veterinarianId === user.id || isAdministrator(user);
  const canStart = canManage && appointment.status === "scheduled";
  const canComplete = canManage && appointment.status === "in_progress";
  const canMarkUnavailable = canManage && appointment.status === "scheduled";
  const isUpdating = pendingStatus !== null;
  const hasActions = canStart || canComplete || canMarkUnavailable;

  async function handleTransition(
    nextStatus: AppointmentLifecycleStatus,
    successMessage: string,
  ) {
    if (!appointment || isUpdating) {
      return;
    }

    setPendingStatus(nextStatus);
    setActionError(null);
    setFeedback(null);

    try {
      const updated = await updateAppointmentStatus(
        appointment.id,
        nextStatus,
      );
      setAppointment(updated);
      setFeedback(successMessage);
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Não foi possível alterar a situação da consulta.",
      );
    } finally {
      setPendingStatus(null);
    }
  }

  function handleStart() {
    void handleTransition("in_progress", "Consulta iniciada com sucesso.");
  }

  function handleComplete() {
    if (
      !window.confirm(
        "Concluir esta consulta? Essa ação encerra o ciclo de vida do atendimento.",
      )
    ) {
      return;
    }

    void handleTransition("completed", "Consulta concluída com sucesso.");
  }

  function handleMarkUnavailable() {
    if (
      !window.confirm(
        "Marcar esta consulta como indisponível? O horário permanecerá reservado na agenda.",
      )
    ) {
      return;
    }

    void handleTransition(
      "unavailable",
      "Consulta marcada como indisponível.",
    );
  }

  return (
    <div className="appointment-detail">
      <Link className="back-link" to={backTo}>
        ← Voltar para {backLabel}
      </Link>

      {feedback ? (
        <div className="users-flash" role="status">
          <span>{feedback}</span>
          <button
            className="users-flash__close"
            type="button"
            aria-label="Fechar mensagem"
            onClick={() => setFeedback(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      {actionError ? (
        <div className="users-error" role="alert">
          {actionError}
          <div>
            <button
              className="users-error__retry"
              type="button"
              onClick={() => setActionError(null)}
            >
              Fechar
            </button>
          </div>
        </div>
      ) : null}

      <div className="appointment-detail__layout">
        <section
          className="appointment-detail__card appointment-detail__main"
          aria-labelledby="appointment-detail-title"
        >
          <header className="appointment-detail__header">
            <span
              className="user-avatar appointment-detail__avatar"
              aria-hidden="true"
            >
              {getInitials(appointment.animalName)}
            </span>
            <div className="appointment-detail__identity">
              <h2 id="appointment-detail-title">
                {appointment.animalName}
              </h2>
              <p>
                {appointment.animalSpecies} •{" "}
                {APPOINTMENT_TYPE_LABELS[appointment.type]}
              </p>
            </div>
            <span
              className={`status-badge status-badge--${appointment.status}`}
            >
              <span className="status-badge__dot" aria-hidden="true" />
              {APPOINTMENT_STATUS_LABELS[appointment.status]}
            </span>
          </header>

          <dl className="appointment-detail__info">
            <div>
              <dt>Tutor</dt>
              <dd>{appointment.tutorName}</dd>
            </div>
            <div>
              <dt>Profissional</dt>
              <dd>{appointment.veterinarianName}</dd>
            </div>
            <div>
              <dt>Data</dt>
              <dd>{formatDate(appointment.scheduledAt)}</dd>
            </div>
            <div>
              <dt>Horário</dt>
              <dd>{formatTime(appointment.scheduledAt)}</dd>
            </div>
            <div>
              <dt>Duração</dt>
              <dd>{appointment.durationMinutes} minutos</dd>
            </div>
            <div>
              <dt>Tipo</dt>
              <dd>{APPOINTMENT_TYPE_LABELS[appointment.type]}</dd>
            </div>
          </dl>

          <section
            className="appointment-detail__notes"
            aria-labelledby="appointment-notes-title"
          >
            <h3 id="appointment-notes-title">
              Observações do agendamento
            </h3>
            <p>
              {appointment.notes ||
                "Sem observações registradas pela recepção."}
            </p>
          </section>

          <footer className="appointment-detail__meta">
            <span>Criado em {formatDateTime(appointment.createdAt)}</span>
            <span>
              Atualizado em {formatDateTime(appointment.updatedAt)}
            </span>
          </footer>
        </section>

        <aside
          className="appointment-detail__card appointment-detail__lifecycle"
          aria-labelledby="appointment-lifecycle-title"
        >
          <header className="appointment-detail__section-header">
            <h2 id="appointment-lifecycle-title">Ciclo de vida</h2>
            <p>Situação atual do atendimento</p>
          </header>

          <div className="appointment-detail__lifecycle-body">
            <span
              className={`status-badge status-badge--${appointment.status}`}
            >
              <span className="status-badge__dot" aria-hidden="true" />
              {APPOINTMENT_STATUS_LABELS[appointment.status]}
            </span>

            <p className="appointment-detail__hint">
              {STATUS_HINTS[appointment.status]}
            </p>

            {canManage ? (
              hasActions ? (
                <div className="appointment-detail__actions">
                  {canStart ? (
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={isUpdating}
                      onClick={handleStart}
                    >
                      {pendingStatus === "in_progress"
                        ? "Iniciando..."
                        : "Iniciar consulta"}
                    </button>
                  ) : null}

                  {canComplete ? (
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={isUpdating}
                      onClick={handleComplete}
                    >
                      {pendingStatus === "completed"
                        ? "Concluindo..."
                        : "Concluir consulta"}
                    </button>
                  ) : null}

                  {canMarkUnavailable ? (
                    <button
                      className="button appointment-detail__action--warning"
                      type="button"
                      disabled={isUpdating}
                      onClick={handleMarkUnavailable}
                    >
                      {pendingStatus === "unavailable"
                        ? "Marcando..."
                        : "Marcar como indisponível"}
                    </button>
                  ) : null}
                </div>
              ) : (
                <p className="appointment-detail__actions-empty">
                  Nenhuma ação disponível para esta situação.
                </p>
              )
            ) : (
              <p className="appointment-detail__actions-empty">
                Somente o veterinário responsável ou um administrador
                pode alterar a situação desta consulta.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
