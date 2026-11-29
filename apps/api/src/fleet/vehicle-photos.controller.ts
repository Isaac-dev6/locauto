import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { CurrentUser } from "../identity/session.guard.js";
import { CurrentTenant, TenantRoute, type TenantContext } from "../organizations/tenant.guard.js";
import { VehiclePhotosService } from "./vehicle-photos.service.js";

/**
 * Photos d'un véhicule. L'envoi se fait en corps brut (`Content-Type: image/jpeg|png|webp`),
 * une photo par requête : le navigateur les réduit avant l'envoi.
 */
@Controller("fleet/vehicles/:vehicleId/photos")
export class VehiclePhotosController {
  constructor(@Inject(VehiclePhotosService) private readonly photos: VehiclePhotosService) {}

  @Get()
  @TenantRoute("fleet.read")
  list(
    @CurrentTenant() tenant: TenantContext,
    @Param("vehicleId", new ParseUUIDPipe()) vehicleId: string,
  ) {
    return this.photos.list(tenant, vehicleId);
  }

  @Post()
  @TenantRoute("fleet.manage")
  add(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("vehicleId", new ParseUUIDPipe()) vehicleId: string,
    @Body() body: unknown,
  ) {
    return this.photos.add(tenant, user, vehicleId, body);
  }

  @Get(":photoId")
  @TenantRoute("fleet.read")
  async content(
    @CurrentTenant() tenant: TenantContext,
    @Param("vehicleId", new ParseUUIDPipe()) vehicleId: string,
    @Param("photoId", new ParseUUIDPipe()) photoId: string,
    @Res() res: Response,
  ) {
    const photo = await this.photos.content(tenant, vehicleId, photoId);
    // Le contenu d'une photo ne change jamais (une nouvelle photo a un nouvel identifiant) :
    // le navigateur peut la garder en cache, mais jamais un cache partagé.
    res
      .status(200)
      .set({
        "Content-Type": photo.contentType,
        "Content-Length": String(photo.data.length),
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      })
      .end(photo.data);
  }

  @Delete(":photoId")
  @TenantRoute("fleet.manage")
  remove(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("vehicleId", new ParseUUIDPipe()) vehicleId: string,
    @Param("photoId", new ParseUUIDPipe()) photoId: string,
  ) {
    return this.photos.remove(tenant, user, vehicleId, photoId);
  }

  @Post(":photoId/cover")
  @HttpCode(200)
  @TenantRoute("fleet.manage")
  makeCover(
    @CurrentTenant() tenant: TenantContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param("vehicleId", new ParseUUIDPipe()) vehicleId: string,
    @Param("photoId", new ParseUUIDPipe()) photoId: string,
  ) {
    return this.photos.makeCover(tenant, user, vehicleId, photoId);
  }
}
