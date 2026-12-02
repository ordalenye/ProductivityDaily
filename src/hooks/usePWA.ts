"use client";

import { useCallback, useEffect, useState } from "react";
import { savePushSubscriptionToCloud } from "@/lib/firestoreStore";
import type { StoredPushSubscription } from "@/types/timetable";

export type SWStatus = "registering" | "registered" | "unsupported" | "error";

export interface PWAState {
  swStatus: SWStatus;
  swScope: string | null;
  swState: string | null;
  swError: string | null;
  notificationPermission: NotificationPermission | "unsupported";
  isStandalone: boolean;
  isIOS: boolean;
  morningEnabled: boolean;
  pushSubscriptionSaved: boolean;
  feedbackMessage: string | null;
  enableMorningNotifications: () => Promise<void>;
  sendTestNotification: (body?: string) => Promise<void>;
  sendServerTestNotification: () => Promise<{ ok: boolean; message: string }>;
}

const MORNING_PREF_KEY = "proddaily_morning_notifications";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export interface UsePWAOptions {
  userId?: string | null;
  getIdToken?: () => Promise<string | null>;
}

export function usePWA(options: UsePWAOptions = {}): PWAState {
  const { userId, getIdToken } = options;
  const [swStatus, setSwStatus] = useState<SWStatus>("registering");
  const [swScope, setSwScope] = useState<string | null>(null);
  const [swState, setSwState] = useState<string | null>(null);
  const [swError, setSwError] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [morningEnabled, setMorningEnabled] = useState(false);
  const [pushSubscriptionSaved, setPushSubscriptionSaved] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  useEffect(() => {
    const ua = navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    setIsStandalone(standalone);

    const savedMorning = window.localStorage.getItem(MORNING_PREF_KEY) === "true";

    if (typeof Notification === "undefined") {
      setNotificationPermission("unsupported");
    } else {
      setNotificationPermission(Notification.permission);
      if (savedMorning && Notification.permission === "granted") {
        setMorningEnabled(true);
      }
    }

    if (!("serviceWorker" in navigator)) {
      setSwStatus("unsupported");
      return;
    }

    let cancelled = false;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (cancelled) return;
        setSwStatus("registered");
        setSwScope(registration.scope);

        const activeWorker =
          registration.active || registration.waiting || registration.installing;
        setSwState(activeWorker?.state ?? "registered");

        if (activeWorker) {
          activeWorker.addEventListener("statechange", () => {
            if (!cancelled) {
              setSwState(activeWorker.state);
            }
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setSwStatus("error");
        setSwError(err instanceof Error ? err.message : String(err));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const sendTestNotification = useCallback(async (body?: string) => {
    if (!("serviceWorker" in navigator)) return;

    try {
      const registration = await navigator.serviceWorker.ready;
      const target =
        registration.active || registration.waiting || navigator.serviceWorker.controller;

      if (target) {
        target.postMessage({
          type: "SHOW_LOCAL_NOTIFICATION",
          payload: {
            title: "Good Morning · ProdDaily",
            body:
              body ||
              "Morning briefing enabled! You'll get your daily timetable at 08:00.",
            url: "/?tab=today",
            tag: "morning-briefing-preview",
          },
        });
      } else {
        await registration.showNotification("Good Morning · ProdDaily", {
          body:
            body ||
            "Morning briefing enabled! You'll get your daily timetable at 08:00.",
          icon: "/icons/icon-192x192.png",
          badge: "/icons/icon-192x192.png",
          data: { url: "/?tab=today" },
        });
      }
    } catch {
      // Ignore if browser blocks local preview
    }
  }, []);

  const enableMorningNotifications = useCallback(async () => {
    setFeedbackMessage(null);

    if (isIOS && !isStandalone) {
      setFeedbackMessage(
        "On iPhone, tap Share → Add to Home Screen first, then open ProdDaily from your Home Screen to enable Web Push."
      );
      return;
    }

    if (typeof Notification === "undefined") {
      setNotificationPermission("unsupported");
      setFeedbackMessage(
        "Notifications are not supported in this browser context."
      );
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      setNotificationPermission(permission);

      if (permission === "granted") {
        setMorningEnabled(true);
        window.localStorage.setItem(MORNING_PREF_KEY, "true");

        // Capture & persist the Web Push subscription object to Firestore
        let serializedSub: StoredPushSubscription | null = null;
        if ("serviceWorker" in navigator) {
          try {
            const registration = await navigator.serviceWorker.ready;
            let sub = await registration.pushManager?.getSubscription();
            const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
            if (!sub && vapidKey && registration.pushManager) {
              sub = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidKey),
              });
            }
            if (sub) {
              const json = sub.toJSON();
              if (json.endpoint) {
                serializedSub = {
                  endpoint: json.endpoint,
                  expirationTime: json.expirationTime ?? null,
                  keys: json.keys
                    ? { p256dh: json.keys.p256dh, auth: json.keys.auth }
                    : undefined,
                };
              }
            }
          } catch {
            // VAPID key may not be configured yet; still persist preference
          }
        }

        if (serializedSub && getIdToken) {
          try {
            const token = await getIdToken();
            const res = await fetch("/api/subscribe", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({
                subscription: serializedSub,
                morningNotificationsEnabled: true,
              }),
            });
            if (res.ok) {
              setPushSubscriptionSaved(true);
            }
          } catch {
            // Fallback to direct Firestore save
            if (userId) {
              try {
                const saved = await savePushSubscriptionToCloud(
                  userId,
                  serializedSub,
                  true
                );
                if (saved) setPushSubscriptionSaved(true);
              } catch {
                // Ignore
              }
            }
          }
        } else if (userId) {
          try {
            const saved = await savePushSubscriptionToCloud(
              userId,
              serializedSub,
              true
            );
            if (saved) setPushSubscriptionSaved(true);
          } catch {
            // Ignore
          }
        }

        setFeedbackMessage("Morning notifications enabled for 07:30 UTC daily.");
        await sendTestNotification();
      } else if (permission === "denied") {
        setMorningEnabled(false);
        window.localStorage.setItem(MORNING_PREF_KEY, "false");
        setFeedbackMessage(
          "Notification permission was denied. Re-enable it in your browser or iOS Settings."
        );
      }
    } catch {
      setFeedbackMessage("Could not request notification permission.");
    }
  }, [isIOS, isStandalone, sendTestNotification, userId, getIdToken]);

  const sendServerTestNotification = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    try {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const token = getIdToken ? await getIdToken() : null;
      const res = await fetch("/api/test-notification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ timeZone }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        briefing?: { body?: string };
        error?: string;
      };
      if (!res.ok) {
        return {
          ok: false,
          message: data.error || "Could not send test push notification.",
        };
      }
      return {
        ok: true,
        message: data.briefing?.body
          ? `Sent! "${data.briefing.body}"`
          : "Test push notification sent to your device.",
      };
    } catch {
      return {
        ok: false,
        message: "Network error while calling /api/test-notification.",
      };
    }
  }, [getIdToken]);

  return {
    swStatus,
    swScope,
    swState,
    swError,
    notificationPermission,
    isStandalone,
    isIOS,
    morningEnabled,
    pushSubscriptionSaved,
    feedbackMessage,
    enableMorningNotifications,
    sendTestNotification,
    sendServerTestNotification,
  };
}
