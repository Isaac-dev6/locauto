import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser } from "../identity/session.guard.js";
import { AdminRoute } from "./admin.guard.js";
import { AdminService } from "./admin.service.js";
import {
  listOrganizationsQuerySchema,
  suspendOrganizationSchema,
  type ListOrganizationsQuery,
  type SuspendOrganizationInput,
} from "./schemas.js";

@Controller("admin")
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get("overview")
  @AdminRoute()
  overview() {
    return this.admin.overview();
  }

  @Get("organizations")
  @AdminRoute()
  list(@Query(new ZodValidationPipe(listOrganizationsQuerySchema)) query: ListOrganizationsQuery) {
    return this.admin.listOrganizations(query);
  }

  @Get("organizations/:id")
  @AdminRoute()
  get(@Param("id", ParseUUIDPipe) id: string) {
    return this.admin.getOrganization(id);
  }

  @Post("organizations/:id/suspend")
  @HttpCode(200)
  @AdminRoute()
  suspend(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(suspendOrganizationSchema)) body: SuspendOrganizationInput,
  ) {
    return this.admin.suspend(id, user, body);
  }

  @Post("organizations/:id/reactivate")
  @HttpCode(200)
  @AdminRoute()
  reactivate(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.admin.reactivate(id, user);
  }
}
