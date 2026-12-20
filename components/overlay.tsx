"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";

export function Overlay({ title, subtitle, id, kind, icon, onClose, children }: {
  title: string;
  subtitle: string;
  id: string;
  kind: "evidence" | "voice" | "checker";
  icon: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog?.showModal();
    close.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog ref={ref} className={`overlay-dialog overlay-${kind}`} aria-labelledby={id}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <motion.div className="overlay-panel"
        initial={kind === "voice" ? { y: 120, opacity: .25 } : { x: 110, opacity: .25 }}
        animate={kind === "voice" ? { y: 0, opacity: 1 } : { x: 0, opacity: 1 }}
        transition={{ duration: .31, ease: [0.22, 1, 0.36, 1] }}>
        <div className="overlay-header">
          <span className="stage-icon">{icon}</span>
          <div><h2 id={id}>{title}</h2><p>{subtitle}</p></div>
          <button ref={close} className="icon-button" type="button" aria-label={`Close ${title}`} onClick={onClose}><X size={20} /></button>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
