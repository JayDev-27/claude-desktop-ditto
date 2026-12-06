def calc_total(items, discount=0.0):
    total = sum(price * qty for price, qty in items)
    return round(total * (1 - discount), 2)
