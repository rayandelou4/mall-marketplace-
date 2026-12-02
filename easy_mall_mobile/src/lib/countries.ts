import { getData } from "country-list";

const FRENCH_FALLBACK: Record<string, string> = {
  CD: "République démocratique du Congo",
  CG: "République du Congo",
  FR: "France",
  BE: "Belgique",
  CH: "Suisse",
  CA: "Canada",
  US: "États-Unis",
  RW: "Rwanda",
  BI: "Burundi",
  UG: "Ouganda",
  KE: "Kenya",
  TZ: "Tanzanie",
  ZA: "Afrique du Sud",
  AO: "Angola",
  ZM: "Zambie",
  CI: "Côte d'Ivoire",
  SN: "Sénégal",
  CM: "Cameroun",
  MA: "Maroc",
};

function resolveName(code: string, fallback: string): string {
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
      const displayNames = new Intl.DisplayNames(["fr"], { type: "region" });
      return displayNames.of(code) || FRENCH_FALLBACK[code] || fallback;
    }
  } catch {
    // Fallback on engines without Intl.DisplayNames
  }
  return FRENCH_FALLBACK[code] || fallback;
}

export const WORLD_COUNTRIES = getData()
  .filter(({ code }) => /^[A-Z]{2}$/.test(code))
  .map(({ code, name }) => ({ code, name: resolveName(code, name) }))
  .sort((a, b) => a.name.localeCompare(b.name, "fr"));

export function getCountryAlpha2(code?: string): string {
  return code === "COD" ? "CD" : code || "";
}
