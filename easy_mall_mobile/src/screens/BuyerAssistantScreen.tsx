import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { askBuyerAssistant, fetchBuyerAssistantConfig } from "../api/catalog";
import {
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
  "Je cherche un ordinateur portable pour mes études avec un budget de 350 dollars.",
  "Un téléphone en bon état, pas plus de 200 USD.",
];

export function BuyerAssistantScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [enabled, setEnabled] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    criteria: { max_price?: number; currency?: string; important_features?: string[] };
    offers: Array<{ product: Product; reasons: string[] }>;
  } | null>(null);

  useEffect(() => {
    fetchBuyerAssistantConfig()
      .then((res) => setEnabled(Boolean(res.enabled)))
      .catch(() => setEnabled(false))
      .finally(() => setConfigLoading(false));
  }, []);

  async function handleSearch() {
    if (!message.trim()) return;
    setSearching(true);
    setError(null);
    setResult(null);
    try {
      const data = await askBuyerAssistant(message.trim());
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant indisponible.");
    } finally {
      setSearching(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
    >
      <SectionHeader
        eyebrow="Assistant d'achat"
        title="Trouvez ce qui vous convient"
        subtitle="Décrivez votre besoin et votre budget. Les résultats proviennent uniquement du catalogue."
      />

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <InputField
          label="Que recherchez-vous ?"
          value={message}
          onChangeText={setMessage}
          placeholder="Ex. un ordinateur portable pour mes études, budget 350 USD..."
          multiline
        />

        <Text style={[styles.statusText, { color: t.textMuted }]}>
          {configLoading
            ? "Vérification de la disponibilité..."
            : enabled
            ? "Les prix, vendeurs et stocks sont vérifiés en temps réel."
            : "Assistant non configuré sur ce serveur. Aucune recommandation simulée ne sera affichée."}
        </Text>

        <View style={{ marginTop: 12 }}>
          <PrimaryButton
            title={searching ? "Recherche..." : "Chercher des offres"}
            icon="sparkles-outline"
            loading={searching}
            disabled={!enabled || configLoading || !message.trim()}
            onPress={handleSearch}
          />
        </View>

        {!enabled && !configLoading ? (
          <View style={{ marginTop: 12, gap: 8 }}>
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
        ) : null}
      </View>

      <ErrorBanner message={error} />

      {result ? (
        <View style={{ marginTop: 18 }}>
          <Text style={[styles.resultTitle, { color: t.textPrimary }]}>
            Offres disponibles ({result.offers.length})
          </Text>
          {result.criteria?.max_price != null && result.criteria?.currency ? (
            <Text style={{ fontSize: 13, color: t.textMuted, marginBottom: 12 }}>
              Budget appliqué : {formatPrice(result.criteria.max_price, result.criteria.currency)}
            </Text>
          ) : null}

          {result.offers.length === 0 ? (
            <EmptyState
              icon="search-outline"
              title="Aucune annonce correspondante"
              subtitle="Essayez d'élargir vos critères."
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
                  <View style={[styles.reasonBox, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                    {reasons.map((r) => (
                      <Text key={r} style={{ fontSize: 12, color: t.textSecondary }}>
                        • {r}
                      </Text>
                    ))}
                  </View>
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
  statusText: { fontSize: 12, lineHeight: 17 },
  exampleBtn: { padding: 10, borderRadius: 10, borderWidth: 1 },
  resultTitle: { fontSize: 17, fontWeight: "800", marginBottom: 4 },
  reasonBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    marginTop: -6,
    gap: 3,
  },
});
