import pytest

from catalog import CATALOG, build_quote, search_catalog


def found(query, **kwargs):
    result = search_catalog(query, **kwargs)
    return result["match"], [p["id"] for p in result["products"]]


@pytest.mark.parametrize(
    "query, expected",
    [
        ("", ("all", [1, 2, 3])),
        ("ver todos los productos", ("all", [1, 2, 3])),
        ("inalambrico", ("exact", [2])),
        ("INALÁMBRICO", ("exact", [2])),
        ("teclados", ("exact", [3])),
        ("portátiles", ("exact", [1])),
        ("ratones", ("exact", [2])),
        ("una computadora", ("exact", [1])),
        ("accesorios", ("exact", [2, 3])),
        ("16 GB de RAM", ("exact", [1])),
        ("tecl", ("exact", [3])),
        ("impresora", ("none", [1, 2, 3])),
    ],
)
def test_search(query, expected):
    assert found(query) == expected


def test_search_reports_partial_matches():
    assert found("laptop gaming") == ("partial", [1])


def test_numbers_do_not_match_by_prefix():
    assert found("160")[0] == "none"


def test_max_price():
    assert found("", max_price=100) == ("exact", [2, 3])
    assert found("accesorio", max_price=50) == ("exact", [2])
    # Nada entra en el presupuesto: alternativas, de la más barata a la más cara.
    assert found("", max_price=5) == ("none", [2, 3, 1])


def test_quote_with_several_products():
    quote = build_quote([(1, 2), (2, 3)])
    assert [i["subtotal"] for i in quote["items"]] == [2598.0, 89.7]
    assert quote["total"] == 2687.7


def test_quote_merges_repeated_products_before_checking_stock():
    assert build_quote([(3, 2), (3, 2)])["items"][0]["quantity"] == 4
    assert "Stock insuficiente" in build_quote([(1, 10), (1, 10)])["error"]


@pytest.mark.parametrize("items", [[], [(99, 1)], [(1, 0)], [(1, -2)], [(1, 13)]])
def test_invalid_quotes_are_rejected(items):
    assert set(build_quote(items)) == {"error"}


def test_one_invalid_line_rejects_the_whole_quote():
    assert "error" in build_quote([(1, 1), (99, 1)])


def test_whole_stock_can_be_quoted():
    for product in CATALOG:
        assert "error" not in build_quote([(product["id"], product["stock"])])


def test_alternatives_respect_the_budget():
    assert found("impresora", max_price=100) == ("none", [2, 3])
    # Existe, pero no por ese precio: se enseña el producto y no otra cosa.
    assert found("laptop", max_price=100) == ("none", [1])
    # Nada entra en el presupuesto: se ofrece el catálogo.
    assert found("impresora", max_price=5) == ("none", [1, 2, 3])
