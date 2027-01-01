import { useState } from "react";

const fold = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("ı", "i");
export function useFilter(label: string) {
  const [query, set] = useState("");
  const term = fold(query.trim());
  return {
    active: !!term,
    matches: (...fields: (string | undefined)[]) =>
      !term || fold(fields.join(" ")).includes(term),
    clear: () => set(""),
    bar: (
      <input
        className="filter"
        type="search"
        aria-label={label}
        placeholder={label}
        value={query}
        onChange={(e) => set(e.target.value)}
      />
    ),
  };
}
