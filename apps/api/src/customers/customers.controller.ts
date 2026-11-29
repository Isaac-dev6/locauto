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
  Query,
} from "@nestjs/common";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser } from "../identity/session.guard.js";
import { CurrentTenant, TenantRoute, type TenantContext } from "../organizations/tenant.guard.js";
import { CustomersService } from "./customers.service.js";
import {
  createCustomerSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
  type CreateCustomerInput,
  type ListCustomersQuery,
  type UpdateCustomerInput,
} from "./schemas.js";

@Controller("customers")
export class CustomersController {
  constructor(@Inject(CustomersService) private readonly customers: CustomersService) {}

  @Get()
  @TenantRoute("customers.read")
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(listCustomersQuerySchema)) query: ListCustomersQuery,
  ) {
    return this.customers.list(tenant, query);
  }

  @Get(":id")
  @TenantRoute("customers.read")
  get(@CurrentTenant() tenant: TenantContext, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.customers.get(tenant, id);
  }

  @Post()
  @TenantRoute("customers.manage")
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCustomerSchema)) body: CreateCustomerInput,
  ) {
    return this.customers.create(tenant, user, body);
  }

  @Patch(":id")
  @TenantRoute("customers.manage")
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateCustomerSchema)) body: UpdateCustomerInput,
  ) {
    return this.customers.update(tenant, user, id, body);
  }

  @Post(":id/archive")
  @HttpCode(200)
  @TenantRoute("customers.manage")
  archive(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.customers.setArchived(tenant, user, id, true);
  }

  @Post(":id/restore")
  @HttpCode(200)
  @TenantRoute("customers.manage")
  restore(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.customers.setArchived(tenant, user, id, false);
  }

  @Delete(":id")
  @HttpCode(204)
  @TenantRoute("customers.manage")
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    await this.customers.remove(tenant, user, id);
  }
}
