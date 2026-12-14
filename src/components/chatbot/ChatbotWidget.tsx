"use client";

import React, { useRef } from "react";
import { ChatbotLauncher } from "./ChatbotLauncher";
import { ChatbotPanel } from "./ChatbotPanel";

export function ChatbotWidget() {
  const launcherRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <ChatbotPanel launcherRef={launcherRef} />
      <ChatbotLauncher buttonRef={launcherRef} />
    </>
  );
}
