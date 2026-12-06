import sys; sys.path.insert(0, ".")
from stats import mean, median, mode
assert mean([1, 2, 3]) == 2
assert median([3, 1, 2]) == 2
assert median([4, 1, 3, 2]) == 2.5
assert median([1, 2]) == 1.5
assert mode([3, 3, 1, 1, 2]) == 1
assert mode([5, 4, 4, 5]) == 4
assert mode([7]) == 7
print("ok")
