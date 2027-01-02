import React, { createContext, useContext, useEffect, useState } from "react";
import pt from "./locales/pt-BR.json";
import es from "./locales/es.json";
import id from "./locales/id.json";

const catalogs = { "pt-BR": pt, es, id };
export const languages = {
  en: "English",
  "pt-BR": "Português (Brasil)",
  es: "Español",
  id: "Bahasa Indonesia",
};
const Locale = createContext(null);
const preference = "nubo-language";

function initialLocale() {
  try {
    const choice = localStorage.getItem(preference);
    if (Object.hasOwn(languages, choice)) return choice;
  } catch {
    /* Storage is optional. */
  }
  const language = navigator.language.toLowerCase().split("-")[0];
  if (language === "pt") return "pt-BR";
  return Object.hasOwn(languages, language) ? language : "en";
}

export function LocaleProvider({ children }) {
  const [language, change] = useState(initialLocale);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  function setLanguage(value) {
    if (!Object.hasOwn(languages, value)) return;
    change(value);
    try {
      localStorage.setItem(preference, value);
    } catch {
      /* This session only. */
    }
  }
  // Translate application strings only. Insert dynamic values after lookup.
  function t(key, values) {
    const dict = catalogs[language];
    const message = dict && Object.hasOwn(dict, key) ? dict[key] : key;
    return values
      ? message.replace(/\{(\w+)\}/g, (match, k) => values[k] ?? match)
      : message;
  }
  return (
    <Locale.Provider value={{ language, setLanguage, t }}>
      {children}
    </Locale.Provider>
  );
}

export function useLocale() {
  return useContext(Locale);
}
