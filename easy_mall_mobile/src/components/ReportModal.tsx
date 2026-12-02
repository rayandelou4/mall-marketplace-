import React, { useState } from "react";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";
import { ErrorBanner, InputField, PrimaryButton } from "./FormControls";

interface ReportModalProps {
  visible: boolean;
  title: string;
  reasons: Array<[string, string]>;
  onClose: () => void;
  onSubmit: (reason: string, description: string) => Promise<void>;
}

export function ReportModal({
  visible,
  title,
  reasons,
  onClose,
  onSubmit,
}: ReportModalProps) {
  const { t } = useTheme();
  const [reason, setReason] = useState(reasons[0]?.[0] || "other");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSend() {
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason, description);
      setDescription("");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
        <View style={[styles.sheet, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: t.textPrimary }]}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={t.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 420 }}>
            <ErrorBanner message={error} />
            <Text style={[styles.sectionLabel, { color: t.textSecondary }]}>Motif</Text>
            {reasons.map(([code, label]) => {
              const selected = code === reason;
              return (
                <TouchableOpacity
                  key={code}
                  onPress={() => setReason(code)}
                  style={[
                    styles.reasonRow,
                    {
                      borderColor: selected ? t.accent : t.border,
                      backgroundColor: selected ? t.accentSoft : t.cardAltBg,
                    },
                  ]}
                >
                  <Ionicons
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={18}
                    color={selected ? t.accent : t.textMuted}
                  />
                  <Text style={[styles.reasonText, { color: t.textPrimary }]}>{label}</Text>
                </TouchableOpacity>
              );
            })}

            <View style={{ marginTop: 10 }}>
              <InputField
                label="Précisions (facultatif)"
                value={description}
                onChangeText={setDescription}
                placeholder="Décrivez brièvement le problème constaté..."
                multiline
              />
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <PrimaryButton title="Envoyer le signalement" onPress={handleSend} loading={submitting} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: "800",
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  reasonRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 8,
    gap: 10,
  },
  reasonText: {
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },
  footer: {
    marginTop: 12,
  },
});
