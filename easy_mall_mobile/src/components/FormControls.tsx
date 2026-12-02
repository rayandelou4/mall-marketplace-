import React from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeContext";

interface InputFieldProps extends Omit<TextInputProps, "onChangeText"> {
  label: string;
  value: string;
  onChangeText: (val: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  required?: boolean;
  helperText?: string;
}

export function InputField({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline,
  required,
  helperText,
  style,
  ...rest
}: InputFieldProps) {
  const { t } = useTheme();
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, { color: t.textPrimary }]}>
        {label}
        {required ? <Text style={{ color: t.danger }}> *</Text> : null}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={t.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        style={[
          styles.input,
          multiline ? styles.multilineInput : null,
          {
            backgroundColor: t.inputBg,
            borderColor: t.borderStrong,
            color: t.textPrimary,
          },
          style,
        ]}
        {...rest}
      />
      {helperText ? (
        <Text style={[styles.helperText, { color: t.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger" | "outline";
  icon?: keyof typeof Ionicons.glyphMap;
  small?: boolean;
}

export function PrimaryButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = "primary",
  icon,
  small = false,
}: PrimaryButtonProps) {
  const { t } = useTheme();
  const isDisabled = disabled || loading;

  const bg =
    variant === "primary"
      ? t.accent
      : variant === "danger"
      ? t.danger
      : variant === "secondary"
      ? t.cardAltBg
      : "transparent";

  const borderColor =
    variant === "outline"
      ? t.borderStrong
      : variant === "secondary"
      ? t.border
      : "transparent";

  const textColor =
    variant === "primary" || variant === "danger" ? "#FFFFFF" : t.textPrimary;

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.8}
      style={[
        styles.button,
        small ? styles.buttonSmall : null,
        {
          backgroundColor: bg,
          borderColor,
          borderWidth: variant === "outline" || variant === "secondary" ? 1 : 0,
          opacity: isDisabled ? 0.55 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? (
            <Ionicons name={icon} size={small ? 15 : 17} color={textColor} style={{ marginRight: 6 }} />
          ) : null}
          <Text style={[styles.buttonText, small ? styles.buttonTextSmall : null, { color: textColor }]}>
            {title}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

export function ChipSelector<T extends string>({
  options,
  value,
  onChange,
  horizontal = true,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (val: T) => void;
  horizontal?: boolean;
}) {
  const { t } = useTheme();
  const content = (
    <View style={horizontal ? styles.chipRow : styles.chipWrap}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <TouchableOpacity
            key={opt.value}
            onPress={() => onChange(opt.value)}
            style={[
              styles.chip,
              {
                backgroundColor: active ? t.accent : t.cardAltBg,
                borderColor: active ? t.accent : t.border,
              },
            ]}
          >
            <Text style={[styles.chipText, { color: active ? "#FFFFFF" : t.textPrimary }]}>
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  if (horizontal) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {content}
      </ScrollView>
    );
  }
  return content;
}

export function StatusBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
}) {
  const { t } = useTheme();
  const map = {
    neutral: { bg: t.cardAltBg, fg: t.textSecondary },
    accent: { bg: t.accentSoft, fg: t.accent },
    success: { bg: t.successBg, fg: t.success },
    warning: { bg: t.warningBg, fg: t.warning },
    danger: { bg: t.dangerBg, fg: t.danger },
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: map.bg }]}>
      <Text style={[styles.badgeText, { color: map.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        {eyebrow ? (
          <Text style={[styles.eyebrow, { color: t.accent }]}>{eyebrow}</Text>
        ) : null}
        <Text style={[styles.sectionTitle, { color: t.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.sectionSub, { color: t.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[styles.actionLink, { color: t.accent }]}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message?: string | null }) {
  const { t } = useTheme();
  if (!message) return null;
  return (
    <View style={[styles.banner, { backgroundColor: t.dangerBg, borderColor: t.danger }]}>
      <Ionicons name="alert-circle" size={18} color={t.danger} style={{ marginRight: 8 }} />
      <Text style={[styles.bannerText, { color: t.danger }]}>{message}</Text>
    </View>
  );
}

export function LoadingState({ label = "Chargement..." }: { label?: string }) {
  const { t } = useTheme();
  return (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={t.accent} />
      <Text style={[styles.emptySub, { color: t.textMuted, marginTop: 10 }]}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  icon = "cube-outline",
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={[styles.emptyCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
      <Ionicons name={icon} size={38} color={t.textMuted} />
      <Text style={[styles.emptyTitle, { color: t.textPrimary }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptySub, { color: t.textMuted }]}>{subtitle}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: 14, width: "100%", maxWidth: 240 }}>
          <PrimaryButton title={actionLabel} onPress={onAction} small />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fieldWrap: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 96,
    paddingTop: 12,
  },
  helperText: {
    fontSize: 12,
    marginTop: 4,
  },
  button: {
    minHeight: 46,
    borderRadius: 12,
    paddingHorizontal: 18,
    justifyContent: "center",
    alignItems: "center",
  },
  buttonSmall: {
    minHeight: 38,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  buttonInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontSize: 14,
    fontWeight: "700",
  },
  buttonTextSmall: {
    fontSize: 13,
  },
  chipRow: {
    flexDirection: "row",
    gap: 8,
    paddingVertical: 4,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingVertical: 4,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: "700",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 12,
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.7,
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: "800",
  },
  sectionSub: {
    fontSize: 13,
    marginTop: 2,
  },
  actionLink: {
    fontSize: 13,
    fontWeight: "700",
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  centered: {
    paddingVertical: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCard: {
    padding: 28,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginTop: 10,
    textAlign: "center",
  },
  emptySub: {
    fontSize: 13,
    marginTop: 4,
    textAlign: "center",
  },
});
