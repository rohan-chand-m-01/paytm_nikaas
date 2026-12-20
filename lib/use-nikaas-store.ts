import { create } from "zustand";
import { DEMO_AMOUNT, DEMO_DESCRIPTION, type Checker, type Classification, type Draft, type Maker, type Quote, type Scenario, type Stage } from "./nikaas";

type Flow = {
  revision: number;
  stage: Stage;
  draft: Draft;
  scenario: Scenario | null;
  caseId: string | null;
  classification: Classification | null;
  quote: Quote | null;
  exception: "clarify" | null;
  evidenceOpen: boolean;
  voiceOpen: boolean;
  checkerOpen: boolean;
  maker: Maker | null;
  checker: Checker | null;
  whatsappStatus: "pending" | "approved" | "rejected" | null;
  settledAt: string | null;
};

type Actions = {
  updateDraft: (key: keyof Draft, value: string) => void;
  setClassification: (value: Classification | null) => void;
  loadQuote: (quote: Quote) => void;
  selectScenario: (scenario: Scenario, caseId?: string) => void;
  setPanel: (panel: "evidenceOpen" | "voiceOpen" | "checkerOpen", open: boolean) => void;
  setMaker: (maker: Maker) => void;
  approve: (checker: Checker) => void;
  setWhatsAppStatus: (status: "pending" | "approved" | "rejected" | null) => void;
  setSettledAt: (timestamp: string) => void;
  backToDraft: () => void;
  reset: () => void;
};

const initialFlow: Flow = {
  revision: 0,
  stage: 1,
  draft: { description: DEMO_DESCRIPTION, usd: String(DEMO_AMOUNT), country: "US", shippingReference: "" },
  scenario: null,
  caseId: null,
  classification: null,
  quote: null,
  exception: null,
  evidenceOpen: false,
  voiceOpen: false,
  checkerOpen: false,
  maker: null,
  checker: null,
  whatsappStatus: null,
  settledAt: null,
};

export const useNikaasStore = create<Flow & Actions>()((set) => ({
  ...initialFlow,
  updateDraft: (key, value) => set((state) => ({
    draft: { ...state.draft, [key]: value }, classification: null, exception: null, voiceOpen: false,
  })),
  setClassification: (classification) => set({
    classification,
    exception: classification && classification.confidence < 0.8 ? "clarify" : null,
  }),
  loadQuote: (quote) => set((state) => ({
    ...(state.caseId === quote.quote_id ? {} : initialFlow),
    revision: state.revision,
    stage: quote.paidAt ? 3 : 2, quote, caseId: quote.quote_id, scenario: null, exception: null, voiceOpen: false,
    draft: { description: quote.description, usd: String(quote.usd), country: quote.country ?? "US", shippingReference: quote.shippingReference ?? "" },
    classification: quote.classification,
  })),
  selectScenario: (scenario, caseId = crypto.randomUUID()) => set((state) => ({
    ...initialFlow, revision: state.revision + 1, stage: 3, scenario, caseId,
  })),
  setPanel: (panel, open) => set({ [panel]: open }),
  setMaker: (maker) => set((state) => state.maker && (state.maker.executionId || !maker.executionId) ? state : { maker }),
  approve: (checker) => set((state) => state.maker && !state.checker ? { checker } : state),
  setWhatsAppStatus: (whatsappStatus) => set({ whatsappStatus }),
  setSettledAt: (settledAt) => set({ settledAt }),
  backToDraft: () => set((state) => ({
    ...initialFlow, draft: state.draft, revision: state.revision + 1,
  })),
  reset: () => set((state) => ({ ...initialFlow, revision: state.revision + 1 })),
}));
