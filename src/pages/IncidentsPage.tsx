import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createIncident,
  fetchIncidents,
  updateIncidentStatus,
} from "../lib/api";
import type { AuthUser } from "../types/auth";
import type {
  Incident,
  IncidentCategory,
  IncidentPriority,
  IncidentStatus,
} from "../types/incidents";
import "./UsersPage.css";
import "./IncidentsPage.css";

type IncidentsPageProps = {
  user: AuthUser;
};

type FormErrors = { title?: string; description?: string };

const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  system: "Problema no sistema",
  access: "Acesso e permissões",
  data: "Dados e cadastros",
  other: "Outro",
};

const PRIORITY_LABELS: Record<IncidentPriority, string> = {
  low: "Baixa",
  medium: "Média",
  high: "Alta",
};

const STATUS_LABELS: Record<IncidentStatus, string> = {
  open: "Aberto",
  in_progress: "Em andamento",
  resolved: "Resolvido",
};

const STATUS_OPTIONS: IncidentStatus[] = ["open", "in_progress", "resolved"];

function formatDateTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString("pt-BR", {
    timeZone: "America/Bahia",
    dateStyle: "short",
    timeStyle: "short",
  });
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

type IncidentItemProps = {
  incident: Incident;
  canManage: boolean;
  onChanged: (incident: Incident) => void;
};

function IncidentItem({ incident, canManage, onChanged }: IncidentItemProps) {
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [note, setNote] = useState(incident.resolutionNote ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSaving) {
      return;
    }

    setIsSaving(true);
    setError(null);

    try {
      const updated = await updateIncidentStatus(incident.id, {
        status,
        resolutionNote: note.trim(),
      });
      onChanged(updated);
    } catch (saveError) {
      setError(errorMessage(saveError, "Não foi possível atualizar."));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <li className="incident">
      <div className="incident__top">
        <h3>{incident.title}</h3>
        <div className="incident__badges">
          <span
            className={`incident__badge incident__badge--status-${incident.status}`}
          >
            {STATUS_LABELS[incident.status]}
          </span>
          <span
            className={`incident__badge incident__badge--priority-${incident.priority}`}
          >
            Prioridade {PRIORITY_LABELS[incident.priority].toLowerCase()}
          </span>
          <span className="incident__badge">
            {CATEGORY_LABELS[incident.category]}
          </span>
        </div>
      </div>

      <p className="incident__description">{incident.description}</p>

      <div className="incident__meta">
        <span>Aberto em {formatDateTime(incident.createdAt)}</span>
        {canManage ? (
          <span>
            Por {incident.createdByName ?? "usuário removido"}
            {incident.createdByEmail ? ` (${incident.createdByEmail})` : ""}
          </span>
        ) : null}
        {incident.resolvedAt ? (
          <span>
            Resolvido em {formatDateTime(incident.resolvedAt)}
            {incident.resolvedByName ? ` por ${incident.resolvedByName}` : ""}
          </span>
        ) : null}
      </div>

      {incident.resolutionNote ? (
        <p className="incident__resolution">
          <strong>Observação: </strong>
          {incident.resolutionNote}
        </p>
      ) : null}

      {canManage ? (
        <form className="incident__manage" onSubmit={handleSave}>
          <div className="form-field">
            <label htmlFor={`status-${incident.id}`}>Situação</label>
            <select
              id={`status-${incident.id}`}
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as IncidentStatus)
              }
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {STATUS_LABELS[option]}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field form-field--note">
            <label htmlFor={`note-${incident.id}`}>Observação</label>
            <input
              id={`note-${incident.id}`}
              type="text"
              maxLength={2000}
              placeholder="Opcional"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
          <button
            className="button button--primary"
            type="submit"
            disabled={isSaving}
          >
            {isSaving ? "Salvando..." : "Salvar"}
          </button>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      ) : null}
    </li>
  );
}

export default function IncidentsPage({ user }: IncidentsPageProps) {
  const canCreate = user.permissions.includes("incidents.create");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<IncidentCategory>("system");
  const [priority, setPriority] = useState<IncidentPriority>("medium");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | "">("");
  const [isLoading, setIsLoading] = useState(canCreate);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((current) => current + 1), []);

  useEffect(() => {
    if (!canCreate) {
      return;
    }

    let isActive = true;
    setIsLoading(true);
    setLoadError(null);

    fetchIncidents(statusFilter)
      .then((response) => {
        if (isActive) {
          setIncidents(response.incidents);
          setCanManage(response.canManage);
        }
      })
      .catch((error: unknown) => {
        if (isActive) {
          setLoadError(
            errorMessage(error, "Não foi possível carregar os incidentes."),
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
  }, [canCreate, statusFilter, reloadToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    const nextErrors: FormErrors = {};
    const normalizedTitle = title.trim();
    const normalizedDescription = description.trim();

    if (normalizedTitle.length < 3 || normalizedTitle.length > 120) {
      nextErrors.title = "Informe um título entre 3 e 120 caracteres.";
    }

    if (
      normalizedDescription.length < 10 ||
      normalizedDescription.length > 2000
    ) {
      nextErrors.description =
        "Descreva o problema com 10 a 2000 caracteres.";
    }

    setErrors(nextErrors);
    setSubmitError(null);
    setSuccess(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSubmitting(true);

    try {
      await createIncident({
        title: normalizedTitle,
        description: normalizedDescription,
        category,
        priority,
      });
      setTitle("");
      setDescription("");
      setCategory("system");
      setPriority("medium");
      setSuccess("Incidente aberto com sucesso.");
      reload();
    } catch (error) {
      setSubmitError(errorMessage(error, "Não foi possível abrir o incidente."));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleChanged(updated: Incident) {
    setIncidents((current) =>
      statusFilter && updated.status !== statusFilter
        ? current.filter((item) => item.id !== updated.id)
        : current.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  if (!canCreate) {
    return (
      <div className="incidents-page">
        <div className="users-error" role="alert">
          Você não tem permissão para abrir incidentes.
        </div>
      </div>
    );
  }

  return (
    <div className="incidents-page">
      <section
        className="user-form-card"
        aria-labelledby="incident-form-title"
      >
        <header className="user-form-card__header">
          <h2 id="incident-form-title">Abrir incidente</h2>
          <p>
            Relate um problema ou solicitação. A equipe administrativa
            acompanha e atualiza a situação.
          </p>
        </header>

        <form className="user-form" noValidate onSubmit={handleSubmit}>
          {submitError ? (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          ) : null}
          {success ? (
            <div className="incidents-feedback" role="status">
              {success}
            </div>
          ) : null}

          <div className="form-field form-field--full">
            <label htmlFor="incident-title">Título</label>
            <input
              id="incident-title"
              type="text"
              maxLength={120}
              placeholder="Ex.: Agenda não carrega"
              value={title}
              aria-invalid={Boolean(errors.title)}
              onChange={(event) => {
                setTitle(event.target.value);
                setErrors((current) => ({ ...current, title: undefined }));
              }}
            />
            {errors.title ? (
              <p className="form-error" role="alert">
                {errors.title}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="incident-category">Categoria</label>
            <select
              id="incident-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as IncidentCategory)
              }
            >
              {(Object.keys(CATEGORY_LABELS) as IncidentCategory[]).map(
                (option) => (
                  <option key={option} value={option}>
                    {CATEGORY_LABELS[option]}
                  </option>
                ),
              )}
            </select>
          </div>

          <div className="form-field">
            <label htmlFor="incident-priority">Prioridade</label>
            <select
              id="incident-priority"
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as IncidentPriority)
              }
            >
              {(Object.keys(PRIORITY_LABELS) as IncidentPriority[]).map(
                (option) => (
                  <option key={option} value={option}>
                    {PRIORITY_LABELS[option]}
                  </option>
                ),
              )}
            </select>
          </div>

          <div className="form-field form-field--full">
            <label htmlFor="incident-description">Descrição</label>
            <textarea
              id="incident-description"
              rows={5}
              maxLength={2000}
              placeholder="Explique o que aconteceu, onde e como reproduzir."
              value={description}
              aria-invalid={Boolean(errors.description)}
              onChange={(event) => {
                setDescription(event.target.value);
                setErrors((current) => ({
                  ...current,
                  description: undefined,
                }));
              }}
            />
            {errors.description ? (
              <p className="form-error" role="alert">
                {errors.description}
              </p>
            ) : null}
          </div>

          <div className="form-actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Enviando..." : "Abrir incidente"}
            </button>
          </div>
        </form>
      </section>

      <section
        className="user-form-card"
        aria-labelledby="incident-list-title"
        aria-busy={isLoading}
      >
        <div className="incidents-list-header">
          <header className="user-form-card__header">
            <h2 id="incident-list-title">
              {canManage ? "Todos os incidentes" : "Meus incidentes"}
            </h2>
            <p>
              {canManage
                ? "Atualize a situação e registre observações."
                : "Acompanhe o andamento dos incidentes que você abriu."}
            </p>
          </header>

          <div className="incidents-filter">
            <label htmlFor="incident-status-filter">Situação</label>
            <select
              id="incident-status-filter"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as IncidentStatus | "")
              }
            >
              <option value="">Todas</option>
              {STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {STATUS_LABELS[option]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isLoading ? (
          <div className="users-state" role="status">
            <strong>Carregando incidentes...</strong>
          </div>
        ) : null}

        {loadError ? (
          <div className="users-error" role="alert">
            {loadError}
            <div>
              <button className="button button--ghost" type="button" onClick={reload}>
                Tentar novamente
              </button>
            </div>
          </div>
        ) : null}

        {!isLoading && !loadError && incidents.length === 0 ? (
          <div className="users-state">
            <strong>Nenhum incidente encontrado.</strong>
          </div>
        ) : null}

        {!isLoading && !loadError && incidents.length > 0 ? (
          <ul className="incidents-list">
            {incidents.map((incident) => (
              <IncidentItem
                key={`${incident.id}-${incident.updatedAt}`}
                incident={incident}
                canManage={canManage}
                onChanged={handleChanged}
              />
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
