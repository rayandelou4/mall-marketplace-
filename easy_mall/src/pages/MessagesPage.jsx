import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown,
  ArrowLeft,
  Check,
  CheckCheck,
  CheckSquare,
  CornerUpLeft,
  Download,
  FileText,
  Flag,
  ImagePlus,
  MapPin,
  MessageCircle,
  Mic,
  MoreVertical,
  Paperclip,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { LoadingBlock, ErrorBlock } from "../components/ui/StatusBlocks";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import {
  clearMessages,
  deleteMessage,
  fetchConversations,
  fetchMessages,
  hideConversation,
  sendMessage,
  startConversation,
  updateMessage,
} from "../features/messaging/api";
import { useConversationSocket } from "../features/messaging/useConversationSocket";
import { createMessageReport } from "../features/moderation/api";
import { createWhatsAppUrl } from "../lib/whatsapp";
import { cx } from "../styles/theme";

const ALLOWED_DOC_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/csv";

function getInitials(username) {
  return username?.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "?";
}

function formatTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(
    new Date(value)
  );
}

function formatDay(value) {
  if (!value) return "";
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Aujourd’hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatFileSize(bytes) {
  if (!bytes || !Number.isFinite(Number(bytes))) return "";
  const size = Number(bytes);
  if (size < 1024) return `${size} o`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} Ko`;
  return `${(size / (1024 * 1024)).toFixed(1)} Mo`;
}

function isSameDay(first, second) {
  return first && second && new Date(first).toDateString() === new Date(second).toDateString();
}

function isWithinEditWindow(message, now) {
  return (
    Boolean(message?.created_at) &&
    now < new Date(message.created_at).getTime() + 5 * 60 * 1000
  );
}

function getMessagePreview(message) {
  if (message.is_deleted_for_all) return "Ce message a été supprimé";
  return (
    message.content ||
    (message.document_name ? `Document : ${message.document_name}` : "") ||
    (message.voice_url ? "Message vocal" : "") ||
    (message.image_url ? "Photo" : "") ||
    (message.location_lat != null ? "Position partagée" : "") ||
    "Nouveau message"
  );
}

function getRecordingErrorMessage(error) {
  switch (error?.name) {
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "Aucun microphone détecté. Branchez un micro pour enregistrer un vocal.";
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "L'accès au microphone est refusé. Autorisez-le dans les réglages du navigateur.";
    case "NotReadableError":
    case "TrackStartError":
      return "Le microphone est inaccessible car utilisé par une autre application.";
    case "SecurityError":
      return "L'accès au microphone nécessite une page sécurisée (HTTPS).";
    default:
      return "Impossible d'accéder au microphone.";
  }
}

export default function MessagesPage() {
  const { t } = useTheme();
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeConversationId } = useParams();

  const [conversations, setConversations] = useState({ loading: true, error: null, items: [] });
  const [messages, setMessages] = useState({
    loading: false,
    error: null,
    items: [],
    page: 1,
    hasMore: false,
  });
  const [draft, setDraft] = useState("");
  const [conversationSearch, setConversationSearch] = useState("");
  const [sending, setSending] = useState(false);

  const [pendingAttachment, setPendingAttachment] = useState(null);
  // { kind: "image" | "document", file: File, previewUrl?: string }
  const [lightboxImage, setLightboxImage] = useState(null);

  const [selectedMessage, setSelectedMessage] = useState(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [editingMessage, setEditingMessage] = useState(null);
  const [editClock, setEditClock] = useState(Date.now());
  const [replyTarget, setReplyTarget] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  // { title, description, confirmLabel, danger, onConfirm }

  const [reportingMessageId, setReportingMessageId] = useState(null);
  const [reportReason, setReportReason] = useState("inappropriate");
  const [reportDescription, setReportDescription] = useState("");
  const [reportNotice, setReportNotice] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const scrollRef = useRef(null);
  const latestMessageRef = useRef(null);
  const scrollAnchorRef = useRef(null);
  const headerMenuRef = useRef(null);
  const imageInputRef = useRef(null);
  const docInputRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const readMessageIdsRef = useRef(new Set());
  const recorderRef = useRef(null);
  const recordingStartedAtRef = useRef(0);
  const pendingPreviewRef = useRef(null);

  useEffect(() => {
    pendingPreviewRef.current = pendingAttachment?.previewUrl || null;
  }, [pendingAttachment]);

  useEffect(() => {
    return () => {
      if (pendingPreviewRef.current) URL.revokeObjectURL(pendingPreviewRef.current);
    };
  }, []);

  useEffect(() => {
    if (!selectedMessage && !editingMessage) return undefined;
    const timer = window.setInterval(() => setEditClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [selectedMessage, editingMessage]);

  useEffect(() => {
    if (!isRecording) return undefined;
    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
      setRecordingSeconds(elapsed);
      if (elapsed >= 120 && recorderRef.current?.recorder.state === "recording") {
        recorderRef.current.recorder.stop();
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  useEffect(() => () => {
    const session = recorderRef.current;
    if (!session) return;
    session.cancelled = true;
    session.stream.getTracks().forEach((track) => track.stop());
    if (session.recorder.state !== "inactive") session.recorder.stop();
  }, []);

  const activeId = routeConversationId || null;
  const startWith = !activeId ? location.state?.startWith : null;

  function clearPendingAttachment() {
    setPendingAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }

  function handleConversationScroll() {
    const container = scrollRef.current;
    if (!container) return;
    const isAtBottom = container.scrollHeight - container.scrollTop - container.clientHeight <= 80;
    stickToBottomRef.current = isAtBottom;
    setShowScrollToBottom(!isAtBottom);
  }

  function scrollToLatest() {
    const container = scrollRef.current;
    if (!container) return;
    stickToBottomRef.current = true;
    setShowScrollToBottom(false);
    latestMessageRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }

  useEffect(() => {
    if (!isAuthenticated) navigate("/auth");
  }, [isAuthenticated, navigate]);

  const loadConversations = useCallback(({ silent = false } = {}) => {
    if (!silent) setConversations((state) => ({ ...state, loading: true }));
    fetchConversations()
      .then((items) =>
        setConversations((state) => ({ ...state, loading: false, error: null, items }))
      )
      .catch((err) =>
        setConversations((state) => ({
          ...state,
          loading: false,
          error: silent ? state.error : err.message,
          items: silent ? state.items : [],
        }))
      );
  }, []);

  useEffect(() => {
    if (isAuthenticated) loadConversations();
  }, [isAuthenticated, loadConversations]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const timer = window.setInterval(() => loadConversations({ silent: true }), 12000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, loadConversations]);

  useEffect(() => {
    clearPendingAttachment();
    setReplyTarget(null);
    setEditingMessage(null);
    setSelectedMessage(null);
    setSelectionMode(false);
    setSelectedMessageIds(new Set());

    if (!activeId) {
      stickToBottomRef.current = true;
      setShowScrollToBottom(false);
      setMessages({ loading: false, error: null, items: [], page: 1, hasMore: false });
      return undefined;
    }

    stickToBottomRef.current = true;
    setShowScrollToBottom(false);
    let cancelled = false;
    setMessages({ loading: true, error: null, items: [], page: 1, hasMore: false });
    fetchMessages(activeId, 1)
      .then((data) => {
        if (!cancelled) {
          setMessages((state) => {
            const messagesById = new Map(state.items.map((message) => [message.id, message]));
            (data.results || []).forEach((message) => messagesById.set(message.id, message));
            return {
              ...state,
              loading: false,
              error: null,
              items: [...messagesById.values()].sort(
                (first, second) => new Date(first.created_at) - new Date(second.created_at)
              ),
              page: data.page || 1,
              hasMore: Boolean(data.has_more),
            };
          });
          setConversations((state) => ({
            ...state,
            items: state.items.map((conversation) =>
              conversation.id === activeId ? { ...conversation, unread_count: 0 } : conversation
            ),
          }));
        }
      })
      .catch((err) => {
        if (!cancelled) setMessages((s) => ({ ...s, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const handleIncomingMessage = useCallback(
    (message) => {
      if (message.type === "rate_limited" || message.type === "message_error") {
        setMessages((state) => ({ ...state, error: message.detail }));
        return;
      }
      if (message.type === "messages_read") {
        message.message_ids.forEach((messageId) => readMessageIdsRef.current.add(messageId));
        setMessages((state) => ({
          ...state,
          items: state.items.map((item) =>
            message.message_ids.includes(item.id) ? { ...item, is_read: true } : item
          ),
        }));
        if (message.reader_username === user?.username) {
          setConversations((state) => ({
            ...state,
            items: state.items.map((conversation) =>
              conversation.id === activeId ? { ...conversation, unread_count: 0 } : conversation
            ),
          }));
        }
        return;
      }
      if (message.type === "messages_hidden") {
        if (String(message.user_id) !== String(user?.id)) return;
        const hiddenIds = new Set(message.message_ids);
        setMessages((state) => ({
          ...state,
          items: state.items.filter((item) => !hiddenIds.has(item.id)),
        }));
        setSelectedMessage((selected) => (selected && hiddenIds.has(selected.id) ? null : selected));
        setSelectedMessageIds((ids) => new Set([...ids].filter((id) => !hiddenIds.has(String(id)))));
        loadConversations({ silent: true });
        return;
      }
      if (message.type === "message_updated") {
        setMessages((state) => ({
          ...state,
          items: state.items.map((item) =>
            item.id === message.message.id ? message.message : item
          ),
        }));
        loadConversations({ silent: true });
        return;
      }
      if (message.type === "message_deleted") {
        if (message.scope === "all") {
          setMessages((state) => ({
            ...state,
            items: state.items.map((item) =>
              item.id === message.message_id
                ? {
                    ...item,
                    content: "Ce message a été supprimé",
                    image_url: null,
                    voice_url: null,
                    document_url: null,
                    document_name: null,
                    document_mime: null,
                    document_size: null,
                    location_lat: null,
                    location_lng: null,
                    is_deleted_for_all: true,
                  }
                : item
            ),
          }));
        }
        loadConversations({ silent: true });
        return;
      }
      const wasAlreadyRead = readMessageIdsRef.current.delete(message.id);
      const incomingMessage = wasAlreadyRead ? { ...message, is_read: true } : message;
      setMessages((state) => {
        if (state.items.some((item) => item.id === incomingMessage.id)) return state;
        return { ...state, items: [...state.items, incomingMessage] };
      });
      setConversations((state) => ({
        ...state,
        items: state.items
          .map((conversation) =>
            conversation.id === activeId
              ? {
                  ...conversation,
                  last_message: {
                    content: getMessagePreview(message),
                    created_at: message.created_at,
                    sender_username: message.sender_username,
                  },
                  updated_at: message.created_at,
                }
              : conversation
          )
          .sort((first, second) => new Date(second.updated_at) - new Date(first.updated_at)),
      }));
    },
    [activeId, loadConversations, user?.id, user?.username]
  );

  const { connected } = useConversationSocket(activeId, handleIncomingMessage);

  useEffect(() => {
    if (!activeId || connected) return undefined;
    let cancelled = false;
    let timer;

    async function pollMessages() {
      try {
        const data = await fetchMessages(activeId, 1);
        if (cancelled) return;
        const latestMessages = data.results || [];
        setMessages((state) => {
          const messagesById = new Map(state.items.map((message) => [message.id, message]));
          latestMessages.forEach((message) => messagesById.set(message.id, message));
          return {
            ...state,
            items: [...messagesById.values()].sort(
              (first, second) => new Date(first.created_at) - new Date(second.created_at)
            ),
            page: state.page || data.page || 1,
            hasMore: state.page > 1 ? state.hasMore : Boolean(data.has_more),
            error: null,
          };
        });
        setConversations((state) => ({
          ...state,
          items: state.items.map((conversation) =>
            conversation.id === activeId
              ? {
                  ...conversation,
                  unread_count: 0,
                  ...(latestMessages.length
                    ? {
                        last_message: {
                          content: getMessagePreview(latestMessages.at(-1)),
                          created_at: latestMessages.at(-1).created_at,
                          sender_username: latestMessages.at(-1).sender_username,
                        },
                      }
                    : {}),
                }
              : conversation
          ),
        }));
      } catch (error) {
        if (!cancelled) setMessages((state) => ({ ...state, error: error.message }));
      } finally {
        if (!cancelled) timer = window.setTimeout(pollMessages, 4000);
      }
    }

    timer = window.setTimeout(pollMessages, 4000);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeId, connected]);

  useEffect(() => {
    if (scrollAnchorRef.current && scrollRef.current) {
      const { height, top } = scrollAnchorRef.current;
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight - height + top;
      scrollAnchorRef.current = null;
      return;
    }
    if (stickToBottomRef.current && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }
  }, [messages.items]);

  function handleSelectAttachment(file, kind) {
    if (!file) return;
    if (kind === "image") {
      if (file.size > 10 * 1024 * 1024) {
        setMessages((s) => ({ ...s, error: "L'image ne doit pas dépasser 10 Mo." }));
        return;
      }
      const previewUrl = URL.createObjectURL(file);
      clearPendingAttachment();
      setPendingAttachment({ kind: "image", file, previewUrl });
    } else {
      if (file.size > 15 * 1024 * 1024) {
        setMessages((s) => ({ ...s, error: "Le document ne doit pas dépasser 15 Mo." }));
        return;
      }
      clearPendingAttachment();
      setPendingAttachment({ kind: "document", file });
    }
    setEditingMessage(null);
    setMessages((s) => ({ ...s, error: null }));
  }

  async function startVoiceRecording() {
    if (!activeId || sending || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setMessages((state) => ({
        ...state,
        error: "L'enregistrement vocal n'est pas pris en charge par ce navigateur.",
      }));
      return;
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((type) =>
        MediaRecorder.isTypeSupported(type)
      );
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const session = { recorder, stream, chunks: [], cancelled: false };
      recorderRef.current = session;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) session.chunks.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recorderRef.current === session) recorderRef.current = null;
        if (session.cancelled || session.chunks.length === 0) return;

        setIsRecording(false);
        setRecordingSeconds(0);
        const voiceBlob = new Blob(session.chunks, { type: recorder.mimeType || "audio/webm" });
        if (voiceBlob.size > 12 * 1024 * 1024) {
          setMessages((state) => ({ ...state, error: "Ce vocal dépasse la limite de 12 Mo." }));
          return;
        }

        setSending(true);
        try {
          const formData = new FormData();
          const extension = voiceBlob.type.includes("mp4")
            ? "m4a"
            : voiceBlob.type.includes("ogg")
              ? "ogg"
              : "webm";
          formData.append("voice", voiceBlob, `vocal-${Date.now()}.${extension}`);
          const message = await sendMessage(activeId, formData);
          setMessages((state) =>
            state.items.some((item) => item.id === message.id)
              ? state
              : { ...state, items: [...state.items, message] }
          );
          loadConversations({ silent: true });
          setMessages((state) => ({ ...state, error: null }));
        } catch (error) {
          setMessages((state) => ({ ...state, error: error.message }));
        } finally {
          setSending(false);
        }
      };
      recorder.start();
      recordingStartedAtRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      setMessages((state) => ({ ...state, error: null }));
    } catch (error) {
      stream?.getTracks().forEach((track) => track.stop());
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      setMessages((state) => ({
        ...state,
        error: getRecordingErrorMessage(error),
      }));
    }
  }

  function stopVoiceRecording(cancelled = false) {
    const session = recorderRef.current;
    if (!session) return;
    session.cancelled = cancelled;
    if (session.recorder.state !== "inactive") session.recorder.stop();
    setIsRecording(false);
    if (cancelled) setRecordingSeconds(0);
  }

  async function handleSend(e) {
    e?.preventDefault();
    const hasText = Boolean(draft.trim());
    if (!hasText && !pendingAttachment) return;
    setSending(true);
    try {
      if (editingMessage && activeId) {
        const updatedMessage = await updateMessage(activeId, editingMessage.id, draft);
        setMessages((state) => ({
          ...state,
          items: state.items.map((item) => (item.id === updatedMessage.id ? updatedMessage : item)),
        }));
        loadConversations({ silent: true });
        setEditingMessage(null);
      } else if (activeId) {
        stickToBottomRef.current = true;
        setShowScrollToBottom(false);
        let payload;
        if (pendingAttachment) {
          const formData = new FormData();
          formData.append(pendingAttachment.kind, pendingAttachment.file, pendingAttachment.file.name);
          if (hasText) formData.append("content", draft.trim());
          if (replyTarget?.id) formData.append("reply_to_id", replyTarget.id);
          payload = formData;
        } else {
          payload = {
            content: draft,
            ...(replyTarget ? { reply_to_id: replyTarget.id } : {}),
          };
        }
        const message = await sendMessage(activeId, payload);
        setMessages((state) =>
          state.items.some((item) => item.id === message.id)
            ? state
            : { ...state, items: [...state.items, message] }
        );
        loadConversations({ silent: true });
        setReplyTarget(null);
        clearPendingAttachment();
      } else if (startWith) {
        const initialText =
          draft.trim() ||
          (pendingAttachment
            ? pendingAttachment.kind === "image"
              ? "Photo"
              : `Document : ${pendingAttachment.file.name}`
            : "");
        const conversation = await startConversation({
          recipientUsername: startWith.username,
          productId: startWith.productId,
          content: initialText,
        });
        if (pendingAttachment) {
          const formData = new FormData();
          formData.append(pendingAttachment.kind, pendingAttachment.file, pendingAttachment.file.name);
          await sendMessage(conversation.id, formData);
          clearPendingAttachment();
        }
        loadConversations({ silent: true });
        navigate(`/messages/${conversation.id}`, { replace: true });
      }
      setDraft("");
      setMessages((state) => ({ ...state, error: null }));
    } catch (err) {
      setMessages((state) => ({ ...state, error: err.message || "Envoi impossible." }));
    } finally {
      setSending(false);
    }
  }

  async function loadOlderMessages() {
    if (!activeId || loadingOlder || !messages.hasMore) return;
    const container = scrollRef.current;
    const oldHeight = container?.scrollHeight || 0;
    const oldTop = container?.scrollTop || 0;
    scrollAnchorRef.current = { height: oldHeight, top: oldTop };
    setLoadingOlder(true);
    try {
      const data = await fetchMessages(activeId, (messages.page || 1) + 1);
      setMessages((state) => ({
        ...state,
        items: [
          ...new Map(
            [...(data.results || []), ...state.items].map((message) => [message.id, message])
          ).values(),
        ].sort((first, second) => new Date(first.created_at) - new Date(second.created_at)),
        page: data.page || (state.page || 1) + 1,
        hasMore: Boolean(data.has_more),
      }));
    } catch (err) {
      scrollAnchorRef.current = null;
      setMessages((state) => ({ ...state, error: err.message }));
    } finally {
      setLoadingOlder(false);
    }
  }

  function requestDeleteMessage(message, scope) {
    if (!message || !activeId) return;
    const isAll = scope === "all";
    setConfirmModal({
      title: isAll ? "Supprimer pour tous" : "Supprimer pour vous",
      description: isAll
        ? "Ce message et ses pièces jointes seront supprimés pour tous les participants."
        : "Ce message ne sera plus affiché sur votre appareil.",
      confirmLabel: "Supprimer",
      danger: true,
      onConfirm: async () => {
        await deleteMessage(activeId, message.id, scope);
        setMessages((state) => ({
          ...state,
          items: isAll
            ? state.items.map((item) =>
                item.id === message.id
                  ? {
                      ...item,
                      content: "Ce message a été supprimé",
                      image_url: null,
                      voice_url: null,
                      document_url: null,
                      document_name: null,
                      document_mime: null,
                      document_size: null,
                      location_lat: null,
                      location_lng: null,
                      is_deleted_for_all: true,
                    }
                  : item
              )
            : state.items.filter((item) => item.id !== message.id),
        }));
        loadConversations({ silent: true });
        setSelectedMessage(null);
        setSelectedMessageIds(
          (ids) => new Set([...ids].filter((itemId) => String(itemId) !== String(message.id)))
        );
      },
    });
  }

  function requestBulkDeleteMessages(scope) {
    if (!activeId || selectedMessageIds.size === 0) return;
    const selected = messages.items.filter((message) => selectedMessageIds.has(message.id));
    const isAll = scope === "all";
    setConfirmModal({
      title: `Supprimer ${selected.length} message${selected.length > 1 ? "s" : ""}`,
      description: isAll
        ? "Les messages sélectionnés seront supprimés pour tous."
        : "Les messages sélectionnés seront retirés de votre vue.",
      confirmLabel: "Supprimer",
      danger: true,
      onConfirm: async () => {
        const results = await Promise.allSettled(
          selected.map((message) => deleteMessage(activeId, message.id, scope))
        );
        const successfulIds = new Set(
          selected
            .filter((_, index) => results[index].status === "fulfilled")
            .map((message) => String(message.id))
        );
        setMessages((state) => ({
          ...state,
          items: isAll
            ? state.items.map((item) =>
                successfulIds.has(String(item.id))
                  ? {
                      ...item,
                      content: "Ce message a été supprimé",
                      image_url: null,
                      voice_url: null,
                      document_url: null,
                      document_name: null,
                      document_mime: null,
                      document_size: null,
                      location_lat: null,
                      location_lng: null,
                      is_deleted_for_all: true,
                    }
                  : item
              )
            : state.items.filter((item) => !successfulIds.has(String(item.id))),
        }));
        setSelectedMessageIds(new Set());
        setSelectionMode(false);
        loadConversations({ silent: true });
      },
    });
  }

  function requestClearMessages() {
    if (!activeId) return;
    setConfirmModal({
      title: "Effacer tous les messages",
      description: "Tous les messages de cette conversation seront masqués pour vous.",
      confirmLabel: "Effacer",
      danger: true,
      onConfirm: async () => {
        await clearMessages(activeId);
        setMessages((state) => ({ ...state, items: [] }));
        loadConversations({ silent: true });
      },
    });
  }

  function requestHideConversation(conversation) {
    setConfirmModal({
      title: `Masquer la discussion avec ${conversation.other_username}`,
      description: "La conversation disparaîtra de votre liste mais restera visible pour votre contact.",
      confirmLabel: "Masquer",
      danger: true,
      onConfirm: async () => {
        await hideConversation(conversation.id);
        setConversations((state) => ({
          ...state,
          items: state.items.filter((item) => item.id !== conversation.id),
        }));
        if (conversation.id === activeId) navigate("/messages", { replace: true });
      },
    });
  }

  async function handleMessageReport(event) {
    event.preventDefault();
    if (!selectedMessage || reportingMessageId !== selectedMessage.id) return;
    setReportBusy(true);
    try {
      await createMessageReport({
        message_id: selectedMessage.id,
        reason: reportReason,
        description: reportDescription,
      });
      setReportNotice("Votre signalement a été transmis à l’équipe de modération.");
      setReportingMessageId(null);
      setReportDescription("");
      setSelectedMessage(null);
    } catch (error) {
      setMessages((state) => ({ ...state, error: error.message }));
    } finally {
      setReportBusy(false);
    }
  }

  const activeConversation = conversations.items.find((c) => c.id === activeId);
  const selectedMessages = messages.items.filter((message) => selectedMessageIds.has(message.id));
  const canDeleteSelectedForAll =
    selectedMessages.length > 0 &&
    selectedMessages.every(
      (message) => message.sender_username === user?.username && !message.is_deleted_for_all
    );
  const showThread = Boolean(activeId || startWith);
  const filteredConversations = conversations.items.filter((conversation) => {
    const query = conversationSearch.trim().toLowerCase();
    const productNames =
      conversation.products?.map((product) => product.title).join(" ") ||
      conversation.product_title ||
      "";
    return (
      !query ||
      `${conversation.other_username} ${productNames} ${conversation.last_message?.content || ""}`
        .toLowerCase()
        .includes(query)
    );
  });
  const contactName = activeConversation?.other_username || startWith?.username;
  const whatsappUrl = createWhatsAppUrl(
    activeConversation?.other_phone_number || startWith?.phoneNumber,
    `Bonjour ${contactName || ""}, je vous contacte depuis Easy Mall.`
  );

  return (
    <div
      className={cx(
        "flex h-[100dvh] flex-col overflow-hidden transition-colors duration-300",
        t.pageBg,
        t.textPrimary
      )}
    >
      <SiteHeader />

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 overflow-hidden md:gap-4 md:px-6 md:py-4">
        {/* Conversation list pane */}
        <aside
          className={cx(
            "min-h-0 w-full flex-col overflow-hidden px-4 py-4 md:flex md:w-80 md:shrink-0 md:rounded-2xl md:border md:p-4 lg:w-96",
            t.cardBg,
            t.cardBorder,
            showThread ? "hidden md:flex" : "flex"
          )}
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h1 className={cx("text-xl font-semibold tracking-tight", t.textPrimary)}>Messages</h1>
            <button
              type="button"
              onClick={() => loadConversations()}
              className={cx(
                "flex h-11 w-11 items-center justify-center rounded-xl border transition hover:border-indigo-400 md:h-9 md:w-9",
                t.border,
                t.textMuted
              )}
              aria-label="Actualiser les conversations"
            >
              <RefreshCw className={cx("h-4 w-4", conversations.loading && "animate-spin")} />
            </button>
          </div>

          <label
            className={cx(
              "mb-3 flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2",
              t.inputBg,
              t.border
            )}
          >
            <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
            <input
              value={conversationSearch}
              onChange={(event) => setConversationSearch(event.target.value)}
              placeholder="Rechercher un contact ou une annonce…"
              className={cx("w-full bg-transparent text-base outline-none md:text-sm", t.textPrimary)}
            />
          </label>

          {conversations.loading ? (
            <LoadingBlock t={t} />
          ) : conversations.error ? (
            <ErrorBlock message={conversations.error} t={t} />
          ) : filteredConversations.length === 0 && !startWith ? (
            <p className={cx("py-8 text-center text-sm", t.textMuted)}>
              Aucune conversation pour l&apos;instant.
            </p>
          ) : (
            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {filteredConversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => navigate(`/messages/${c.id}`)}
                  className={cx(
                    "flex min-h-16 w-full items-center gap-3 rounded-xl border p-2.5 text-left transition hover:border-indigo-400",
                    c.id === activeId ? "border-indigo-500" : t.border,
                    t.cardBg
                  )}
                >
                  {c.other_avatar_url ? (
                    <img
                      src={c.other_avatar_url}
                      alt={`Photo de profil de ${c.other_username}`}
                      className="h-11 w-11 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {getInitials(c.other_username)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={cx("truncate text-sm font-semibold", t.textPrimary)}>
                        {c.other_username}
                      </span>
                      <span className={cx("shrink-0 text-[11px] tabular-nums", t.textMuted)}>
                        {formatTime(c.last_message?.created_at || c.updated_at)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-2">
                      <span className={cx("truncate text-xs", t.textMuted)}>
                        {c.last_message?.content ||
                          (c.products?.length
                            ? c.products.map((product) => product.title).join(" · ")
                            : c.product_title || "Nouvelle conversation")}
                      </span>
                      {c.unread_count > 0 && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[11px] font-semibold text-white">
                          {c.unread_count}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </aside>

        {/* Thread pane */}
        <section
          className={cx(
            "min-h-0 flex-1 flex-col overflow-hidden md:rounded-2xl md:border",
            t.cardBorder,
            t.cardBg,
            showThread ? "flex" : "hidden md:flex"
          )}
        >
          {!showThread ? (
            <div className={cx("flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-sm", t.textMuted)}>
              <MessageCircle className="h-8 w-8 opacity-40" />
              <p>Sélectionnez une conversation pour lire vos messages.</p>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className={cx("flex min-h-14 shrink-0 items-center gap-2.5 border-b px-3 py-2.5 sm:px-4", t.border)}>
                <button
                  type="button"
                  onClick={() => navigate("/messages")}
                  className={cx(
                    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl md:hidden",
                    t.textPrimary
                  )}
                  aria-label="Retour aux conversations"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                {activeConversation?.other_avatar_url ? (
                  <img
                    src={activeConversation.other_avatar_url}
                    alt={`Photo de profil de ${contactName}`}
                    className="h-10 w-10 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {getInitials(contactName)}
                  </span>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cx("truncate text-sm font-semibold", t.textPrimary)}>
                      {contactName}
                    </span>
                    {activeId && (
                      <span className={cx("hidden text-xs sm:inline", t.textMuted)}>
                        · {connected ? "En direct" : "Synchronisation"}
                      </span>
                    )}
                  </div>
                  {(activeConversation?.products?.length ||
                    activeConversation?.product_title ||
                    startWith?.productTitle) && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      {activeConversation?.products?.length ? (
                        activeConversation.products.map((product, idx) => (
                          <React.Fragment key={product.id}>
                            {idx > 0 && <span className={t.textMuted}>·</span>}
                            <Link
                              to={`/produit/${product.id}`}
                              className="max-w-44 truncate font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              {product.title}
                            </Link>
                          </React.Fragment>
                        ))
                      ) : (
                        <Link
                          to={`/produit/${activeConversation?.product || startWith?.productId}`}
                          className="max-w-52 truncate font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          {activeConversation?.product_title || startWith?.productTitle}
                        </Link>
                      )}
                    </div>
                  )}
                </div>

                <details ref={headerMenuRef} className="relative shrink-0">
                  <summary
                    className={cx(
                      "flex h-11 w-11 cursor-pointer list-none items-center justify-center rounded-xl border md:h-9 md:w-9",
                      t.border,
                      t.textMuted
                    )}
                    aria-label="Options de la conversation"
                  >
                    <MoreVertical className="h-5 w-5" />
                  </summary>
                  <div
                    className={cx(
                      "absolute right-0 top-full z-30 mt-2 grid min-w-60 gap-1 rounded-xl border p-2 shadow-xl",
                      t.cardBg,
                      t.cardBorder
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectionMode((enabled) => !enabled);
                        if (selectionMode) setSelectedMessageIds(new Set());
                        headerMenuRef.current?.removeAttribute("open");
                      }}
                      className={cx(
                        "min-h-10 rounded-lg px-3 py-2 text-left text-sm hover:bg-black/5 dark:hover:bg-white/5",
                        t.textPrimary
                      )}
                    >
                      {selectionMode ? "Terminer la sélection" : "Sélectionner des messages"}
                    </button>
                    {selectionMode && (
                      <>
                        <p className={cx("px-3 py-1 text-xs", t.textMuted)}>
                          {selectedMessageIds.size} message
                          {selectedMessageIds.size > 1 ? "s" : ""} sélectionné
                          {selectedMessageIds.size > 1 ? "s" : ""}
                        </p>
                        <button
                          type="button"
                          disabled={!selectedMessageIds.size}
                          onClick={() => {
                            headerMenuRef.current?.removeAttribute("open");
                            requestBulkDeleteMessages("me");
                          }}
                          className="min-h-10 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:hover:bg-rose-950"
                        >
                          Supprimer la sélection pour moi
                        </button>
                        {canDeleteSelectedForAll && (
                          <button
                            type="button"
                            onClick={() => {
                              headerMenuRef.current?.removeAttribute("open");
                              requestBulkDeleteMessages("all");
                            }}
                            className="min-h-10 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                          >
                            Supprimer la sélection pour tous
                          </button>
                        )}
                      </>
                    )}
                    {whatsappUrl && (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                      >
                        <MessageCircle className="h-4 w-4" /> Contacter sur WhatsApp
                      </a>
                    )}
                    {activeId && (
                      <button
                        type="button"
                        onClick={() => {
                          headerMenuRef.current?.removeAttribute("open");
                          requestClearMessages();
                        }}
                        className={cx(
                          "flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-black/5 dark:hover:bg-white/5",
                          t.textPrimary
                        )}
                      >
                        <Trash2 className="h-4 w-4" /> Effacer tous les messages
                      </button>
                    )}
                    {activeConversation && (
                      <button
                        type="button"
                        onClick={() => {
                          headerMenuRef.current?.removeAttribute("open");
                          requestHideConversation(activeConversation);
                        }}
                        className="flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
                      >
                        <Trash2 className="h-4 w-4" /> Masquer la conversation
                      </button>
                    )}
                  </div>
                </details>
              </div>

              {reportNotice && (
                <div className="flex items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200">
                  <span>{reportNotice}</span>
                  <button
                    type="button"
                    onClick={() => setReportNotice(null)}
                    aria-label="Fermer la notification"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Message list */}
              <div className="relative flex min-h-0 flex-1">
                <div
                  ref={scrollRef}
                  onScroll={handleConversationScroll}
                  className={cx("flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4", t.surfaceAlt)}
                >
                  {messages.loading && <LoadingBlock t={t} />}
                  {messages.error && <ErrorBlock message={messages.error} t={t} showApi={false} />}
                  {messages.hasMore && (
                    <div className="mb-4 text-center">
                      <button
                        type="button"
                        onClick={loadOlderMessages}
                        disabled={loadingOlder}
                        className={cx(
                          "min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-60",
                          t.border,
                          t.cardBg,
                          t.textMuted
                        )}
                      >
                        {loadingOlder ? "Chargement…" : "Charger les anciens messages"}
                      </button>
                    </div>
                  )}
                  {!activeId && startWith && (
                    <p className={cx("py-6 text-center text-xs", t.textMuted)}>
                      Écrivez votre premier message ou joignez une photo / un document ci-dessous.
                    </p>
                  )}

                  {messages.items.map((m, index) => {
                    const ownMessage = m.sender_username === user?.username;
                    const previousMessage = messages.items[index - 1];
                    return (
                      <div key={m.id}>
                        {(!previousMessage || !isSameDay(previousMessage.created_at, m.created_at)) && (
                          <div className="my-4 text-center">
                            <span
                              className={cx(
                                "inline-block px-2 py-0.5 text-[11px] font-medium",
                                t.textMuted
                              )}
                            >
                              {formatDay(m.created_at)}
                            </span>
                          </div>
                        )}
                        <div
                          className={cx(
                            "group mb-1.5 flex items-end gap-1.5",
                            ownMessage ? "justify-end" : "justify-start"
                          )}
                        >
                          {selectionMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMessageIds((ids) => {
                                  const next = new Set(ids);
                                  if (next.has(m.id)) next.delete(m.id);
                                  else if (!m.is_deleted_for_all) next.add(m.id);
                                  return next;
                                })
                              }
                              disabled={m.is_deleted_for_all}
                              className={cx("flex h-9 w-9 items-center justify-center rounded disabled:opacity-40", t.textMuted)}
                              aria-label={`${selectedMessageIds.has(m.id) ? "Désélectionner" : "Sélectionner"} le message`}
                            >
                              {selectedMessageIds.has(m.id) ? (
                                <CheckSquare className="h-4 w-4 text-indigo-600" />
                              ) : (
                                <span className="block h-4 w-4 rounded border" />
                              )}
                            </button>
                          )}

                          {ownMessage && !selectionMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMessage(selectedMessage?.id === m.id ? null : m)
                              }
                              className={cx(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100",
                                t.textMuted
                              )}
                              aria-label="Options du message"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <div
                            className={cx(
                              "max-w-[84%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm sm:max-w-[70%]",
                              ownMessage
                                ? "rounded-br-sm bg-indigo-600 text-white"
                                : cx("rounded-bl-sm border", t.cardBorder, t.cardBg, t.textPrimary),
                              m.is_deleted_for_all && "italic opacity-75"
                            )}
                          >
                            {m.reply_to && (
                              <div
                                className={cx(
                                  "mb-2 rounded-lg px-2.5 py-1.5 text-xs",
                                  ownMessage
                                    ? "bg-white/15 text-indigo-50"
                                    : cx(t.surfaceAlt, t.textSecondary)
                                )}
                              >
                                <span className="block font-semibold">
                                  {m.reply_to_sender_username || "Réponse"}
                                </span>
                                <span className="line-clamp-2">{m.reply_to_content}</span>
                              </div>
                            )}

                            {m.image_url && (
                              <button
                                type="button"
                                onClick={() => setLightboxImage(m.image_url)}
                                className="mb-1.5 block overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500"
                                aria-label="Agrandir l'image"
                              >
                                <img
                                  src={m.image_url}
                                  alt={m.content || "Image partagée"}
                                  className="max-h-60 w-auto max-w-full rounded-xl object-cover"
                                />
                              </button>
                            )}

                            {m.document_url && (
                              <a
                                href={m.document_url}
                                download={m.document_name || "document"}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={cx(
                                  "mb-1.5 flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs transition",
                                  ownMessage
                                    ? "border-white/25 bg-white/15 text-white hover:bg-white/20"
                                    : cx(t.border, t.surfaceAlt, t.textPrimary)
                                )}
                              >
                                <FileText className="h-5 w-5 shrink-0" />
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-semibold">
                                    {m.document_name || "Document joint"}
                                  </span>
                                  {m.document_size ? (
                                    <span className="block opacity-75">
                                      {formatFileSize(m.document_size)}
                                    </span>
                                  ) : null}
                                </span>
                                <Download className="h-4 w-4 shrink-0" />
                              </a>
                            )}

                            {m.voice_url && (
                              <audio
                                controls
                                preload="metadata"
                                src={m.voice_url}
                                className="mb-1.5 max-w-full"
                                aria-label={`Message vocal de ${m.sender_username}`}
                              />
                            )}

                            {m.content && (
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {m.content}
                              </p>
                            )}

                            {m.location_lat != null && (
                              <span className="mt-1 flex items-center gap-1 text-xs opacity-80">
                                <MapPin className="h-3 w-3" /> Position partagée
                              </span>
                            )}

                            <span
                              className={cx(
                                "mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums",
                                ownMessage ? "text-indigo-100" : t.textMuted
                              )}
                            >
                              {formatTime(m.created_at)}
                              {m.edited_at && <span> · modifié</span>}
                              {ownMessage &&
                                (m.is_read ? (
                                  <CheckCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                ))}
                            </span>
                          </div>

                          {!ownMessage && !selectionMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedMessage(selectedMessage?.id === m.id ? null : m)
                              }
                              className={cx(
                                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full opacity-75 transition-opacity hover:opacity-100",
                                t.textMuted
                              )}
                              aria-label="Options du message"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {selectedMessage?.id === m.id && !selectionMode && (
                          <div
                            className={cx(
                              "mb-3 flex",
                              ownMessage ? "justify-end pr-9" : "justify-start pl-9"
                            )}
                          >
                            <div className={cx("max-w-[92%] rounded-xl border p-3", t.border, t.cardBg)}>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReplyTarget(m);
                                    setEditingMessage(null);
                                    setSelectedMessage(null);
                                  }}
                                  className={cx(
                                    "flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                                    t.border,
                                    t.textPrimary
                                  )}
                                >
                                  <CornerUpLeft className="h-3.5 w-3.5" /> Répondre
                                </button>
                                {ownMessage &&
                                  m.content &&
                                  !m.is_deleted_for_all &&
                                  isWithinEditWindow(m, editClock) && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingMessage(m);
                                        setReplyTarget(null);
                                        clearPendingAttachment();
                                        setDraft(m.content);
                                        setSelectedMessage(null);
                                      }}
                                      className={cx(
                                        "flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                                        t.border,
                                        t.textPrimary
                                      )}
                                    >
                                      <Pencil className="h-3.5 w-3.5" /> Modifier
                                    </button>
                                  )}
                                {!m.is_deleted_for_all && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteMessage(m, "me")}
                                    className="min-h-9 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 dark:border-rose-900"
                                  >
                                    Supprimer pour moi
                                  </button>
                                )}
                                {ownMessage && !m.is_deleted_for_all && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteMessage(m, "all")}
                                    className="min-h-9 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
                                  >
                                    Supprimer pour tous
                                  </button>
                                )}
                                {!ownMessage && !m.is_deleted_for_all && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReportingMessageId(m.id);
                                      setReportReason("inappropriate");
                                      setReportDescription("");
                                    }}
                                    className={cx(
                                      "flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium",
                                      t.border,
                                      t.textPrimary
                                    )}
                                  >
                                    <Flag className="h-3.5 w-3.5" /> Signaler
                                  </button>
                                )}
                              </div>

                              {reportingMessageId === m.id && (
                                <form
                                  onSubmit={handleMessageReport}
                                  className={cx("mt-3 grid gap-3 border-t pt-3 sm:grid-cols-2", t.border)}
                                >
                                  <label className={cx("grid gap-1 text-xs font-medium", t.textPrimary)}>
                                    Motif du signalement
                                    <select
                                      value={reportReason}
                                      onChange={(event) => setReportReason(event.target.value)}
                                      className={cx(
                                        "rounded-lg border px-3 py-2 text-sm",
                                        t.inputBg,
                                        t.border,
                                        t.textPrimary
                                      )}
                                    >
                                      <option value="threat">Menace</option>
                                      <option value="inappropriate">Message inapproprié</option>
                                      <option value="harassment">Harcèlement</option>
                                      <option value="fraud">Fraude ou tentative d’arnaque</option>
                                      <option value="other">Autre motif</option>
                                    </select>
                                  </label>
                                  <label className={cx("grid gap-1 text-xs font-medium", t.textPrimary)}>
                                    Précisions (facultatif)
                                    <textarea
                                      value={reportDescription}
                                      onChange={(event) => setReportDescription(event.target.value)}
                                      rows={2}
                                      maxLength={2000}
                                      className={cx(
                                        "rounded-lg border px-3 py-2 text-sm",
                                        t.inputBg,
                                        t.border,
                                        t.textPrimary
                                      )}
                                    />
                                  </label>
                                  <div className="flex gap-2 sm:col-span-2">
                                    <button
                                      type="submit"
                                      disabled={reportBusy}
                                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
                                    >
                                      {reportBusy ? "Envoi…" : "Envoyer le signalement"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setReportingMessageId(null)}
                                      className={cx("rounded-lg border px-3 py-1.5 text-xs", t.border, t.textMuted)}
                                    >
                                      Annuler
                                    </button>
                                  </div>
                                </form>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={latestMessageRef} />
                </div>

                {showScrollToBottom && (
                  <button
                    type="button"
                    onClick={scrollToLatest}
                    className={cx(
                      "absolute bottom-3 right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full border shadow-lg transition md:h-10 md:w-10",
                      t.cardBg,
                      t.border,
                      t.textPrimary
                    )}
                    aria-label="Aller aux derniers messages"
                    title="Derniers messages"
                  >
                    <ArrowDown className="h-5 w-5" />
                  </button>
                )}
              </div>

              {/* Reply / Edit / Attachment preview bar ABOVE composer */}
              {(replyTarget || editingMessage || pendingAttachment) && (
                <div
                  className={cx(
                    "flex shrink-0 items-center justify-between gap-3 border-t px-3 py-2 text-xs sm:px-4",
                    t.surfaceAlt,
                    t.border
                  )}
                >
                  {pendingAttachment ? (
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {pendingAttachment.kind === "image" && pendingAttachment.previewUrl ? (
                        <img
                          src={pendingAttachment.previewUrl}
                          alt="Aperçu de l'image"
                          className="h-10 w-10 shrink-0 rounded-lg object-cover"
                        />
                      ) : (
                        <FileText className="h-5 w-5 shrink-0 text-indigo-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className={cx("truncate font-medium", t.textPrimary)}>
                          {pendingAttachment.file.name}
                        </p>
                        <p className={t.textMuted}>
                          {pendingAttachment.kind === "image" ? "Image prête à envoyer" : "Document prêt à envoyer"}
                          {pendingAttachment.file.size
                            ? ` · ${formatFileSize(pendingAttachment.file.size)}`
                            : ""}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <span className={cx("truncate", t.textMuted)}>
                      {editingMessage
                        ? `Modification : ${editingMessage.content}`
                        : `Réponse à ${replyTarget.sender_username} : ${getMessagePreview(replyTarget)}`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (pendingAttachment) clearPendingAttachment();
                      else {
                        setReplyTarget(null);
                        setEditingMessage(null);
                        setDraft("");
                      }
                    }}
                    className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", t.textMuted)}
                    aria-label="Annuler"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {/* Composer bar pinned safely for desktop, Android & iOS */}
              <form
                onSubmit={handleSend}
                className={cx(
                  "flex shrink-0 items-end gap-1.5 border-t px-2.5 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-4",
                  t.cardBg,
                  t.border
                )}
              >
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectAttachment(e.target.files?.[0], "image");
                    e.target.value = "";
                  }}
                />
                <input
                  ref={docInputRef}
                  type="file"
                  accept={ALLOWED_DOC_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    handleSelectAttachment(e.target.files?.[0], "document");
                    e.target.value = "";
                  }}
                />

                {isRecording ? (
                  <div
                    className={cx(
                      "flex min-h-11 flex-1 items-center gap-3 rounded-2xl border px-3",
                      t.inputBg,
                      t.border
                    )}
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                    <span className={cx("flex-1 text-sm tabular-nums", t.textPrimary)}>
                      Enregistrement · {String(Math.floor(recordingSeconds / 60)).padStart(2, "0")}:
                      {String(recordingSeconds % 60).padStart(2, "0")}
                    </span>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(true)}
                      className={cx("flex h-9 w-9 items-center justify-center rounded-full", t.textMuted)}
                      aria-label="Annuler l'enregistrement vocal"
                    >
                      <X className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording()}
                      disabled={sending}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-rose-600 text-white disabled:opacity-60"
                      aria-label="Envoyer le vocal"
                    >
                      <Square className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    {!editingMessage && (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => imageInputRef.current?.click()}
                          disabled={sending}
                          className={cx(
                            "flex h-11 w-11 items-center justify-center rounded-xl border transition hover:border-indigo-400 disabled:opacity-50 md:h-10 md:w-10",
                            t.border,
                            t.textMuted
                          )}
                          aria-label="Joindre une image"
                          title="Envoyer une image"
                        >
                          <ImagePlus className="h-5 w-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => docInputRef.current?.click()}
                          disabled={sending}
                          className={cx(
                            "flex h-11 w-11 items-center justify-center rounded-xl border transition hover:border-indigo-400 disabled:opacity-50 md:h-10 md:w-10",
                            t.border,
                            t.textMuted
                          )}
                          aria-label="Joindre un document"
                          title="Envoyer un document (PDF, Word, Excel…)"
                        >
                          <Paperclip className="h-5 w-5" />
                        </button>
                      </div>
                    )}

                    <textarea
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          handleSend(event);
                        }
                      }}
                      rows={1}
                      placeholder={
                        pendingAttachment ? "Ajouter une légende (facultatif)…" : "Écrire un message…"
                      }
                      className={cx(
                        "max-h-28 min-h-11 flex-1 resize-none rounded-2xl border px-3.5 py-2.5 text-base outline-none focus:border-indigo-500 md:min-h-10 md:text-sm",
                        t.inputBg,
                        t.border,
                        t.textPrimary
                      )}
                    />

                    {activeId && !editingMessage && !draft.trim() && !pendingAttachment && (
                      <button
                        type="button"
                        onClick={startVoiceRecording}
                        disabled={sending}
                        className={cx(
                          "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition hover:border-indigo-400 disabled:opacity-50 md:h-10 md:w-10",
                          t.border,
                          t.textMuted
                        )}
                        aria-label="Enregistrer un message vocal"
                        title="Enregistrer un vocal"
                      >
                        <Mic className="h-5 w-5" />
                      </button>
                    )}

                    <button
                      type="submit"
                      disabled={sending || (!draft.trim() && !pendingAttachment)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-700 disabled:opacity-50 md:h-10 md:w-10"
                      aria-label="Envoyer"
                    >
                      <Send className="h-5 w-5" />
                    </button>
                  </>
                )}
              </form>
            </>
          )}
        </section>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxImage(null)}
        >
          <div className="mb-3 flex w-full max-w-3xl justify-end gap-2" onClick={(e) => e.stopPropagation()}>
            <a
              href={lightboxImage}
              download="image-mall"
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-medium text-white hover:bg-white/25"
            >
              <Download className="h-4 w-4" /> Télécharger
            </a>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25"
              aria-label="Fermer l'aperçu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <img
            src={lightboxImage}
            alt="Aperçu agrandi"
            className="max-h-[82dvh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className={cx("w-full max-w-sm rounded-2xl border p-5 shadow-xl", t.cardBg, t.cardBorder)}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className={cx("text-base font-semibold", t.textPrimary)}>{confirmModal.title}</h2>
            <p className={cx("mt-1.5 text-sm", t.textMuted)}>{confirmModal.description}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className={cx("min-h-10 rounded-xl border px-4 text-sm font-medium", t.border, t.textPrimary)}
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmModal.onConfirm;
                  setConfirmModal(null);
                  try {
                    await action();
                  } catch (err) {
                    setMessages((state) => ({ ...state, error: err.message }));
                  }
                }}
                className={cx(
                  "min-h-10 rounded-xl px-4 text-sm font-semibold text-white",
                  confirmModal.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
                )}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
