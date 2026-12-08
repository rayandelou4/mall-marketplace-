import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { createPrivateAddress, fetchCountries } from "../api/localization";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { getCountryAlpha2, WORLD_COUNTRIES } from "../lib/countries";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Country } from "../types";

export function SignupAddressScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [countries, setCountries] = useState<Country[]>([]);
  const [label, setLabel] = useState("Domicile");
  const [countryCode, setCountryCode] = useState("CD");
  const [areaName, setAreaName] = useState("Kinshasa");
  const [streetAddress, setStreetAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCountries().then(setCountries).catch(() => {});
  }, []);

  async function handleSave() {
    if (!streetAddress.trim()) {
      setError("Veuillez saisir votre rue ou avenue.");
      return;
    }
    setLoading(true);
    setError(null);
    const countryObj = WORLD_COUNTRIES.find((c: { code: string; name: string }) => c.code === countryCode);
    const savedCountry = countries.find((c) => getCountryAlpha2(c.code) === countryCode);
    try {
      await createPrivateAddress({
        label: label.trim(),
        ...(savedCountry?.id
          ? { country_id: savedCountry.id }
          : { country_code: countryCode, country_name: countryObj?.name || "RDC" }),
        administrative_area_name: areaName.trim(),
        street_address: streetAddress.trim(),
        landmark: landmark.trim(),
        phone_number: phoneNumber.trim(),
        is_default: true,
      });
      navigation.replace("MainTabs");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <SectionHeader
            eyebrow="Étape facultative"
            title="Votre adresse de livraison"
            subtitle="Elle restera privée. Vous pouvez l'ajouter maintenant ou plus tard dans votre profil."
          />
        </View>
        <TouchableOpacity
          onPress={() => navigation.replace("MainTabs")}
          style={[styles.skipPill, { borderColor: t.border }]}
        >
          <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 12 }}>Passer</Text>
        </TouchableOpacity>
      </View>

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <ErrorBanner message={error} />
        <InputField label="Libellé (ex. Maison, Bureau)" value={label} onChangeText={setLabel} />
        <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
          Pays principal
        </Text>
        <ChipSelector
          value={countryCode}
          onChange={setCountryCode}
          options={[
            { value: "CD", label: "RD Congo" },
            { value: "CG", label: "Congo-Brazzaville" },
            { value: "RW", label: "Rwanda" },
            { value: "FR", label: "France" },
            { value: "BE", label: "Belgique" },
          ]}
        />
        <View style={{ marginTop: 10 }}>
          <InputField label="Province / Ville" value={areaName} onChangeText={setAreaName} />
          <InputField
            label="Adresse détaillée"
            value={streetAddress}
            onChangeText={setStreetAddress}
            placeholder="Commune, avenue, numéro..."
            required
          />
          <InputField label="Repère (facultatif)" value={landmark} onChangeText={setLandmark} placeholder="Près du rond-point..." />
          <InputField label="Téléphone de livraison" value={phoneNumber} onChangeText={setPhoneNumber} keyboardType="phone-pad" />
        </View>
        <PrimaryButton title="Enregistrer mon adresse" loading={loading} onPress={handleSave} />
        <View style={{ marginTop: 10 }}>
          <PrimaryButton
            title="Passer cette étape"
            variant="outline"
            onPress={() => navigation.replace("MainTabs")}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  skipPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 6,
  },
  card: { padding: 16, borderRadius: 16, borderWidth: 1 },
});
