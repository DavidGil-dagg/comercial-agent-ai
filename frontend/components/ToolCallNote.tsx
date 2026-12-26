"use client";

import type { Product, Quote } from "@/lib/types";

type ToolResult = {
  products?: Product[];
  match?: "all" | "exact" | "partial" | "none";
  error?: string;
} & Partial<Quote>;

function parseResult(result: unknown): ToolResult {
  if (typeof result !== "string") return (result as ToolResult | undefined) ?? {};
  try {
    return JSON.parse(result) as ToolResult;
  } catch {
    return {};
  }
}

/** Traza de una tool call en el chat, contada para el cliente y no en JSON. */
export function ToolCallNote({
  name,
  done,
  result,
  onShowProducts,
  onShowQuote,
}: {
  name: string;
  done: boolean;
  result: unknown;
  onShowProducts: (products: Product[]) => void;
  onShowQuote: (quote: Quote) => void;
}) {
  if (!done) {
    const pending =
      name === "search_product"
        ? "Buscando en el catálogo…"
        : name === "create_quote"
          ? "Preparando la cotización…"
          : "Un momento…";
    return <p className="tool-note">{pending}</p>;
  }

  const data = parseResult(result);

  if (data.products) {
    const products = data.products;
    const count = products.length;
    const label =
      data.match === "none"
        ? "Ver alternativas"
        : count === 1
          ? `Ver ${products[0].name}`
          : `Ver ${count} productos`;
    return (
      <button
        type="button"
        className="tool-link"
        onClick={() => onShowProducts(products)}
      >
        {label}
      </button>
    );
  }

  if (data.quote_id) {
    return (
      <button
        type="button"
        className="tool-link"
        onClick={() => onShowQuote(data as Quote)}
      >
        Ver cotización {data.quote_id}
      </button>
    );
  }

  // Un error lo explica el propio agente en su respuesta.
  return data.error ? <p className="tool-note">No se ha creado la cotización.</p> : null;
}
