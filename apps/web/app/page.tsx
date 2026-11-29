import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";

/**
 * Page d'accueil provisoire. La vitrine publique (marketplace) arrive en phase 3 :
 * d'ici là, cette page mène uniquement vers l'espace des professionnels.
 */
export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between px-6">
        <Logo />
        <ButtonLink href="/connexion" variant="ghost" size="sm">
          Se connecter
        </ButtonLink>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 pb-24">
        <p className="text-sm font-medium text-brand">Pour les loueurs de voitures</p>
        <h1 className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-ink sm:text-[44px] sm:leading-[1.1]">
          Gérez votre flotte, vos réservations et vos clients au même endroit.
        </h1>
        <p className="mt-5 max-w-xl text-lg text-ink-muted">
          Locauto est en cours de construction. Les premières agences peuvent dès maintenant créer
          leur espace et inviter leur équipe.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/inscription" size="lg">
            Créer un compte
          </ButtonLink>
          <ButtonLink href="/connexion" variant="secondary" size="lg">
            Se connecter
          </ButtonLink>
        </div>
      </main>
    </div>
  );
}
