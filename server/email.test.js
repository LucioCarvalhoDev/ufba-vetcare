import assert from "node:assert/strict";
import test from "node:test";
import { createResendPasswordResetSender } from "./email.js";

test("Resend sender remains unavailable without its required configuration", () => {
  assert.equal(
    createResendPasswordResetSender({ resendApiKey: "test-key" }),
    undefined,
  );
  assert.equal(
    createResendPasswordResetSender({ emailFrom: "test@example.com" }),
    undefined,
  );
});

test("Resend sender sends the reset link using its HTTP API", async () => {
  const originalFetch = globalThis.fetch;
  let capturedRequest;
  globalThis.fetch = async (url, options) => {
    capturedRequest = { url, options };
    return new Response(null, { status: 202 });
  };

  try {
    const sendEmail = createResendPasswordResetSender({
      resendApiKey: "test-api-key",
      emailFrom: "VetCare <no-reply@example.com>",
    });

    await sendEmail({
      email: "tutor@example.com",
      name: "Tutor",
      resetUrl: "https://vetcare.example/#reset_token=token",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(capturedRequest.url, "https://api.resend.com/emails");
  assert.equal(capturedRequest.options.method, "POST");
  assert.equal(
    capturedRequest.options.headers.Authorization,
    "Bearer test-api-key",
  );
  const payload = JSON.parse(capturedRequest.options.body);
  assert.equal(payload.from, "VetCare <no-reply@example.com>");
  assert.deepEqual(payload.to, ["tutor@example.com"]);
  assert.equal(payload.subject, "Redefinição da senha do VetCare");
  assert.match(payload.text, /https:\/\/vetcare\.example\/#reset_token=token/);
});

test("Resend sender reports provider HTTP failures", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 503 });

  try {
    const sendEmail = createResendPasswordResetSender({
      resendApiKey: "test-api-key",
      emailFrom: "VetCare <no-reply@example.com>",
    });

    await assert.rejects(
      sendEmail({
        email: "tutor@example.com",
        name: "Tutor",
        resetUrl: "https://vetcare.example/#reset_token=token",
      }),
      (error) => error.status === 503,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
