"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { VehicleThumb } from "@/components/fleet/vehicle-silhouette";
import { api } from "@/lib/api";
import type { Booking } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { customerName, type Customer } from "@/lib/customers";
import { formatDateTime } from "@/lib/dates";
import { usePro } from "@/lib/pro-context";
import { matches } from "@/lib/search";
import { formatRegistration, type Vehicle } from "@/lib/vehicles";

/** Ouvre la recherche rapide depuis n'importe quel bouton de l'interface. */
export const OPEN_SEARCH_EVENT = "locauto:recherche";
export function openSearch() {
  window.dispatchEvent(new Event(OPEN_SEARCH_EVENT));
}

interface Item {
  id: string;
  group: "Actions" | "Pages" | "Véhicules" | "Clients" | "Réservations";
  label: string;
  detail?: string;
  href: string;
  vehicle?: Pick<Vehicle, "id" | "category" | "color" | "coverPhotoId">;
}

const PER_GROUP = 5;

/**
 * Recherche rapide (⌘K ou Ctrl+K) : pages, actions, véhicules, clients et réservations de
 * l'agence, selon les droits du rôle. Les données viennent de l'API, rien n'est inventé.
 */
export function CommandPalette() {
  const router = useRouter();
  const { can, current } = usePro();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [fleet, setFleet] = useState<Vehicle[] | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const listId = useId();
  const timeZone = current?.organization.timezone ?? "Europe/Paris";

  const show = useCallback(() => {
    restore.current = document.activeElement as HTMLElement | null;
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setCustomers([]);
    setBookings([]);
    restore.current?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close();
        else show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, show);
    };
  }, [open, show, close]);

  useEffect(() => {
    if (open) requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  // La flotte est chargée à l'ouverture et filtrée sur place (quelques dizaines de véhicules).
  useEffect(() => {
    if (!open || !can("fleet.read")) return;
    api<Vehicle[]>("/fleet/vehicles?status=all")
      .then(setFleet)
      .catch(() => setFleet([]));
  }, [open, can]);

  // Clients et réservations : recherchés par l'API dès deux caractères.
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setCustomers([]);
      setBookings([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (can("customers.read")) {
        api<Customer[]>(`/customers?${new URLSearchParams({ q, status: "all" }).toString()}`)
          .then((list) => !cancelled && setCustomers(list))
          .catch(() => undefined);
      }
      if (can("bookings.read")) {
        api<Booking[]>(`/bookings?${new URLSearchParams({ q, scope: "all" }).toString()}`)
          .then((list) => !cancelled && setBookings(list))
          .catch(() => undefined);
      }
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, can]);

  const items = useMemo<Item[]>(() => {
    const q = query.trim();
    const actions: Item[] = [
      ...(can("bookings.manage")
        ? [{ id: "a-resa", label: "Nouvelle réservation", href: "/pro/reservations/nouvelle" }]
        : []),
      ...(can("fleet.manage")
        ? [{ id: "a-vehicule", label: "Ajouter un véhicule", href: "/pro/flotte/nouveau" }]
        : []),
      ...(can("customers.manage")
        ? [{ id: "a-client", label: "Nouveau client", href: "/pro/clients/nouveau" }]
        : []),
    ].map((a) => ({ ...a, group: "Actions" as const }));
    const pages: Item[] = [
      { id: "p-accueil", label: "Aujourd'hui", href: "/pro" },
      ...(can("bookings.read")
        ? [
            { id: "p-resa", label: "Réservations", href: "/pro/reservations" },
            { id: "p-planning", label: "Planning", href: "/pro/planning" },
          ]
        : []),
      ...(can("fleet.read") ? [{ id: "p-flotte", label: "Flotte", href: "/pro/flotte" }] : []),
      ...(can("customers.read")
        ? [{ id: "p-clients", label: "Clients", href: "/pro/clients" }]
        : []),
      ...(can("members.read") ? [{ id: "p-equipe", label: "Équipe", href: "/pro/equipe" }] : []),
      ...(can("pricing.manage")
        ? [{ id: "p-reglages", label: "Réglages", href: "/pro/reglages" }]
        : []),
    ].map((p) => ({ ...p, group: "Pages" as const }));

    if (!q) return [...actions, ...pages];

    const vehicles: Item[] = (fleet ?? [])
      .filter((v) => matches(q, `${v.make} ${v.model}`, v.registration, v.color))
      .slice(0, PER_GROUP)
      .map((v) => ({
        id: `v-${v.id}`,
        group: "Véhicules",
        label: `${v.make} ${v.model}`,
        detail: [formatRegistration(v.registration), v.color, v.retiredAt ? "retiré" : null]
          .filter(Boolean)
          .join(" · "),
        href: `/pro/flotte/${v.id}`,
        vehicle: v,
      }));
    const people: Item[] = customers.slice(0, PER_GROUP).map((c) => ({
      id: `c-${c.id}`,
      group: "Clients",
      label: customerName(c),
      detail: [c.companyName, c.email, c.archivedAt ? "archivé" : null].filter(Boolean).join(" · "),
      href: `/pro/clients/${c.id}`,
    }));
    const rentals: Item[] = bookings.slice(0, PER_GROUP).map((b) => ({
      id: `b-${b.id}`,
      group: "Réservations",
      label: `${b.reference} · ${customerName(b.customer)}`,
      detail: [
        `${b.vehicle.make} ${b.vehicle.model}`,
        formatDateTime(b.startsAt, timeZone),
        b.status === "cancelled" ? "annulée" : null,
      ]
        .filter(Boolean)
        .join(" · "),
      href: `/pro/reservations/${b.id}`,
      vehicle: b.vehicle,
    }));
    return [
      ...[...actions, ...pages].filter((i) => matches(q, i.label)),
      ...vehicles,
      ...people,
      ...rentals,
    ];
  }, [query, fleet, customers, bookings, can, timeZone]);

  useEffect(() => setActive(0), [query]);
  const safeActive = Math.min(active, Math.max(0, items.length - 1));

  function go(item: Item | undefined) {
    if (!item) return;
    close();
    router.push(item.href);
  }

  if (!open) return null;

  const groups = items.reduce<
    Array<{ name: Item["group"]; items: Array<Item & { index: number }> }>
  >((acc, item, index) => {
    const last = acc[acc.length - 1];
    if (last && last.name === item.group) last.items.push({ ...item, index });
    else acc.push({ name: item.group, items: [{ ...item, index }] });
    return acc;
  }, []);
  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label="Recherche rapide"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Fermer la recherche"
        className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
        onClick={close}
      />
      <div className="relative mx-auto mt-[10vh] w-[min(40rem,calc(100%-2rem))] overflow-hidden rounded-lg bg-surface shadow-pop">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <svg
            viewBox="0 0 20 20"
            className="size-5 shrink-0 text-ink-subtle"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.5 13.5 3.5 3.5" strokeLinecap="round" />
          </svg>
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={items.length > 0 ? optionId(safeActive) : undefined}
            aria-autocomplete="list"
            aria-label="Rechercher dans l'espace pro"
            placeholder="Véhicule, client, réservation, page…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                close();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((safeActive + 1) % Math.max(1, items.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((safeActive - 1 + items.length) % Math.max(1, items.length));
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(items[safeActive]);
              }
            }}
            className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink placeholder:text-ink-subtle focus:outline-none"
          />
          <kbd className="hidden rounded border border-line px-1.5 py-0.5 text-[11px] text-ink-subtle sm:inline">
            Échap
          </kbd>
        </div>
        <div
          id={listId}
          role="listbox"
          aria-label="Résultats"
          className="max-h-[60vh] overflow-y-auto p-2"
        >
          {items.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-ink-muted">
              {query.trim().length < 2 ? "Tapez au moins deux caractères." : "Aucun résultat."}
            </p>
          ) : (
            groups.map((group) => (
              <div key={group.name} role="group" aria-label={group.name} className="py-1">
                <p className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-[0.1em] text-ink-subtle uppercase">
                  {group.name}
                </p>
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    id={optionId(item.index)}
                    role="option"
                    aria-selected={item.index === safeActive}
                    onMouseMove={() => setActive(item.index)}
                    onClick={() => go(item)}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-[10px] px-3 py-2",
                      item.index === safeActive ? "bg-brand-soft" : "",
                    )}
                  >
                    {item.vehicle ? (
                      <VehicleThumb
                        category={item.vehicle.category}
                        color={item.vehicle.color}
                        vehicleId={item.vehicle.id}
                        photoId={item.vehicle.coverPhotoId}
                        className="w-14 shrink-0"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs text-ink-muted"
                      >
                        {item.group === "Actions"
                          ? "+"
                          : item.group === "Clients"
                            ? item.label[0]
                            : "→"}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {item.label}
                      </span>
                      {item.detail && (
                        <span className="block truncate text-xs text-ink-muted">{item.detail}</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
        <p className="hidden border-t border-line px-4 py-2 text-xs text-ink-subtle sm:block">
          ↑ ↓ pour choisir · Entrée pour ouvrir · ⌘K ou Ctrl+K pour ouvrir ou fermer
        </p>
      </div>
    </div>
  );
}
