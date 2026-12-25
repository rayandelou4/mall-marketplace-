import dns from "node:dns/promises";
import net from "node:net";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { isProductAvailable, serializeProductList } from "./serializers.js";

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error("Le service IA n'est pas encore activé sur ce serveur.");
    err.statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function isAiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function toCleanAiError(err) {
  if (err?.statusCode === 503) return err;
  console.error("[Mall AI] Upstream error:", err?.status || err?.code || "", err?.message || "Unknown AI error");
  const wrapped = new Error(
    "Le service IA est momentanément indisponible. Vérifiez la configuration serveur ou réessayez."
  );
  wrapped.statusCode = 502;
  return wrapped;
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isBlockedIpAddress(rawIp) {
  const ip = String(rawIp || "").trim().toLowerCase();
  if (!ip) return true;
  if (ip.startsWith("::ffff:")) {
    return isBlockedIpAddress(ip.slice("::ffff:".length));
  }
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }
  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // ULA
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) return true; // Link-local
    if (ip.startsWith("ff")) return true; // Multicast
    return false;
  }
  return true;
}

function isBlockedHostname(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }
  if (net.isIP(host)) {
    return isBlockedIpAddress(host);
  }
  return false;
}

async function fetchSafeHttpsImagePart(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || isBlockedHostname(parsed.hostname)) {
    return null;
  }
  try {
    const cleanHost = parsed.hostname.replace(/^\[|\]$/g, "");
    if (!net.isIP(cleanHost)) {
      const addresses = await dns.lookup(cleanHost, { all: true, verbatim: true });
      if (!addresses.length || addresses.some((a) => isBlockedIpAddress(a.address))) {
        return null;
      }
    }
    const res = await fetch(parsed.toString(), {
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"].includes(contentType)) {
      return null;
    }
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength > 6 * 1024 * 1024) return null;
    return {
      inlineData: {
        mimeType: contentType === "image/jpg" ? "image/jpeg" : contentType,
        data: Buffer.from(arrayBuffer).toString("base64"),
      },
    };
  } catch {
    return null;
  }
}

function scoreCatalogMatches(store, criteria) {
  const keywords = (criteria.keywords || [])
    .map(normalizeText)
    .flatMap((kw) => kw.split(/\s+/))
    .filter((w) => w.length >= 2);
  const features = (criteria.important_features || [])
    .map(normalizeText)
    .flatMap((kw) => kw.split(/\s+/))
    .filter((w) => w.length >= 2);
  const targetCategory = normalizeText(criteria.category_slug || "");
  const targetCity = normalizeText(criteria.city || "");
  const targetType = criteria.item_type === "product" || criteria.item_type === "service"
    ? criteria.item_type
    : "";
  const maxPrice = criteria.max_price != null && Number(criteria.max_price) > 0
    ? Number(criteria.max_price)
    : null;
  const targetCurrency = criteria.currency === "USD" || criteria.currency === "CDF"
    ? criteria.currency
    : "";

  const availableItems = store.products.filter(
    (p) =>
      p.status === "published" &&
      p.moderation_status === "approved" &&
      !p.is_suspended &&
      isProductAvailable(p)
  );

  const ranked = availableItems
    .map((p) => {
      if (targetType && p.item_type !== targetType) return null;
      if (targetCurrency && p.currency !== targetCurrency) return null;
      if (maxPrice != null && Number(p.price) > maxPrice) return null;

      const cat = store.categories.find((c) => c.id === p.category_id);
      const haystack = normalizeText(
        `${p.title} ${p.description} ${cat?.name || ""} ${cat?.slug || ""} ${p.city || ""}`
      );
      let score = 0;
      const reasons = [];

      if (targetCategory && cat && normalizeText(cat.slug) === targetCategory) {
        score += 4;
        reasons.push(`Catégorie correspondante (${cat.name})`);
      }

      const matchedKeywords = keywords.filter((kw) => haystack.includes(kw));
      if (matchedKeywords.length) {
        score += matchedKeywords.length * 3;
        reasons.push(`Correspond aux termes : ${matchedKeywords.slice(0, 3).join(", ")}`);
      }

      const matchedFeatures = features.filter((feat) => haystack.includes(feat));
      if (matchedFeatures.length) {
        score += matchedFeatures.length * 2;
        reasons.push(`Inclut : ${matchedFeatures.slice(0, 3).join(", ")}`);
      }

      if (targetCity && normalizeText(p.city).includes(targetCity)) {
        score += 3;
        reasons.push(`Disponible à ${p.city}`);
      }

      if (maxPrice != null) {
        reasons.push(`Dans votre budget (${p.price} ${p.currency})`);
      }

      if (keywords.length > 0 && score === 0) return null;

      return { product: p, score, reasons };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || Number(a.product.price) - Number(b.product.price));

  return ranked;
}

export async function runBuyerAssistantSearch(store, { message, item_type, max_price, currency, city }) {
  const ai = getAiClient();
  const categoriesSummary = store.categories
    .map((c) => `${c.slug} (${c.name}, ${c.category_type})`)
    .join(", ");

  const prompt = [
    "Tu es l'assistant d'achat de la marketplace Mall (produits et services en Afrique / RDC).",
    `Catégories disponibles : ${categoriesSummary}.`,
    `Message de l'acheteur : "${message}".`,
    item_type ? `Préférence type déjà choisie : ${item_type}.` : "",
    max_price ? `Budget max déjà saisi : ${max_price} ${currency || ""}.` : "",
    city ? `Ville souhaitée : ${city}.` : "",
    "Extrais des critères de recherche propres en français pour interroger le catalogue réel.",
  ]
    .filter(Boolean)
    .join("\n");

  let response;
  try {
    response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            keywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Mots-clés courts (1 à 2 mots chacun) pertinents en français pour trouver l'article ou service.",
            },
            item_type: {
              type: Type.STRING,
              description: "'product', 'service', ou vide si les deux conviennent.",
            },
            category_slug: {
              type: Type.STRING,
              description: "Slug exact d'une des catégories disponibles si applicable, sinon vide.",
            },
            max_price: {
              type: Type.NUMBER,
              description: "Budget maximum numérique si mentionné, sinon 0.",
            },
            currency: {
              type: Type.STRING,
              description: "'USD', 'CDF', ou vide si non précisé.",
            },
            city: {
              type: Type.STRING,
              description: "Ville mentionnée ou vide.",
            },
            important_features: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Priorités importantes demandées par l'acheteur.",
            },
            assistant_summary: {
              type: Type.STRING,
              description: "Courte phrase bienveillante résumant la recherche comprise.",
            },
          },
          required: ["keywords", "important_features", "assistant_summary"],
        },
      },
    });
  } catch (err) {
    throw toCleanAiError(err);
  }

  const parsed = JSON.parse((response.text || "{}").trim());
  const criteria = {
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    item_type: item_type || parsed.item_type || "",
    category_slug: parsed.category_slug || "",
    max_price: max_price ? Number(max_price) : parsed.max_price > 0 ? Number(parsed.max_price) : null,
    currency: currency || parsed.currency || "",
    city: city || parsed.city || "",
    important_features: Array.isArray(parsed.important_features) ? parsed.important_features : [],
    assistant_summary: parsed.assistant_summary || "",
  };

  let matches = scoreCatalogMatches(store, criteria);
  // If strict keywords yielded nothing, broaden using category + price filters cleanly
  if (matches.length === 0 && (criteria.category_slug || criteria.max_price || criteria.item_type)) {
    matches = scoreCatalogMatches(store, { ...criteria, keywords: [] });
  }

  return {
    criteria,
    offers: matches.slice(0, 12).map(({ product, reasons }) => ({
      product: serializeProductList(store, product),
      reasons: reasons.length ? reasons : ["Annonce active disponible dans le catalogue"],
    })),
  };
}

export async function runVisualSearch(store, { buffer, mimeType }) {
  const ai = getAiClient();
  const categoriesSummary = store.categories
    .map((c) => `${c.slug} (${c.name}, ${c.category_type})`)
    .join(", ");

  const imagePart = {
    inlineData: {
      mimeType: mimeType || "image/jpeg",
      data: buffer.toString("base64"),
    },
  };

  let response;
  try {
    response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: {
        parts: [
          imagePart,
          {
            text: `Analyse cette photo pour retrouver des articles ou services similaires sur la marketplace Mall. Catégories disponibles : ${categoriesSummary}. Réponds uniquement avec le JSON demandé en français.`,
          },
        ],
      },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detected_label: {
              type: Type.STRING,
              description: "Nom court de l'objet ou service principal visible sur la photo.",
            },
            item_type: {
              type: Type.STRING,
              description: "'product' ou 'service' ou vide.",
            },
            category_slug: {
              type: Type.STRING,
              description: "Slug exact de catégorie la plus proche parmi celles fournies.",
            },
            keywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "5 à 8 mots-clés français descriptifs (type, style, couleur, matière).",
            },
          },
          required: ["detected_label", "keywords"],
        },
      },
    });
  } catch (err) {
    throw toCleanAiError(err);
  }

  const parsed = JSON.parse((response.text || "{}").trim());
  let matches = scoreCatalogMatches(store, {
    keywords: parsed.keywords || [],
    item_type: parsed.item_type || "",
    category_slug: parsed.category_slug || "",
  });
  if (matches.length === 0 && parsed.category_slug) {
    matches = scoreCatalogMatches(store, {
      keywords: [],
      category_slug: parsed.category_slug,
    });
  }

  return {
    detected_label: parsed.detected_label || "",
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    results: matches.slice(0, 12).map(({ product }) => serializeProductList(store, product)),
  };
}

export async function runSellerListingSuggestions(
  store,
  {
    imageFiles = [],
    imageUrls = [],
    notes = "",
    itemType = "",
    title = "",
    description = "",
    categoryId = null,
    currency = "",
    price = "",
  }
) {
  const ai = getAiClient();
  const categoriesSummary = store.categories
    .map((c) => `${c.id} => ${c.name} (${c.category_type})`)
    .join("\n");

  const parts = [];
  for (const file of imageFiles.slice(0, 3)) {
    if (file?.buffer && file?.mimetype?.startsWith("image/")) {
      parts.push({
        inlineData: {
          mimeType: file.mimetype,
          data: file.buffer.toString("base64"),
        },
      });
    }
  }
  for (const rawUrl of imageUrls.slice(0, 3 - parts.length)) {
    const fetchedPart = await fetchSafeHttpsImagePart(rawUrl);
    if (fetchedPart) parts.push(fetchedPart);
  }

  const preferredCurrency = currency === "CDF" ? "CDF" : currency === "USD" ? "USD" : "";
  const prompt = [
    "Tu aides un vendeur ou prestataire sur la marketplace Mall (Afrique / RDC) à rédiger rapidement une annonce claire et vendeuse en français.",
    `Catégories exactes (id => nom (type)) :\n${categoriesSummary}`,
    itemType ? `Type souhaité : ${itemType}` : "",
    notes ? `Notes du vendeur : "${notes}"` : "",
    title ? `Titre actuel : "${title}"` : "",
    description ? `Description actuelle : "${description}"` : "",
    categoryId ? `Catégorie sélectionnée : ${categoryId}` : "",
    preferredCurrency ? `Devise préférée du vendeur : ${preferredCurrency}` : "",
    price ? `Prix actuel saisi par le vendeur : ${price}` : "",
    "Rédige un titre clair (max 70 car.), une description structurée et honnête sans inventer de spécifications techniques invisibles, choisis la catégorie la plus adaptée (category_id exact), détermine item_type ('product' ou 'service'), propose un prix de vente réaliste adapté au marché local (suggested_price numérique > 0 et suggested_currency 'USD' ou 'CDF', en respectant tout tarif indiqué dans les notes ou la devise préférée) avec une courte justification (price_rationale), des mots-clés et 2-3 conseils photo/annonce.",
  ]
    .filter(Boolean)
    .join("\n");

  parts.push({ text: prompt });

  let response;
  try {
    response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            item_type: { type: Type.STRING, description: "'product' ou 'service'" },
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            category_id: { type: Type.STRING },
            condition: {
              type: Type.STRING,
              description: "Uniquement si product: 'neuf', 'comme_neuf', 'bon_etat', 'satisfaisant', ou vide.",
            },
            suggested_price: {
              type: Type.NUMBER,
              description: "Prix de vente conseillé (nombre positif réaliste pour le marché local).",
            },
            suggested_currency: {
              type: Type.STRING,
              description: "'USD' ou 'CDF'.",
            },
            price_rationale: {
              type: Type.STRING,
              description: "Courte phrase en français justifiant l'estimation de prix.",
            },
            visual_attributes: { type: Type.ARRAY, items: { type: Type.STRING } },
            keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            quality_suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ["item_type", "title", "description", "suggested_price", "suggested_currency"],
        },
      },
    });
  } catch (err) {
    throw toCleanAiError(err);
  }

  const parsed = JSON.parse((response.text || "{}").trim());
  const validCategory = store.categories.find((c) => c.id === parsed.category_id);
  const rawPrice = Number(parsed.suggested_price);
  const suggestedCurrency = parsed.suggested_currency === "CDF" ? "CDF" : "USD";
  const suggestedPrice =
    Number.isFinite(rawPrice) && rawPrice > 0
      ? suggestedCurrency === "CDF"
        ? Math.round(rawPrice)
        : Number(rawPrice.toFixed(2))
      : null;

  return {
    item_type: parsed.item_type === "service" ? "service" : "product",
    title: String(parsed.title || "").trim(),
    description: String(parsed.description || "").trim(),
    category_id: validCategory ? validCategory.id : "",
    condition: String(parsed.condition || "").trim(),
    suggested_price: suggestedPrice,
    suggested_currency: suggestedCurrency,
    price_rationale: String(parsed.price_rationale || "").trim(),
    visual_attributes: Array.isArray(parsed.visual_attributes) ? parsed.visual_attributes : [],
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    quality_suggestions: Array.isArray(parsed.quality_suggestions) ? parsed.quality_suggestions : [],
    disclaimer:
      "Vérifiez les caractéristiques exactes, l'état et le tarif proposé avant de publier votre annonce.",
  };
}
