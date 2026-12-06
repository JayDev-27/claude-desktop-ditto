from shop import pricing


def checkout(cart, member=False):
    return pricing.calc_total(cart.items, 0.1 if member else 0.0)
