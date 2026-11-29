import {
  type DynamicModule,
  type MiddlewareConsumer,
  Module,
  type NestModule,
} from "@nestjs/common";
import { ENV, type Env } from "./config/env.js";
import { AdminModule } from "./admin/admin.module.js";
import { OriginCheckMiddleware } from "./common/origin.middleware.js";
import { DatabaseModule } from "./database/database.module.js";
import { HealthController } from "./health/health.controller.js";
import { IdentityModule } from "./identity/identity.module.js";
import { MailModule } from "./mail/mail.module.js";
import { BookingsModule } from "./bookings/bookings.module.js";
import { CustomersModule } from "./customers/customers.module.js";
import { FleetModule } from "./fleet/fleet.module.js";
import { OrganizationsModule } from "./organizations/organizations.module.js";

@Module({})
export class AppModule implements NestModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        DatabaseModule,
        MailModule,
        IdentityModule,
        OrganizationsModule,
        FleetModule,
        CustomersModule,
        BookingsModule,
        AdminModule,
      ],
      controllers: [HealthController],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(OriginCheckMiddleware).forRoutes("*");
  }
}
