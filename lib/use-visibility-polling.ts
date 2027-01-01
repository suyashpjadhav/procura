"use client";

import { useEffect, useRef } from "react";

const DEFAULT_INTERVAL_MS = 5000;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Polls `onPoll` every `intervalMs` while the tab is visible, pausing after
 * 10 minutes without mouse, touch, or keyboard activity and resuming on the
 * next activity.
 */
export function useVisibilityPolling(
  onPoll: () => void | Promise<void>,
  enabled = true,
  intervalMs = DEFAULT_INTERVAL_MS,
) {
  const onPollRef = useRef(onPoll);
  useEffect(() => {
    onPollRef.current = onPoll;
  }, [onPoll]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    let lastActivityAt = Date.now();
    let wasIdle = false;

    const handleActivity = () => {
      const now = Date.now();
      const inactiveFor = now - lastActivityAt;
      lastActivityAt = now;
      if (
        (wasIdle || inactiveFor >= IDLE_TIMEOUT_MS) &&
        document.visibilityState === "visible"
      ) {
        wasIdle = false;
        void Promise.resolve(onPollRef.current()).catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastActivityAt < IDLE_TIMEOUT_MS
      ) {
        void Promise.resolve(onPollRef.current()).catch(() => {});
      }
    };

    const activityEvents = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "pointerdown",
    ] as const;

    for (const eventName of activityEvents) {
      window.addEventListener(eventName, handleActivity, { passive: true });
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") {
        return;
      }
      if (Date.now() - lastActivityAt >= IDLE_TIMEOUT_MS) {
        wasIdle = true;
        return;
      }
      void Promise.resolve(onPollRef.current()).catch(() => {});
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
      for (const eventName of activityEvents) {
        window.removeEventListener(eventName, handleActivity);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, intervalMs]);
}
