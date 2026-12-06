import sys, pathlib, typing; sys.path.insert(0, ".")
src = "".join(p.read_text() for p in pathlib.Path("shop").glob("*.py"))
assert "calc_total" not in src, "old name still used"
from shop.pricing import order_total
from shop.cart import Cart
from shop.checkout import checkout
h = typing.get_type_hints(order_total)
assert h.get("return") is float, h
assert "items" in h, h
c = Cart(); c.add(10.0, 2); c.add(2.5)
assert c.total() == 22.5
assert checkout(c, member=True) == 20.25
print("ok")
