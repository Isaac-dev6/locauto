import { expect, test, type Page } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

/**
 * Image d'essai fabriquée par le navigateur (1 600 × 1 000 px), clairement étiquetée « Photo
 * d'essai » : les tests n'utilisent aucune vraie photo de véhicule.
 */
async function testPhoto(page: Page, label: string, hue: number): Promise<Buffer> {
  const studio = await page.context().newPage();
  await studio.setViewportSize({ width: 1600, height: 1000 });
  await studio.setContent(`
    <body style="margin:0">
      <div id="photo" style="width:1600px;height:1000px;position:relative;overflow:hidden;
        background:linear-gradient(160deg,hsl(${hue} 35% 78%),hsl(${hue} 30% 42%));
        font-family:sans-serif;color:white">
        <div style="position:absolute;left:-10%;right:-10%;bottom:-260px;height:520px;border-radius:50%;
          background:hsl(${hue} 20% 22% / .55)"></div>
        <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;
          justify-content:center;gap:24px">
          <div style="font-size:120px;font-weight:800;letter-spacing:-3px">Photo d'essai</div>
          <div style="font-size:56px;opacity:.85">${label}</div>
        </div>
      </div>
    </body>`);
  const buffer = await studio.locator("#photo").screenshot({ type: "png" });
  await studio.close();
  return buffer;
}

test("une gérante ajoute des photos : la photo principale remplace le dessin partout", async ({
  page,
}) => {
  await ownerWithAgency(page, `photos-${run}@agence-e2e.fr`, "Location Bastille");
  const api = page.request;
  const ids: string[] = [];
  for (const [registration, make, model, category, color] of [
    ["AB-123-CD", "Renault", "Clio", "compact", "Bleu nuit"],
    ["GH-482-KL", "Peugeot", "208", "city", "Blanc nacré"],
  ]) {
    const res = await api.post("/api/fleet/vehicles", {
      data: { registration, make, model, category, color },
    });
    expect(res.ok()).toBe(true);
    ids.push((await res.json()).id);
  }

  // Fiche sans photo : le dessin, et l'invitation à en ajouter.
  await page.goto(`/pro/flotte/${ids[0]}`);
  const gallery = page.getByRole("region", { name: "Photos du véhicule" });
  await expect(gallery.getByRole("img", { name: "Silhouette compacte" })).toBeVisible();
  await expect(gallery.getByText(/Ajoutez une photo : elle le remplacera/)).toBeVisible();

  // Trois photos d'un coup, réduites dans le navigateur avant l'envoi.
  const photos = await Promise.all(
    [
      ["Renault Clio · profil", 350],
      ["Renault Clio · trois quarts", 210],
      ["Renault Clio · intérieur", 30],
    ].map(async ([label, hue], i) => ({
      name: `clio-${i + 1}.png`,
      mimeType: "image/png",
      buffer: await testPhoto(page, label as string, hue as number),
    })),
  );
  await page.getByLabel("Ajouter des photos").setInputFiles(photos);
  const thumbs = gallery.getByRole("list", { name: "Vignettes" }).getByRole("button");
  await expect(thumbs).toHaveCount(3);
  await expect(gallery.getByText("3 photos sur 12 possibles.", { exact: false })).toBeVisible();
  // La dernière photo ajoutée s'affiche en grand.
  await expect(gallery.getByRole("img", { name: "Renault Clio, photo 3 sur 3" })).toBeVisible();

  // Les photos envoyées ont bien été réduites (1 600 px au plus) et converties.
  const list = await (await api.get(`/api/fleet/vehicles/${ids[0]}/photos`)).json();
  expect(list).toHaveLength(3);
  for (const p of list as Array<{ contentType: string; byteSize: number }>) {
    expect(["image/webp", "image/jpeg"]).toContain(p.contentType);
    expect(p.byteSize).toBeLessThan(3 * 1024 * 1024);
  }

  // La deuxième devient la photo principale.
  await thumbs.nth(1).click();
  await gallery.getByRole("button", { name: "Choisir comme photo principale" }).click();
  await expect(gallery.getByText("Photo principale", { exact: true })).toBeVisible();
  await expect(thumbs.first()).toHaveAccessibleName("Voir la photo 1 (principale)");
  await expect(gallery.getByRole("img", { name: "Renault Clio, photo 1 sur 3" })).toBeVisible();
  await snap(page, "28-fiche-photos");

  // Suppression en deux temps de la photo « intérieur ».
  await thumbs.nth(2).click();
  await gallery.getByRole("button", { name: "Supprimer cette photo" }).click();
  await gallery.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(thumbs).toHaveCount(2);

  // Un fichier qui n'est pas une photo est refusé, sans rien envoyer.
  await page.getByLabel("Ajouter des photos").setInputFiles({
    name: "facture.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from("ceci n'est pas une image"),
  });
  await expect(gallery.getByRole("alert")).toContainText("« facture.jpg » n'a pas pu être lue");
  await expect(thumbs).toHaveCount(2);

  // Flotte : la Clio montre sa photo principale, la 208 garde son dessin.
  const cover = (await (await api.get(`/api/fleet/vehicles/${ids[0]}`)).json()).coverPhotoId;
  expect(cover).toBe(list[1].id);
  await page.goto("/pro/flotte");
  const cards = page.getByRole("list", { name: "Véhicules" });
  await expect(cards.locator(`img[src$="/photos/${cover}"]`)).toBeVisible();
  await expect(cards.getByRole("img", { name: "Silhouette citadine" })).toBeVisible();
  await snap(page, "29-flotte-photos");

  // Planning : la vignette de la ligne aussi.
  await page.goto("/pro/planning");
  await expect(page.locator(`[role="rowheader"] img[src$="/photos/${cover}"]`)).toBeVisible();

  // Une autre agence ne peut pas afficher la photo, même avec son adresse exacte.
  await page.context().clearCookies();
  const outsider = await page.context().newPage();
  await ownerWithAgency(outsider, `photos-autre-${run}@agence-e2e.fr`, "Autre agence");
  const stolen = await outsider.request.get(`/api/fleet/vehicles/${ids[0]}/photos/${cover}`);
  expect(stolen.status()).toBe(404);
  await outsider.close();
});

test("sur téléphone, la fiche montre les photos en grand", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ownerWithAgency(page, `photos-mobile-${run}@agence-e2e.fr`, "Location Nation");
  const res = await page.request.post("/api/fleet/vehicles", {
    data: {
      registration: "FT-905-AA",
      make: "Tesla",
      model: "Model 3",
      category: "sedan",
      color: "Noir",
    },
  });
  const id = (await res.json()).id as string;
  await page.goto(`/pro/flotte/${id}`);
  await page.getByLabel("Ajouter des photos").setInputFiles([
    { name: "a.png", mimeType: "image/png", buffer: await testPhoto(page, "Tesla Model 3", 260) },
    { name: "b.png", mimeType: "image/png", buffer: await testPhoto(page, "Tesla · arrière", 190) },
  ]);
  const gallery = page.getByRole("region", { name: "Photos du véhicule" });
  await expect(gallery.getByRole("list", { name: "Vignettes" }).getByRole("button")).toHaveCount(2);
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
  await snap(page, "30-fiche-photos-mobile");
});
