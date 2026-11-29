import { Global, Module } from "@nestjs/common";
import { ENV, type Env } from "../config/env.js";
import { BrevoMailer, ConsoleMailer, MAILER, type Mailer } from "./mailer.js";

@Global()
@Module({
  providers: [
    {
      provide: MAILER,
      inject: [ENV],
      useFactory: (env: Env): Mailer =>
        env.MAIL_PROVIDER === "brevo"
          ? new BrevoMailer(env.BREVO_API_KEY!, {
              email: env.MAIL_FROM_EMAIL,
              name: env.MAIL_FROM_NAME,
            })
          : new ConsoleMailer(env.NODE_ENV !== "test", env.MAIL_OUTBOX_FILE),
    },
  ],
  exports: [MAILER],
})
export class MailModule {}
