# asensopro.com marketing site

One static page with no build step. Deploy it to Cloudflare Pages with `apps/site` as the output folder and attach the `asensopro.com` domain.

The demo form only shows a thank-you message for now. Connect it to an email or a Worker endpoint before launch.

## Download section

`#devices` holds the device mockups and download panels. Everything is plain HTML, CSS and one script block, with no libraries.

- Scroll progress is read in a `requestAnimationFrame` handler and mapped to `rotateX`, `rotateY` and `translate3d` on `#stage` and each device.
- Change the download links in the four `.dl-panel` blocks when the real download center is live.
- Screen contents (products, totals, KPIs) are static sample data in the markup.
