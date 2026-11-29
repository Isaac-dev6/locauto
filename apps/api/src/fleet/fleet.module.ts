import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { OrganizationsModule } from "../organizations/organizations.module.js";
import { FleetController } from "./fleet.controller.js";
import { FleetService } from "./fleet.service.js";
import { VehiclePhotosController } from "./vehicle-photos.controller.js";
import { VehiclePhotosService } from "./vehicle-photos.service.js";

@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [FleetController, VehiclePhotosController],
  providers: [FleetService, VehiclePhotosService],
})
export class FleetModule {}
