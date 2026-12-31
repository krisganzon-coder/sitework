import * as React from "react";
import { LiquidButton, MetalButton } from "@/components/ui/liquid-glass-button";

export function LiquidGlassButtonDemo() {
  const [message, setMessage] = React.useState("Choose a button to preview its interaction.");
  return (
    <main className="min-h-screen bg-slate-950 px-5 py-12 text-slate-100">
      <section className="mx-auto flex min-h-[70vh] max-w-3xl flex-col items-center justify-center gap-8 rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 via-slate-800 to-cyan-950 p-8 text-center shadow-2xl sm:p-14">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-cyan-200/70">Sitework component preview</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">Liquid glass controls</h1>
          <p className="max-w-xl text-sm leading-6 text-slate-300 sm:text-base">A reusable React component layer, isolated from Sitework’s existing offline-first application.</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-5">
          <LiquidButton onClick={() => setMessage("Liquid Glass button clicked.")}>Liquid Glass</LiquidButton>
          <MetalButton variant="primary" onClick={() => setMessage("Metal button clicked.")}>Metal Button</MetalButton>
        </div>
        <p className="min-h-6 text-sm text-cyan-100/80" role="status" aria-live="polite">{message}</p>
      </section>
    </main>
  );
}
