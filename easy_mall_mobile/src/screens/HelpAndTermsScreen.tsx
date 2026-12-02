import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import { ChipSelector, SectionHeader } from "../components/FormControls";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";

export function HelpAndTermsScreen() {
  const { t } = useTheme();
  const route = useRoute<RouteProp<RootStackParamList, "HelpAndTerms">>();
  const [tab, setTab] = useState<"help" | "terms">(route.params?.tab || "help");

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
    >
      <SectionHeader eyebrow="Informations" title={tab === "help" ? "Aide & FAQ" : "Conditions d'utilisation"} />
      <ChipSelector
        value={tab}
        onChange={setTab}
        options={[
          { value: "help", label: "Aide" },
          { value: "terms", label: "Conditions" },
        ]}
      />

      {tab === "help" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.h, { color: t.textPrimary }]}>Comment acheter sur Mall ?</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Parcourez le catalogue ou utilisez l'assistant d'achat, comparez les prix exacts entre vendeurs, négociez si nécessaire, puis validez votre panier avec paiement à la livraison.
          </Text>
          <Text style={[styles.h, { color: t.textPrimary }]}>Comment vendre sur Mall ?</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Appuyez sur l'onglet Vendre pour publier vos produits ou services (jusqu'à 3 photos et variantes), gérez votre stock et suivez vos ventes depuis le Tableau de bord vendeur.
          </Text>
          <Text style={[styles.h, { color: t.textPrimary }]}>Protection acheteur & Litiges</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Confirmez la réception uniquement après vérification de votre colis. En cas de souci, ouvrez un litige depuis Mes commandes avec preuves photo.
          </Text>
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.h, { color: t.textPrimary }]}>1. Objet</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Mall met en relation des acheteurs et vendeurs locaux en République démocratique du Congo et à l'international pour la vente de biens neufs, d'occasion et de prestations de services.
          </Text>
          <Text style={[styles.h, { color: t.textPrimary }]}>2. Responsabilité & Modération</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Les vendeurs garantissent l'exactitude des annonces, des stocks et des prix affichés. Les annonces contrefaites, interdites ou frauduleuses sont suspendues après signalement.
          </Text>
          <Text style={[styles.h, { color: t.textPrimary }]}>3. Données personnelles</Text>
          <Text style={[styles.p, { color: t.textSecondary }]}>
            Vos adresses de livraison privées ne sont utilisées que pour l'exécution de vos commandes et ne sont jamais affichées publiquement sur votre profil.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 14, padding: 16, borderRadius: 16, borderWidth: 1, gap: 10 },
  h: { fontSize: 15, fontWeight: "800", marginTop: 4 },
  p: { fontSize: 13, lineHeight: 20 },
});
