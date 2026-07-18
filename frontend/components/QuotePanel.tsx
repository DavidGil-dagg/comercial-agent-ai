"use client";

import type { Quote } from "@/lib/types";

export function QuotePanel({
  quote,
  onClose,
}: {
  quote: Quote;
  onClose: () => void;
}) {
  return (
    <div className="quote-panel">
      <div className="catalog-header">
        <span className="catalog-count">Cotización {quote.quote_id}</span>
        <button className="back-to-chat" onClick={onClose}>
          ← Volver al chat
        </button>
      </div>

      <article className="quote-card">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="product-image"
          src={quote.product_image}
          alt={quote.product_name}
        />
        <div className="product-info">
          <h2 className="product-name">{quote.product_name}</h2>
          <p className="product-stock">Cantidad: {quote.quantity}</p>
          <p className="product-price">
            Precio unitario: ${quote.unit_price.toFixed(2)}
          </p>
        </div>
        <div className="quote-total">
          <span>Total</span>
          <strong>${quote.total.toFixed(2)}</strong>
        </div>
      </article>
    </div>
  );
}
