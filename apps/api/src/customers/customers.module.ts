import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { OrganizationsModule } from "../organizations/organizations.module.js";
import { CustomersController } from "./customers.controller.js";
import { CustomersService } from "./customers.service.js";

@Module({
  imports: [IdentityModule, OrganizationsModule],
  controllers: [CustomersController],
  providers: [CustomersService],
})
export class CustomersModule {}
