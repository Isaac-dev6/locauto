import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser } from "../identity/session.guard.js";
import { CurrentTenant, TenantRoute, type TenantContext } from "../organizations/tenant.guard.js";
import { FleetService } from "./fleet.service.js";
import {
  createVehicleSchema,
  listVehiclesQuerySchema,
  updateVehicleSchema,
  type CreateVehicleInput,
  type UpdateVehicleInput,
} from "./schemas.js";

@Controller("fleet/vehicles")
export class FleetController {
  constructor(@Inject(FleetService) private readonly fleet: FleetService) {}

  @Get()
  @TenantRoute("fleet.read")
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(listVehiclesQuerySchema))
    query: { status: "active" | "retired" | "all" },
  ) {
    return this.fleet.list(tenant, query.status);
  }

  @Get(":id")
  @TenantRoute("fleet.read")
  get(@CurrentTenant() tenant: TenantContext, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.fleet.get(tenant, id);
  }

  @Post()
  @TenantRoute("fleet.manage")
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createVehicleSchema)) body: CreateVehicleInput,
  ) {
    return this.fleet.create(tenant, user, body);
  }

  @Patch(":id")
  @TenantRoute("fleet.manage")
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateVehicleSchema)) body: UpdateVehicleInput,
  ) {
    return this.fleet.update(tenant, user, id, body);
  }

  @Post(":id/retire")
  @HttpCode(200)
  @TenantRoute("fleet.manage")
  retire(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.fleet.retire(tenant, user, id);
  }

  @Post(":id/reinstate")
  @HttpCode(200)
  @TenantRoute("fleet.manage")
  reinstate(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.fleet.reinstate(tenant, user, id);
  }
}
