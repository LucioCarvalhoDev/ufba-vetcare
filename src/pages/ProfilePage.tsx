import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  changePassword,
  fetchProfile,
  updateProfile,
} from "../lib/api";
import type { AuthUser } from "../types/auth";
import type { Profile } from "../types/profile";
import "./UsersPage.css";
import "./ProfilePage.css";

type ProfilePageProps = {
  user: AuthUser;
  onUserChange: (user: AuthUser) => void;
};

type DataErrors = { name?: string; email?: string };
type PasswordErrors = {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function ProfilePage({ user, onUserChange }: ProfilePageProps) {
  const canUseProfile = user.permissions.includes("profile.manage");
  const isAdmin = user.roles.some((role) => role.slug === "administrador");

  const [profile, setProfile] = useState<Profile | null>(null);
  const [canEditEmail, setCanEditEmail] = useState(false);
  const [isLoading, setIsLoading] = useState(canUseProfile);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [dataErrors, setDataErrors] = useState<DataErrors>({});
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataSuccess, setDataSuccess] = useState<string | null>(null);
  const [isSavingData, setIsSavingData] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<PasswordErrors>({});
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  useEffect(() => {
    if (!canUseProfile) {
      return;
    }

    let isActive = true;

    fetchProfile()
      .then((response) => {
        if (!isActive) {
          return;
        }

        setProfile(response.profile);
        setCanEditEmail(response.canEditEmail);
        setName(response.profile.name);
        setEmail(response.profile.email);
      })
      .catch((error: unknown) => {
        if (isActive) {
          setLoadError(
            errorMessage(error, "Não foi possível carregar o perfil."),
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
  }, [canUseProfile]);

  async function handleSaveData(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSavingData || !profile) {
      return;
    }

    const nextErrors: DataErrors = {};
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedName.length < 3 || normalizedName.length > 120) {
      nextErrors.name = "Informe um nome entre 3 e 120 caracteres.";
    }

    if (
      canEditEmail &&
      (!EMAIL_PATTERN.test(normalizedEmail) || normalizedEmail.length > 254)
    ) {
      nextErrors.email = "Informe um e-mail válido.";
    }

    setDataErrors(nextErrors);
    setDataError(null);
    setDataSuccess(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSavingData(true);

    try {
      const response = await updateProfile({
        name: normalizedName,
        ...(canEditEmail ? { email: normalizedEmail } : {}),
      });

      setProfile(response.profile);
      setName(response.profile.name);
      setEmail(response.profile.email);
      onUserChange(response.user);
      setDataSuccess("Dados atualizados com sucesso.");
    } catch (error) {
      if (error instanceof ApiError && error.code === "email_in_use") {
        setDataErrors({ email: error.message });
      } else {
        setDataError(
          errorMessage(error, "Não foi possível atualizar os dados."),
        );
      }
    } finally {
      setIsSavingData(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSavingPassword) {
      return;
    }

    const nextErrors: PasswordErrors = {};

    if (currentPassword.length === 0) {
      nextErrors.currentPassword = "Informe a senha atual.";
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      nextErrors.newPassword = "A senha deve ter entre 8 e 128 caracteres.";
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = "A nova senha deve ser diferente da atual.";
    }

    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "As senhas não conferem.";
    }

    setPasswordErrors(nextErrors);
    setPasswordError(null);
    setPasswordSuccess(null);

    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsSavingPassword(true);

    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(
        "Senha alterada. Outras sessões abertas foram encerradas.",
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === "invalid_current_password") {
        setPasswordErrors({ currentPassword: error.message });
      } else {
        setPasswordError(
          errorMessage(error, "Não foi possível alterar a senha."),
        );
      }
    } finally {
      setIsSavingPassword(false);
    }
  }

  if (!canUseProfile) {
    return (
      <div className="profile-page">
        <div className="users-error" role="alert">
          Você não tem permissão para acessar o perfil.
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="profile-page">
        <section className="user-form-card">
          <div className="users-state" role="status">
            <strong>Carregando perfil...</strong>
          </div>
        </section>
      </div>
    );
  }

  if (loadError || !profile) {
    return (
      <div className="profile-page">
        <div className="users-error" role="alert">
          {loadError ?? "Não foi possível carregar o perfil."}
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page">
      <section className="user-form-card" aria-labelledby="profile-data-title">
        <header className="user-form-card__header">
          <h2 id="profile-data-title">Dados pessoais</h2>
          <p>
            {canEditEmail
              ? "Atualize seu nome e e-mail de acesso."
              : "Atualize seu nome. O e-mail só pode ser alterado por um administrador."}
          </p>
        </header>

        <form className="user-form" noValidate onSubmit={handleSaveData}>
          {dataError ? (
            <div className="form-alert" role="alert">
              {dataError}
            </div>
          ) : null}
          {dataSuccess ? (
            <div className="profile-feedback" role="status">
              {dataSuccess}
            </div>
          ) : null}

          <div className="form-field">
            <label htmlFor="profile-name">Nome completo</label>
            <input
              id="profile-name"
              type="text"
              autoComplete="name"
              value={name}
              aria-invalid={Boolean(dataErrors.name)}
              onChange={(event) => {
                setName(event.target.value);
                setDataErrors((current) => ({ ...current, name: undefined }));
              }}
            />
            {dataErrors.name ? (
              <p className="form-error" role="alert">
                {dataErrors.name}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="profile-email">E-mail</label>
            <input
              id="profile-email"
              type="email"
              autoComplete="email"
              value={email}
              disabled={!canEditEmail}
              aria-invalid={Boolean(dataErrors.email)}
              onChange={(event) => {
                setEmail(event.target.value);
                setDataErrors((current) => ({ ...current, email: undefined }));
              }}
            />
            {dataErrors.email ? (
              <p className="form-error" role="alert">
                {dataErrors.email}
              </p>
            ) : null}
          </div>

          <div className="form-actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={isSavingData}
            >
              {isSavingData ? "Salvando..." : "Salvar alterações"}
            </button>
          </div>
        </form>
      </section>

      <section
        className="user-form-card"
        aria-labelledby="profile-password-title"
      >
        <header className="user-form-card__header">
          <h2 id="profile-password-title">Alterar senha</h2>
          <p>
            Informe a senha atual e escolha uma nova com 8 a 128 caracteres.
          </p>
        </header>

        <form className="user-form" noValidate onSubmit={handleChangePassword}>
          {passwordError ? (
            <div className="form-alert" role="alert">
              {passwordError}
            </div>
          ) : null}
          {passwordSuccess ? (
            <div className="profile-feedback" role="status">
              {passwordSuccess}
            </div>
          ) : null}

          <div className="form-field form-field--full">
            <label htmlFor="profile-current-password">Senha atual</label>
            <input
              id="profile-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              aria-invalid={Boolean(passwordErrors.currentPassword)}
              onChange={(event) => {
                setCurrentPassword(event.target.value);
                setPasswordErrors((current) => ({
                  ...current,
                  currentPassword: undefined,
                }));
              }}
            />
            {passwordErrors.currentPassword ? (
              <p className="form-error" role="alert">
                {passwordErrors.currentPassword}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="profile-new-password">Nova senha</label>
            <input
              id="profile-new-password"
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo de 8 caracteres"
              value={newPassword}
              aria-invalid={Boolean(passwordErrors.newPassword)}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setPasswordErrors((current) => ({
                  ...current,
                  newPassword: undefined,
                }));
              }}
            />
            {passwordErrors.newPassword ? (
              <p className="form-error" role="alert">
                {passwordErrors.newPassword}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="profile-confirm-password">
              Confirmar nova senha
            </label>
            <input
              id="profile-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              aria-invalid={Boolean(passwordErrors.confirmPassword)}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setPasswordErrors((current) => ({
                  ...current,
                  confirmPassword: undefined,
                }));
              }}
            />
            {passwordErrors.confirmPassword ? (
              <p className="form-error" role="alert">
                {passwordErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <div className="form-actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={isSavingPassword}
            >
              {isSavingPassword ? "Alterando..." : "Alterar senha"}
            </button>
          </div>
        </form>
      </section>

      {isAdmin ? (
        <section
          className="user-form-card"
          aria-labelledby="profile-access-title"
        >
          <header className="user-form-card__header">
            <h2 id="profile-access-title">Papéis e permissões</h2>
            <p>Visão do seu acesso atual ao sistema.</p>
          </header>

          <ul className="profile-meta" aria-label="Papéis">
            {profile.roles.map((role) => (
              <li className="role-badge" key={role.id}>
                {role.name}
              </li>
            ))}
          </ul>

          <p className="profile-note">
            {profile.permissions.length} permissões concedidas. Para alterar
            papéis, use a gestão de usuários.
          </p>

          <ul
            className="profile-permissions"
            aria-label="Permissões"
            style={{ marginTop: 16 }}
          >
            {profile.permissions.map((permission) => (
              <li key={permission}>{permission}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
