# AsensoPro brand

AsensoPro is a proprietary product of **Precodes IT Solutions**, owned and authored by **Jack Daniel Pineda** (`09150652600`). Every screen that shows the AsensoPro name also says "by Precodes IT Solutions", and all first-party source files carry the Precodes IT Solutions / Jack Daniel Pineda copyright and proprietary license header.

## Logos

| File | Use |
|---|---|
| `docs/brand/asensopro-logo-full.png` | Original full logo with the tagline Sell, Manage, Grow |
| `docs/brand/asensopro-logo-mark.png` | Original mark without text. Used for favicons and app icons. |

The originals have a transparent inside. The copies used in the apps have the inside filled white, so the navy "A" stays visible on the navy sidebar and on dark browser tabs.

| Where | Files |
|---|---|
| Web app | `apps/web/app/icon.png`, `apple-icon.png`, `favicon.ico` (Next.js picks these up), `public/logo.png`, `public/mark-192.png` |
| Website | `apps/site/assets/` |
| Tablet app | `apps/pos/assets/brand/`. Run `dart run flutter_launcher_icons` once to make the Android, iOS, Windows and macOS icons from `app-icon-1024.png`. |

## Colors

Taken from the logo.

| Name | Hex | Use |
|---|---|---|
| Navy | #02205F | Text, sidebar, primary buttons, chart bars |
| Orange | #FC5E00 | Accents: "Pro" in the wordmark, today's bar, progress bars, focus ring, user initials |
| Dark orange | #C44A00 | Orange text on white, where #FC5E00 is too light to read |
| Page | #F2F4F8 | Background behind cards |
| Success green | Tailwind green-100 and green-800 | "Active" and "Paying" badges only |

White text on orange fails contrast for normal-size text, so orange buttons use navy text.

## Tagline

Sell, Manage, Grow. It stays when the tax partner features arrive, because "Manage" covers tax and compliance too.

## Type

Bricolage Grotesque for all text. The website's sample receipt uses IBM Plex Mono to look like thermal print.
