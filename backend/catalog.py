"""Catálogo, búsqueda y cálculo de cotizaciones.

Lógica pura, sin LLM ni framework: es la única fuente de precios, stock y
totales. El agente solo decide cuándo usarla y cómo contar el resultado.
"""

import re
import unicodedata
import uuid
from datetime import date
from decimal import Decimal

CATALOG: list[dict] = [
    {
        "id": 1,
        "name": "Laptop Pro 15",
        "type": "Portátil",
        "price": 1299.0,
        "stock": 12,
        "image": "/products/laptop-pro-15.svg",
        "characteristics": {
            "Pantalla": '15.6" FHD IPS',
            "Procesador": "Intel Core i7",
            "RAM": "16 GB",
            "Almacenamiento": "512 GB SSD",
            "Peso": "1.8 kg",
        },
    },
    {
        "id": 2,
        "name": "Mouse Inalámbrico",
        "type": "Accesorio",
        "price": 29.9,
        "stock": 50,
        "image": "/products/mouse-inalambrico.svg",
        "characteristics": {
            "Conectividad": "Bluetooth 5.0",
            "DPI": "1600",
            "Botones": "6",
            "Batería": "Recargable",
            "Peso": "90 g",
        },
    },
    {
        "id": 3,
        "name": "Teclado Mecánico",
        "type": "Accesorio",
        "price": 89.0,
        "stock": 30,
        "image": "/products/teclado-mecanico.svg",
        "characteristics": {
            "Switch": "Mecánico Rojo",
            "Layout": "QWERTY ES",
            "Retroiluminación": "RGB",
            "Conexión": "USB-C",
            "Peso": "750 g",
        },
    },
]

# Palabras que no aportan a la búsqueda. Una consulta formada solo por estas
# ("ver todos los productos") equivale a pedir el catálogo completo.
_STOPWORDS = frozenset(
    "a al algo algun alguna busco buscar catalogo completo con cual cuales de del "
    "disponible el ella en es esta este hay la las lo los me mostrar muestrame "
    "necesito o para por producto que quiero se sin son su te tiene tienen todo "
    "toda un una uno ver y".split()
)

# Sinónimos habituales → término que sí aparece en el catálogo.
_SYNONYMS = {
    "computador": "laptop",
    "computadora": "laptop",
    "notebook": "laptop",
    "ordenador": "laptop",
    "pc": "laptop",
    "raton": "mouse",
    "keyboard": "teclado",
    "wireless": "inalambrico",
    "memoria": "ram",
    "disco": "almacenamiento",
    "periferico": "accesorio",
}


def _words(text: str) -> list[str]:
    """Minúsculas, sin acentos y en singular aproximado ("Portátiles" → "portatil")."""
    plain = unicodedata.normalize("NFKD", text.lower())
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return [_singular(w) for w in re.findall(r"[a-z0-9]+", plain)]


def _singular(word: str) -> str:
    if len(word) > 4 and word.endswith("es") and word[-3] in "lrndj":
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and word[-2] in "aeiou":
        return word[:-1]
    return word


def _score(term: str, product: dict) -> int:
    """Relevancia de un término en un producto: nombre > tipo > características."""
    specs = " ".join(f"{k} {v}" for k, v in product["characteristics"].items())
    for weight, text in ((3, product["name"]), (2, product["type"]), (1, specs)):
        for word in _words(text):
            # El prefijo permite términos a medio escribir ("tecl"), pero no con
            # números: "16" no debe encontrar "1600".
            if word == term or (
                len(term) >= 3 and term.isalpha() and word.startswith(term)
            ):
                return weight
    return 0


def search_catalog(query: str = "", max_price: float | None = None) -> dict:
    """Busca en el catálogo y dice con honestidad cómo de buena es la coincidencia.

    `match` vale "all" (catálogo completo), "exact" (cumple todos los términos),
    "partial" (cumple solo algunos) o "none" (nada encaja; `products` trae
    alternativas: lo pedido por encima del presupuesto o, si no existe, otros
    productos).
    """
    terms = list(
        dict.fromkeys(
            _SYNONYMS.get(w, w) for w in _words(query) if w not in _STOPWORDS
        )
    )
    affordable = [
        p for p in CATALOG if max_price is None or p["price"] <= max_price
    ]

    if not terms:
        if affordable:
            match = "all" if max_price is None else "exact"
            return {"match": match, "products": affordable}
        return {"match": "none", "products": sorted(CATALOG, key=lambda p: p["price"])}

    ranked = []
    for product in affordable:
        scores = [_score(t, product) for t in terms]
        hits = sum(s > 0 for s in scores)
        if hits:
            ranked.append((hits, sum(scores), product))

    if not ranked:
        # Lo que pide existe pero se pasa del presupuesto: que vea el precio real.
        over_budget = [p for p in CATALOG if any(_score(t, p) > 0 for t in terms)]
        # Si no existe, solo alternativas que pueda pagar (o todas, si no hay).
        return {"match": "none", "products": over_budget or affordable or list(CATALOG)}

    best = max(hits for hits, _, _ in ranked)
    ranked = [r for r in ranked if r[0] == best]
    ranked.sort(key=lambda r: r[1], reverse=True)
    return {
        "match": "exact" if best == len(terms) else "partial",
        "products": [product for _, _, product in ranked],
    }


def build_quote(items: list[tuple[int, int]]) -> dict:
    """Calcula una cotización a partir de pares (product_id, quantity).

    Devuelve {"error": "..."} si algo no es válido; nunca una cotización parcial.
    """
    if not items:
        return {"error": "La cotización necesita al menos un producto."}

    quantities: dict[int, int] = {}
    for product_id, quantity in items:
        if quantity <= 0:
            return {"error": "La cantidad debe ser mayor que 0."}
        quantities[product_id] = quantities.get(product_id, 0) + quantity

    by_id = {p["id"]: p for p in CATALOG}
    errors: list[str] = []
    lines: list[dict] = []
    total = Decimal(0)
    for product_id, quantity in quantities.items():
        product = by_id.get(product_id)
        if product is None:
            errors.append(f"No existe ningún producto con id {product_id}.")
            continue
        if quantity > product["stock"]:
            errors.append(
                f"Stock insuficiente: quedan {product['stock']} unidades de "
                f"{product['name']} y se pidieron {quantity}."
            )
            continue
        # Decimal(str(...)) evita arrastrar el error binario de los float.
        subtotal = Decimal(str(product["price"])) * quantity
        total += subtotal
        lines.append(
            {
                "product_id": product_id,
                "product_name": product["name"],
                "product_image": product["image"],
                "quantity": quantity,
                "unit_price": product["price"],
                "subtotal": float(subtotal),
            }
        )

    if errors:
        return {"error": " ".join(errors)}

    return {
        "quote_id": f"Q-{uuid.uuid4().hex[:8].upper()}",
        "issued_on": date.today().isoformat(),
        "items": lines,
        "total": float(total),
    }
