# asensopro.com marketing site

One static page with no build step. Deploy it to Cloudflare Pages with `apps/site` as the output folder and attach the `asensopro.com` domain.

The demo form only shows a thank-you message for now. Connect it to an email or a Worker endpoint before launch.

## Download section

`#devices` holds the device mockups and download panels. Everything is plain HTML, CSS and one script block, with no libraries.

- Scroll progress is read in a `requestAnimationFrame` handler and mapped to `rotateX`, `rotateY` and `translate3d` on `#stage` and each device.
- Change the download links in the four `.dl-panel` blocks when the real download center is live.
- Screen contents (products, totals, KPIs) are static sample data in the markup.

## Hero printer and invoice

- The printer is `.printer` (a top face rotated in 3D and a front face). The paper is `.sheet` inside `.feed`; printing animates `transform` on `.sheet` only.
- The invoice follows the BIR list for POS invoices (RR 7-2024 and RMO 24-2023). **Replace the placeholder provider TIN, accreditation number and dates, and PTU number once the BIR issues them**, then remove the placeholder sentence in `.note`. Do not publish made-up numbers.
- The senior citizen math: one of three guests is a senior, so one third of ₱570 has VAT removed (₱20.36) and then 20% off (₱33.93).

## Features section

`#features` holds seven tab panels built from the `.mk` mock pieces. List only what the product does today; planned services go in a `.soon` line.
