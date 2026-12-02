import { useEffect, useRef, useState } from "react";
import type { ManagedUser } from "../types/users";

type CopyState = "idle" | "copied" | "error";

type PasswordResetDialogProps = {
  user: ManagedUser;
  password: string;
  onClose: () => void;
};

export default function PasswordResetDialog({
  user,
  password,
  onClose,
}: PasswordResetDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const [copyState, setCopyState] = useState<CopyState>("idle");

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog) {
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    copyButtonRef.current?.focus();
  }, []);

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Área de transferência indisponível.");
      }

      await navigator.clipboard.writeText(password);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  function handleClose() {
    setCopyState("idle");
    onClose();
  }

  return (
    <dialog
      className="password-reset-dialog"
      ref={dialogRef}
      aria-labelledby="password-reset-title"
      aria-describedby="password-reset-description password-reset-warning"
      onClose={handleClose}
    >
      <div className="password-reset-dialog__body">
        <header className="password-reset-dialog__header">
          <p className="password-reset-dialog__eyebrow">Segurança</p>
          <h2 id="password-reset-title">Senha redefinida</h2>
          <p id="password-reset-description">
            A senha de <strong>{user.name}</strong> ({user.email}) foi
            redefinida. Copie e entregue ao usuário.
          </p>
        </header>

        <div className="password-reset-dialog__field">
          <label htmlFor="password-reset-value">Senha temporária</label>
          <div className="password-reset-dialog__value-row">
            <input
              id="password-reset-value"
              className="password-reset-dialog__value"
              type="text"
              value={password}
              readOnly
              autoComplete="off"
              spellCheck={false}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              className="button button--ghost password-reset-dialog__copy"
              type="button"
              ref={copyButtonRef}
              onClick={handleCopy}
            >
              {copyState === "copied" ? "Copiado!" : "Copiar"}
            </button>
          </div>
          <p
            className="password-reset-dialog__feedback"
            role="status"
            aria-live="polite"
          >
            {copyState === "copied"
              ? "Senha copiada para a área de transferência."
              : copyState === "error"
                ? "Não foi possível copiar automaticamente. Selecione a senha e copie manualmente."
                : "\u00a0"}
          </p>
        </div>

        <p
          className="password-reset-dialog__warning"
          id="password-reset-warning"
          role="alert"
        >
          Esta senha será exibida apenas uma vez. Anote-a agora; ela não poderá
          ser consultada novamente.
        </p>

        <footer className="password-reset-dialog__actions">
          <button
            className="button button--primary"
            type="button"
            onClick={() => dialogRef.current?.close()}
          >
            Fechar
          </button>
        </footer>
      </div>
    </dialog>
  );
}
