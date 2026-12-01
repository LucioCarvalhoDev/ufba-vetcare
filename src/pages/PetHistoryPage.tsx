import { useEffect, useState, type FormEvent } from "react";
import {
  createMedicalRecord,
  fetchAnimals,
  fetchMedicalRecords,
  fetchVeterinarians,
} from "../lib/api";
import { formatDateTime, fromDateTimeLocal, toDateTimeLocal } from "../lib/format";
import { Link } from "../lib/navigation";
import type { AuthUser } from "../types/auth";
import type { Veterinarian } from "../types/appointments";
import type { MedicalRecord, MedicalRecordType } from "../types/medical-records";
import type { Animal } from "../types/registry";
import "./UsersPage.css";

type PetHistoryPageProps = {
  user: AuthUser;
};

const RECORD_TYPES: { value: MedicalRecordType; label: string }[] = [
  { value: "evolution", label: "Evolução clínica" },
  { value: "diagnosis", label: "Diagnóstico" },
  { value: "vaccination", label: "Vacinação" },
  { value: "prescription", label: "Prescrição" },
  { value: "exam", label: "Exame" },
];

const TYPE_LABELS = Object.fromEntries(
  RECORD_TYPES.map(({ value, label }) => [value, label]),
) as Record<MedicalRecordType, string>;

export default function PetHistoryPage({ user }: PetHistoryPageProps) {
  const canRead = user.permissions.includes("medical_records.read");
  const canWrite = user.permissions.includes("medical_records.write");
  const isVeterinarian = user.roles.some(
    (role) => role.slug === "veterinario",
  );

  const [animals, setAnimals] = useState<Animal[]>([]);
  const [animalId, setAnimalId] = useState("");
  const [animalsLoading, setAnimalsLoading] = useState(true);
  const [animalsError, setAnimalsError] = useState<string | null>(null);
  const [veterinarians, setVeterinarians] = useState<Veterinarian[]>([]);
  const [veterinarianId, setVeterinarianId] = useState("");
  const [veterinariansLoading, setVeterinariansLoading] = useState(false);
  const [veterinariansError, setVeterinariansError] = useState<string | null>(
    null,
  );
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [type, setType] = useState<MedicalRecordType>("evolution");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [attendedAt, setAttendedAt] = useState(() =>
    toDateTimeLocal(new Date().toISOString()),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;
    setAnimalsLoading(true);
    setAnimalsError(null);

    fetchAnimals()
      .then((data) => {
        if (!isActive) {
          return;
        }

        setAnimals(data);
        setAnimalId((current) =>
          current && data.some((animal) => animal.id === current)
            ? current
            : (data.find((animal) => animal.isActive)?.id ?? data[0]?.id ?? ""),
        );
      })
      .catch((error) => {
        if (isActive) {
          setAnimalsError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os pets.",
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setAnimalsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    if (!canWrite || isVeterinarian) {
      return;
    }

    let isActive = true;
    setVeterinariansLoading(true);
    setVeterinariansError(null);

    fetchVeterinarians()
      .then((data) => {
        if (!isActive) {
          return;
        }

        setVeterinarians(data);
        setVeterinarianId((current) =>
          current && data.some((veterinarian) => veterinarian.id === current)
            ? current
            : (data[0]?.id ?? ""),
        );
      })
      .catch((error) => {
        if (isActive) {
          setVeterinariansError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar os veterinários.",
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setVeterinariansLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [canWrite, isVeterinarian]);

  useEffect(() => {
    if (!canRead || !animalId) {
      setRecords([]);
      setRecordsLoading(false);
      return;
    }

    let isActive = true;
    setRecordsLoading(true);
    setRecordsError(null);

    fetchMedicalRecords(animalId)
      .then((data) => {
        if (isActive) {
          setRecords(data);
        }
      })
      .catch((error) => {
        if (isActive) {
          setRecordsError(
            error instanceof Error
              ? error.message
              : "Não foi possível carregar o histórico clínico.",
          );
        }
      })
      .finally(() => {
        if (isActive) {
          setRecordsLoading(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [animalId, canRead, reloadToken]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting || !animalId) {
      return;
    }

    const attendedAtIso = fromDateTimeLocal(attendedAt);
    if (!attendedAtIso) {
      setSubmitError("Informe uma data e horário válidos.");
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSuccessMessage(null);

    try {
      await createMedicalRecord(animalId, {
        ...(isVeterinarian ? {} : { veterinarianId }),
        type,
        title: title.trim(),
        description: description.trim(),
        attendedAt: attendedAtIso,
      });
      setTitle("");
      setDescription("");
      setAttendedAt(toDateTimeLocal(new Date().toISOString()));
      setSuccessMessage("Registro clínico adicionado ao histórico.");
      setReloadToken((current) => current + 1);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Não foi possível registrar o evento clínico.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  const selectedAnimal = animals.find((animal) => animal.id === animalId);

  if (!canRead) {
    return (
      <div className="users-page">
        <div className="users-error" role="alert">
          Você não tem permissão para consultar prontuários.
        </div>
      </div>
    );
  }

  return (
    <div className="users-page">
      <header className="users-page__header">
        <div>
          <p className="users-page__eyebrow">Prontuário</p>
          <p className="users-page__description">
            Consulte e registre eventos clínicos dos pets.
          </p>
        </div>
      </header>

      <section className="users-filters users-filters--compact">
        <label className="filter-field">
          <span className="filter-field__label">Pet</span>
          <select
            className="filter-select"
            value={animalId}
            disabled={animalsLoading || animals.length === 0}
            onChange={(event) => {
              setAnimalId(event.target.value);
              setSuccessMessage(null);
            }}
          >
            <option value="">
              {animalsLoading ? "Carregando pets..." : "Selecione um pet"}
            </option>
            {animals.map((animal) => (
              <option value={animal.id} key={animal.id}>
                {animal.name} · {animal.species}
                {animal.isActive ? "" : " (inativo)"}
              </option>
            ))}
          </select>
        </label>
        {selectedAnimal ? (
          <p className="users-page__description">
            Tutor responsável: {selectedAnimal.tutorName}
          </p>
        ) : null}
      </section>

      {animalsError ? (
        <div className="users-error" role="alert">
          {animalsError}
        </div>
      ) : null}

      {!animalsLoading && !animalsError && animals.length === 0 ? (
        <div className="users-state">
          <strong>Nenhum pet cadastrado.</strong>
          <p>Cadastre um pet antes de consultar o histórico clínico.</p>
          <Link className="table-link" to="/pets">
            Ir para Pets
          </Link>
        </div>
      ) : null}

      {canWrite ? (
        <section className="user-form-card">
          <header className="user-form-card__header">
            <h2>Novo registro clínico</h2>
            <p>
              O registro ficará vinculado ao pet selecionado e ao veterinário
              responsável.
            </p>
          </header>

          {successMessage ? (
            <div className="users-flash" role="status">
              {successMessage}
            </div>
          ) : null}
          {submitError ? (
            <div className="form-alert" role="alert">
              {submitError}
            </div>
          ) : null}
          {veterinariansError ? (
            <div className="form-alert" role="alert">
              {veterinariansError}
            </div>
          ) : null}

          <form className="user-form" onSubmit={handleSubmit}>
            <div className="form-field">
              <label htmlFor="history-type">Tipo</label>
              <select
                id="history-type"
                value={type}
                onChange={(event) =>
                  setType(event.target.value as MedicalRecordType)
                }
              >
                {RECORD_TYPES.map((recordType) => (
                  <option value={recordType.value} key={recordType.value}>
                    {recordType.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="history-date">Data e horário</label>
              <input
                id="history-date"
                type="datetime-local"
                required
                value={attendedAt}
                onChange={(event) => setAttendedAt(event.target.value)}
              />
            </div>

            {!isVeterinarian ? (
              <div className="form-field form-field--full">
                <label htmlFor="history-veterinarian">
                  Veterinário responsável
                </label>
                <select
                  id="history-veterinarian"
                  required
                  value={veterinarianId}
                  disabled={veterinariansLoading || veterinarians.length === 0}
                  onChange={(event) => setVeterinarianId(event.target.value)}
                >
                  <option value="">
                    {veterinariansLoading
                      ? "Carregando veterinários..."
                      : "Selecione um veterinário"}
                  </option>
                  {veterinarians.map((veterinarian) => (
                    <option value={veterinarian.id} key={veterinarian.id}>
                      {veterinarian.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="form-field form-field--full">
              <label htmlFor="history-title">Título</label>
              <input
                id="history-title"
                type="text"
                maxLength={160}
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <div className="form-field form-field--full">
              <label htmlFor="history-description">Descrição clínica</label>
              <textarea
                id="history-description"
                rows={4}
                required
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </div>

            <div className="form-actions form-field--full">
              <button
                className="button button--primary"
                type="submit"
                disabled={
                  isSubmitting ||
                  !animalId ||
                  (!isVeterinarian &&
                    (veterinariansLoading || !veterinarianId))
                }
              >
                {isSubmitting ? "Salvando..." : "Adicionar ao histórico"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="users-card" aria-busy={recordsLoading}>
        <header className="users-card__header">
          <h2>Histórico clínico</h2>
          <span className="users-count">
            {recordsLoading
              ? "Carregando..."
              : `${records.length} ${records.length === 1 ? "registro" : "registros"}`}
          </span>
        </header>

        {recordsError ? (
          <div className="users-error" role="alert">
            {recordsError}
            <div>
              <button
                className="users-error__retry"
                type="button"
                onClick={() => setReloadToken((current) => current + 1)}
              >
                Tentar novamente
              </button>
            </div>
          </div>
        ) : recordsLoading ? (
          <div className="users-state" role="status">
            <strong>Carregando histórico...</strong>
          </div>
        ) : records.length === 0 ? (
          <div className="users-state">
            <strong>Nenhum registro clínico encontrado.</strong>
            <p>Os atendimentos e demais eventos clínicos aparecerão aqui.</p>
          </div>
        ) : (
          <div className="users-table-wrap">
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Registro</th>
                  <th scope="col">Veterinário</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id}>
                    <td>{formatDateTime(record.attendedAt)}</td>
                    <td>
                      <span className="role-badge">
                        {TYPE_LABELS[record.type]}
                      </span>
                    </td>
                    <td>
                      <strong>{record.title}</strong>
                      <p>{record.description}</p>
                    </td>
                    <td>{record.veterinarianName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
