"use client";

import { useState } from "react";
import { ApiError, errorMessage } from "./api";

/** État commun d'un formulaire : envoi en cours, erreur globale, erreurs par champ. */
export function useSubmit() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function run(action: () => Promise<void>, localErrors: Record<string, string> = {}) {
    setError(null);
    setMessage(null);
    setFieldErrors(localErrors);
    if (Object.keys(localErrors).length > 0) return;
    setPending(true);
    try {
      await action();
    } catch (e) {
      const apiError = e instanceof ApiError ? e : new ApiError(0, "UNKNOWN", errorMessage(e));
      const fields = apiError.fieldErrors();
      setFieldErrors(fields);
      setError(apiError);
      setMessage(
        Object.keys(fields).length > 0 ? "Corrigez les champs indiqués." : apiError.message,
      );
    } finally {
      setPending(false);
    }
  }

  /** Efface l'erreur d'un champ dès que la personne le corrige (à brancher sur `onChange` du formulaire). */
  function clearField(event: { target: EventTarget | null }) {
    const name = (event.target as HTMLInputElement | null)?.name;
    if (!name || !(name in fieldErrors)) return;
    setFieldErrors(({ [name]: _removed, ...rest }) => rest);
  }

  return { pending, error, message, fieldErrors, run, clearField };
}
