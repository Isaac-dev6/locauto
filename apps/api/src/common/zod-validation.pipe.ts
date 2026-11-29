import { type PipeTransform, UnprocessableEntityException } from "@nestjs/common";
import type { ZodType } from "zod";

/** Valide le corps d'une requête avec un schéma Zod ; renvoie 422 VALIDATION_FAILED avec le détail des champs. */
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw new UnprocessableEntityException({
        code: "VALIDATION_FAILED",
        message: "Certains champs sont invalides.",
        details: result.error.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
      });
    }
    return result.data;
  }
}
