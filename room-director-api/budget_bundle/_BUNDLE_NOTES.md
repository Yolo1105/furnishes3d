# Budget Bundle

Extracted from `Interior-Room-Design-Optimizer-main` (user repo).

## Runtime
- `furniture_generator.py` — style-aware priority picker
- `final_check3.py` — knapsack branch-and-bound with greedy init
- `new_algo.py` — hybrid SA + GA variant
- `csv_reader.py`, `input_validator.py` — helpers

## Data
- `furniture_catalog.csv` — 10,500 rows, 17 styles × 6 categories × prices.
  This replaces the larger `furniture.csv` (91k rows, same schema) because:
  (1) knapsack benefits from variety but doesn't need 91k rows,
  (2) we want the bundle small for Render deploy.

## Categories (6):
  beds, chairs, sofas, tables, lamps, dressers

## Styles (17):
  Asian, Beach, Contemporary, Craftsman, Eclectic, Farmhouse,
  Industrial, Mediterranean, Midcentury, Modern, Rustic,
  Scandinavian, Southwestern, Traditional, Transitional, Tropical, Victorian
