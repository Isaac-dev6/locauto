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
  Put,
  Query,
} from "@nestjs/common";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser } from "../identity/session.guard.js";
import { CurrentTenant, TenantRoute, type TenantContext } from "../organizations/tenant.guard.js";
import { BookingsService } from "./bookings.service.js";
import {
  availableVehiclesQuerySchema,
  bookingSettingsSchema,
  cancelBookingSchema,
  createBlockSchema,
  createBookingSchema,
  dashboardRangeSchema,
  listBlocksQuerySchema,
  listBookingsQuerySchema,
  planningQuerySchema,
  updateBookingSchema,
  type AvailableVehiclesQuery,
  type BookingSettingsInput,
  type CancelBookingInput,
  type CreateBlockInput,
  type CreateBookingInput,
  type DashboardRange,
  type ListBookingsQuery,
  type PlanningQuery,
  type UpdateBookingInput,
} from "./schemas.js";

@Controller("bookings")
export class BookingsController {
  constructor(@Inject(BookingsService) private readonly bookings: BookingsService) {}

  @Get("settings")
  @TenantRoute("bookings.read")
  settings(@CurrentTenant() tenant: TenantContext) {
    return this.bookings.getSettings(tenant);
  }

  @Put("settings")
  @TenantRoute("pricing.manage")
  updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(bookingSettingsSchema)) body: BookingSettingsInput,
  ) {
    return this.bookings.updateSettings(tenant, user, body);
  }

  @Get("available-vehicles")
  @TenantRoute("bookings.manage")
  availableVehicles(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(availableVehiclesQuerySchema)) query: AvailableVehiclesQuery,
  ) {
    return this.bookings.availableVehicles(tenant, query);
  }

  @Get("planning")
  @TenantRoute("bookings.read")
  planning(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(planningQuerySchema)) query: PlanningQuery,
  ) {
    return this.bookings.planning(tenant, query);
  }

  @Get()
  @TenantRoute("bookings.read")
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(listBookingsQuerySchema)) query: ListBookingsQuery,
  ) {
    return this.bookings.list(tenant, query);
  }

  @Get(":id")
  @TenantRoute("bookings.read")
  get(@CurrentTenant() tenant: TenantContext, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.bookings.get(tenant, id);
  }

  @Post()
  @TenantRoute("bookings.manage")
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBookingSchema)) body: CreateBookingInput,
  ) {
    return this.bookings.create(tenant, user, body);
  }

  @Patch(":id")
  @TenantRoute("bookings.manage")
  update(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(updateBookingSchema)) body: UpdateBookingInput,
  ) {
    return this.bookings.update(tenant, user, id, body);
  }

  @Post(":id/cancel")
  @HttpCode(200)
  @TenantRoute("bookings.manage")
  cancel(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body(new ZodValidationPipe(cancelBookingSchema)) body: CancelBookingInput,
  ) {
    return this.bookings.cancel(tenant, user, id, body);
  }
}

/** Indisponibilités hors réservation : entretien, immobilisation. */
@Controller("availability/blocks")
export class AvailabilityController {
  constructor(@Inject(BookingsService) private readonly bookings: BookingsService) {}

  @Get()
  @TenantRoute("fleet.read")
  list(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(listBlocksQuerySchema)) query: { vehicleId: string },
  ) {
    return this.bookings.listBlocks(tenant, query.vehicleId);
  }

  @Post()
  @TenantRoute("fleet.manage")
  create(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBlockSchema)) body: CreateBlockInput,
  ) {
    return this.bookings.createBlock(tenant, user, body);
  }

  @Delete(":id")
  @HttpCode(204)
  @TenantRoute("fleet.manage")
  async remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    await this.bookings.removeBlock(tenant, user, id);
  }
}

/** Tableau de bord : la journée (bookings.read) et les indicateurs du mois (stats.read). */
@Controller("dashboard")
export class DashboardController {
  constructor(@Inject(BookingsService) private readonly bookings: BookingsService) {}

  @Get("today")
  @TenantRoute("bookings.read")
  today(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(dashboardRangeSchema)) query: DashboardRange,
  ) {
    return this.bookings.today(tenant, query);
  }

  @Get("stats")
  @TenantRoute("stats.read")
  stats(
    @CurrentTenant() tenant: TenantContext,
    @Query(new ZodValidationPipe(dashboardRangeSchema)) query: DashboardRange,
  ) {
    return this.bookings.stats(tenant, query);
  }
}
