# Source CAD

These four files are Y Technologies' own production CAD, supplied on 26 December 2026.
**They are the source of truth for the clicker range.** Nothing in this folder is generated,
and nothing here should be edited by hand — replace a whole file when the product changes,
then re-run the importer.

| File | What it holds |
| --- | --- |
| `A-Z_Round.step` | 26 round keycaps (21.2 × 21.2 × 7.0 mm) and the 26 raised letters that sit on them, laid out A–Z row by row on a 25 mm grid. AP242, exported from Onshape. |
| `Name_Clicker_Base_1.stl` | One switch module (25 × 25 × 17 mm) plus the keyring tab. |
| `Name_Clicker_Base_2.stl` | Two modules plus the tab. Used to verify the 23.5 mm pitch. |
| `Name_Clicker_Base_3.stl` | Three modules plus the tab. Same. |

In the STL files the modules repeat along −Y and overlap by 1.5 mm, so neighbours share a
wall; the files are unwelded shells, which a slicer unions on import.

## Re-importing

    python scripts/import_cad.py

That reads this folder and rewrites `backend/app/geometry/parts/`, which is what the STL
service and the browser preview both build from. It re-measures every dimension and fails
loudly if a file no longer matches the geometry the site expects, so run it after any CAD
change and commit the result. `python scripts/import_cad.py --check` does the same without
writing, and is what CI runs.

Reading the STEP file needs `cadquery-ocp`, which is a development dependency only
(`backend/requirements-cad.txt`). Nothing at runtime opens a STEP file.

## The one dimension that is not in these files

Where the keycap sits above the switch plate (`keycap.seat_above_plate`, 6.0 mm) comes from
the height of a Cherry-MX top housing, not from this CAD, because no switch is modelled here.
It only affects how the preview looks, never what is printed. Measure a real SKYSHIU switch
and correct it in `backend/app/geometry/params.json` if the preview sits wrong.
