import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTheme } from "../theme/ThemeContext";

export interface AdminReasonModalProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  defaultReason?: string;
  placeholder?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

export function AdminReasonModal({
  visible,
  title,
  subtitle,
  confirmLabel = "Confirmer",
  danger = false,
  requireReason = true,
  defaultReason = "",
  placeholder = "Précisez le motif (enregistré dans le journal d'audit)…",
  busy = false,
  onCancel,
  onConfirm,
}: AdminReasonModalProps) {
  const { t } = useTheme();
  const [reason, setReason] = useState(defaultReason);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason(defaultReason);
      setLocalError(null);
    }
  }, [visible, defaultReason]);

  function handleConfirm() {
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 3) {
      setLocalError("Veuillez saisir un motif d'au moins 3 caractères.");
      return;
    }
    setLocalError(null);
    onConfirm(trimmed);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => !busy && onCancel()}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={[styles.backdrop, { backgroundColor: t.overlayBg }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !busy && onCancel()} />
        <View style={[styles.sheet, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: t.textMuted }]}>{subtitle}</Text> : null}

          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder={placeholder}
            placeholderTextColor={t.textMuted}
            multiline
            maxLength={600}
            textAlignVertical="top"
            style={[
              styles.input,
              {
                backgroundColor: t.inputBg,
                borderColor: t.borderStrong,
                color: t.textPrimary,
              },
            ]}
          />

          {localError ? <Text style={[styles.error, { color: t.danger }]}>{localError}</Text> : null}

          <View style={styles.actions}>
            <TouchableOpacity
              onPress={onCancel}
              disabled={busy}
              style={[styles.btn, { borderColor: t.borderStrong, borderWidth: 1 }]}
            >
              <Text style={[styles.btnText, { color: t.textPrimary }]}>Annuler</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleConfirm}
              disabled={busy}
              style={[
                styles.btn,
                { backgroundColor: danger ? t.danger : t.accent, opacity: busy ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.btnText, { color: "#FFFFFF" }]}>
                {busy ? "Traitement…" : confirmLabel}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  sheet: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  title: {
    fontSize: 16,
    fontWeight: "800",
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  input: {
    minHeight: 90,
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  error: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 8,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 16,
  },
  btn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: {
    fontSize: 14,
    fontWeight: "700",
  },
});
