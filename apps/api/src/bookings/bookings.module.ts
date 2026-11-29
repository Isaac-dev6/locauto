import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { OrganizationsModule } from "../organizations/organizations.module.js";
import { AvailabilityController, BookingsController } from "./bookings.controller.js";
import { BookingsService } from "./bookings.service.js";

@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [BookingsController, AvailabilityController],
  providers: [BookingsService],
})
export class BookingsModule {}
