"use client";

import { usePathname } from "next/navigation";
import { isPrivatePage } from "@/lib/easter-eggs";
import Companion from "@/components/pet/Companion";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { EasterEggProvider } from "@/contexts/EasterEggContext";

const Providers = ({ children, nonce }: { children: React.ReactNode; nonce?: string }) => {
  const privatePage = isPrivatePage(usePathname());
  return (
    <ThemeProvider attribute="class" defaultTheme="system" nonce={nonce}>
      <EasterEggProvider>
        {children}
        {!privatePage && <Companion />}
        <Toaster position="bottom-right" richColors />
      </EasterEggProvider>
    </ThemeProvider>
  );
};

export default Providers;
