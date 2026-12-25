"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";

interface SidebarContextType {
  isOpen: boolean;
  toggle: () => void;
  setIsOpen: (open: boolean) => void;
  isMobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(true);
  const [isMobileOpen, setMobileOpen] = useState(false);

  // Load saved state and check for mobile on mount
  useEffect(() => {
    const savedState = localStorage.getItem("sidebar-open");
    const checkMobile = () => {
      if (window.innerWidth < 768) {
        setIsOpen(false);
      } else if (savedState !== null) {
        setIsOpen(savedState === "true");
      }
    };
    checkMobile();
  }, []);

  // Save state to localStorage when it changes
  useEffect(() => {
    localStorage.setItem("sidebar-open", String(isOpen));
  }, [isOpen]);

  const toggle = () => setIsOpen(!isOpen);

  return (
    <SidebarContext.Provider
      value={{ isOpen, toggle, setIsOpen, isMobileOpen, setMobileOpen }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
}
