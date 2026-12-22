import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Audio } from "expo-av";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import { formatDateTime } from "../lib/format";
import { openWhatsApp } from "../lib/whatsapp";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { ChatMessage } from "../types";

type PendingAttachment = {
  kind: "image" | "document";
  uri: string;
  name: string;
  mimeType: string;
  size?: number | null;
};

function formatFileSize(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export function ChatThreadScreen() {
  const { t } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, "ChatThread">>();
  const { conversationId, otherUsername, productTitle, otherPhoneNumber } = route.params;

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [viewerImageUrl, setViewerImageUrl] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);

  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const shouldScrollOnLoadRef = useRef(true);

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
    shouldScrollOnLoadRef.current = true;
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
                document_url: null,
                document_name: null,
                document_mime: null,
                document_size: null,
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

  async function handleSend() {
    const trimmed = text.trim();
    if ((!trimmed && !pendingAttachment) || sending) return;
    setSending(true);
    try {
      if (editingMsg) {
        const updated = await editMessage(conversationId, editingMsg.id, trimmed);
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMsg(null);
      } else if (pendingAttachment) {
        const formData = new FormData();
        formData.append(pendingAttachment.kind, {
          uri: pendingAttachment.uri,
          name: pendingAttachment.name,
          type: pendingAttachment.mimeType,
        } as unknown as Blob);
        if (trimmed) formData.append("content", trimmed);
        if (replyTo?.id) formData.append("reply_to_id", replyTo.id);
        const created = await sendMessage(conversationId, formData);
        setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
        setPendingAttachment(null);
        setReplyTo(null);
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
    if (!perm.granted) {
      Alert.alert("Permission requise", "Autorisez l'accès aux photos pour joindre une image.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    setEditingMsg(null);
    setPendingAttachment({
      kind: "image",
      uri: asset.uri,
      name: asset.fileName || `photo-${Date.now()}.jpg`,
      mimeType: asset.mimeType || "image/jpeg",
      size: asset.fileSize ?? null,
    });
  }

  async function handlePickDocument() {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: [
          "application/pdf",
          "application/msword",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "text/plain",
          "text/csv",
        ],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const doc = res.assets[0];
      if (doc.size && doc.size > 15 * 1024 * 1024) {
        Alert.alert("Fichier trop volumineux", "Le document ne doit pas dépasser 15 Mo.");
        return;
      }
      setEditingMsg(null);
      setPendingAttachment({
        kind: "document",
        uri: doc.uri,
        name: doc.name || `document-${Date.now()}.pdf`,
        mimeType: doc.mimeType || "application/pdf",
        size: doc.size ?? null,
      });
    } catch {
      Alert.alert("Erreur", "Impossible de sélectionner ce document.");
    }
  }

  async function openDocumentUrl(rawUrl?: string | null) {
    const url = resolveBackendAssetUrl(rawUrl);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert("Ouverture impossible", "Aucune application trouvée pour ouvrir ce document.");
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

    const actions: Array<{
      text: string;
      style?: "default" | "cancel" | "destructive";
      onPress?: () => void;
    }> = [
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
          setPendingAttachment(null);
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

  const canSend = Boolean(text.trim() || pendingAttachment);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? insets.top + 44 : 0}
    >
      {/* Context Bar */}
      <View style={[styles.contextBar, { backgroundColor: t.cardBg, borderBottomColor: t.border }]}>
        <Text style={{ color: t.textSecondary, fontSize: 12, flex: 1 }} numberOfLines={1}>
          {productTitle ? `Annonce : ${productTitle}` : `Discussion avec @${otherUsername}`}
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {otherPhoneNumber ? (
            <TouchableOpacity
              onPress={() => openWhatsApp(otherPhoneNumber)}
              style={styles.headerActionBtn}
              accessibilityLabel="Contacter sur WhatsApp"
            >
              <Ionicons name="logo-whatsapp" size={20} color="#16A34A" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.headerActionBtn}
            accessibilityLabel="Effacer la conversation"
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
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 18 }}
          onContentSizeChange={() => {
            if (shouldScrollOnLoadRef.current) {
              shouldScrollOnLoadRef.current = false;
              scrollRef.current?.scrollToEnd({ animated: false });
            }
          }}
        >
          {messages.map((msg) => {
            const isMine = msg.sender_username === user?.username;
            const resolvedImage = resolveBackendAssetUrl(msg.image_url);
            return (
              <TouchableOpacity
                key={msg.id}
                onLongPress={() => handleMessageOptions(msg)}
                activeOpacity={0.9}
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
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "700",
                        color: isMine ? "#E0E7FF" : t.accent,
                      }}
                    >
                      @{msg.reply_to_sender_username}
                    </Text>
                    <Text
                      style={{ fontSize: 12, color: isMine ? "#FFF" : t.textSecondary }}
                      numberOfLines={1}
                    >
                      {msg.reply_to_content}
                    </Text>
                  </View>
                ) : null}

                {resolvedImage ? (
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => setViewerImageUrl(resolvedImage)}
                  >
                    <Image
                      source={{ uri: resolvedImage }}
                      style={styles.msgImage}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                ) : null}

                {msg.document_url ? (
                  <TouchableOpacity
                    onPress={() => openDocumentUrl(msg.document_url)}
                    style={[
                      styles.docCard,
                      {
                        backgroundColor: isMine ? "rgba(255,255,255,0.16)" : t.cardAltBg,
                        borderColor: isMine ? "rgba(255,255,255,0.28)" : t.border,
                      },
                    ]}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color={isMine ? "#FFFFFF" : t.accent}
                    />
                    <View style={{ flex: 1 }}>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 13,
                          fontWeight: "700",
                          color: isMine ? "#FFFFFF" : t.textPrimary,
                        }}
                      >
                        {msg.document_name || "Document joint"}
                      </Text>
                      {msg.document_size ? (
                        <Text
                          style={{
                            fontSize: 11,
                            color: isMine ? "#E0E7FF" : t.textMuted,
                          }}
                        >
                          {formatFileSize(msg.document_size)} · Ouvrir
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons
                      name="download-outline"
                      size={18}
                      color={isMine ? "#FFFFFF" : t.textSecondary}
                    />
                  </TouchableOpacity>
                ) : null}

                {msg.voice_url ? (
                  <TouchableOpacity
                    onPress={() => togglePlayVoice(msg)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingVertical: 4,
                    }}
                  >
                    <Ionicons
                      name={playingId === msg.id ? "pause-circle" : "play-circle"}
                      size={26}
                      color={isMine ? "#FFFFFF" : t.accent}
                    />
                    <Text
                      style={{
                        color: isMine ? "#FFFFFF" : t.textPrimary,
                        fontWeight: "700",
                        fontSize: 13,
                      }}
                    >
                      Message vocal
                    </Text>
                  </TouchableOpacity>
                ) : null}

                {msg.content ? (
                  <Text
                    style={{
                      color: isMine ? "#FFFFFF" : t.textPrimary,
                      fontSize: 14,
                      lineHeight: 20,
                      fontStyle: msg.is_deleted_for_all ? "italic" : "normal",
                    }}
                  >
                    {msg.content}
                  </Text>
                ) : null}

                <View style={styles.msgFooter}>
                  <Text style={{ fontSize: 10, color: isMine ? "#E0E7FF" : t.textMuted }}>
                    {formatDateTime(msg.created_at)}
                    {msg.edited_at ? " · modifié" : ""}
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

      {/* Reply / Edit / Pending attachment preview bar */}
      {replyTo || editingMsg || pendingAttachment ? (
        <View style={[styles.banner, { backgroundColor: t.cardAltBg, borderTopColor: t.border }]}>
          {pendingAttachment ? (
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
              {pendingAttachment.kind === "image" ? (
                <Image
                  source={{ uri: pendingAttachment.uri }}
                  style={{ width: 38, height: 38, borderRadius: 8 }}
                />
              ) : (
                <Ionicons name="document-text-outline" size={22} color={t.accent} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "700" }} numberOfLines={1}>
                  {pendingAttachment.name}
                </Text>
                <Text style={{ color: t.textMuted, fontSize: 11 }}>
                  {pendingAttachment.kind === "image" ? "Image prête" : "Document prêt"}
                  {pendingAttachment.size ? ` · ${formatFileSize(pendingAttachment.size)}` : ""}
                </Text>
              </View>
            </View>
          ) : (
            <Text style={{ color: t.textPrimary, fontSize: 12, flex: 1 }} numberOfLines={1}>
              {editingMsg
                ? `Modification : ${editingMsg.content}`
                : `Réponse à @${replyTo?.sender_username} : ${replyTo?.content || "Pièce jointe"}`}
            </Text>
          )}
          <TouchableOpacity
            style={styles.bannerCloseBtn}
            onPress={() => {
              if (pendingAttachment) setPendingAttachment(null);
              else {
                setReplyTo(null);
                setEditingMsg(null);
                setText("");
              }
            }}
          >
            <Ionicons name="close" size={18} color={t.textMuted} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Composer */}
      <View
        style={[
          styles.composer,
          {
            backgroundColor: t.cardBg,
            borderTopColor: t.border,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        {!editingMsg ? (
          <>
            <TouchableOpacity
              onPress={handlePickImage}
              disabled={sending}
              style={styles.toolIcon}
              accessibilityLabel="Joindre une image"
            >
              <Ionicons name="image-outline" size={22} color={t.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handlePickDocument}
              disabled={sending}
              style={styles.toolIcon}
              accessibilityLabel="Joindre un document"
            >
              <Ionicons name="attach-outline" size={23} color={t.textSecondary} />
            </TouchableOpacity>
          </>
        ) : null}

        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          placeholder={
            recording
              ? "Enregistrement vocal..."
              : pendingAttachment
                ? "Légende (facultatif)..."
                : "Écrire un message..."
          }
          placeholderTextColor={t.textMuted}
          style={[
            styles.input,
            { backgroundColor: t.inputBg, borderColor: t.border, color: t.textPrimary },
          ]}
        />

        {!editingMsg && !canSend ? (
          <TouchableOpacity
            onPress={toggleRecording}
            disabled={sending}
            style={[
              styles.toolIcon,
              recording ? { backgroundColor: t.dangerBg, borderRadius: 22 } : null,
            ]}
            accessibilityLabel={recording ? "Arrêter le vocal" : "Enregistrer un vocal"}
          >
            <Ionicons
              name={recording ? "stop-circle" : "mic-outline"}
              size={22}
              color={recording ? t.danger : t.textSecondary}
            />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          onPress={handleSend}
          disabled={sending || !canSend}
          style={[styles.sendBtn, { backgroundColor: t.accent, opacity: !canSend || sending ? 0.5 : 1 }]}
          accessibilityLabel="Envoyer"
        >
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Fullscreen Image Lightbox */}
      <Modal
        visible={Boolean(viewerImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerImageUrl(null)}
      >
        <View style={styles.lightboxBackdrop}>
          <TouchableOpacity
            onPress={() => setViewerImageUrl(null)}
            style={[styles.lightboxClose, { top: Math.max(insets.top + 10, 24) }]}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {viewerImageUrl ? (
            <Image
              source={{ uri: viewerImageUrl }}
              style={styles.lightboxImg}
              resizeMode="contain"
            />
          ) : null}
        </View>
      </Modal>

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
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 8,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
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
    width: 220,
    height: 170,
    borderRadius: 10,
    marginBottom: 6,
  },
  docCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 6,
    minWidth: 190,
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
    gap: 8,
  },
  bannerCloseBtn: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    gap: 4,
  },
  toolIcon: {
    width: 42,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 10 : 8,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  lightboxClose: {
    position: "absolute",
    right: 18,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  lightboxImg: {
    width: "100%",
    height: "80%",
  },
});
