/**
 * Page provisoire. Aucune fonctionnalité n'est encore disponible :
 * elle sert seulement à vérifier que l'application web se construit et se déploie.
 */
export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center px-6">
      <p className="text-sm font-medium tracking-wide text-ink-muted uppercase">Locauto</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        Le logiciel de gestion des loueurs de voitures.
      </h1>
      <p className="mt-4 text-ink-muted">
        En cours de construction. Aucune fonctionnalité n’est encore ouverte.
      </p>
    </main>
  );
}
