import * as React from 'react';
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { storage } from '../services/storage';

interface ThemeContextType {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children?: ReactNode }) => {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const savedTheme = storage.getTheme();
    return savedTheme === 'dark' ? 'dark' : 'light';
  });

  const firstRender = useRef(true);

  useEffect(() => {
    const root = window.document.documentElement;
    // Transição suave só nas trocas feitas pelo usuário (não no primeiro render).
    // `.theme-switching` (index.css) liga transições de cor por ~250 ms; o CSS global
    // de prefers-reduced-motion as anula.
    let timer: number | undefined;
    if (!firstRender.current) {
      root.classList.add('theme-switching');
      timer = window.setTimeout(() => root.classList.remove('theme-switching'), 300);
    }
    firstRender.current = false;
    root.classList.remove('light', 'dark');
    root.classList.add(theme);
    storage.setTheme(theme);
    return () => { if (timer) window.clearTimeout(timer); };
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};