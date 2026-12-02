import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Audio } from "expo-av";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import {
  clearConversationMessages,
  deleteMessage,
  editMessage,
  fetchConversationMessages,
  sendMessage,
} from "../api/messaging";
import { MESSAGE_REPORT_REASONS, submitMessageReport } from "../api/moderation";
import { LoadingState } from "../components/FormControls";
import { ReportModal } from "../components/ReportModal";
import { useAuth } from "../context/AuthContext";
import { useConversationSocket } from "../hooks/useConversationSocket";
import { resolveBackendAssetUrl } from "../lib/apiClient";
import { uploadImageAsset } from "../lib/cloudinary";
import { formatDateTime } from "../lib/format";
import { openWhatsApp } from "../lib/whatsapp";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { ChatMessage } from "../types";

export function ChatThreadScreen() {
  const { t } = useTheme();
  const { user } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "ChatThread">>();
  const { conversationId, otherUsername, productTitle, otherPhoneNumber } = route.params;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    navigation.setOptions({
      title: `@${otherUsername}`,
    });
  }, [navigation, otherUsername]);

  const loadMessages = useCallback(async () => {
    try {
      const res = await fetchConversationMessages(conversationId, 1);
      setMessages(res.results || []);
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    loadMessages();
    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
      }
    };
  }, [loadMessages]);

  useConversationSocket(conversationId, (payload) => {
    if (payload.type === "messages_read") {
      const ids = new Set((payload.message_ids as string[]) || []);
      setMessages((prev) => prev.map((m) => (ids.has(m.id) ? { ...m, is_read: true } : m)));
      return;
    }
    if (payload.type === "message_updated" && payload.message) {
      const updated = payload.message as ChatMessage;
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      return;
    }
    if (payload.type === "message_deleted" && payload.message_id) {
      const id = String(payload.message_id);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === id
            ? {
                ...m,
                is_deleted_for_all: true,
                content: "Ce message a été supprimé",
                image_url: null,
                voice_url: null,
              }
            : m
        )
      );
      return;
    }
    if (payload.type === "messages_hidden") {
      const hidden = new Set((payload.message_ids as string[]) || []);
      if (payload.user_id === user?.id) {
        setMessages((prev) => prev.filter((m) => !hidden.has(m.id)));
      }
      return;
    }
    if (payload.id) {
      const incoming = payload as unknown as ChatMessage;
      setMessages((prev) =>
        prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
      );
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    }
  });

  async function handleSendText() {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      if (editingMsg) {
        const updated = await editMessage(conversationId, editingMsg.id, trimmed);
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMsg(null);
      } else {
        const created = await sendMessage(conversationId, {
          content: trimmed,
          reply_to_id: replyTo?.id || null,
        });
        setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
        setReplyTo(null);
      }
      setText("");
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setSending(false);
    }
  }

  async function handlePickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
      base64: true,
    });
    if (picked.canceled || !picked.assets[0]) return;
    setSending(true);
    try {
      const imageUrl = await uploadImageAsset(picked.assets[0]);
      const created = await sendMessage(conversationId, {
        content: text.trim(),
        image_url: imageUrl,
        reply_to_id: replyTo?.id || null,
      });
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setText("");
      setReplyTo(null);
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Envoi image impossible.");
    } finally {
      setSending(false);
    }
  }

  async function toggleRecording() {
    if (recording) {
      try {
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        setRecording(null);
        if (uri) {
          const formData = new FormData();
          formData.append("voice", {
            uri,
            name: `voice-${Date.now()}.m4a`,
            type: "audio/m4a",
          } as unknown as Blob);
          if (replyTo?.id) formData.append("reply_to_id", replyTo.id);
          const created = await sendMessage(conversationId, formData);
          setMessages((prev) =>
            prev.some((m) => m.id === created.id) ? prev : [...prev, created]
          );
          setReplyTo(null);
        }
      } catch (err) {
        setRecording(null);
        Alert.alert("Erreur", err instanceof Error ? err.message : "Vocal non envoyé.");
      }
      return;
    }

    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission requise", "Autorisez le microphone pour enregistrer un vocal.");
      return;
    }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    const { recording: rec } = await Audio.Recording.createAsync(
      Audio.RecordingOptionsPresets.HIGH_QUALITY
    );
    setRecording(rec);
  }

  async function togglePlayVoice(msg: ChatMessage) {
    const url = resolveBackendAssetUrl(msg.voice_url);
    if (!url) return;
    if (soundRef.current) {
      await soundRef.current.unloadAsync().catch(() => {});
      soundRef.current = null;
      if (playingId === msg.id) {
        setPlayingId(null);
        return;
      }
    }
    try {
      const { sound } = await Audio.Sound.createAsync({ uri: url });
      soundRef.current = sound;
      setPlayingId(msg.id);
      sound.setOnPlaybackStatusUpdate((st) => {
        if (st.isLoaded && st.didJustFinish) {
          setPlayingId(null);
        }
      });
      await sound.playAsync();
    } catch {
      Alert.alert("Lecture impossible", "Ce format audio n'est pas lisible sur cet appareil.");
    }
  }

  function handleMessageOptions(msg: ChatMessage) {
    const isMine = msg.sender_username === user?.username;
    const withinEditWindow =
      Date.now() <= new Date(msg.created_at).getTime() + 5 * 60_000 && !msg.is_deleted_for_all;

    const actions: Array<{ text: string; style?: "default" | "cancel" | "destructive"; onPress?: () => void }> = [
      {
        text: "Répondre",
        onPress: () => {
          setEditingMsg(null);
          setReplyTo(msg);
        },
      },
    ];

    if (isMine && withinEditWindow && msg.content) {
      actions.push({
        text: "Modifier",
        onPress: () => {
          setReplyTo(null);
          setEditingMsg(msg);
          setText(msg.content);
        },
      });
    }

    actions.push({
      text: "Supprimer pour moi",
      onPress: async () => {
        await deleteMessage(conversationId, msg.id, "me");
        setMessages((prev) => prev.filter((x) => x.id !== msg.id));
      },
    });

    if (isMine && !msg.is_deleted_for_all) {
      actions.push({
        text: "Supprimer pour tous",
        style: "destructive",
        onPress: async () => {
          await deleteMessage(conversationId, msg.id, "all");
        },
      });
    }

    if (!isMine) {
      actions.push({
        text: "Signaler ce message",
        style: "destructive",
        onPress: () => setReportTargetId(msg.id),
      });
    }

    actions.push({ text: "Annuler", style: "cancel" });
    Alert.alert("Actions sur le message", undefined, actions);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={90}
    >
      {/* Context Bar */}
      <View style={[styles.contextBar, { backgroundColor: t.cardBg, borderBottomColor: t.border }]}>
        <Text style={{ color: t.textSecondary, fontSize: 12, flex: 1 }} numberOfLines={1}>
          {productTitle ? `Annonce : ${productTitle}` : `Discussion avec @${otherUsername}`}
        </Text>
        <View style={{ flexDirection: "row", gap: 12 }}>
          {otherPhoneNumber ? (
            <TouchableOpacity onPress={() => openWhatsApp(otherPhoneNumber)}>
              <Ionicons name="logo-whatsapp" size={20} color="#16A34A" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() =>
              Alert.alert("Effacer la conversation", "Masquer tous les messages de cet écran ?", [
                { text: "Annuler", style: "cancel" },
                {
                  text: "Effacer",
                  style: "destructive",
                  onPress: async () => {
                    await clearConversationMessages(conversationId);
                    setMessages([]);
                  },
                },
              ])
            }
          >
            <Ionicons name="trash-outline" size={19} color={t.danger} />
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <LoadingState />
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.map((msg) => {
            const isMine = msg.sender_username === user?.username;
            return (
              <TouchableOpacity
                key={msg.id}
                onLongPress={() => handleMessageOptions(msg)}
                activeOpacity={0.85}
                style={[
                  styles.bubble,
                  {
                    alignSelf: isMine ? "flex-end" : "flex-start",
                    backgroundColor: isMine ? t.accent : t.cardBg,
                    borderColor: isMine ? t.accent : t.border,
                  },
                ]}
              >
                {msg.reply_to_content ? (
                  <View
                    style={[
                      styles.replyQuote,
                      { backgroundColor: isMine ? "rgba(255,255,255,0.16)" : t.cardAltBg },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "700", color: isMine ? "#E0E7FF" : t.accent }}>
                      @{msg.reply_to_sender_username}
                    </Text>
                    <Text style={{ fontSize: 12, color: isMine ? "#FFF" : t.textSecondary }} numberOfLines={1}>
                      {msg.reply_to_content}
                    </Text>
                  </View>
                ) : null}

                {msg.image_url ? (
                  <Image
                    source={{ uri: resolveBackendAssetUrl(msg.image_url) || msg.image_url }}
                    style={styles.msgImage}
                    resizeMode="cover"
                  />
                ) : null}

                {msg.voice_url ? (
                  <TouchableOpacity
                    onPress={() => togglePlayVoice(msg)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}
                  >
                    <Ionicons
                      name={playingId === msg.id ? "pause-circle" : "play-circle"}
                      size={26}
                      color={isMine ? "#FFFFFF" : t.accent}
                    />
                    <Text style={{ color: isMine ? "#FFFFFF" : t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                      Message vocal
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {msg.content ? (
                  <Text
                    style={{
                      color: isMine ? "#FFFFFF" : t.textPrimary,
                      fontSize: 14,
                      fontStyle: msg.is_deleted_for_all ? "italic" : "normal",
                    }}
                  >
                    {msg.content}
                  </Text>
                ) : null}

                <View style={styles.msgFooter}>
                  <Text style={{ fontSize: 10, color: isMine ? "#E0E7FF" : t.textMuted }}>
                    {formatDateTime(msg.created_at)}
                    {msg.edited_at ? " (modifié)" : ""}
                  </Text>
                  {isMine ? (
                    <Ionicons
                      name={msg.is_read ? "checkmark-done" : "checkmark"}
                      size={13}
                      color="#E0E7FF"
                    />
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {/* Reply / Edit Banner */}
      {replyTo || editingMsg ? (
        <View style={[styles.banner, { backgroundColor: t.cardAltBg, borderTopColor: t.border }]}>
          <Text style={{ color: t.textPrimary, fontSize: 12, flex: 1 }} numberOfLines={1}>
            {editingMsg
              ? `Modification : ${editingMsg.content}`
              : `Réponse à @${replyTo?.sender_username} : ${replyTo?.content || "Pièce jointe"}`}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setReplyTo(null);
              setEditingMsg(null);
              setText("");
            }}
          >
            <Ionicons name="close" size={18} color={t.textMuted} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Composer */}
      <View style={[styles.composer, { backgroundColor: t.cardBg, borderTopColor: t.border }]}>
        <TouchableOpacity onPress={handlePickImage} style={styles.toolIcon}>
          <Ionicons name="image-outline" size={22} color={t.textSecondary} />
        </TouchableOpacity>
        <TouchableOpacity onPress={toggleRecording} style={styles.toolIcon}>
          <Ionicons
            name={recording ? "stop-circle" : "mic-outline"}
            size={22}
            color={recording ? t.danger : t.textSecondary}
          />
        </TouchableOpacity>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={recording ? "Enregistrement vocal en cours..." : "Écrire un message..."}
          placeholderTextColor={t.textMuted}
          style={[styles.input, { backgroundColor: t.inputBg, borderColor: t.border, color: t.textPrimary }]}
        />
        <TouchableOpacity
          onPress={handleSendText}
          disabled={sending || !text.trim()}
          style={[styles.sendBtn, { backgroundColor: t.accent, opacity: !text.trim() ? 0.5 : 1 }]}
        >
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <ReportModal
        visible={Boolean(reportTargetId)}
        title="Signaler ce message"
        reasons={MESSAGE_REPORT_REASONS}
        onClose={() => setReportTargetId(null)}
        onSubmit={async (reason, description) => {
          if (!reportTargetId) return;
          await submitMessageReport({ message_id: reportTargetId, reason, description });
          Alert.alert("Signalement envoyé", "Notre équipe va vérifier cet échange.");
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  contextBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  bubble: {
    maxWidth: "82%",
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  replyQuote: {
    padding: 7,
    borderRadius: 8,
    marginBottom: 6,
  },
  msgImage: {
    width: 210,
    height: 160,
    borderRadius: 10,
    marginBottom: 6,
  },
  msgFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    marginTop: 4,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  toolIcon: { padding: 4 },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
});
