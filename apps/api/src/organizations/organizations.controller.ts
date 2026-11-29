import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser, SessionGuard } from "../identity/session.guard.js";
import { OrganizationsService } from "./organizations.service.js";
import type { Role } from "./permissions.js";
import {
  acceptInvitationSchema,
  changeRoleSchema,
  createOrganizationSchema,
  inviteSchema,
  switchOrganizationSchema,
  type CreateOrganizationInput,
  type InviteInput,
} from "./schemas.js";
import { CurrentTenant, TenantRoute, type TenantContext } from "./tenant.guard.js";

@Controller()
export class OrganizationsController {
  constructor(@Inject(OrganizationsService) private readonly orgs: OrganizationsService) {}

  @Post("organizations")
  @UseGuards(SessionGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: CreateOrganizationInput,
  ) {
    return this.orgs.create(user, body);
  }

  @Post("organizations/switch")
  @HttpCode(204)
  @UseGuards(SessionGuard)
  async switch(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(switchOrganizationSchema)) body: { organizationId: string },
  ) {
    await this.orgs.switchActive(user, body.organizationId);
  }

  @Get("organizations/current")
  @TenantRoute()
  current(@CurrentTenant() tenant: TenantContext) {
    return this.orgs.current(tenant);
  }

  @Get("organizations/current/members")
  @TenantRoute("members.read")
  members(@CurrentTenant() tenant: TenantContext) {
    return this.orgs.listMembers(tenant);
  }

  @Patch("organizations/current/members/:userId")
  @HttpCode(204)
  @TenantRoute("members.manage")
  async changeRole(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("userId", new ParseUUIDPipe()) userId: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) body: { role: Role },
  ) {
    await this.orgs.changeRole(tenant, user, userId, body.role);
  }

  @Delete("organizations/current/members/:userId")
  @HttpCode(204)
  @TenantRoute("members.manage")
  async removeMember(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("userId", new ParseUUIDPipe()) userId: string,
  ) {
    await this.orgs.removeMember(tenant, user, userId);
  }

  @Get("organizations/current/invitations")
  @TenantRoute("members.manage")
  invitations(@CurrentTenant() tenant: TenantContext) {
    return this.orgs.listInvitations(tenant);
  }

  @Post("organizations/current/invitations")
  @TenantRoute("members.manage")
  invite(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(inviteSchema)) body: InviteInput,
  ) {
    return this.orgs.invite(tenant, user, body);
  }

  @Delete("organizations/current/invitations/:id")
  @HttpCode(204)
  @TenantRoute("members.manage")
  async revokeInvitation(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    await this.orgs.revokeInvitation(tenant, user, id);
  }

  @Post("invitations/accept")
  @UseGuards(SessionGuard)
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: { token: string },
  ) {
    return this.orgs.acceptInvitation(user, body.token);
  }
}
