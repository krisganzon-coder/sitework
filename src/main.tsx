import React from "react";
import { createRoot } from "react-dom/client";
import { LiquidGlassButtonDemo } from "@/components/ui/liquid-glass-button-demo";
import "@/styles/tailwind.css";

const root = document.getElementById("root");
if (!root) throw new Error("Preview root element was not found.");

createRoot(root).render(
  <React.StrictMode>
    <LiquidGlassButtonDemo />
  </React.StrictMode>
);
