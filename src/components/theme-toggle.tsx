"use client";

import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import SwitchButton from "@/components/kokonutui/switch-button";

const emptySubscribe = () => () => {};

export function ThemeToggle({
  size = "sm",
  showLabel = false,
}: {
  size?: "sm" | "default" | "lg";
  showLabel?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const currentTheme = mounted && resolvedTheme === "dark" ? "dark" : "light";

  return (
    <SwitchButton
      aria-label={`Switch to ${currentTheme === "dark" ? "light" : "dark"} mode`}
      onThemeChange={(next) => setTheme(next)}
      showLabel={showLabel}
      size={size}
      theme={currentTheme}
    />
  );
}
