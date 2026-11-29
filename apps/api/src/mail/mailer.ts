import { appendFile } from "node:fs/promises";
import { Logger } from "@nestjs/common";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

export const MAILER = Symbol("MAILER");

/**
 * Développement et tests uniquement : n'envoie AUCUN e-mail.
 * Les messages sont gardés en mémoire (pour les tests) et écrits dans les journaux (pour le développement).
 * L'API refuse de démarrer en production avec ce mode.
 */
export class ConsoleMailer implements Mailer {
  private readonly logger = new Logger("ConsoleMailer");
  readonly sent: MailMessage[] = [];

  constructor(
    private readonly log = true,
    private readonly outboxFile?: string,
  ) {}

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    if (this.outboxFile) {
      await appendFile(
        this.outboxFile,
        `${JSON.stringify({ ...message, at: new Date().toISOString() })}\n`,
      );
    }
    if (this.log) {
      this.logger.log(
        `[E-MAIL NON ENVOYÉ — mode développement] à ${message.to} : ${message.subject}\n${message.text}`,
      );
    }
  }
}

/** Envoi réel via l'API transactionnelle de Brevo. */
export class BrevoMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: { email: string; name: string },
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send(message: MailMessage): Promise<void> {
    const response = await this.fetchImpl("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": this.apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender: this.from,
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
      }),
    });
    if (!response.ok) {
      throw new Error(`Brevo a refusé l'envoi (HTTP ${response.status})`);
    }
  }
}
