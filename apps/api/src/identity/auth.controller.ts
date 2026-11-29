import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { ENV, type Env } from "../config/env.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { IdentityService, SESSION_TTL_MS, type AuthenticatedUser } from "./identity.service.js";
import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  tokenSchema,
  type LoginInput,
  type SignupInput,
} from "./schemas.js";
import { CurrentUser, SESSION_COOKIE, SessionGuard } from "./session.guard.js";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Post("signup")
  @HttpCode(202)
  async signup(@Body(new ZodValidationPipe(signupSchema)) body: SignupInput) {
    await this.identity.signup(body);
    return {
      message: "Si cette adresse est valide, un e-mail de confirmation vient d'être envoyé.",
    };
  }

  @Post("verify-email")
  @HttpCode(204)
  async verifyEmail(@Body(new ZodValidationPipe(tokenSchema)) body: { token: string }) {
    await this.identity.verifyEmail(body.token);
  }

  @Post("verify-email/resend")
  @HttpCode(202)
  async resendVerification(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string },
  ) {
    await this.identity.resendVerification(body.email);
    return {
      message: "Si un compte non confirmé existe pour cette adresse, un nouveau lien a été envoyé.",
    };
  }

  @Post("login")
  @HttpCode(204)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token } = await this.identity.login(body, {
      ip: req.ip ?? null,
      userAgent: req.headers["user-agent"] ?? null,
    });
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: this.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_TTL_MS,
    });
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async logout(@CurrentUser() user: AuthenticatedUser, @Res({ passthrough: true }) res: Response) {
    await this.identity.logout(user.sessionId);
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  @Get("me")
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.identity.getProfile(user.id);
  }

  @Get("sessions")
  @UseGuards(SessionGuard)
  sessions(@CurrentUser() user: AuthenticatedUser) {
    return this.identity.listSessions(user.id, user.sessionId);
  }

  @Delete("sessions/:id")
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async revokeSession(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    const ok = await this.identity.revokeSession(user.id, id);
    if (!ok) throw new NotFoundException({ code: "NOT_FOUND", message: "Session introuvable." });
  }

  @Post("password/forgot")
  @HttpCode(202)
  async forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string }) {
    await this.identity.requestPasswordReset(body.email);
    return { message: "Si un compte existe pour cette adresse, un e-mail vient d'être envoyé." };
  }

  @Post("password/reset")
  @HttpCode(204)
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: { token: string; password: string },
  ) {
    await this.identity.resetPassword(body.token, body.password);
  }
}
