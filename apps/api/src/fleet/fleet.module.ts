import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { OrganizationsModule } from "../organizations/organizations.module.js";
import { FleetController } from "./fleet.controller.js";
import { FleetService } from "./fleet.service.js";

@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [FleetController],
  providers: [FleetService],
})
export class FleetModule {}
