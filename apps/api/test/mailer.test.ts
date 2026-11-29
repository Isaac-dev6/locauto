import { describe, expect, it, vi } from "vitest";
import { BrevoMailer } from "../src/mail/mailer.js";

describe("BrevoMailer", () => {
  it("appelle l'API Brevo avec la clé et le contenu attendus", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 201 }));
    const mailer = new BrevoMailer(
      "cle-test",
      { email: "no-reply@locauto.fr", name: "Locauto" },
      fetchMock,
    );
    await mailer.send({ to: "client@example.fr", subject: "Sujet", text: "Corps" });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(init.headers["api-key"]).toBe("cle-test");
    expect(JSON.parse(init.body)).toEqual({
      sender: { email: "no-reply@locauto.fr", name: "Locauto" },
      to: [{ email: "client@example.fr" }],
      subject: "Sujet",
      textContent: "Corps",
    });
  });

  it("signale un refus de Brevo", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    const mailer = new BrevoMailer("mauvaise-cle", { email: "a@b.fr", name: "L" }, fetchMock);
    await expect(mailer.send({ to: "x@y.fr", subject: "s", text: "t" })).rejects.toThrow(/401/);
  });
});
