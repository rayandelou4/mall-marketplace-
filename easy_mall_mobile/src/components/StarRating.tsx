import React from "react";
import { TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export function StarRating({
  value,
  onChange,
  size = 20,
}: {
  value: number;
  onChange?: (rating: number) => void;
  size?: number;
}) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= value;
        const icon = (
          <Ionicons
            name={filled ? "star" : "star-outline"}
            size={size}
            color={filled ? "#F59E0B" : "#94A3B8"}
          />
        );
        if (!onChange) return <View key={star}>{icon}</View>;
        return (
          <TouchableOpacity key={star} onPress={() => onChange(star)}>
            {icon}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
