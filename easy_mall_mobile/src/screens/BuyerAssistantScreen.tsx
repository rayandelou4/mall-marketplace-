import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { askBuyerAssistant } from "../api/catalog";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  InputField,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { ProductCard } from "../components/ProductCard";
import { formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Product } from "../types";

const EXAMPLES = [
  "Ordinateur portable pour études, max 350 USD",
  "Coiffure à domicile ou salon ce week-end à Kinshasa",
  "Téléphone en bon état sous 200 USD",
];

export function BuyerAssistantScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [message, setMessage] = useState("");
  const [itemType, setItemType] = useState<"" | "product" | "service">("");
  const [maxPrice, setMaxPrice] = useState("");
  const [currency, setCurrency] = useState<"" | "USD" | "CDF">("");
  const [city, setCity] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    criteria: {
      max_price?: number;
      currency?: string;
      item_type?: string;
      city?: string;
      important_features?: string[];
      assistant_summary?: string;
    };
    offers: Array<{ product: Product; reasons: string[] }>;
  } | null>(null);

  async function handleSearch() {
    if (!message.trim()) return;
    setSearching(true);
    setError(null);
    setResult(null);
    try {
      const data = await askBuyerAssistant({
        message: message.trim(),
        item_type: itemType || undefined,
        max_price: maxPrice.trim() ? Number(maxPrice) : undefined,
        currency: currency || undefined,
        city: city.trim() || undefined,
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant indisponible.");
    } finally {
      setSearching(false);
    }
  }

  function handleReset() {
    setMessage("");
    setItemType("");
    setMaxPrice("");
    setCurrency("");
    setCity("");
    setResult(null);
    setError(null);
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionHeader
        eyebrow="Assistant d'achat"
        title="Trouvez l'offre adaptée"
        subtitle="Décrivez votre besoin en français. Les résultats proviennent uniquement des annonces actives."
      />

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.subLabel, { color: t.textSecondary }]}>Exemples rapides</Text>
        <View style={{ gap: 8, marginBottom: 14 }}>
          {EXAMPLES.map((ex) => (
            <TouchableOpacity
              key={ex}
              onPress={() => setMessage(ex)}
              style={[styles.exampleBtn, { borderColor: t.border, backgroundColor: t.cardAltBg }]}
            >
              <Text style={{ fontSize: 12, color: t.textPrimary }}>{ex}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <InputField
          label="Votre besoin"
          value={message}
          onChangeText={setMessage}
          placeholder="Ex. ordinateur portable pour études à Kinshasa, budget 350 USD..."
          multiline
        />

        <Text style={[styles.subLabel, { color: t.textSecondary }]}>Type (optionnel)</Text>
        <ChipSelector
          value={itemType}
          onChange={setItemType}
          options={[
            { value: "", label: "Tout" },
            { value: "product", label: "Produits" },
            { value: "service", label: "Services" },
          ]}
        />

        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <InputField
              label="Budget max"
              value={maxPrice}
              onChangeText={setMaxPrice}
              keyboardType="numeric"
              placeholder="Ex. 350"
            />
          </View>
          <View style={{ flex: 1 }}>
            <InputField
              label="Ville"
              value={city}
              onChangeText={setCity}
              placeholder="Ex. Kinshasa"
            />
          </View>
        </View>

        <Text style={[styles.subLabel, { color: t.textSecondary }]}>Devise</Text>
        <ChipSelector
          value={currency}
          onChange={setCurrency}
          options={[
            { value: "", label: "Peu importe" },
            { value: "USD", label: "USD ($)" },
            { value: "CDF", label: "CDF (FC)" },
          ]}
        />

        <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
          <View style={{ flex: 2 }}>
            <PrimaryButton
              title={searching ? "Recherche..." : "Trouver des offres"}
              icon="sparkles-outline"
              loading={searching}
              disabled={!message.trim() || searching}
              onPress={handleSearch}
            />
          </View>
          {(message || result || error) ? (
            <View style={{ flex: 1 }}>
              <PrimaryButton title="Effacer" variant="outline" onPress={handleReset} />
            </View>
          ) : null}
        </View>
      </View>

      <View style={{ marginTop: 12 }}>
        <ErrorBanner message={error} />
      </View>

      {result ? (
        <View style={{ marginTop: 12 }}>
          <Text style={[styles.resultTitle, { color: t.textPrimary }]}>
            {result.offers.length} offre{result.offers.length > 1 ? "s" : ""} trouvée{result.offers.length > 1 ? "s" : ""}
          </Text>
          {result.criteria?.assistant_summary ? (
            <Text style={{ fontSize: 13, color: t.textSecondary, marginBottom: 6 }}>
              {result.criteria.assistant_summary}
            </Text>
          ) : null}
          {result.criteria?.max_price != null && result.criteria?.currency ? (
            <Text style={{ fontSize: 12, color: t.textMuted, marginBottom: 12 }}>
              Budget appliqué : {formatPrice(result.criteria.max_price, result.criteria.currency)}
              {result.criteria?.city ? ` · ${result.criteria.city}` : ""}
            </Text>
          ) : null}

          {result.offers.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title="Aucune annonce correspondante"
              subtitle="Essayez d'élargir le budget ou de retirer la ville."
            />
          ) : (
            result.offers.map(({ product, reasons }) => (
              <View key={product.id} style={{ marginBottom: 14 }}>
                <ProductCard
                  product={product}
                  width={undefined}
                  onPress={() => navigation.navigate("ProductDetail", { productId: product.id })}
                />
                {reasons?.length ? (
                  <Text style={[styles.reasonLine, { color: t.textMuted }]}>
                    Pourquoi : {reasons.join(" · ")}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 16, borderWidth: 1 },
  subLabel: { fontSize: 12, fontWeight: "700", marginBottom: 6 },
  exampleBtn: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10, borderWidth: 1 },
  resultTitle: { fontSize: 17, fontWeight: "800", marginBottom: 4 },
  reasonLine: { fontSize: 12, lineHeight: 17, marginTop: 6, paddingHorizontal: 4 },
});
