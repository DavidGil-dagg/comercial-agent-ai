"use client";

import type { Product } from "@/lib/types";

export function ProductPanel({
  products,
  onClose,
}: {
  products: Product[];
  onClose: () => void;
}) {
  return (
    <div className="catalog-panel">
      <div className="catalog-header">
        <span className="catalog-count">
          {products.length} producto{products.length === 1 ? "" : "s"}
        </span>
        <button className="back-to-chat" onClick={onClose}>
          ← Volver al chat
        </button>
      </div>

      {products.map((p) => (
        <article key={p.id} className="product-card">
          <span className="product-type-badge">{p.type}</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="product-image" src={p.image} alt={p.name} />
          <div className="product-info">
            <h2 className="product-name">{p.name}</h2>
            <p className="product-price">${p.price.toFixed(2)}</p>
            <p className="product-stock">Stock: {p.stock}</p>
          </div>
          <table className="spec-table">
            <tbody>
              {Object.entries(p.characteristics).map(([key, value]) => (
                <tr key={key}>
                  <th scope="row">{key}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ))}
    </div>
  );
}
