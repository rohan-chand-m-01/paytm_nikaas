"use client";

import { useEffect, useState } from "react";
import { type Checker, type Maker, type Scenario } from "./nikaas";
import { useNikaasStore } from "./use-nikaas-store";

export type VoiceAccess = { caseId: string; token: string; liveAvailable: boolean; whatsappAvailable: boolean; checkerRecipient?: string };
type VoiceUpdate = { maker?: Maker; checker?: Checker; whatsappStatus?: "pending" | "approved" | "rejected" | null; settledAt?: string };

export function useVoiceSession(caseId: string | null, scenario: Scenario | null) {
  const [access, setAccess] = useState<VoiceAccess | null>(null);
  const [error, setError] = useState("");
  const setMaker = useNikaasStore((state) => state.setMaker);

  useEffect(() => {
    if (!caseId) return;
    const controller = new AbortController();
    let token: string | null = null;
    let timer: number | undefined;
    function update(data: VoiceUpdate) {
      if (controller.signal.aborted || useNikaasStore.getState().caseId !== caseId) return;
      if (data.maker) setMaker(data.maker);
      if (data.checker) useNikaasStore.getState().approve(data.checker);
      if (data.whatsappStatus !== undefined) useNikaasStore.getState().setWhatsAppStatus(data.whatsappStatus);
      if (data.settledAt) useNikaasStore.getState().setSettledAt(data.settledAt);
    }
    async function sync() {
      try {
        if (!token) {
          const response = await fetch("/api/bolna/session", {
            method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
            body: JSON.stringify({ case_id: caseId, scenario }),
          });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error);
          if (controller.signal.aborted) return;
          token = data.token;
          setAccess({ caseId: caseId!, token: data.token, liveAvailable: data.liveAvailable, whatsappAvailable: data.whatsappAvailable,
            checkerRecipient: data.checkerRecipient });
          update(data);
        } else {
          const response = await fetch(`/api/bolna/session?case_id=${encodeURIComponent(caseId!)}`, {
            headers: { "x-stage-token": token }, cache: "no-store", signal: controller.signal,
          });
          if (!response.ok) {
            if (response.status === 404) token = null;
            throw new Error("The voice session is reconnecting.");
          }
          update(await response.json());
        }
        if (!controller.signal.aborted) setError("");
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "The voice session is reconnecting.");
      } finally {
        if (!controller.signal.aborted && !useNikaasStore.getState().checker) timer = window.setTimeout(sync, 1300);
      }
    }
    void sync();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [caseId, scenario, setMaker]);

  return { access: access?.caseId === caseId ? access : null, error };
}
