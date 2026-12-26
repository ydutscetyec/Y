# Bought-in clicker designs

These are **other people's designs**, licensed to Y Technologies — unlike `assets/cad`,
which is the shop's own work. Put the `.3mf` files in this folder to build the products
that use them.

## The files are deliberately not in git

`.gitignore` excludes `*.3mf` here. Every licence below restricts sharing or
redistributing the digital file, and a copy committed to a repository is a copy
distributed, whichever way the repository is shared. Printing and selling is a separate
permission from redistributing, and holding the first does not grant the second.

Keep the files on the shop's own machine and in whatever the designer's platform gives
you. Nothing on the website serves them: a customer only ever sees a render and receives
a printed object.

## What is here, and on whose terms

Read from each file's own metadata on 26 December 2026. Where a field was blank, it is
recorded blank rather than guessed.

| File | Design | Designer | Licence as recorded in the file |
| --- | --- | --- | --- |
| `cozy_clickers_matcha_whisk_mw.3mf` | Matcha whisk clicker | Suri and Allen | "Standard Digital File License". The description adds: personal use, and selling physical prints needs an active Patreon subscription. **The shop has confirmed it holds that subscription.** |
| `Coffee_Cups_Clicker.3mf` | Cute Coffee Cups Clicker | AstroDex | "Standard Digital File License" |
| `Happy_Coffee_Cups_.3mf` | Cute Coffee Cups Clicker, face version | AstroDex | "Standard Digital File License" |
| `creality_bee_clicker_3mf.3mf` | Bee Clicker | Tinker Link | "CXY-SL", marked "© 2026 Creality. All rights reserved." |
| `ghost-c.3mf` | Ghost Clicker | not recorded in the file | not recorded in the file |
| `mant__kafa_beyaz.3mf` | Dumpling ("mantı") head | not recorded in the file | not recorded in the file |

If a licence lapses, or a designer changes their terms, set the product to `hidden` in
Admin > Products. That takes it off the shop without deleting the orders that already
reference it.

## What these files are

Slicer projects, not clean models: each one is a **print plate**, with the parts laid out
flat and apart, sometimes with the designer's own support bodies and several copies of a
piece. Two of them carry over 140,000 triangles, and the dumpling carries 460,000.

That means each design needs curating before it can be sold on the site: which objects
are the product, how they go together, which colour each part takes, and a display pose,
since the plate layout is not how the thing looks assembled. `scripts/import_clickers.py`
does the mechanical part — reading the plate, applying each object's transform and
reporting its size, triangle count and extruder.

The shop prints from the designer's own plate. The site never regenerates these; it only
needs a preview mesh and the colours.
