import { useEffect, useState, type FormEvent } from "react";
import {
  confirmPasswordReset,
  login,
  requestPasswordReset,
} from "../lib/api";
import { APP_VERSION } from "../lib/version";
import type { AuthUser } from "../types/auth";
import "./LoginPage.css";

type LoginPageProps = {
  onAuthenticated: (user: AuthUser) => void;
};

type AccessChoice = "administrator" | "user";

export default function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [mode, setMode] = useState<"login" | "request" | "reset">("login");
  const [accessChoice, setAccessChoice] = useState<AccessChoice | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const token = new URLSearchParams(
      window.location.hash.slice(1),
    ).get("reset_token");
    if (!token) {
      return;
    }

    setResetToken(token);
    setMode("reset");
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    setError(null);
    setNotice(null);

    if (mode === "login" && (!identifier.trim() || !password)) {
      setError("Informe e-mail/usuário e senha.");
      return;
    }

    if (mode === "request") {
      const email = identifier.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        setError("Informe um endereço de e-mail válido.");
        return;
      }
    }

    if (mode === "reset") {
      if (password.length < 8 || password.length > 128) {
        setError("A senha deve ter entre 8 e 128 caracteres.");
        return;
      }

      if (password !== confirmPassword) {
        setError("As senhas não coincidem.");
        return;
      }
    }

    setIsSubmitting(true);

    try {
      if (mode === "login") {
        const user = await login({
          email: identifier.trim(),
          password,
        });
        onAuthenticated(user);
      } else if (mode === "request") {
        setNotice(await requestPasswordReset(identifier.trim()));
      } else {
        setNotice(await confirmPasswordReset(resetToken, password));
        setPassword("");
        setConfirmPassword("");
        setResetToken("");
        setMode("login");
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Não foi possível entrar. Tente novamente.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="login">
      <aside className="login__brand" aria-labelledby="vetcare-title">
        <div className="brand">
          <span className="brand__logo" aria-hidden="true">
            V
          </span>
          <h1 className="brand__title" id="vetcare-title">
            VetCare
          </h1>
          <p className="brand__tagline">
            Cuidado inteligente para quem
            <br />
            faz parte da sua família.
          </p>
          <p className="brand__support">
            Gestão veterinária simples, segura e acolhedora.
          </p>
        </div>
      </aside>

      <main className="login__main">
        <section className="login__panel" aria-labelledby="login-title">
          <header className="login__header">
            <h2 className="login__title" id="login-title">
              {mode === "login"
                ? accessChoice === null
                  ? "Como deseja acessar?"
                  : accessChoice === "administrator"
                    ? "Acesso do administrador"
                    : "Acesso do usuário"
                : mode === "request"
                  ? "Recuperar senha"
                  : "Criar nova senha"}
            </h2>
            <p className="login__subtitle">
              {mode === "login"
                ? accessChoice === null
                  ? "Escolha o tipo de conta para continuar."
                  : "Entre com suas credenciais do VetCare."
                : mode === "request"
                  ? "Informe o e-mail associado à sua conta."
                  : "Escolha uma nova senha para acessar sua conta."}
            </p>
          </header>

          {mode === "login" && accessChoice === null ? (
            <div className="access-options" role="group" aria-label="Tipo de acesso">
              <button
                className="access-option"
                type="button"
                onClick={() => setAccessChoice("administrator")}
              >
                <span className="access-option__icon" aria-hidden="true">
                  A
                </span>
                <span className="access-option__title">Administrador</span>
                <span className="access-option__description">
                  Entre com sua conta de administrador
                </span>
              </button>
              <button
                className="access-option"
                type="button"
                onClick={() => setAccessChoice("user")}
              >
                <span className="access-option__icon" aria-hidden="true">
                  U
                </span>
                <span className="access-option__title">Usuário</span>
                <span className="access-option__description">
                  Entre com sua conta do VetCare
                </span>
              </button>
              <p className="access-options__note">
                As permissões são definidas pela sua conta.
              </p>
            </div>
          ) : (
            <>
              {mode === "login" ? (
                <button
                  className="back-to-access"
                  type="button"
                  onClick={() => {
                    setAccessChoice(null);
                    setError(null);
                    setNotice(null);
                  }}
                >
                  Escolher outro tipo de acesso
                </button>
              ) : null}

              <form
                className={`login__form${mode === "login" ? " login__form--access" : ""}`}
                noValidate
                aria-busy={isSubmitting}
                onSubmit={handleSubmit}
              >
                {error ? (
                  <p className="login__error" role="alert">
                    {error}
                  </p>
                ) : null}
                {notice ? (
                  <p className="login__notice" role="status">
                    {notice}
                  </p>
                ) : null}

                {mode === "login" ? (
                  <>
                    <div className="field">
                      <label className="field__label" htmlFor="login-identifier">
                        E-mail ou usuário
                      </label>
                      <input
                        className="field__input"
                        id="login-identifier"
                        name="identifier"
                        type="text"
                        placeholder="seu@email.com"
                        autoComplete="username"
                        spellCheck={false}
                        value={identifier}
                        onChange={(event) => setIdentifier(event.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label className="field__label" htmlFor="login-password">
                        Senha
                      </label>
                      <input
                        className="field__input"
                        id="login-password"
                        name="password"
                        type="password"
                        placeholder="Digite sua senha"
                        autoComplete="current-password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                      <div className="field__action">
                        <button
                          className="forgot-link"
                          type="button"
                          onClick={() => {
                            setMode("request");
                            setError(null);
                            setNotice(null);
                          }}
                        >
                          Esqueci minha senha
                        </button>
                      </div>
                    </div>
                  </>
                ) : mode === "request" ? (
                  <div className="field">
                    <label className="field__label" htmlFor="reset-email">
                      E-mail
                    </label>
                    <input
                      className="field__input"
                      id="reset-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                    />
                    <div className="field__action">
                      <button
                        className="forgot-link"
                        type="button"
                        onClick={() => {
                          setMode("login");
                          setError(null);
                          setNotice(null);
                        }}
                      >
                        Voltar para entrar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="field">
                      <label className="field__label" htmlFor="new-password">
                        Nova senha
                      </label>
                      <input
                        className="field__input"
                        id="new-password"
                        name="new-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label className="field__label" htmlFor="confirm-password">
                        Confirmar nova senha
                      </label>
                      <input
                        className="field__input"
                        id="confirm-password"
                        name="confirm-password"
                        type="password"
                        autoComplete="new-password"
                        required
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                      />
                      <div className="field__action">
                        <button
                          className="forgot-link"
                          type="button"
                          onClick={() => {
                            setMode("login");
                            setError(null);
                            setNotice(null);
                            setResetToken("");
                            setPassword("");
                            setConfirmPassword("");
                          }}
                        >
                          Voltar para entrar
                        </button>
                      </div>
                    </div>
                  </>
                )}

                <button
                  className="submit-button"
                  type="submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? mode === "login"
                      ? "Entrando..."
                      : "Processando..."
                    : mode === "login"
                      ? "Entrar"
                      : mode === "request"
                        ? "Enviar link de recuperação"
                        : "Redefinir senha"}
                </button>

                {mode === "login" ? (
                  <p className="access-note">
                    Acesso restrito. As permissões são definidas pela sua conta.
                  </p>
                ) : null}
              </form>
            </>
          )}
        </section>

        <footer className="login__footer">
          <p>
            VetCare v{APP_VERSION}{" "}
            <span className="login__footer-separator" aria-hidden="true">
              •
            </span>{" "}
            Segurança e cuidado em um só lugar
          </p>
        </footer>
      </main>
    </div>
  );
}
