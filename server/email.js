const RESEND_EMAILS_URL = "https://api.resend.com/emails";

/**
 * @param {{ resendApiKey?: string, emailFrom?: string }} config
 * @returns {((message: { email: string, name: string, resetUrl: string }) => Promise<void>) | undefined}
 */
export function createResendPasswordResetSender({
  resendApiKey,
  emailFrom,
}) {
  if (!resendApiKey || !emailFrom) {
    return undefined;
  }

  return async function sendPasswordResetEmail({
    email,
    name,
    resetUrl,
  }) {
    const response = await fetch(RESEND_EMAILS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: emailFrom,
        to: [email],
        subject: "Redefinição da senha do VetCare",
        text:
          `Olá, ${name}.\n\n` +
          "Recebemos uma solicitação para redefinir a senha da sua conta VetCare.\n" +
          `Acesse este link em até 30 minutos: ${resetUrl}\n\n` +
          "Se você não solicitou a redefinição, ignore este e-mail.",
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const error = new Error(
        `O Resend respondeu com HTTP ${response.status}.`,
      );
      error.status = response.status;
      throw error;
    }
  };
}
